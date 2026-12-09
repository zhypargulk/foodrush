from fastapi import FastAPI

from app.api.errors import RequestIdMiddleware, register_error_handlers
from app.api.v1 import api_router, health
from app.config import get_settings
from app.logging_config import configure_logging

configure_logging(get_settings().log_level)

app = FastAPI(
    title="FoodRush API",
    version="0.1.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
app.add_middleware(RequestIdMiddleware)
register_error_handlers(app)

app.include_router(api_router)
# Unprefixed copy for the Docker healthcheck
app.include_router(health.router, include_in_schema=False)
