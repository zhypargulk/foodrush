from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Dish, Restaurant


def _like_pattern(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _catalog_filters(
    q: str | None, cuisine: str | None, accepting: bool | None
) -> list[ColumnElement[bool]]:
    """Only active restaurants are ever visible to the catalog (9.3)."""
    filters: list[ColumnElement[bool]] = [Restaurant.is_active.is_(True)]
    if q:
        pattern = _like_pattern(q)
        filters.append(
            or_(
                Restaurant.name.ilike(pattern, escape="\\"),
                Restaurant.cuisine.ilike(pattern, escape="\\"),
            )
        )
    if cuisine:
        filters.append(func.lower(Restaurant.cuisine) == cuisine.lower())
    if accepting is not None:
        filters.append(Restaurant.accepting_orders.is_(accepting))
    return filters


async def search_active(
    session: AsyncSession,
    *,
    q: str | None,
    cuisine: str | None,
    accepting: bool | None,
    offset: int,
    limit: int,
) -> tuple[Sequence[Restaurant], int]:
    filters = _catalog_filters(q, cuisine, accepting)
    total = await session.scalar(select(func.count()).select_from(Restaurant).where(*filters))
    rows = await session.scalars(
        select(Restaurant)
        .where(*filters)
        # Accepting restaurants first, then by name; id keeps pages stable for equal names
        .order_by(Restaurant.accepting_orders.desc(), Restaurant.name, Restaurant.id)
        .offset(offset)
        .limit(limit)
    )
    return rows.all(), total or 0


async def get_active(session: AsyncSession, restaurant_id: UUID) -> Restaurant | None:
    return await session.scalar(
        select(Restaurant).where(Restaurant.id == restaurant_id, Restaurant.is_active.is_(True))
    )


async def get_for_update(session: AsyncSession, restaurant_id: UUID) -> Restaurant | None:
    return await session.scalar(
        select(Restaurant).where(Restaurant.id == restaurant_id).with_for_update()
    )


async def get_by_id(session: AsyncSession, restaurant_id: UUID) -> Restaurant | None:
    return await session.get(Restaurant, restaurant_id)


async def list_menu(session: AsyncSession, restaurant_id: UUID) -> Sequence[Dish]:
    """Not deleted dishes, unavailable ones included (9.3)."""
    rows = await session.scalars(
        select(Dish)
        .where(Dish.restaurant_id == restaurant_id, Dish.deleted_at.is_(None))
        .order_by(Dish.name, Dish.id)
    )
    return rows.all()


async def list_active_cuisines(session: AsyncSession) -> Sequence[str]:
    rows = await session.scalars(
        select(Restaurant.cuisine)
        .where(Restaurant.is_active.is_(True))
        .distinct()
        .order_by(Restaurant.cuisine)
    )
    return rows.all()
