from collections.abc import Awaitable, Callable
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.db import get_session
from app.domain.errors import Forbidden, Unauthenticated, UserBlocked
from app.domain.roles import UserRole
from app.models import User
from app.repositories import users as users_repo
from app.security.tokens import decode_access_token

bearer = HTTPBearer(auto_error=False)

SessionDep = Annotated[AsyncSession, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]


async def get_current_user(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    """Reads the user from the DB on every request, so blocking takes effect at once (8.1)."""
    if credentials is None:
        raise Unauthenticated()
    try:
        claims = decode_access_token(credentials.credentials, settings)
        user_id = UUID(claims["sub"])
    except (jwt.PyJWTError, ValueError) as exc:
        raise Unauthenticated() from exc

    user = await users_repo.get_by_id(session, user_id)
    if user is None:
        raise Unauthenticated()
    request.state.user_id = str(user.id)  # for the access log
    if not user.is_active:
        raise UserBlocked()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_role(*roles: UserRole) -> Callable[[User], Awaitable[User]]:
    async def dep(user: CurrentUser) -> User:
        if user.role not in roles:
            raise Forbidden()
        return user

    return dep


AdminUser = Annotated[User, Depends(require_role(UserRole.ADMIN))]
CustomerUser = Annotated[User, Depends(require_role(UserRole.CUSTOMER))]
ManagerUser = Annotated[User, Depends(require_role(UserRole.MANAGER))]


async def get_manager_restaurant_id(user: ManagerUser) -> UUID:
    """The manager's own restaurant; its id never comes from the request (9.6)."""
    if user.restaurant_id is None:  # unassigned by an admin: access ends at once (8.1)
        raise Forbidden()
    return user.restaurant_id


ManagerRestaurantId = Annotated[UUID, Depends(get_manager_restaurant_id)]
