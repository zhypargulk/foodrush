"""Acceptance criterion 12: a manager can't touch another restaurant (sections 8.3, 8.4)."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.roles import UserRole
from app.models import Dish, RestaurantManager
from tests.integration.factories import (
    auth_for,
    error_code,
    make_demo_menu,
    make_dish,
    make_manager,
    make_restaurant,
    make_user,
    place_order,
)

MANAGER_ENDPOINTS = [
    ("GET", "/api/v1/manager/restaurant"),
    ("PATCH", "/api/v1/manager/restaurant"),
    ("GET", "/api/v1/manager/dishes"),
    ("POST", "/api/v1/manager/dishes"),
    ("GET", "/api/v1/manager/orders"),
]


async def test_manager_foreign_order_404(client: AsyncClient, session: AsyncSession) -> None:
    menu = await make_demo_menu(session)
    customer = await auth_for(session, await make_user(session, "c@example.com"))
    order = await place_order(client, customer, (menu.pizza, 1))  # Pizza Roma's order
    burger_manager = await auth_for(
        session, await make_manager(session, menu.burger_point, "m@example.com")
    )

    r = await client.get(f"/api/v1/manager/orders/{order['id']}", headers=burger_manager)
    assert r.status_code == 404
    assert error_code(r) == "ORDER_NOT_FOUND"
    r = await client.post(
        f"/api/v1/manager/orders/{order['id']}/status",
        headers=burger_manager,
        json={"status": "ACCEPTED", "expected_version": 1},
    )
    assert r.status_code == 404
    assert (await client.get("/api/v1/manager/orders", headers=burger_manager)).json()["total"] == 0
    seen = (await client.get(f"/api/v1/orders/{order['id']}", headers=customer)).json()
    assert seen["status"] == "PLACED"


async def test_manager_foreign_dish_404(client: AsyncClient, session: AsyncSession) -> None:
    mine = await make_restaurant(session, "Mine")
    foreign = await make_restaurant(session, "Foreign")
    dish = await make_dish(session, foreign, "Пицца", 20000)
    headers = await auth_for(session, await make_manager(session, mine, "m@example.com"))

    r = await client.patch(
        f"/api/v1/manager/dishes/{dish.id}", headers=headers, json={"price_minor": 1}
    )
    assert r.status_code == 404
    assert error_code(r) == "DISH_NOT_FOUND"

    r = await client.delete(f"/api/v1/manager/dishes/{dish.id}", headers=headers)
    assert r.status_code == 404

    row = (await session.execute(select(Dish.price_minor, Dish.deleted_at))).one()
    assert row == (20000, None)
    assert (await client.get("/api/v1/manager/dishes", headers=headers)).json() == []


@pytest.mark.parametrize(("method", "path"), MANAGER_ENDPOINTS)
async def test_manager_endpoints_need_login(client: AsyncClient, method: str, path: str) -> None:
    r = await client.request(method, path, json={})
    assert r.status_code == 401


@pytest.mark.parametrize("role", [UserRole.CUSTOMER, UserRole.ADMIN])
@pytest.mark.parametrize(("method", "path"), MANAGER_ENDPOINTS)
async def test_manager_endpoints_forbidden_for_other_roles(
    client: AsyncClient, session: AsyncSession, role: UserRole, method: str, path: str
) -> None:
    headers = await auth_for(session, await make_user(session, "u@example.com", role))
    r = await client.request(method, path, headers=headers, json={})
    assert r.status_code == 403
    assert error_code(r) == "FORBIDDEN"


async def test_unassigned_manager_loses_access(client: AsyncClient, session: AsyncSession) -> None:
    restaurant = await make_restaurant(session, "Mine")
    manager = await make_manager(session, restaurant, "m@example.com")
    headers = await auth_for(session, manager)
    assert (await client.get("/api/v1/manager/dishes", headers=headers)).status_code == 200

    link = await session.get(RestaurantManager, manager.id)
    await session.delete(link)
    await session.flush()

    # The same, still valid token stops working at once (8.1)
    r = await client.get("/api/v1/manager/dishes", headers=headers)
    assert r.status_code == 403
