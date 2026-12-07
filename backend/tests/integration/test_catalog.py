"""FR-2: restaurant catalog, search and menu (section 9.3)."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Dish, Restaurant


async def make_restaurant(
    session: AsyncSession,
    name: str,
    cuisine: str = "Итальянская",
    *,
    accepting: bool = True,
    active: bool = True,
) -> Restaurant:
    restaurant = Restaurant(
        name=name, cuisine=cuisine, accepting_orders=accepting, is_active=active
    )
    session.add(restaurant)
    await session.flush()
    return restaurant


async def make_dish(
    session: AsyncSession,
    restaurant: Restaurant,
    name: str,
    price_minor: int = 15000,
    **extra: object,
) -> Dish:
    dish = Dish(restaurant_id=restaurant.id, name=name, price_minor=price_minor, **extra)
    session.add(dish)
    await session.flush()
    return dish


def names(r: object) -> list[str]:
    return [item["name"] for item in r.json()["items"]]  # type: ignore[attr-defined]


def error_code(r: object) -> str:
    return r.json()["error"]["code"]  # type: ignore[attr-defined, no-any-return]


# --- Acceptance criterion 2: search restaurants and view a menu ---


async def test_search_by_name_and_cuisine(client: AsyncClient, session: AsyncSession) -> None:
    await make_restaurant(session, "Pizza Roma", "Итальянская")
    await make_restaurant(session, "Pasta Bella", "Итальянская")
    await make_restaurant(session, "Sushi Go", "Японская")

    r = await client.get("/api/v1/restaurants", params={"q": "roma"})
    assert r.status_code == 200
    assert names(r) == ["Pizza Roma"]

    # q also matches the cuisine, case-insensitively
    r = await client.get("/api/v1/restaurants", params={"q": "итальян"})
    assert names(r) == ["Pasta Bella", "Pizza Roma"]

    r = await client.get("/api/v1/restaurants", params={"cuisine": "японская"})
    assert names(r) == ["Sushi Go"]

    r = await client.get("/api/v1/restaurants", params={"q": "pizza", "cuisine": "Японская"})
    assert names(r) == []
    assert r.json()["total"] == 0


async def test_inactive_hidden(client: AsyncClient, session: AsyncSession) -> None:
    hidden = await make_restaurant(session, "Closed Diner", "Американская", active=False)
    await make_restaurant(session, "Open Diner", "Американская")

    r = await client.get("/api/v1/restaurants", params={"q": "diner"})
    assert names(r) == ["Open Diner"]

    r = await client.get(f"/api/v1/restaurants/{hidden.id}")
    assert r.status_code == 404
    assert error_code(r) == "RESTAURANT_NOT_FOUND"

    r = await client.get("/api/v1/cuisines")
    assert r.json() == ["Американская"]


async def test_menu_shows_unavailable_but_not_deleted(
    client: AsyncClient, session: AsyncSession
) -> None:
    restaurant = await make_restaurant(session, "Burger Point", "Американская")
    await make_dish(session, restaurant, "Салат", price_minor=12000)
    await make_dish(session, restaurant, "Бургер", is_available=False)
    await make_dish(session, restaurant, "Старое блюдо", deleted_at=datetime.now(UTC))

    r = await client.get(f"/api/v1/restaurants/{restaurant.id}")
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "Burger Point"
    assert body["accepting_orders"] is True
    assert [(d["name"], d["price_minor"], d["is_available"]) for d in body["menu"]] == [
        ("Бургер", 15000, False),
        ("Салат", 12000, True),
    ]
    assert set(body["menu"][0]) == {"id", "name", "description", "price_minor", "is_available"}


# --- Listing details ---


async def test_accepting_first_then_by_name(client: AsyncClient, session: AsyncSession) -> None:
    await make_restaurant(session, "Alpha", accepting=False)
    await make_restaurant(session, "Charlie")
    await make_restaurant(session, "Bravo")

    r = await client.get("/api/v1/restaurants")
    assert names(r) == ["Bravo", "Charlie", "Alpha"]
    card = r.json()["items"][0]
    assert set(card) == {"id", "name", "cuisine", "description", "accepting_orders"}


async def test_accepting_filter(client: AsyncClient, session: AsyncSession) -> None:
    await make_restaurant(session, "Alpha", accepting=False)
    await make_restaurant(session, "Bravo")

    r = await client.get("/api/v1/restaurants", params={"accepting": "true"})
    assert names(r) == ["Bravo"]
    r = await client.get("/api/v1/restaurants", params={"accepting": "false"})
    assert names(r) == ["Alpha"]


async def test_pagination(client: AsyncClient, session: AsyncSession) -> None:
    for i in range(5):
        await make_restaurant(session, f"R{i}")

    r = await client.get("/api/v1/restaurants", params={"page": 2, "page_size": 2})
    assert r.json() == {
        "items": r.json()["items"],
        "page": 2,
        "page_size": 2,
        "total": 5,
    }
    assert names(r) == ["R2", "R3"]

    r = await client.get("/api/v1/restaurants", params={"page": 4, "page_size": 2})
    assert names(r) == []
    assert r.json()["total"] == 5


@pytest.mark.parametrize("params", [{"page": 0}, {"page_size": 0}, {"page_size": 101}])
async def test_pagination_bounds(client: AsyncClient, params: dict[str, int]) -> None:
    r = await client.get("/api/v1/restaurants", params=params)
    assert r.status_code == 422
    assert error_code(r) == "VALIDATION_ERROR"


async def test_search_treats_wildcards_literally(
    client: AsyncClient, session: AsyncSession
) -> None:
    await make_restaurant(session, "100% Vegan")
    await make_restaurant(session, "Vegan Place")

    r = await client.get("/api/v1/restaurants", params={"q": "%"})
    assert names(r) == ["100% Vegan"]
    r = await client.get("/api/v1/restaurants", params={"q": "_"})
    assert names(r) == []


async def test_blank_query_returns_everything(client: AsyncClient, session: AsyncSession) -> None:
    await make_restaurant(session, "Alpha")

    r = await client.get("/api/v1/restaurants", params={"q": "  ", "cuisine": ""})
    assert names(r) == ["Alpha"]


async def test_unknown_restaurant_404(client: AsyncClient) -> None:
    r = await client.get(f"/api/v1/restaurants/{uuid4()}")
    assert r.status_code == 404
    assert error_code(r) == "RESTAURANT_NOT_FOUND"

    r = await client.get("/api/v1/restaurants/not-a-uuid")
    assert r.status_code == 422


async def test_cuisines_unique_and_sorted(client: AsyncClient, session: AsyncSession) -> None:
    await make_restaurant(session, "A", "Японская")
    await make_restaurant(session, "B", "Итальянская")
    await make_restaurant(session, "C", "Итальянская", accepting=False)

    r = await client.get("/api/v1/cuisines")
    assert r.status_code == 200
    assert r.json() == ["Итальянская", "Японская"]
