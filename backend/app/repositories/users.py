from uuid import UUID

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models import RestaurantManager, User


def _select_user() -> Select[tuple[User]]:
    # populate_existing refreshes objects already in the identity map (e.g. right after INSERT)
    return (
        select(User)
        .options(joinedload(User.manager_link).joinedload(RestaurantManager.restaurant))
        .execution_options(populate_existing=True)
    )


async def get_by_id(session: AsyncSession, user_id: UUID) -> User | None:
    return await session.scalar(_select_user().where(User.id == user_id))


async def get_by_email(session: AsyncSession, email: str) -> User | None:
    return await session.scalar(_select_user().where(User.email == email))


async def email_exists(session: AsyncSession, email: str) -> bool:
    return await session.scalar(select(User.id).where(User.email == email)) is not None
