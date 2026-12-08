"""Builders for integration tests: rows go straight into the test's rolled-back session."""

from typing import Any

from httpx import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.domain.roles import UserRole
from app.models import Dish, Restaurant, RestaurantManager, User
from app.repositories import users as users_repo
from app.security.tokens import create_access_token


async def make_user(
    session: AsyncSession, email: str, role: UserRole = UserRole.CUSTOMER, **extra: Any
) -> User:
    # Tests authenticate with tokens, so the password hash is never checked
    user = User(email=email, full_name="Test", password_hash="-", role=role, **extra)
    session.add(user)
    await session.flush()
    return user


async def make_restaurant(
    session: AsyncSession,
    name: str,
    cuisine: str = "Итальянская",
    *,
    accepting: bool = True,
    active: bool = True,
    **extra: Any,
) -> Restaurant:
    restaurant = Restaurant(
        name=name, cuisine=cuisine, accepting_orders=accepting, is_active=active, **extra
    )
    session.add(restaurant)
    await session.flush()
    return restaurant


async def make_dish(
    session: AsyncSession,
    restaurant: Restaurant,
    name: str,
    price_minor: int = 15000,
    **extra: Any,
) -> Dish:
    dish = Dish(restaurant_id=restaurant.id, name=name, price_minor=price_minor, **extra)
    session.add(dish)
    await session.flush()
    return dish


async def make_manager(session: AsyncSession, restaurant: Restaurant, email: str) -> User:
    admin = await make_user(session, f"admin-for-{email}", UserRole.ADMIN)
    manager = await make_user(session, email, UserRole.MANAGER)
    session.add(
        RestaurantManager(user_id=manager.id, restaurant_id=restaurant.id, assigned_by=admin.id)
    )
    await session.flush()
    return manager


async def auth_for(session: AsyncSession, user: User) -> dict[str, str]:
    """Authorization header with a fresh access token for the user."""
    loaded = await users_repo.get_by_id(session, user.id)
    assert loaded is not None
    return {"Authorization": f"Bearer {create_access_token(loaded, get_settings())}"}


def error_code(r: Response) -> str:
    code: str = r.json()["error"]["code"]
    return code
