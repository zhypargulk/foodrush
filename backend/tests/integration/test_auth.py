"""FR-1: registration, login, profile; token rotation and access rules (sections 8, 9.2)."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import APIRouter, Depends
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.domain.roles import UserRole
from app.main import app
from app.models import RefreshToken, Restaurant, RestaurantManager, User
from app.security.deps import require_role
from app.security.passwords import hash_password

PASSWORD = "secret123"


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def register(client: AsyncClient, email: str = "anna@example.com") -> dict:
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Анна", "email": email, "password": PASSWORD},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def make_user(
    session: AsyncSession, email: str, role: UserRole = UserRole.CUSTOMER, **extra: object
) -> User:
    user = User(
        email=email, full_name="Test", password_hash=hash_password(PASSWORD), role=role, **extra
    )
    session.add(user)
    await session.flush()
    return user


def error_code(r: object) -> str:
    return r.json()["error"]["code"]  # type: ignore[attr-defined, no-any-return]


# --- Acceptance criterion 1: register, login, profile ---


async def test_register_login_me(client: AsyncClient) -> None:
    body = await register(client, "Anna@Example.com")
    assert body["user"]["email"] == "anna@example.com"
    assert body["user"]["role"] == "CUSTOMER"
    assert body["user"]["restaurant"] is None
    assert client.cookies.get("refresh_token")

    r = await client.get("/api/v1/me", headers=auth(body["access_token"]))
    assert r.status_code == 200
    assert r.json()["full_name"] == "Анна"

    r = await client.post(
        "/api/v1/auth/login", json={"email": "ANNA@example.com", "password": PASSWORD}
    )
    assert r.status_code == 200
    assert r.json()["user"]["id"] == body["user"]["id"]


async def test_register_sets_secure_cookie_attributes(client: AsyncClient) -> None:
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Анна", "email": "c@example.com", "password": PASSWORD},
    )
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=strict" in cookie
    assert "path=/api/v1/auth" in cookie


async def test_register_duplicate_email_case_insensitive(client: AsyncClient) -> None:
    await register(client, "dup@example.com")
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Другой", "email": "DUP@example.com", "password": PASSWORD},
    )
    assert r.status_code == 409
    assert error_code(r) == "EMAIL_TAKEN"


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"full_name": "Анна", "email": "x@example.com", "password": "onlyletters"}, "password"),
        ({"full_name": "Анна", "email": "x@example.com", "password": "1234567"}, "password"),
        ({"full_name": "А", "email": "x@example.com", "password": PASSWORD}, "full_name"),
        ({"full_name": "Анна", "email": "not-an-email", "password": PASSWORD}, "email"),
        (
            {"full_name": "Анна", "email": "x@example.com", "password": PASSWORD, "role": "ADMIN"},
            "role",
        ),
    ],
)
async def test_register_validation(client: AsyncClient, payload: dict, field: str) -> None:
    r = await client.post("/api/v1/auth/register", json=payload)
    assert r.status_code == 422
    assert error_code(r) == "VALIDATION_ERROR"
    assert field in r.json()["error"]["details"]["fields"]


async def test_login_wrong_password_and_unknown_email_look_the_same(
    client: AsyncClient,
) -> None:
    await register(client, "known@example.com")
    wrong = await client.post(
        "/api/v1/auth/login", json={"email": "known@example.com", "password": "wrong123"}
    )
    unknown = await client.post(
        "/api/v1/auth/login", json={"email": "nobody@example.com", "password": "wrong123"}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert error_code(wrong) == error_code(unknown) == "INVALID_CREDENTIALS"
    assert wrong.json()["error"]["message"] == unknown.json()["error"]["message"]


async def test_login_accepts_seed_style_local_email(
    client: AsyncClient, session: AsyncSession
) -> None:
    await make_user(session, "admin@foodrush.local", UserRole.ADMIN)
    r = await client.post(
        "/api/v1/auth/login", json={"email": "admin@foodrush.local", "password": PASSWORD}
    )
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "ADMIN"


async def test_blocked_user_cannot_login(client: AsyncClient, session: AsyncSession) -> None:
    await make_user(session, "blocked@example.com", is_active=False)
    r = await client.post(
        "/api/v1/auth/login", json={"email": "blocked@example.com", "password": PASSWORD}
    )
    assert r.status_code == 403
    assert error_code(r) == "USER_BLOCKED"


# --- Access token ---


async def test_me_requires_token(client: AsyncClient) -> None:
    r = await client.get("/api/v1/me")
    assert r.status_code == 401
    assert error_code(r) == "UNAUTHENTICATED"

    r = await client.get("/api/v1/me", headers=auth("garbage"))
    assert r.status_code == 401


async def test_expired_token_rejected(client: AsyncClient) -> None:
    body = await register(client)
    settings = get_settings()
    expired = jwt.encode(
        {"sub": body["user"]["id"], "exp": datetime.now(UTC) - timedelta(seconds=1)},
        settings.jwt_secret,
        algorithm="HS256",
    )
    r = await client.get("/api/v1/me", headers=auth(expired))
    assert r.status_code == 401
    assert error_code(r) == "UNAUTHENTICATED"


async def test_token_signed_with_other_secret_rejected(client: AsyncClient) -> None:
    body = await register(client)
    forged = jwt.encode(
        {
            "sub": body["user"]["id"],
            "role": "ADMIN",
            "exp": datetime.now(UTC) + timedelta(minutes=5),
        },
        "attacker-secret-that-is-long-enough",
        algorithm="HS256",
    )
    r = await client.get("/api/v1/me", headers=auth(forged))
    assert r.status_code == 401


async def test_blocking_takes_effect_immediately(
    client: AsyncClient, session: AsyncSession
) -> None:
    body = await register(client)
    await session.execute(update(User).values(is_active=False))
    r = await client.get("/api/v1/me", headers=auth(body["access_token"]))
    assert r.status_code == 403
    assert error_code(r) == "USER_BLOCKED"


async def test_manager_token_and_profile_include_restaurant(
    client: AsyncClient, session: AsyncSession
) -> None:
    admin = await make_user(session, "admin@example.com", UserRole.ADMIN)
    manager = await make_user(session, "manager@example.com", UserRole.MANAGER)
    restaurant = Restaurant(name="Burger Point", cuisine="Американская")
    session.add(restaurant)
    await session.flush()
    session.add(
        RestaurantManager(user_id=manager.id, restaurant_id=restaurant.id, assigned_by=admin.id)
    )
    await session.flush()

    r = await client.post(
        "/api/v1/auth/login", json={"email": "manager@example.com", "password": PASSWORD}
    )
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["restaurant"] == {"id": str(restaurant.id), "name": "Burger Point"}

    claims = jwt.decode(body["access_token"], options={"verify_signature": False})
    assert claims["role"] == "MANAGER"
    assert claims["rid"] == str(restaurant.id)
    assert {"sub", "exp", "iat", "jti"} <= claims.keys()


# --- Refresh rotation and logout ---


async def test_refresh_rotates_token(client: AsyncClient) -> None:
    await register(client)
    old = client.cookies["refresh_token"]

    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 200
    new = client.cookies["refresh_token"]
    assert new != old
    assert (await client.get("/api/v1/me", headers=auth(r.json()["access_token"]))).is_success


async def test_refresh_without_cookie(client: AsyncClient) -> None:
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401
    assert error_code(r) == "INVALID_REFRESH"


async def test_reused_refresh_token_revokes_all_sessions(
    client: AsyncClient, session: AsyncSession
) -> None:
    await register(client)
    stolen = client.cookies["refresh_token"]
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200
    current = client.cookies["refresh_token"]

    # Pretend the rotation happened long ago, past the two-tabs grace window
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.revoked_at.is_not(None))
        .values(revoked_at=datetime.now(UTC) - timedelta(minutes=5))
    )

    client.cookies.clear()
    client.cookies.set("refresh_token", stolen)
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401
    assert error_code(r) == "INVALID_REFRESH"

    client.cookies.clear()
    client.cookies.set("refresh_token", current)
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401, "legitimate session must also be revoked after reuse"


async def test_concurrent_refresh_from_two_tabs_does_not_log_out(client: AsyncClient) -> None:
    await register(client)
    shared = client.cookies["refresh_token"]
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200
    winner = client.cookies["refresh_token"]

    # The second tab sent the same old cookie a moment later: it fails, but nothing is revoked
    client.cookies.clear()
    client.cookies.set("refresh_token", shared)
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401

    client.cookies.clear()
    client.cookies.set("refresh_token", winner)
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 200


async def test_expired_refresh_token(client: AsyncClient, session: AsyncSession) -> None:
    await register(client)
    await session.execute(
        update(RefreshToken).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401
    assert "refresh_token=" in r.headers["set-cookie"]  # cookie is cleared


async def test_refresh_for_blocked_user(client: AsyncClient, session: AsyncSession) -> None:
    await register(client)
    await session.execute(update(User).values(is_active=False))
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 403
    assert error_code(r) == "USER_BLOCKED"


async def test_logout_revokes_refresh_token(client: AsyncClient, session: AsyncSession) -> None:
    await register(client)
    token = client.cookies["refresh_token"]

    r = await client.post("/api/v1/auth/logout")
    assert r.status_code == 204

    revoked = await session.scalars(select(RefreshToken.revoked_at))
    assert all(t is not None for t in revoked)

    client.cookies.clear()
    client.cookies.set("refresh_token", token)
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401


async def test_logout_without_cookie_is_ok(client: AsyncClient) -> None:
    assert (await client.post("/api/v1/auth/logout")).status_code == 204


async def test_refresh_token_stored_only_as_hash(
    client: AsyncClient, session: AsyncSession
) -> None:
    await register(client)
    raw = client.cookies["refresh_token"]
    hashes = list(await session.scalars(select(RefreshToken.token_hash)))
    assert raw not in hashes
    assert all(len(h) == 64 for h in hashes)


# --- PATCH /me ---


async def test_update_profile(client: AsyncClient) -> None:
    body = await register(client)
    headers = auth(body["access_token"])

    r = await client.patch(
        "/api/v1/me",
        headers=headers,
        json={"phone": "+420777123456", "default_address": "Praha 1, Národní 5"},
    )
    assert r.status_code == 200
    assert r.json()["phone"] == "+420777123456"
    assert r.json()["full_name"] == "Анна"  # untouched

    r = await client.patch("/api/v1/me", headers=headers, json={"phone": None})
    assert r.status_code == 200
    assert r.json()["phone"] is None
    assert r.json()["default_address"] == "Praha 1, Národní 5"


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"phone": "777123456"}, "phone"),
        ({"default_address": "abc"}, "default_address"),
        ({"full_name": None}, "body"),
        ({"role": "ADMIN"}, "role"),
        ({"email": "new@example.com"}, "email"),
    ],
)
async def test_update_profile_validation(client: AsyncClient, payload: dict, field: str) -> None:
    body = await register(client)
    r = await client.patch("/api/v1/me", headers=auth(body["access_token"]), json=payload)
    assert r.status_code == 422
    assert field in r.json()["error"]["details"]["fields"]


# --- require_role ---

probe = APIRouter()


@probe.get("/test-only/admin", dependencies=[Depends(require_role(UserRole.ADMIN))])
async def admin_only() -> dict[str, bool]:
    return {"ok": True}


app.include_router(probe)


async def test_require_role(client: AsyncClient, session: AsyncSession) -> None:
    customer = await register(client)
    r = await client.get("/test-only/admin", headers=auth(customer["access_token"]))
    assert r.status_code == 403
    assert error_code(r) == "FORBIDDEN"

    await make_user(session, "root@example.com", UserRole.ADMIN)
    r = await client.post(
        "/api/v1/auth/login", json={"email": "root@example.com", "password": PASSWORD}
    )
    r = await client.get("/test-only/admin", headers=auth(r.json()["access_token"]))
    assert r.status_code == 200


# --- Rare paths ---


async def test_token_of_deleted_user_rejected(client: AsyncClient) -> None:
    from uuid import uuid4

    settings = get_settings()
    token = jwt.encode(
        {"sub": str(uuid4()), "exp": datetime.now(UTC) + timedelta(minutes=5)},
        settings.jwt_secret,
        algorithm="HS256",
    )
    r = await client.get("/api/v1/me", headers=auth(token))
    assert r.status_code == 401
    assert error_code(r) == "UNAUTHENTICATED"


async def test_token_with_malformed_subject_rejected(client: AsyncClient) -> None:
    settings = get_settings()
    token = jwt.encode(
        {"sub": "not-a-uuid", "exp": datetime.now(UTC) + timedelta(minutes=5)},
        settings.jwt_secret,
        algorithm="HS256",
    )
    r = await client.get("/api/v1/me", headers=auth(token))
    assert r.status_code == 401


async def test_concurrent_registration_with_same_email(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Both requests pass the pre-check; the unique index still lets only one through."""
    from app.repositories import users as users_repo

    await register(client, "race@example.com")

    async def not_taken(*args: object) -> bool:
        return False

    monkeypatch.setattr(users_repo, "email_exists", not_taken)
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Анна", "email": "race@example.com", "password": PASSWORD},
    )
    assert r.status_code == 409
    assert error_code(r) == "EMAIL_TAKEN"


async def test_login_upgrades_outdated_password_hash(
    client: AsyncClient, session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """When argon2 parameters change, the hash is re-computed at the next successful login."""
    from app.services import auth_service

    user = await make_user(session, "old@example.com")
    old_hash = user.password_hash
    monkeypatch.setattr(auth_service, "needs_rehash", lambda _hash: True)

    r = await client.post(
        "/api/v1/auth/login", json={"email": "old@example.com", "password": PASSWORD}
    )
    assert r.status_code == 200
    new_hash = await session.scalar(select(User.password_hash).where(User.id == user.id))
    assert new_hash != old_hash
    assert new_hash is not None and new_hash.startswith("$argon2id$")
