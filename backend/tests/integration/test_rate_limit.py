"""Section 15: at most 5 failed logins per minute per IP + email, then 429."""

from httpx import AsyncClient


async def login(client: AsyncClient, email: str, password: str = "wrong-password1") -> int:
    r = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return r.status_code


async def test_sixth_attempt_is_rate_limited(client: AsyncClient) -> None:
    for _ in range(5):
        assert await login(client, "victim@example.com") == 401

    r = await client.post(
        "/api/v1/auth/login", json={"email": "VICTIM@example.com", "password": "x"}
    )
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "RATE_LIMITED"
    assert 0 < int(r.headers["retry-after"]) <= 60

    # Another account from the same address is counted separately
    assert await login(client, "someone.else@example.com") == 401


async def test_successful_logins_are_not_counted(client: AsyncClient) -> None:
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Анна", "email": "anna@example.com", "password": "secret123"},
    )
    assert r.status_code == 201
    for _ in range(8):
        assert await login(client, "anna@example.com", "secret123") == 200


async def test_limit_also_blocks_the_right_password(client: AsyncClient) -> None:
    await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Анна", "email": "anna@example.com", "password": "secret123"},
    )
    for _ in range(5):
        assert await login(client, "anna@example.com") == 401
    assert await login(client, "anna@example.com", "secret123") == 429
