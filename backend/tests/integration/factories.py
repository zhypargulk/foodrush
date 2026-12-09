"""Builders for integration tests: rows go straight into the test's rolled-back session."""

from dataclasses import dataclass
from typing import Any
from uuid import uuid4

from httpx import AsyncClient, Response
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


@dataclass
class DemoMenu:
    burger_point: Restaurant
    burger: Dish
    salad: Dish
    pizza_roma: Restaurant
    pizza: Dish


async def make_demo_menu(session: AsyncSession) -> DemoMenu:
    """Prices from the PRD scenarios: burger 150, salad 120, pizza 200 CZK."""
    burger_point = await make_restaurant(session, "Burger Point", "Американская")
    pizza_roma = await make_restaurant(session, "Pizza Roma")
    return DemoMenu(
        burger_point=burger_point,
        burger=await make_dish(session, burger_point, "Бургер", 15000),
        salad=await make_dish(session, burger_point, "Салат", 12000),
        pizza_roma=pizza_roma,
        pizza=await make_dish(session, pizza_roma, "Пицца", 20000),
    )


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


async def place_order(
    client: AsyncClient, headers: dict[str, str], *lines: tuple[Dish, int]
) -> dict[str, Any]:
    """A customer fills the cart and checks out through the API, as in scenario A."""
    total = 0
    for dish, quantity in lines:
        r = await client.post(
            "/api/v1/cart/items",
            headers=headers,
            json={"dish_id": str(dish.id), "quantity": quantity},
        )
        assert r.status_code == 200, r.text
        total = r.json()["total_minor"]
    r = await client.post(
        "/api/v1/orders",
        headers={**headers, "Idempotency-Key": str(uuid4())},
        json={
            "delivery_address": "Praha 1, Václavské náměstí 1",
            "contact_phone": "+420777123456",
            "expected_total_minor": total,
        },
    )
    assert r.status_code == 201, r.text
    order: dict[str, Any] = r.json()
    return order
