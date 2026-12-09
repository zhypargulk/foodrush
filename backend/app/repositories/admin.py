from collections import defaultdict
from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.roles import UserRole
from app.models import Restaurant, RestaurantManager, User
from app.repositories.restaurants import like_pattern
from app.repositories.users import select_user


async def list_restaurants(
    session: AsyncSession, *, q: str | None, is_active: bool | None, offset: int, limit: int
) -> tuple[Sequence[Restaurant], int]:
    """All restaurants, inactive included (9.7)."""
    filters = []
    if q:
        filters.append(Restaurant.name.ilike(like_pattern(q), escape="\\"))
    if is_active is not None:
        filters.append(Restaurant.is_active.is_(is_active))
    total = await session.scalar(select(func.count()).select_from(Restaurant).where(*filters))
    rows = await session.scalars(
        select(Restaurant)
        .where(*filters)
        .order_by(Restaurant.is_active.desc(), Restaurant.name, Restaurant.id)
        .offset(offset)
        .limit(limit)
    )
    return rows.all(), total or 0


async def managers_by_restaurant(
    session: AsyncSession, restaurant_ids: Sequence[UUID]
) -> dict[UUID, list[User]]:
    rows = await session.execute(
        select(RestaurantManager.restaurant_id, User)
        .join(User, User.id == RestaurantManager.user_id)
        .where(RestaurantManager.restaurant_id.in_(restaurant_ids))
        .order_by(User.full_name)
    )
    result: dict[UUID, list[User]] = defaultdict(list)
    for restaurant_id, user in rows:
        result[restaurant_id].append(user)
    return result


async def get_restaurant_for_update(
    session: AsyncSession, restaurant_id: UUID
) -> Restaurant | None:
    return await session.scalar(
        select(Restaurant)
        .where(Restaurant.id == restaurant_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


async def list_users(
    session: AsyncSession, *, q: str | None, role: UserRole | None, offset: int, limit: int
) -> tuple[Sequence[User], int]:
    filters = []
    if q:
        pattern = like_pattern(q)
        filters.append(
            or_(User.email.ilike(pattern, escape="\\"), User.full_name.ilike(pattern, escape="\\"))
        )
    if role is not None:
        filters.append(User.role == role)
    total = await session.scalar(select(func.count()).select_from(User).where(*filters))
    rows = await session.scalars(
        select_user()
        .where(*filters)
        .order_by(User.created_at.desc(), User.id)
        .offset(offset)
        .limit(limit)
    )
    return rows.unique().all(), total or 0


async def get_user_for_update(session: AsyncSession, user_id: UUID) -> User | None:
    """Locks the user row so two assignments of one manager can't both pass the checks."""
    locked = await session.scalar(select(User.id).where(User.id == user_id).with_for_update())
    if locked is None:
        return None
    return await session.scalar(select_user().where(User.id == user_id))
