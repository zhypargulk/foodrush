from collections.abc import Sequence
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import (
    CartEmpty,
    DishUnavailable,
    InvalidStatusTransition,
    OrderNotFound,
    PriceChanged,
    RestaurantNotAccepting,
)
from app.domain.order_state import ACTIVE, PAST, Actor, OrderStatus, assert_transition
from app.domain.pricing import calculate_total, line_total
from app.models import Order, OrderItem, OrderStatusEvent, User
from app.repositories import carts as carts_repo
from app.repositories import orders as orders_repo
from app.schemas.common import Page
from app.schemas.order import OrderCreate, OrderOut, OrderScope, OrderSummary


class OrderService:
    """FR-4–FR-6 for the customer: checkout, history, cancellation. One transaction per call."""

    def __init__(self, session: AsyncSession, user: User) -> None:
        self.session = session
        self.user_id = user.id

    async def place(self, data: OrderCreate, idempotency_key: UUID) -> tuple[OrderOut, bool]:
        """Section 10.2. Returns (order, created); a repeated key returns the first order."""
        # Two requests with one key serialize on the cart lock; the second then finds the order
        cart = await carts_repo.lock(self.session, self.user_id)
        if existing := await orders_repo.get_by_idempotency_key(
            self.session, self.user_id, idempotency_key
        ):
            return self._out(existing), False

        lines = await carts_repo.list_lines(self.session, self.user_id)
        if not lines or cart.restaurant_id is None:
            raise CartEmpty()

        restaurant = await orders_repo.lock_restaurant_shared(self.session, cart.restaurant_id)
        if restaurant is None or not restaurant.can_order:
            raise RestaurantNotAccepting()

        dish_ids = [item.dish_id for item, _ in lines]
        dishes = {d.id: d for d in await orders_repo.lock_dishes_shared(self.session, dish_ids)}
        unavailable = [
            str(d.id)
            for d in dishes.values()
            if not d.is_available or d.deleted_at is not None or d.restaurant_id != restaurant.id
        ]
        if unavailable:
            raise DishUnavailable(details={"dish_ids": unavailable})

        # Snapshot of names and current prices (scenario B); pricing is shared with the cart.
        # `lines` holds the same Dish objects the lock above just refreshed (identity map).
        items = [
            OrderItem(
                dish_id=dish.id,
                dish_name=dish.name,
                unit_price_minor=dish.price_minor,
                quantity=item.quantity,
                line_total_minor=line_total(dish.price_minor, item.quantity),
            )
            for item, dish in lines
        ]
        total = calculate_total(items)
        if total != data.expected_total_minor:
            raise PriceChanged(details={"total_minor": total})

        order = Order(
            order_number=await orders_repo.next_order_number(self.session),
            customer_id=self.user_id,
            restaurant_id=restaurant.id,
            status=OrderStatus.PLACED,
            total_minor=total,
            delivery_address=data.delivery_address,
            contact_phone=data.contact_phone,
            restaurant_name=restaurant.name,
            idempotency_key=idempotency_key,
            items=items,
            events=[
                OrderStatusEvent(
                    from_status=None, to_status=OrderStatus.PLACED, actor_id=self.user_id
                )
            ],
        )
        self.session.add(order)
        try:
            await self.session.flush()  # the INSERT is where uq_orders_idempotency fires
        except IntegrityError:
            # Same key committed by a parallel request after all (12.3): return that order
            await self.session.rollback()
            existing = await orders_repo.get_by_idempotency_key(
                self.session, self.user_id, idempotency_key
            )
            if existing is None:
                raise
            return self._out(existing), False
        await carts_repo.clear(self.session, cart)
        await self.session.commit()
        return await self.get(order.id), True

    async def history(
        self,
        *,
        scope: OrderScope | None,
        statuses: Sequence[OrderStatus] | None,
        page: int,
        page_size: int,
    ) -> Page[OrderSummary]:
        allowed: Sequence[OrderStatus] | None = statuses
        if scope is not None:
            in_scope = ACTIVE if scope == OrderScope.ACTIVE else PAST
            allowed = [s for s in (statuses or in_scope) if s in in_scope]
        rows, total = await orders_repo.list_orders(
            self.session,
            customer_id=self.user_id,
            statuses=allowed,
            offset=(page - 1) * page_size,
            limit=page_size,
        )
        return Page(
            items=[OrderSummary.from_order(o) for o in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get(self, order_id: UUID) -> OrderOut:
        return self._out(await self._get_order(order_id))

    async def cancel(self, order_id: UUID, reason: str | None) -> OrderOut:
        """Section 10.4: only while PLACED; a conditional UPDATE settles a race with the manager."""
        order = await self._get_order(order_id)
        assert_transition(order.status, OrderStatus.CANCELLED, Actor.CUSTOMER)
        if not await orders_repo.set_status_if(
            self.session,
            order.id,
            expected=OrderStatus.PLACED,
            target=OrderStatus.CANCELLED,
            reason=reason,
        ):
            await self.session.rollback()
            current = await self._get_order(order_id)
            raise InvalidStatusTransition(
                details={"from": current.status.value, "to": "CANCELLED", "allowed": []}
            )
        self.session.add(
            OrderStatusEvent(
                order_id=order.id,
                from_status=OrderStatus.PLACED,
                to_status=OrderStatus.CANCELLED,
                actor_id=self.user_id,
                reason=reason,
            )
        )
        await self.session.commit()
        return await self.get(order.id)

    async def _get_order(self, order_id: UUID) -> Order:
        order = await orders_repo.get_for_customer(self.session, order_id, self.user_id)
        if order is None:
            raise OrderNotFound()
        return order

    @staticmethod
    def _out(order: Order) -> OrderOut:
        return OrderOut.for_actor(order, Actor.CUSTOMER)
