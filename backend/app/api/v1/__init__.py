from fastapi import APIRouter

from app.api.v1 import auth, catalog, health, manager, me

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(catalog.router)
api_router.include_router(manager.router)
