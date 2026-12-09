from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import Select, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain.order_state import OrderStatus
from app.models import Dish, Order, Restaurant, order_number_seq


def _select_full() -> Select[Order]:
    return (
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.events))
        .execution_options(populate_existing=True)
    )


async def get_for_customer(
    session: AsyncSession, order_id: UUID, customer_id: UUID
) -> Order | None:
    """Ownership is part of the query: another customer's order is simply not found (8.4)."""
    return await session.scalar(
        _select_full().where(Order.id == order_id, Order.customer_id == customer_id)
    )


async def get_by_idempotency_key(
    session: AsyncSession, customer_id: UUID, key: UUID
) -> Order | None:
    return await session.scalar(
        _select_full().where(Order.customer_id == customer_id, Order.idempotency_key == key)
    )


async def get_for_restaurant(
    session: AsyncSession, order_id: UUID, restaurant_id: UUID
) -> Order | None:
    """A manager sees only orders of their restaurant; others are not found (8.4)."""
    return await session.scalar(
        _select_full()
        .options(selectinload(Order.customer))
        .where(Order.id == order_id, Order.restaurant_id == restaurant_id)
    )


async def list_orders(
    session: AsyncSession,
    *,
    customer_id: UUID | None = None,
    restaurant_id: UUID | None = None,
    statuses: Sequence[OrderStatus] | None = None,
    oldest_first: bool = False,
    full: bool = False,
    offset: int,
    limit: int,
) -> tuple[Sequence[Order], int]:
    """Newest first for histories; oldest first (FIFO) for the manager's active board (10.3).

    `full` also loads the status history and the customer, for the manager and admin views.
    """
    filters = []
    if customer_id is not None:
        filters.append(Order.customer_id == customer_id)
    if restaurant_id is not None:
        filters.append(Order.restaurant_id == restaurant_id)
    if statuses is not None:
        filters.append(Order.status.in_(statuses))
    total = await session.scalar(select(func.count()).select_from(Order).where(*filters))
    query = select(Order).where(*filters).options(selectinload(Order.items))
    if full:
        query = query.options(selectinload(Order.events), selectinload(Order.customer))
    order_by = (
        (Order.created_at, Order.order_number)
        if oldest_first
        else (Order.created_at.desc(), Order.order_number.desc())
    )
    rows = await session.scalars(query.order_by(*order_by).offset(offset).limit(limit))
    return rows.all(), total or 0


async def lock_restaurant_shared(session: AsyncSession, restaurant_id: UUID) -> Restaurant | None:
    """FOR SHARE: a manager switching off orders waits until this checkout commits (12.2)."""
    return await session.scalar(
        select(Restaurant)
        .where(Restaurant.id == restaurant_id)
        .with_for_update(read=True)
        .execution_options(populate_existing=True)
    )


async def lock_dishes_shared(session: AsyncSession, dish_ids: Sequence[UUID]) -> Sequence[Dish]:
    """Locked in id order so concurrent checkouts can't deadlock (12.2)."""
    rows = await session.scalars(
        select(Dish)
        .where(Dish.id.in_(dish_ids))
        .order_by(Dish.id)
        .with_for_update(read=True)
        .execution_options(populate_existing=True)
    )
    return rows.all()


async def next_order_number(session: AsyncSession) -> str:
    value = await session.scalar(select(order_number_seq.next_value()))
    return f"FR-{value:06d}"


async def set_status_if(
    session: AsyncSession,
    order_id: UUID,
    *,
    expected: OrderStatus,
    target: OrderStatus,
    reason: str | None,
    expected_version: int | None = None,
) -> bool:
    """Conditional UPDATE: of two racing transitions exactly one wins (12.1)."""
    conditions = [Order.id == order_id, Order.status == expected]
    if expected_version is not None:
        conditions.append(Order.version == expected_version)
    result = await session.execute(
        update(Order)
        .where(*conditions)
        .values(
            status=target,
            status_reason=reason,
            version=Order.version + 1,
            updated_at=func.now(),
        )
        .returning(Order.id)
    )
    return result.scalar_one_or_none() is not None
