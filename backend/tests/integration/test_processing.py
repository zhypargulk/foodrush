"""FR-5 for the restaurant: the order board and status changes (sections 7, 9.6, 10.3, 12.1)."""

import asyncio
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import OrderStatusEvent
from tests.integration.factories import (
    DemoMenu,
    auth_for,
    error_code,
    make_demo_menu,
    make_manager,
    make_user,
    place_order,
)

BOARD = "/api/v1/manager/orders"


@pytest.fixture
async def menu(session: AsyncSession) -> DemoMenu:
    return await make_demo_menu(session)


@pytest.fixture
async def customer(session: AsyncSession) -> dict[str, str]:
    return await auth_for(session, await make_user(session, "anna@example.com"))


@pytest.fixture
async def manager(session: AsyncSession, menu: DemoMenu) -> dict[str, str]:
    return await auth_for(
        session, await make_manager(session, menu.burger_point, "manager@example.com")
    )


async def move(
    client: AsyncClient,
    headers: dict[str, str],
    order: dict[str, Any],
    status: str,
    **extra: Any,
) -> Any:
    return await client.post(
        f"{BOARD}/{order['id']}/status",
        headers=headers,
        json={"status": status, "expected_version": order["version"], **extra},
    )


# --- Acceptance criterion 8: the allowed path (scenario D) ---


async def test_scenario_d_full_flow(
    client: AsyncClient,
    session: AsyncSession,
    menu: DemoMenu,
    customer: dict[str, str],
    manager: dict[str, str],
) -> None:
    order = await place_order(client, customer, (menu.burger, 2), (menu.salad, 1))

    board = (await client.get(BOARD, headers=manager)).json()
    assert [o["order_number"] for o in board["items"]] == [order["order_number"]]
    card = board["items"][0]
    assert card["customer_name"] == "Test"
    assert card["allowed_actions"] == ["ACCEPTED", "REJECTED"]

    for status, actions in [
        ("ACCEPTED", ["PREPARING"]),
        ("PREPARING", ["READY"]),
        ("READY", ["COMPLETED"]),
        ("COMPLETED", []),
    ]:
        r = await move(client, manager, order, status)
        assert r.status_code == 200, r.text
        order = r.json()
        assert (order["status"], order["allowed_actions"]) == (status, actions)

        # The customer sees every status with the next poll
        seen = (await client.get(f"/api/v1/orders/{order['id']}", headers=customer)).json()
        assert seen["status"] == status

    assert order["version"] == 5
    assert [h["status"] for h in order["history"]] == [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "READY",
        "COMPLETED",
    ]
    events = await session.scalar(select(func.count()).select_from(OrderStatusEvent))
    assert events == 5

    # A completed order leaves the active board for the archive
    assert (await client.get(BOARD, headers=manager)).json()["items"] == []
    past = (await client.get(BOARD, headers=manager, params={"scope": "past"})).json()
    assert [o["status"] for o in past["items"]] == ["COMPLETED"]


async def test_reject_with_reason(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    r = await move(client, manager, order, "REJECTED", reason="Закончилась говядина")
    assert r.status_code == 200
    seen = (await client.get(f"/api/v1/orders/{order['id']}", headers=customer)).json()
    assert (seen["status"], seen["status_reason"]) == ("REJECTED", "Закончилась говядина")
    assert seen["allowed_actions"] == []


# --- Acceptance criterion 9: invalid transitions (scenario E) ---


async def test_scenario_e_placed_to_completed_409(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))

    r = await move(client, manager, order, "COMPLETED")
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"
    assert r.json()["error"]["details"] == {
        "from": "PLACED",
        "to": "COMPLETED",
        "allowed": ["ACCEPTED", "REJECTED"],
    }
    after = (await client.get(f"{BOARD}/{order['id']}", headers=manager)).json()
    assert (after["status"], after["version"]) == ("PLACED", 1)


@pytest.mark.parametrize(
    ("path", "target"),
    [
        (["ACCEPTED"], "PLACED"),  # backwards
        (["ACCEPTED"], "READY"),  # skipping a step
        (["ACCEPTED"], "REJECTED"),  # rejecting after accepting
        (["REJECTED"], "ACCEPTED"),  # out of a terminal status
    ],
)
async def test_other_invalid_transitions(
    client: AsyncClient,
    menu: DemoMenu,
    customer: dict[str, str],
    manager: dict[str, str],
    path: list[str],
    target: str,
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    for status in path:
        order = (await move(client, manager, order, status)).json()
    r = await move(client, manager, order, target)
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"


async def test_manager_cannot_cancel_for_customer(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    r = await move(client, manager, order, "CANCELLED")
    assert r.status_code == 403
    assert error_code(r) == "FORBIDDEN"


# --- Acceptance criterion 10: cancel only while PLACED ---


async def test_customer_cannot_cancel_after_accept(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    await move(client, manager, order, "ACCEPTED")

    r = await client.post(f"/api/v1/orders/{order['id']}/cancel", headers=customer)
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"


# --- Stale boards (12.1) ---


async def test_stale_version_409(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    accepted = (await move(client, manager, order, "ACCEPTED")).json()

    # A second tab still shows version 2 after the first tab moved on to PREPARING
    await move(client, manager, accepted, "PREPARING")
    r = await move(client, manager, accepted, "PREPARING")
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"

    # Same status, older version: someone else changed the order in between
    fresh = (await client.get(f"{BOARD}/{order['id']}", headers=manager)).json()
    r = await move(client, manager, {**fresh, "version": 1}, "READY")
    assert r.status_code == 409
    assert error_code(r) == "ORDER_VERSION_CONFLICT"
    assert r.json()["error"]["details"] == {"version": 3}


async def test_board_after_customer_cancelled(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    await client.post(f"/api/v1/orders/{order['id']}/cancel", headers=customer)

    r = await move(client, manager, order, "ACCEPTED")
    assert r.status_code == 409
    assert error_code(r) == "INVALID_STATUS_TRANSITION"
    assert r.json()["error"]["details"]["from"] == "CANCELLED"


async def test_accept_and_cancel_at_once_one_wins(
    live_client: AsyncClient, live_sessions: async_sessionmaker[AsyncSession]
) -> None:
    """Section 12.1: the manager accepts as the customer cancels; exactly one succeeds."""
    async with live_sessions() as s:
        menu = await make_demo_menu(s)
        customer = await auth_for(s, await make_user(s, "anna@example.com"))
        manager = await auth_for(s, await make_manager(s, menu.burger_point, "m@example.com"))
        await s.commit()

    for _ in range(5):
        order = await place_order(live_client, customer, (menu.burger, 1))
        accept, cancel = await asyncio.gather(
            move(live_client, manager, order, "ACCEPTED"),
            live_client.post(f"/api/v1/orders/{order['id']}/cancel", headers=customer),
        )
        assert sorted([accept.status_code, cancel.status_code]) == [200, 409]
        final = (await live_client.get(f"/api/v1/orders/{order['id']}", headers=customer)).json()
        winner = "ACCEPTED" if accept.status_code == 200 else "CANCELLED"
        assert (final["status"], final["version"], len(final["history"])) == (winner, 2, 2)


# --- Board details ---


async def test_board_is_fifo_and_filters(
    client: AsyncClient, menu: DemoMenu, customer: dict[str, str], manager: dict[str, str]
) -> None:
    first = await place_order(client, customer, (menu.burger, 1))
    second = await place_order(client, customer, (menu.salad, 1))
    await move(client, manager, second, "ACCEPTED")

    board = (await client.get(BOARD, headers=manager)).json()
    assert [o["order_number"] for o in board["items"]] == [
        first["order_number"],
        second["order_number"],
    ]
    only = (await client.get(BOARD, headers=manager, params={"status": "ACCEPTED"})).json()
    assert [o["order_number"] for o in only["items"]] == [second["order_number"]]


@pytest.mark.parametrize(
    "body",
    [
        {"status": "ACCEPTED"},
        {"status": "ACCEPTED", "expected_version": 0},
        {"status": "SHIPPED", "expected_version": 1},
        {"status": "ACCEPTED", "expected_version": 1, "reason": "x" * 501},
    ],
)
async def test_status_change_validation(
    client: AsyncClient,
    menu: DemoMenu,
    customer: dict[str, str],
    manager: dict[str, str],
    body: dict[str, Any],
) -> None:
    order = await place_order(client, customer, (menu.burger, 1))
    r = await client.post(f"{BOARD}/{order['id']}/status", headers=manager, json=body)
    assert r.status_code == 422


async def test_lost_race_with_same_status_is_version_conflict(
    client: AsyncClient,
    menu: DemoMenu,
    customer: dict[str, str],
    manager: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The conditional UPDATE matched nothing although the status still looks the same."""
    from app.repositories import orders as orders_repo

    order = await place_order(client, customer, (menu.burger, 1))

    async def lost(*args: Any, **kwargs: Any) -> bool:
        return False

    monkeypatch.setattr(orders_repo, "set_status_if", lost)
    r = await move(client, manager, order, "ACCEPTED")
    assert r.status_code == 409
    assert error_code(r) == "ORDER_VERSION_CONFLICT"
