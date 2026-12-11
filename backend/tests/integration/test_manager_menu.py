"""FR-7: a manager edits the menu and profile of their restaurant (section 9.6)."""

from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Cart, CartItem, Dish, Restaurant
from app.repositories import dishes as dishes_repo
from tests.integration.factories import (
    auth_for,
    error_code,
    make_dish,
    make_manager,
    make_restaurant,
    make_user,
)

DISHES = "/api/v1/manager/dishes"
RESTAURANT = "/api/v1/manager/restaurant"


@pytest.fixture
async def restaurant(session: AsyncSession) -> Restaurant:
    return await make_restaurant(session, "Burger Point", "Американская")


@pytest.fixture
async def headers(session: AsyncSession, restaurant: Restaurant) -> dict[str, str]:
    manager = await make_manager(session, restaurant, "manager@example.com")
    return await auth_for(session, manager)


# --- Stage 4: the manager changes the menu, the catalog shows it ---


async def test_manager_changes_menu(
    client: AsyncClient, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    r = await client.post(
        DISHES,
        headers=headers,
        json={"name": " Бургер ", "description": "Говяжья котлета", "price_minor": 15000},
    )
    assert r.status_code == 201, r.text
    dish = r.json()
    assert dish["name"] == "Бургер"
    assert dish["is_available"] is True

    r = await client.patch(f"{DISHES}/{dish['id']}", headers=headers, json={"price_minor": 23000})
    assert r.status_code == 200
    assert r.json()["price_minor"] == 23000
    assert r.json()["description"] == "Говяжья котлета"

    r = await client.patch(f"{DISHES}/{dish['id']}", headers=headers, json={"is_available": False})
    assert r.json()["is_available"] is False

    menu = (await client.get(f"/api/v1/restaurants/{restaurant.id}")).json()["menu"]
    assert [(d["name"], d["price_minor"], d["is_available"]) for d in menu] == [
        ("Бургер", 23000, False)
    ]

    r = await client.delete(f"{DISHES}/{dish['id']}", headers=headers)
    assert r.status_code == 204
    assert (await client.get(DISHES, headers=headers)).json() == []
    assert (await client.get(f"/api/v1/restaurants/{restaurant.id}")).json()["menu"] == []


async def test_list_dishes_excludes_deleted(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    await make_dish(session, restaurant, "Салат", 12000)
    await make_dish(session, restaurant, "Бургер", is_available=False)
    await make_dish(session, restaurant, "Старое", deleted_at=datetime.now(UTC))

    r = await client.get(DISHES, headers=headers)
    assert r.status_code == 200
    assert [(d["name"], d["is_available"]) for d in r.json()] == [
        ("Бургер", False),
        ("Салат", True),
    ]


# --- Validation (11.2) ---


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"name": "Б", "price_minor": 100}, "name"),
        ({"name": "Бургер", "price_minor": 0}, "price_minor"),
        ({"name": "Бургер", "price_minor": 10_000_001}, "price_minor"),
        ({"name": "Бургер", "price_minor": 150.5}, "price_minor"),
        ({"name": "Бургер", "price_minor": "15000"}, "price_minor"),
        ({"name": "Бургер", "price_minor": 100, "description": "x" * 501}, "description"),
        ({"name": "Бургер", "price_minor": 100, "restaurant_id": "x"}, "restaurant_id"),
        ({"price_minor": 100}, "name"),
    ],
)
async def test_create_dish_validation(
    client: AsyncClient, headers: dict[str, str], body: dict[str, object], field: str
) -> None:
    r = await client.post(DISHES, headers=headers, json=body)
    assert r.status_code == 422
    assert error_code(r) == "VALIDATION_ERROR"
    assert field in r.json()["error"]["details"]["fields"]


async def test_patch_dish_rejects_null(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    dish = await make_dish(session, restaurant, "Бургер")
    r = await client.patch(f"{DISHES}/{dish.id}", headers=headers, json={"price_minor": None})
    assert r.status_code == 422


async def test_dish_name_unique_ignoring_case(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    await make_dish(session, restaurant, "Бургер")
    salad = await make_dish(session, restaurant, "Салат")

    r = await client.post(DISHES, headers=headers, json={"name": "БУРГЕР", "price_minor": 100})
    assert r.status_code == 409
    assert error_code(r) == "DISH_NAME_TAKEN"

    r = await client.patch(f"{DISHES}/{salad.id}", headers=headers, json={"name": "бургер"})
    assert r.status_code == 409
    assert error_code(r) == "DISH_NAME_TAKEN"

    # Renaming a dish to a different case of its own name is fine
    r = await client.patch(f"{DISHES}/{salad.id}", headers=headers, json={"name": "САЛАТ"})
    assert r.status_code == 200


async def test_concurrent_duplicate_name_caught_by_index(
    client: AsyncClient,
    session: AsyncSession,
    restaurant: Restaurant,
    headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two requests may both pass the pre-check; ux_dishes_name still lets only one through."""
    await make_dish(session, restaurant, "Бургер")

    async def not_taken(*args: object, **kwargs: object) -> bool:
        return False

    monkeypatch.setattr(dishes_repo, "name_taken", not_taken)
    r = await client.post(DISHES, headers=headers, json={"name": "бургер", "price_minor": 100})
    assert r.status_code == 409
    assert error_code(r) == "DISH_NAME_TAKEN"


async def test_deleted_dish_name_can_be_reused(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    dish = await make_dish(session, restaurant, "Бургер")
    assert (await client.delete(f"{DISHES}/{dish.id}", headers=headers)).status_code == 204

    r = await client.post(DISHES, headers=headers, json={"name": "Бургер", "price_minor": 100})
    assert r.status_code == 201

    # The deleted dish itself is gone for good
    r = await client.patch(f"{DISHES}/{dish.id}", headers=headers, json={"price_minor": 200})
    assert r.status_code == 404
    assert error_code(r) == "DISH_NOT_FOUND"
    assert (await client.delete(f"{DISHES}/{dish.id}", headers=headers)).status_code == 404


async def test_same_dish_name_in_other_restaurant_allowed(
    client: AsyncClient, session: AsyncSession, headers: dict[str, str]
) -> None:
    other = await make_restaurant(session, "Other")
    await make_dish(session, other, "Бургер")

    r = await client.post(DISHES, headers=headers, json={"name": "Бургер", "price_minor": 100})
    assert r.status_code == 201


async def test_delete_removes_dish_from_carts(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    burger = await make_dish(session, restaurant, "Бургер")
    salad = await make_dish(session, restaurant, "Салат")
    only_burger = await make_user(session, "a@example.com")
    both = await make_user(session, "b@example.com")
    session.add_all(
        [
            Cart(user_id=only_burger.id, restaurant_id=restaurant.id),
            Cart(user_id=both.id, restaurant_id=restaurant.id),
        ]
    )
    await session.flush()
    session.add_all(
        [
            CartItem(user_id=only_burger.id, dish_id=burger.id, quantity=1),
            CartItem(user_id=both.id, dish_id=burger.id, quantity=2),
            CartItem(user_id=both.id, dish_id=salad.id, quantity=1),
        ]
    )
    await session.flush()

    assert (await client.delete(f"{DISHES}/{burger.id}", headers=headers)).status_code == 204

    items = (await session.execute(select(CartItem.user_id, CartItem.dish_id))).all()
    assert items == [(both.id, salad.id)]
    carts = dict((await session.execute(select(Cart.user_id, Cart.restaurant_id))).all())
    assert carts == {only_burger.id: None, both.id: restaurant.id}
    deleted = await session.scalar(select(Dish.deleted_at).where(Dish.id == burger.id))
    assert deleted is not None  # soft delete: the row stays for order history


# --- Restaurant profile and the accepting switch ---


async def test_get_restaurant(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    await make_dish(session, restaurant, "Бургер")
    r = await client.get(RESTAURANT, headers=headers)
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == str(restaurant.id)
    assert body["is_active"] is True
    assert body["accepting_orders"] is True
    assert [d["name"] for d in body["menu"]] == ["Бургер"]


async def test_update_restaurant_profile(
    client: AsyncClient, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    r = await client.patch(
        RESTAURANT,
        headers=headers,
        json={"description": " Лучшие бургеры ", "cuisine": "Фастфуд", "accepting_orders": False},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["description"], body["cuisine"], body["accepting_orders"]) == (
        "Лучшие бургеры",
        "Фастфуд",
        False,
    )

    card = (await client.get("/api/v1/restaurants", params={"q": "burger"})).json()["items"][0]
    assert card["cuisine"] == "Фастфуд"
    assert card["accepting_orders"] is False


@pytest.mark.parametrize(
    "body", [{"name": "Renamed"}, {"is_active": True}, {"cuisine": "X"}, {"cuisine": None}]
)
async def test_update_restaurant_rejects_invalid_fields(
    client: AsyncClient, headers: dict[str, str], body: dict[str, object]
) -> None:
    r = await client.patch(RESTAURANT, headers=headers, json=body)
    assert r.status_code == 422


async def test_cannot_accept_orders_when_deactivated(
    client: AsyncClient, session: AsyncSession, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    restaurant.is_active = False
    restaurant.accepting_orders = False
    await session.flush()

    r = await client.patch(RESTAURANT, headers=headers, json={"accepting_orders": True})
    assert r.status_code == 409
    assert error_code(r) == "RESTAURANT_INACTIVE"

    # Other edits still work, and the manager sees why orders are off
    r = await client.patch(RESTAURANT, headers=headers, json={"description": "Закрыто"})
    assert r.status_code == 200
    assert r.json()["is_active"] is False


# --- Photos ---


async def test_dish_photo_set_shown_and_removed(
    client: AsyncClient, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    r = await client.post(
        DISHES,
        headers=headers,
        json={"name": "Бургер", "price_minor": 15000, "image_url": "/images/burger.jpg"},
    )
    dish = r.json()
    assert dish["image_url"] == "/images/burger.jpg"
    menu = (await client.get(f"/api/v1/restaurants/{restaurant.id}")).json()["menu"]
    assert menu[0]["image_url"] == "/images/burger.jpg"

    photo = "https://example.com/photos/burger.jpg"
    r = await client.patch(f"{DISHES}/{dish['id']}", headers=headers, json={"image_url": photo})
    assert r.json()["image_url"] == photo

    # null removes the photo; other fields still may not be null
    r = await client.patch(f"{DISHES}/{dish['id']}", headers=headers, json={"image_url": None})
    assert r.status_code == 200
    assert r.json()["image_url"] is None


@pytest.mark.parametrize(
    "url",
    [
        "javascript:alert(1)",
        "http://example.com/a.jpg",  # mixed content: https only
        "/etc/passwd",
        "https://example.com/a b.jpg",
        'https://example.com/a".jpg',
        "https://example.com/" + "a" * 500,
    ],
)
async def test_unsafe_photo_urls_rejected(
    client: AsyncClient, headers: dict[str, str], url: str
) -> None:
    r = await client.post(
        DISHES, headers=headers, json={"name": "Бургер", "price_minor": 100, "image_url": url}
    )
    assert r.status_code == 422
    assert "image_url" in r.json()["error"]["details"]["fields"]


async def test_restaurant_cover_by_manager(
    client: AsyncClient, restaurant: Restaurant, headers: dict[str, str]
) -> None:
    r = await client.patch(RESTAURANT, headers=headers, json={"image_url": "/images/cover.jpg"})
    assert r.json()["image_url"] == "/images/cover.jpg"
    card = (await client.get("/api/v1/restaurants")).json()["items"][0]
    assert card["image_url"] == "/images/cover.jpg"
    r = await client.patch(RESTAURANT, headers=headers, json={"image_url": None})
    assert r.json()["image_url"] is None
