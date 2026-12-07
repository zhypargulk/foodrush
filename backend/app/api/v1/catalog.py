from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.schemas.catalog import RestaurantCard, RestaurantDetail
from app.schemas.common import Page
from app.security.deps import SessionDep
from app.services.catalog_service import CatalogService

router = APIRouter(tags=["catalog"])


def get_service(session: SessionDep) -> CatalogService:
    return CatalogService(session)


Service = Annotated[CatalogService, Depends(get_service)]


@router.get("/restaurants")
async def list_restaurants(
    service: Service,
    q: Annotated[str | None, Query(max_length=120, description="Подстрока имени или кухни")] = None,
    cuisine: Annotated[str | None, Query(max_length=60)] = None,
    accepting: bool | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> Page[RestaurantCard]:
    return await service.search(
        q=q.strip() if q else None,
        cuisine=cuisine.strip() if cuisine else None,
        accepting=accepting,
        page=page,
        page_size=page_size,
    )


@router.get("/restaurants/{restaurant_id}")
async def get_restaurant(restaurant_id: UUID, service: Service) -> RestaurantDetail:
    return await service.get_restaurant(restaurant_id)


@router.get("/cuisines")
async def list_cuisines(service: Service) -> list[str]:
    return await service.cuisines()
