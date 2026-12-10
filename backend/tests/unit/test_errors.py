from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel

from app.api.errors import RequestIdMiddleware, register_error_handlers
from app.domain.errors import Conflict


class Body(BaseModel):
    quantity: int


def make_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(RequestIdMiddleware)
    register_error_handlers(app)

    @app.get("/conflict")
    async def conflict() -> None:
        raise Conflict("INVALID_STATUS_TRANSITION", "Нельзя", {"from": "PLACED"})

    @app.post("/validate")
    async def validate(body: Body) -> Body:
        return body

    @app.get("/boom")
    async def boom() -> None:
        raise RuntimeError("secret stack")

    return app


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=make_app(), raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


async def test_app_error_format(client: AsyncClient) -> None:
    r = await client.get("/conflict", headers={"X-Request-ID": "abc"})
    assert r.status_code == 409
    assert r.headers["X-Request-ID"] == "abc"
    assert r.json() == {
        "error": {
            "code": "INVALID_STATUS_TRANSITION",
            "message": "Нельзя",
            "details": {"from": "PLACED"},
            "request_id": "abc",
        }
    }


async def test_validation_error(client: AsyncClient) -> None:
    r = await client.post("/validate", json={"quantity": "x"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_not_found_generates_request_id(client: AsyncClient) -> None:
    r = await client.get("/nope")
    assert r.status_code == 404
    body = r.json()["error"]
    assert body["code"] == "NOT_FOUND"
    assert body["request_id"] == r.headers["X-Request-ID"]


async def test_unhandled_error_hides_details(client: AsyncClient) -> None:
    r = await client.get("/boom")
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "secret" not in r.text


async def test_middleware_passes_non_http_scopes_through() -> None:
    seen: list[str] = []

    async def inner(scope: dict[str, object], receive: object, send: object) -> None:
        seen.append(str(scope["type"]))

    middleware = RequestIdMiddleware(inner)  # type: ignore[arg-type]
    await middleware({"type": "lifespan"}, None, None)  # type: ignore[arg-type]
    assert seen == ["lifespan"]


async def test_get_session_yields_a_session_without_connecting() -> None:
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.db import get_session

    async for session in get_session():
        assert isinstance(session, AsyncSession)
