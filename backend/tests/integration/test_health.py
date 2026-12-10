"""Section 9.8: /health is what the Docker healthcheck polls."""

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.api.v1 import health


@pytest.mark.parametrize("path", ["/health", "/api/v1/health"])
async def test_health_ok(
    client: AsyncClient, engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    monkeypatch.setattr(health, "engine", engine)
    r = await client.get(path)
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "db": "ok"}


async def test_health_reports_unreachable_database(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    dead = create_async_engine("postgresql+asyncpg://nobody:x@127.0.0.1:1/none")
    monkeypatch.setattr(health, "engine", dead)
    try:
        r = await client.get("/health")
    finally:
        await dead.dispose()
    assert r.status_code == 503
    assert r.json() == {"status": "degraded", "db": "error"}
