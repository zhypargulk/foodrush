"""FR-8: administration of restaurants, managers and users (sections 9.7, 10.5)."""

from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.roles import UserRole
from app.models import RefreshToken, RestaurantManager, User
from tests.integration.factories import (
    DemoMenu,
    auth_for,
    error_code,
    make_demo_menu,
    make_manager,
    make_restaurant,
    make_user,
    place_order,
)

ADMIN = "/api/v1/admin"


@pytest.fixture
async def admin_user(session: AsyncSession) -> User:
    return await make_user(session, "root@example.com", UserRole.ADMIN)


@pytest.fixture
async def admin(session: AsyncSession, admin_user: User) -> dict[str, str]:
    return await auth_for(session, admin_user)


async def create_restaurant(client: AsyncClient, admin: dict[str, str], **body: Any) -> Any:
    r = await client.post(
        f"{ADMIN}/restaurants",
        headers=admin,
        json={"name": "Taco Loco", "cuisine": "Мексиканская", **body},
    )
    assert r.status_code == 201, r.text
    return r.json()


# --- Acceptance criterion 13: create and deactivate; existing orders remain ---


async def test_create_deactivate_restaurant_orders_remain(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    created = await create_restaurant(client, admin, description="Тако и буррито")
    assert (created["is_active"], created["accepting_orders"], created["managers"]) == (
        True,
        False,
        [],
    )
    # Visible in the catalog, marked as not accepting orders until the manager is ready
    r = await client.get("/api/v1/restaurants", params={"q": "taco"})
    assert [(c["name"], c["accepting_orders"]) for c in r.json()["items"]] == [("Taco Loco", False)]

    menu = await make_demo_menu(session)
    customer = await auth_for(session, await make_user(session, "anna@example.com"))
    order = await place_order(client, customer, (menu.burger, 2), (menu.salad, 1))
    manager = await auth_for(
        session, await make_manager(session, menu.burger_point, "m@example.com")
    )

    r = await client.patch(
        f"{ADMIN}/restaurants/{menu.burger_point.id}", headers=admin, json={"is_active": False}
    )
    assert r.status_code == 200
    assert (r.json()["is_active"], r.json()["accepting_orders"]) == (False, False)

    # Gone from the catalog and menu...
    catalog = (await client.get("/api/v1/restaurants")).json()["items"]
    assert "Burger Point" not in [c["name"] for c in catalog]
    assert (await client.get(f"/api/v1/restaurants/{menu.burger_point.id}")).status_code == 404

    # ...but the order stays in the customer's history and the manager can finish it (A7)
    history = (await client.get("/api/v1/orders", headers=customer)).json()["items"]
    assert [o["order_number"] for o in history] == [order["order_number"]]
    r = await client.post(
        f"/api/v1/manager/orders/{order['id']}/status",
        headers=manager,
        json={"status": "ACCEPTED", "expected_version": 1},
    )
    assert r.status_code == 200

    # New orders are refused, and the manager can't switch orders back on
    r = await client.patch(
        "/api/v1/manager/restaurant", headers=manager, json={"accepting_orders": True}
    )
    assert error_code(r) == "RESTAURANT_INACTIVE"

    all_orders = (await client.get(f"{ADMIN}/orders", headers=admin)).json()
    assert [(o["order_number"], o["customer_name"]) for o in all_orders["items"]] == [
        (order["order_number"], "Test")
    ]
    assert all_orders["items"][0]["allowed_actions"] == []


async def test_reactivate_and_edit_restaurant(client: AsyncClient, admin: dict[str, str]) -> None:
    created = await create_restaurant(client, admin)
    rid = created["id"]
    await client.patch(f"{ADMIN}/restaurants/{rid}", headers=admin, json={"is_active": False})
    r = await client.patch(
        f"{ADMIN}/restaurants/{rid}",
        headers=admin,
        json={"is_active": True, "name": "Taco Loco 2", "cuisine": "Tex-Mex"},
    )
    body = r.json()
    assert (body["is_active"], body["accepting_orders"], body["name"]) == (
        True,
        False,
        "Taco Loco 2",
    )


@pytest.mark.parametrize(
    "body",
    [
        {"name": "T", "cuisine": "Мексиканская"},
        {"cuisine": "Мексиканская"},
        {"name": "Taco", "cuisine": "Мексиканская", "is_active": False},
    ],
)
async def test_create_restaurant_validation(
    client: AsyncClient, admin: dict[str, str], body: dict[str, Any]
) -> None:
    r = await client.post(f"{ADMIN}/restaurants", headers=admin, json=body)
    assert r.status_code == 422


async def test_list_restaurants_includes_inactive(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    active = await make_restaurant(session, "Alpha")
    await make_restaurant(session, "Bravo", active=False)
    await make_manager(session, active, "m@example.com")

    r = await client.get(f"{ADMIN}/restaurants", headers=admin)
    body = r.json()
    assert [(x["name"], x["is_active"]) for x in body["items"]] == [
        ("Alpha", True),
        ("Bravo", False),
    ]
    assert [m["email"] for m in body["items"][0]["managers"]] == ["m@example.com"]

    r = await client.get(f"{ADMIN}/restaurants", headers=admin, params={"is_active": "false"})
    assert [x["name"] for x in r.json()["items"]] == ["Bravo"]
    r = await client.get(f"{ADMIN}/restaurants", headers=admin, params={"q": "alp"})
    assert [x["name"] for x in r.json()["items"]] == ["Alpha"]


async def test_unknown_restaurant_404(client: AsyncClient, admin: dict[str, str]) -> None:
    r = await client.patch(f"{ADMIN}/restaurants/{uuid4()}", headers=admin, json={"name": "Xyz"})
    assert r.status_code == 404
    assert error_code(r) == "RESTAURANT_NOT_FOUND"


# --- Managers ---


async def test_assign_and_unassign_manager(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str], admin_user: User
) -> None:
    restaurant = await make_restaurant(session, "Alpha")
    user = await make_user(session, "future.manager@example.com")
    path = f"{ADMIN}/restaurants/{restaurant.id}/managers/{user.id}"

    assert (await client.put(path, headers=admin)).status_code == 204
    assert (await client.put(path, headers=admin)).status_code == 204  # idempotent

    link = await session.get(RestaurantManager, user.id, populate_existing=True)
    assert link is not None and link.assigned_by == admin_user.id
    headers = await auth_for(session, user)
    me = (await client.get("/api/v1/me", headers=headers)).json()
    assert (me["role"], me["restaurant"]["name"]) == ("MANAGER", "Alpha")
    assert (await client.get("/api/v1/manager/dishes", headers=headers)).status_code == 200

    assert (await client.delete(path, headers=admin)).status_code == 204
    # The same token loses manager access at once and the user is a customer again
    assert (await client.get("/api/v1/manager/dishes", headers=headers)).status_code == 403
    me = (await client.get("/api/v1/me", headers=headers)).json()
    assert (me["role"], me["restaurant"]) == ("CUSTOMER", None)

    r = await client.delete(path, headers=admin)
    assert r.status_code == 404
    assert error_code(r) == "USER_NOT_FOUND"


async def test_manager_has_one_restaurant(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    alpha = await make_restaurant(session, "Alpha")
    bravo = await make_restaurant(session, "Bravo")
    manager = await make_manager(session, alpha, "m@example.com")

    r = await client.put(f"{ADMIN}/restaurants/{bravo.id}/managers/{manager.id}", headers=admin)
    assert r.status_code == 409
    assert error_code(r) == "MANAGER_ALREADY_ASSIGNED"


async def test_admin_cannot_become_manager(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str], admin_user: User
) -> None:
    alpha = await make_restaurant(session, "Alpha")
    r = await client.put(f"{ADMIN}/restaurants/{alpha.id}/managers/{admin_user.id}", headers=admin)
    assert r.status_code == 409
    assert error_code(r) == "USER_IS_ADMIN"


async def test_assign_unknown_user_or_restaurant_404(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    alpha = await make_restaurant(session, "Alpha")
    user = await make_user(session, "u@example.com")
    r = await client.put(f"{ADMIN}/restaurants/{alpha.id}/managers/{uuid4()}", headers=admin)
    assert error_code(r) == "USER_NOT_FOUND"
    r = await client.put(f"{ADMIN}/restaurants/{uuid4()}/managers/{user.id}", headers=admin)
    assert error_code(r) == "RESTAURANT_NOT_FOUND"


# --- Users ---


async def test_create_manager_account(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    r = await client.post(
        f"{ADMIN}/users",
        headers=admin,
        json={
            "full_name": "Мария",
            "email": "Maria@Example.com",
            "password": "secret123",
            "role": "MANAGER",
        },
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["email"], body["role"], body["restaurant"]) == (
        "maria@example.com",
        "MANAGER",
        None,
    )
    # The new account can log in with the password the admin set
    r = await client.post(
        "/api/v1/auth/login", json={"email": "maria@example.com", "password": "secret123"}
    )
    assert r.status_code == 200

    r = await client.post(
        f"{ADMIN}/users",
        headers=admin,
        json={"full_name": "Мария", "email": "maria@example.com", "password": "secret123"},
    )
    assert error_code(r) == "EMAIL_TAKEN"


async def test_cannot_create_admin(client: AsyncClient, admin: dict[str, str]) -> None:
    r = await client.post(
        f"{ADMIN}/users",
        headers=admin,
        json={
            "full_name": "X Y",
            "email": "x@example.com",
            "password": "secret123",
            "role": "ADMIN",
        },
    )
    assert r.status_code == 422


async def test_block_user_ends_sessions(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Анна", "email": "anna@example.com", "password": "secret123"},
    )
    user_id = r.json()["user"]["id"]
    token = {"Authorization": f"Bearer {r.json()['access_token']}"}

    r = await client.patch(f"{ADMIN}/users/{user_id}", headers=admin, json={"is_active": False})
    assert r.status_code == 200
    assert r.json()["is_active"] is False

    r = await client.get("/api/v1/me", headers=token)
    assert error_code(r) == "USER_BLOCKED"
    revoked = await session.scalars(select(RefreshToken.revoked_at))
    assert all(t is not None for t in revoked)
    r = await client.post(
        "/api/v1/auth/login", json={"email": "anna@example.com", "password": "secret123"}
    )
    assert error_code(r) == "USER_BLOCKED"

    r = await client.patch(f"{ADMIN}/users/{user_id}", headers=admin, json={"is_active": True})
    assert r.json()["is_active"] is True
    assert (await client.get("/api/v1/me", headers=token)).status_code == 200


async def test_cannot_block_self(
    client: AsyncClient, admin: dict[str, str], admin_user: User
) -> None:
    r = await client.patch(
        f"{ADMIN}/users/{admin_user.id}", headers=admin, json={"is_active": False}
    )
    assert r.status_code == 409
    assert error_code(r) == "CANNOT_BLOCK_SELF"


async def test_list_users(
    client: AsyncClient, session: AsyncSession, admin: dict[str, str]
) -> None:
    restaurant = await make_restaurant(session, "Alpha")
    await make_manager(session, restaurant, "m@example.com")
    await make_user(session, "anna@example.com")

    r = await client.get(f"{ADMIN}/users", headers=admin, params={"role": "MANAGER"})
    managers = r.json()["items"]
    assert [(u["email"], u["restaurant"]["name"]) for u in managers] == [("m@example.com", "Alpha")]

    r = await client.get(f"{ADMIN}/users", headers=admin, params={"q": "ANNA"})
    assert [u["email"] for u in r.json()["items"]] == ["anna@example.com"]


# --- Access ---


@pytest.mark.parametrize("role", [UserRole.CUSTOMER, UserRole.MANAGER])
async def test_admin_only(client: AsyncClient, session: AsyncSession, role: UserRole) -> None:
    headers = await auth_for(session, await make_user(session, "u@example.com", role))
    for method, path in [
        ("GET", f"{ADMIN}/restaurants"),
        ("POST", f"{ADMIN}/restaurants"),
        ("GET", f"{ADMIN}/users"),
        ("GET", f"{ADMIN}/orders"),
    ]:
        r = await client.request(method, path, headers=headers, json={})
        assert r.status_code == 403, path


async def test_admin_cannot_use_cart_or_board(
    client: AsyncClient, admin: dict[str, str], session: AsyncSession
) -> None:
    menu: DemoMenu = await make_demo_menu(session)
    r = await client.post(
        "/api/v1/cart/items", headers=admin, json={"dish_id": str(menu.burger.id)}
    )
    assert r.status_code == 403
    assert (await client.get("/api/v1/manager/orders", headers=admin)).status_code == 403


async def test_block_unknown_user_404(client: AsyncClient, admin: dict[str, str]) -> None:
    r = await client.patch(f"{ADMIN}/users/{uuid4()}", headers=admin, json={"is_active": False})
    assert r.status_code == 404
    assert error_code(r) == "USER_NOT_FOUND"


async def test_concurrent_user_creation_with_same_email(
    client: AsyncClient,
    session: AsyncSession,
    admin: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.repositories import users as users_repo

    await make_user(session, "taken@example.com")

    async def not_taken(*args: object) -> bool:
        return False

    monkeypatch.setattr(users_repo, "email_exists", not_taken)
    r = await client.post(
        f"{ADMIN}/users",
        headers=admin,
        json={"full_name": "Мария", "email": "taken@example.com", "password": "secret123"},
    )
    assert r.status_code == 409
    assert error_code(r) == "EMAIL_TAKEN"


async def test_concurrent_assignment_to_two_restaurants(
    client: AsyncClient,
    session: AsyncSession,
    admin: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The pre-check missed a parallel assignment; the PK on restaurant_managers catches it."""
    from app.repositories import admin as admin_repo
    from app.repositories import users as users_repo

    alpha = await make_restaurant(session, "Alpha")
    bravo = await make_restaurant(session, "Bravo")
    manager = await make_manager(session, alpha, "m@example.com")

    async def stale_view(_session: AsyncSession, user_id: object) -> User:
        user = await users_repo.get_by_id(_session, manager.id)
        assert user is not None
        _session.expunge(user)  # a detached copy that no longer knows about its restaurant
        user.manager_link = None
        return user

    monkeypatch.setattr(admin_repo, "get_user_for_update", stale_view)
    r = await client.put(f"{ADMIN}/restaurants/{bravo.id}/managers/{manager.id}", headers=admin)
    assert r.status_code == 409
    assert error_code(r) == "MANAGER_ALREADY_ASSIGNED"


async def test_restaurant_cover_by_admin(client: AsyncClient, admin: dict[str, str]) -> None:
    created = await create_restaurant(client, admin, image_url="/images/cover-taco.jpg")
    assert created["image_url"] == "/images/cover-taco.jpg"
    r = await client.patch(
        f"{ADMIN}/restaurants/{created['id']}", headers=admin, json={"image_url": None}
    )
    assert r.json()["image_url"] is None
    r = await client.patch(
        f"{ADMIN}/restaurants/{created['id']}", headers=admin, json={"name": None}
    )
    assert r.status_code == 422
