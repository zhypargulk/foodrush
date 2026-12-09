"""FR-4–FR-6: checkout, order history, cancellation (sections 9.5, 10.2, 10.4, 12.3)."""

import asyncio
from typing import Any
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.domain.order_state import OrderStatus
from app.domain.roles import UserRole
from app.models import CartItem, Dish, Order, OrderItem, OrderStatusEvent
from app.repositories import orders as orders_repo
from tests.integration.factories import (
    DemoMenu,
    auth_for,
    error_code,
    make_demo_menu,
    make_user,
)

ORDERS = "/api/v1/orders"
ADDRESS = "Praha 1, Václavské náměstí 1"
PHONE = "+420777123456"


@pytest.fixture
async def menu(session: AsyncSession) -> DemoMenu:
    return await make_demo_menu(session)


@pytest.fixture
async def headers(session: AsyncSession) -> dict[str, str]:
    return await auth_for(session, await make_user(session, "anna@example.com"))


async def fill_cart(client: AsyncClient, headers: dict[str, str], *lines: tuple[Dish, int]) -> None:
    for dish, quantity in lines:
        r = await client.post(
            "/api/v1/cart/items",
            headers=headers,
            json={"dish_id": str(dish.id), "quantity": quantity},
        )
        assert r.status_code == 200, r.text


async def checkout(
    client: AsyncClient,
    headers: dict[str, str],
    expected_total: int,
    key: UUID | None = None,
    **body: Any,
) -> Response:
    return await client.post(
        ORDERS,
        headers={**headers, "Idempotency-Key": str(key or uuid4())},
        json={
            "delivery_address": ADDRESS,
            "contact_phone": PHONE,
            "expected_total_minor": expected_total,
            **body,
        },
    )


async def place(client: AsyncClient, headers: dict[str, str], menu: DemoMenu) -> dict[str, Any]:
    """Scenario A: 2 × burger + 1 × salad = 420 CZK."""
    await fill_cart(client, headers, (menu.burger, 2), (menu.salad, 1))
    r = await checkout(client, headers, 42000)
    assert r.status_code == 201, r.text
    body: dict[str, Any] = r.json()
    return body


async def set_status(session: AsyncSession, order_id: str, status: OrderStatus) -> None:
    # Manager transitions arrive in stage 7; until then tests move orders directly
    await session.execute(update(Order).where(Order.id == UUID(order_id)).values(status=status))
    await session.flush()


# --- Acceptance criterion 5: an order with a unique number ---


async def test_place_order_number_unique(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    first = await place(client, headers, menu)
    assert first["status"] == "PLACED"
    assert first["order_number"].startswith("FR-")
    assert first["restaurant"] == {"id": str(menu.burger_point.id), "name": "Burger Point"}
    assert first["items"] == [
        {
            "dish_name": "Бургер",
            "unit_price_minor": 15000,
            "quantity": 2,
            "line_total_minor": 30000,
        },
        {"dish_name": "Салат", "unit_price_minor": 12000, "quantity": 1, "line_total_minor": 12000},
    ]
    assert first["total_minor"] == 42000
    assert (first["delivery_address"], first["contact_phone"]) == (ADDRESS, PHONE)
    assert first["version"] == 1
    assert first["allowed_actions"] == ["CANCELLED"]
    assert [h["status"] for h in first["history"]] == ["PLACED"]

    second = await place(client, headers, menu)
    assert second["order_number"] != first["order_number"]

    # The cart is emptied by checkout
    cart = (await client.get("/api/v1/cart", headers=headers)).json()
    assert cart["items"] == []

    payment = await session.scalar(
        select(Order.payment_status).where(Order.id == UUID(first["id"]))
    )
    assert payment == "SIMULATED_PAID"


async def test_order_total_equals_sum_of_lines(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    order = await place(client, headers, menu)
    lines = await session.scalar(
        select(func.sum(OrderItem.line_total_minor)).where(OrderItem.order_id == UUID(order["id"]))
    )
    assert lines == order["total_minor"] == 42000


# --- Acceptance criterion 6: an order keeps its prices (scenario B) ---


async def test_scenario_b_price_snapshot(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await fill_cart(client, headers, (menu.pizza, 1))
    order = (await checkout(client, headers, 20000)).json()

    # The manager raises the price 200 → 230 CZK and renames the dish
    menu.pizza.price_minor = 23000
    menu.pizza.name = "Пицца Маргарита"
    menu.pizza_roma.name = "Pizza Roma Nuova"
    await session.flush()

    after = (await client.get(f"{ORDERS}/{order['id']}", headers=headers)).json()
    assert after["total_minor"] == 20000
    assert after["items"][0]["dish_name"] == "Пицца"
    assert after["items"][0]["unit_price_minor"] == 20000
    assert after["restaurant"]["name"] == "Pizza Roma"

    history = (await client.get(ORDERS, headers=headers)).json()["items"]
    assert history[0]["total_minor"] == 20000


# --- Acceptance criterion 7: an unavailable dish never reaches an order (scenario F) ---


async def test_scenario_f_unavailable_blocks_checkout(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await fill_cart(client, headers, (menu.burger, 2), (menu.salad, 1))
    menu.salad.is_available = False
    await session.flush()

    r = await checkout(client, headers, 42000)
    assert r.status_code == 409
    assert error_code(r) == "DISH_UNAVAILABLE"
    assert r.json()["error"]["details"] == {"dish_ids": [str(menu.salad.id)]}
    assert await session.scalar(select(func.count()).select_from(Order)) == 0

    # The customer removes the salad and confirms the new total
    await client.delete(f"/api/v1/cart/items/{menu.salad.id}", headers=headers)
    r = await checkout(client, headers, 30000)
    assert r.status_code == 201
    assert [i["dish_name"] for i in r.json()["items"]] == ["Бургер"]


# --- Other checkout refusals (10.2, step 4) ---


async def test_empty_cart_409(client: AsyncClient, headers: dict[str, str]) -> None:
    r = await checkout(client, headers, 100)
    assert r.status_code == 409
    assert error_code(r) == "CART_EMPTY"


@pytest.mark.parametrize("flag", ["accepting_orders", "is_active"])
async def test_restaurant_not_accepting_409(
    client: AsyncClient,
    session: AsyncSession,
    menu: DemoMenu,
    headers: dict[str, str],
    flag: str,
) -> None:
    await fill_cart(client, headers, (menu.burger, 1))
    setattr(menu.burger_point, flag, False)
    await session.flush()

    r = await checkout(client, headers, 15000)
    assert r.status_code == 409
    assert error_code(r) == "RESTAURANT_NOT_ACCEPTING"


async def test_price_changed_409(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await fill_cart(client, headers, (menu.burger, 2))
    menu.burger.price_minor = 16000
    await session.flush()

    r = await checkout(client, headers, 30000)
    assert r.status_code == 409
    assert error_code(r) == "PRICE_CHANGED"
    assert r.json()["error"]["details"] == {"total_minor": 32000}

    r = await checkout(client, headers, 32000)
    assert r.status_code == 201


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"delivery_address": "abc"}, "delivery_address"),
        ({"contact_phone": "777123456"}, "contact_phone"),
        ({"expected_total_minor": 0}, "expected_total_minor"),
        ({"status": "COMPLETED"}, "status"),
    ],
)
async def test_checkout_validation(
    client: AsyncClient,
    menu: DemoMenu,
    headers: dict[str, str],
    body: dict[str, Any],
    field: str,
) -> None:
    await fill_cart(client, headers, (menu.burger, 1))
    r = await checkout(client, headers, 15000, **body)
    assert r.status_code == 422
    assert field in r.json()["error"]["details"]["fields"]


async def test_idempotency_key_required(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await fill_cart(client, headers, (menu.burger, 1))
    r = await client.post(
        ORDERS,
        headers=headers,
        json={"delivery_address": ADDRESS, "contact_phone": PHONE, "expected_total_minor": 15000},
    )
    assert r.status_code == 422
    assert "Idempotency-Key" in r.json()["error"]["details"]["fields"]


# --- Idempotency (12.3) ---


async def test_repeated_key_returns_same_order(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    await fill_cart(client, headers, (menu.burger, 1))
    key = uuid4()
    first = await checkout(client, headers, 15000, key)
    assert first.status_code == 201

    retry = await checkout(client, headers, 15000, key)
    assert retry.status_code == 200
    assert retry.json()["id"] == first.json()["id"]
    assert await session.scalar(select(func.count()).select_from(Order)) == 1


async def test_same_key_for_another_customer_is_independent(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    other = await auth_for(session, await make_user(session, "boris@example.com"))
    key = uuid4()
    await fill_cart(client, headers, (menu.burger, 1))
    await fill_cart(client, other, (menu.burger, 1))
    a = await checkout(client, headers, 15000, key)
    b = await checkout(client, other, 15000, key)
    assert (a.status_code, b.status_code) == (201, 201)
    assert a.json()["id"] != b.json()["id"]


async def test_double_submit_creates_one_order(
    live_client: AsyncClient, live_sessions: async_sessionmaker[AsyncSession]
) -> None:
    """Two concurrent requests with one key: they serialize on the cart lock (12.3)."""
    async with live_sessions() as s:
        menu = await make_demo_menu(s)
        headers = await auth_for(s, await make_user(s, "anna@example.com"))
        await s.commit()
    await fill_cart(live_client, headers, (menu.burger, 2))

    key = uuid4()
    a, b = await asyncio.gather(
        checkout(live_client, headers, 30000, key), checkout(live_client, headers, 30000, key)
    )
    assert sorted([a.status_code, b.status_code]) == [200, 201]
    assert a.json()["id"] == b.json()["id"]
    async with live_sessions() as s:
        assert await s.scalar(select(func.count()).select_from(Order)) == 1


async def test_two_checkouts_of_one_cart_create_one_order(
    live_client: AsyncClient, live_sessions: async_sessionmaker[AsyncSession]
) -> None:
    """Two tabs with different keys: the second finds the cart already emptied."""
    async with live_sessions() as s:
        menu = await make_demo_menu(s)
        headers = await auth_for(s, await make_user(s, "anna@example.com"))
        await s.commit()
    await fill_cart(live_client, headers, (menu.burger, 1))

    a, b = await asyncio.gather(
        checkout(live_client, headers, 15000), checkout(live_client, headers, 15000)
    )
    assert sorted([a.status_code, b.status_code]) == [201, 409]
    assert error_code(a if a.status_code == 409 else b) == "CART_EMPTY"
    async with live_sessions() as s:
        assert await s.scalar(select(func.count()).select_from(Order)) == 1
        assert await s.scalar(select(func.count()).select_from(CartItem)) == 0


# --- Order details and access ---


async def test_get_order_and_etag(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    order = await place(client, headers, menu)
    r = await client.get(f"{ORDERS}/{order['id']}", headers=headers)
    assert r.status_code == 200
    assert r.json() == order
    etag = r.headers["etag"]
    assert etag == '"1"'

    r = await client.get(f"{ORDERS}/{order['id']}", headers={**headers, "If-None-Match": etag})
    assert r.status_code == 304
    assert r.content == b""

    await client.post(f"{ORDERS}/{order['id']}/cancel", headers=headers)
    r = await client.get(f"{ORDERS}/{order['id']}", headers={**headers, "If-None-Match": etag})
    assert r.status_code == 200
    assert r.headers["etag"] == '"2"'


async def test_foreign_order_404(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    order = await place(client, headers, menu)
    other = await auth_for(session, await make_user(session, "boris@example.com"))

    for r in (
        await client.get(f"{ORDERS}/{order['id']}", headers=other),
        await client.post(f"{ORDERS}/{order['id']}/cancel", headers=other),
        await client.get(f"{ORDERS}/{uuid4()}", headers=headers),
    ):
        assert r.status_code == 404
        assert error_code(r) == "ORDER_NOT_FOUND"
    assert (await client.get(ORDERS, headers=other)).json()["total"] == 0


@pytest.mark.parametrize("role", [UserRole.MANAGER, UserRole.ADMIN])
async def test_orders_customers_only(
    client: AsyncClient, session: AsyncSession, role: UserRole
) -> None:
    headers = await auth_for(session, await make_user(session, "staff@example.com", role))
    assert (await client.get(ORDERS, headers=headers)).status_code == 403
    assert (await checkout(client, headers, 100)).status_code == 403


# --- Cancellation (10.4) ---


async def test_cancel_placed_ok(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    order = await place(client, headers, menu)
    r = await client.post(
        f"{ORDERS}/{order['id']}/cancel", headers=headers, json={"reason": " Передумал "}
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "CANCELLED"
    assert body["status_reason"] == "Передумал"
    assert body["version"] == 2
    assert body["allowed_actions"] == []
    assert [(h["status"], h["reason"]) for h in body["history"]] == [
        ("PLACED", None),
        ("CANCELLED", "Передумал"),
    ]
    events = await session.scalar(
        select(func.count())
        .select_from(OrderStatusEvent)
        .where(OrderStatusEvent.order_id == UUID(order["id"]))
    )
    assert events == 2


async def test_cancel_without_body(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    order = await place(client, headers, menu)
    r = await client.post(f"{ORDERS}/{order['id']}/cancel", headers=headers)
    assert r.status_code == 200
    assert r.json()["status_reason"] is None


@pytest.mark.parametrize("status", [OrderStatus.ACCEPTED, OrderStatus.READY, OrderStatus.CANCELLED])
async def test_cancel_accepted_409(
    client: AsyncClient,
    session: AsyncSession,
    menu: DemoMenu,
    headers: dict[str, str],
    status: OrderStatus,
) -> None:
    order = await place(client, headers, menu)
    await set_status(session, order["id"], status)

    r = await client.post(f"{ORDERS}/{order['id']}/cancel", headers=headers)
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"
    assert r.json()["error"]["details"]["from"] == status.value
    after = (await client.get(f"{ORDERS}/{order['id']}", headers=headers)).json()
    assert after["status"] == status.value


# --- Acceptance criterion 11: history includes cancelled and rejected orders ---


async def test_history_includes_cancelled_rejected(
    client: AsyncClient, session: AsyncSession, menu: DemoMenu, headers: dict[str, str]
) -> None:
    placed = await place(client, headers, menu)
    cancelled = await place(client, headers, menu)
    rejected = await place(client, headers, menu)
    preparing = await place(client, headers, menu)
    await client.post(f"{ORDERS}/{cancelled['id']}/cancel", headers=headers)
    await set_status(session, rejected["id"], OrderStatus.REJECTED)
    await set_status(session, preparing["id"], OrderStatus.PREPARING)

    def numbers(r: Response) -> list[str]:
        return [o["order_number"] for o in r.json()["items"]]

    everything = await client.get(ORDERS, headers=headers)
    assert everything.json()["total"] == 4
    # Newest first
    assert numbers(everything) == [
        o["order_number"] for o in (preparing, rejected, cancelled, placed)
    ]
    summary = everything.json()["items"][0]
    assert {"restaurant", "order_number", "created_at", "items", "total_minor"} <= set(summary)
    assert {"delivery_address", "status"} <= set(summary)

    past = await client.get(ORDERS, headers=headers, params={"scope": "past"})
    assert numbers(past) == [rejected["order_number"], cancelled["order_number"]]

    active = await client.get(ORDERS, headers=headers, params={"scope": "active"})
    assert numbers(active) == [preparing["order_number"], placed["order_number"]]

    only = await client.get(ORDERS, headers=headers, params={"status": "rejected,PLACED"})
    assert numbers(only) == [rejected["order_number"], placed["order_number"]]

    # A status outside the scope matches nothing
    r = await client.get(ORDERS, headers=headers, params={"scope": "active", "status": "REJECTED"})
    assert r.json()["items"] == []


async def test_history_pagination_and_validation(
    client: AsyncClient, menu: DemoMenu, headers: dict[str, str]
) -> None:
    for _ in range(3):
        await place(client, headers, menu)
    r = await client.get(ORDERS, headers=headers, params={"page": 2, "page_size": 2})
    assert (r.json()["total"], len(r.json()["items"])) == (3, 1)

    for params in ({"status": "LOST"}, {"scope": "future"}, {"page_size": 101}):
        r = await client.get(ORDERS, headers=headers, params=params)
        assert r.status_code == 422
        assert error_code(r) == "VALIDATION_ERROR"


async def test_key_race_caught_by_unique_constraint(
    client: AsyncClient,
    session: AsyncSession,
    menu: DemoMenu,
    headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """If a parallel request commits the same key after our check, the constraint wins (12.3)."""
    key = uuid4()
    await fill_cart(client, headers, (menu.burger, 1))
    first = (await checkout(client, headers, 15000, key)).json()
    await fill_cart(client, headers, (menu.burger, 1))

    real = orders_repo.get_by_idempotency_key
    calls = 0

    async def miss_first_time(*args: Any) -> Order | None:
        nonlocal calls
        calls += 1
        return None if calls == 1 else await real(*args)

    monkeypatch.setattr(orders_repo, "get_by_idempotency_key", miss_first_time)
    r = await checkout(client, headers, 15000, key)
    assert r.status_code == 200
    assert r.json()["id"] == first["id"]
    assert await session.scalar(select(func.count()).select_from(Order)) == 1


async def test_cancel_loses_race_with_manager(
    client: AsyncClient,
    menu: DemoMenu,
    headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The status check passed, but the conditional UPDATE matched nothing (12.1)."""
    order = await place(client, headers, menu)

    async def lost(*args: Any, **kwargs: Any) -> bool:
        return False

    monkeypatch.setattr(orders_repo, "set_status_if", lost)
    r = await client.post(f"{ORDERS}/{order['id']}/cancel", headers=headers)
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"
    after = (await client.get(f"{ORDERS}/{order['id']}", headers=headers)).json()
    assert (after["status"], after["version"]) == ("PLACED", 1)
