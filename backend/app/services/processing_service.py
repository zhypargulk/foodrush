import logging
from collections.abc import Sequence
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import InvalidStatusTransition, OrderNotFound, OrderVersionConflict
from app.domain.order_state import (
    ACTIVE,
    PAST,
    Actor,
    OrderStatus,
    assert_transition,
    next_actions,
)
from app.models import Order, OrderStatusEvent, User
from app.repositories import orders as orders_repo
from app.schemas.common import Page
from app.schemas.order import OrderScope, StaffOrderOut, StatusChange

logger = logging.getLogger("app.orders")


class ProcessingService:
    """FR-5 for the restaurant: the order board and status transitions (sections 7, 10.3).

    Every query filters by the manager's restaurant, so another restaurant's order is not found.
    """

    def __init__(self, session: AsyncSession, manager: User, restaurant_id: UUID) -> None:
        self.session = session
        self.manager_id = manager.id
        self.restaurant_id = restaurant_id

    async def board(
        self,
        scope: OrderScope,
        statuses: Sequence[OrderStatus] | None,
        page: int,
        page_size: int,
    ) -> Page[StaffOrderOut]:
        active = scope == OrderScope.ACTIVE
        in_scope = ACTIVE if active else PAST
        rows, total = await orders_repo.list_orders(
            self.session,
            restaurant_id=self.restaurant_id,
            statuses=[s for s in (statuses or in_scope) if s in in_scope],
            oldest_first=active,  # FIFO: the order waiting longest is on top
            full=True,
            offset=(page - 1) * page_size,
            limit=page_size,
        )
        return Page(
            items=[StaffOrderOut.for_staff(o, Actor.MANAGER) for o in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get(self, order_id: UUID) -> StaffOrderOut:
        return StaffOrderOut.for_staff(await self._get_order(order_id), Actor.MANAGER)

    async def change_status(self, order_id: UUID, data: StatusChange) -> StaffOrderOut:
        order = await self._get_order(order_id)
        current = order.status
        # Scenario E: a jump such as PLACED → COMPLETED fails here, whatever the version
        assert_transition(current, data.status, Actor.MANAGER)
        if order.version != data.expected_version:
            raise OrderVersionConflict(details={"version": order.version})

        if not await orders_repo.set_status_if(
            self.session,
            order.id,
            expected=current,
            target=data.status,
            reason=data.reason,
            expected_version=data.expected_version,
        ):
            # Someone (the customer cancelling, another tab) got there first (12.1)
            await self.session.rollback()
            fresh = await self._get_order(order_id)
            if fresh.status != current:
                raise InvalidStatusTransition(
                    details={
                        "from": fresh.status.value,
                        "to": data.status.value,
                        "allowed": [s.value for s in next_actions(fresh.status, Actor.MANAGER)],
                    }
                )
            raise OrderVersionConflict(details={"version": fresh.version})

        self.session.add(
            OrderStatusEvent(
                order_id=order.id,
                from_status=current,
                to_status=data.status,
                actor_id=self.manager_id,
                reason=data.reason,
            )
        )
        await self.session.commit()
        logger.info(
            "order status changed",
            extra={
                "order_id": str(order.id),
                "from_status": current.value,
                "to_status": data.status.value,
                "user_id": str(self.manager_id),
            },
        )
        return await self.get(order.id)

    async def _get_order(self, order_id: UUID) -> Order:
        order = await orders_repo.get_for_restaurant(self.session, order_id, self.restaurant_id)
        if order is None:
            raise OrderNotFound()
        return order
