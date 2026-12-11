"""FR-3: the cart (sections 9.4, 10.1); acceptance criteria 3 and 4."""

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.roles import UserRole
from app.models import Cart, Dish
from tests.integration.factories import (
    DemoMenu,
    auth_for,
    error_code,
    make_demo_menu,
    make_dish,
    make_user,
)

CART = "/api/v1/cart"
ITEMS = "/api/v1/cart/items"


@pytest.fixture
async def menu(session: AsyncSession) -> DemoMenu:
    return await make_demo_menu(session)


@pytest.fixture
async def headers(session: AsyncSession) -> dict[str, str]:
    return await auth_for(session, await make_user(session, "anna@example.com"))


async def add(
    client: AsyncClient, headers: dict[str, str], dish: Dish, quantity: int = 1, **extra: object
) -> dict[str, Any]:
    r = await client.post(
        ITEMS, headers=headers, json={"dish_id": str(dish.id), "quantity": quantity, **extra}
    )
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    return body


# --- Acceptance criterion 3: several dishes and quantities ---


async def test_scenario_a_total_420(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger)
    await add(client, headers, menu.salad)
    cart = await add(client, headers, menu.burger)  # quantities add up

    assert cart["restaurant"] == {
        "id": str(menu.burger_point.id),
        "name": "Burger Point",
        "can_order": True,
    }
    assert [(i["name"], i["quantity"], i["line_total_minor"]) for i in cart["items"]] == [
        ("Бургер", 2, 30000),
        ("Салат", 1, 12000),
    ]
    assert cart["total_minor"] == 42000
    assert cart["currency"] == "CZK"
    assert cart["can_checkout"] is True
    assert cart["problems"] == []

    r = await client.get(CART, headers=headers)
    assert r.json() == cart


async def test_change_quantity_and_remove(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger)
    await add(client, headers, menu.salad)

    r = await client.patch(f"{ITEMS}/{menu.burger.id}", headers=headers, json={"quantity": 3})
    assert r.status_code == 200
    assert r.json()["total_minor"] == 3 * 15000 + 12000

    r = await client.delete(f"{ITEMS}/{menu.burger.id}", headers=headers)
    assert [i["name"] for i in r.json()["items"]] == ["Салат"]

    # Removing the last line empties the cart and frees it from the restaurant
    r = await client.delete(f"{ITEMS}/{menu.salad.id}", headers=headers)
    body = r.json()
    assert body["items"] == []
    assert body["restaurant"] is None
    assert body["can_checkout"] is False
    assert body["problems"] == [{"code": "CART_EMPTY", "dish_id": None}]
    assert await session.scalar(select(Cart.restaurant_id)) is None


async def test_missing_item_404(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    r = await client.patch(f"{ITEMS}/{menu.burger.id}", headers=headers, json={"quantity": 2})
    assert r.status_code == 404
    assert error_code(r) == "CART_ITEM_NOT_FOUND"
    r = await client.delete(f"{ITEMS}/{menu.burger.id}", headers=headers)
    assert r.status_code == 404


async def test_clear_cart(client: AsyncClient, menu: DemoMenu, headers: dict[str, str]) -> None:
    await add(client, headers, menu.burger, 2)
    assert (await client.delete(CART, headers=headers)).status_code == 204
    body = (await client.get(CART, headers=headers)).json()
    assert body["items"] == []
    assert body["restaurant"] is None


async def test_empty_cart_for_new_customer(client: AsyncClient, headers: dict[str, str]) -> None:
    r = await client.get(CART, headers=headers)
    assert r.status_code == 200
    assert r.json() == {
        "restaurant": None,
        "items": [],
        "total_minor": 0,
        "currency": "CZK",
        "can_checkout": False,
        "problems": [{"code": "CART_EMPTY", "dish_id": None}],
    }


# --- Acceptance criterion 4: dishes from two restaurants can't be mixed ---


async def test_scenario_c_conflict(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger)

    r = await client.post(ITEMS, headers=headers, json={"dish_id": str(menu.pizza.id)})
    assert r.status_code == 409
    assert error_code(r) == "CART_RESTAURANT_CONFLICT"
    assert r.json()["error"]["details"] == {
        "current_restaurant": {"id": str(menu.burger_point.id), "name": "Burger Point"}
    }

    # "No" in the dialog: nothing changes
    cart = (await client.get(CART, headers=headers)).json()
    assert [i["name"] for i in cart["items"]] == ["Бургер"]


async def test_replace_cart(client: AsyncClient, menu: DemoMenu, headers: dict[str, str]) -> None:
    await add(client, headers, menu.burger, 2)
    await add(client, headers, menu.salad)

    cart = await add(client, headers, menu.pizza, replace_cart=True)
    assert cart["restaurant"]["name"] == "Pizza Roma"
    assert [(i["name"], i["quantity"]) for i in cart["items"]] == [("Пицца", 1)]
    assert cart["total_minor"] == 20000


async def test_replace_cart_flag_harmless_for_same_restaurant(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger)
    cart = await add(client, headers, menu.salad, replace_cart=True)
    assert len(cart["items"]) == 2


# --- What can't be added ---


async def test_unavailable_dish_409(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    menu.burger.is_available = False
    await session.flush()
    r = await client.post(ITEMS, headers=headers, json={"dish_id": str(menu.burger.id)})
    assert r.status_code == 409
    assert error_code(r) == "DISH_UNAVAILABLE"
    assert r.json()["error"]["details"] == {"dish_ids": [str(menu.burger.id)]}


async def test_hidden_dishes_404(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    menu.burger.deleted_at = datetime.now(UTC)
    menu.pizza_roma.is_active = False
    await session.flush()
    for dish_id in (menu.burger.id, menu.pizza.id, uuid4()):
        r = await client.post(ITEMS, headers=headers, json={"dish_id": str(dish_id)})
        assert r.status_code == 404
        assert error_code(r) == "DISH_NOT_FOUND"


async def test_quantity_limits(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger, 49)

    r = await client.post(
        ITEMS, headers=headers, json={"dish_id": str(menu.burger.id), "quantity": 2}
    )
    assert r.status_code == 422
    assert error_code(r) == "QUANTITY_OUT_OF_RANGE"

    await add(client, headers, menu.burger, 1)  # exactly 50 is fine

    for quantity in (0, 51, 1.5):
        r = await client.patch(
            f"{ITEMS}/{menu.burger.id}", headers=headers, json={"quantity": quantity}
        )
        assert r.status_code == 422
        assert error_code(r) == "VALIDATION_ERROR"


async def test_at_most_50_lines(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    for i in range(50):
        await add(client, headers, await make_dish(session, menu.burger_point, f"Блюдо {i}"))

    r = await client.post(ITEMS, headers=headers, json={"dish_id": str(menu.burger.id)})
    assert r.status_code == 422
    assert error_code(r) == "QUANTITY_OUT_OF_RANGE"


# --- The cart reflects the current menu (A2, scenario F) ---


async def test_cart_lines_carry_dish_photos(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    menu.burger.image_url = "/images/burger.jpg"
    await session.flush()
    cart = await add(client, headers, menu.burger)
    assert cart["items"][0]["image_url"] == "/images/burger.jpg"


async def test_cart_uses_current_prices(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger, 2)
    menu.burger.price_minor = 23000
    await session.flush()

    cart = (await client.get(CART, headers=headers)).json()
    assert cart["items"][0]["unit_price_minor"] == 23000
    assert cart["total_minor"] == 46000


async def test_problems_listed(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger)
    await add(client, headers, menu.salad)
    menu.salad.is_available = False
    menu.burger_point.accepting_orders = False
    await session.flush()

    cart = (await client.get(CART, headers=headers)).json()
    assert cart["can_checkout"] is False
    assert cart["restaurant"]["can_order"] is False
    assert cart["problems"] == [
        {"code": "RESTAURANT_NOT_ACCEPTING", "dish_id": None},
        {"code": "DISH_UNAVAILABLE", "dish_id": str(menu.salad.id)},
    ]
    # The unavailable dish stays in the cart, marked, until the customer removes it
    assert [(i["name"], i["is_available"]) for i in cart["items"]] == [
        ("Бургер", True),
        ("Салат", False),
    ]


# --- Access ---


async def test_cart_needs_login(client: AsyncClient) -> None:
    assert (await client.get(CART)).status_code == 401


@pytest.mark.parametrize("role", [UserRole.MANAGER, UserRole.ADMIN])
async def test_cart_customers_only(
    client: AsyncClient, session: AsyncSession, role: UserRole
) -> None:
    headers = await auth_for(session, await make_user(session, "staff@example.com", role))
    r = await client.get(CART, headers=headers)
    assert r.status_code == 403
    assert error_code(r) == "FORBIDDEN"


async def test_carts_are_private(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await add(client, headers, menu.burger)
    other = await auth_for(session, await make_user(session, "boris@example.com"))
    assert (await client.get(CART, headers=other)).json()["items"] == []
    r = await client.delete(f"{ITEMS}/{menu.burger.id}", headers=other)
    assert r.status_code == 404
