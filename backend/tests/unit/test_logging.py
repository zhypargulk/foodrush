import json
import logging
from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.errors import RequestIdMiddleware
from app.logging_config import JsonFormatter


def test_json_formatter_includes_extra_fields() -> None:
    record = logging.LogRecord("app.access", logging.INFO, "", 0, "request", None, None)
    record.request_id = "abc"
    record.status = 200
    line = json.loads(JsonFormatter().format(record))
    assert line["msg"] == "request"
    assert line["level"] == "INFO"
    assert (line["request_id"], line["status"]) == ("abc", 200)
    assert "args" not in line


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    app = FastAPI()
    app.add_middleware(RequestIdMiddleware)

    @app.get("/ping")
    async def ping() -> dict[str, str]:
        return {"ok": "yes"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        yield c


class Collect(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


async def test_access_log_line_per_request(client: AsyncClient) -> None:
    logger = logging.getLogger("app.access")
    collect = Collect()
    logger.addHandler(collect)
    try:
        await client.get("/ping", headers={"X-Request-ID": "req-1"})
    finally:
        logger.removeHandler(collect)
    [record] = collect.records
    fields = record.__dict__
    assert fields["request_id"] == "req-1"
    assert (fields["method"], fields["path"], fields["status"]) == ("GET", "/ping", 200)
    assert fields["duration_ms"] >= 0
