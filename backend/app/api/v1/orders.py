from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status

from app.api.v1.params import StatusFilter
from app.schemas.common import Page
from app.schemas.order import OrderCancel, OrderCreate, OrderOut, OrderScope, OrderSummary
from app.security.deps import CustomerUser, SessionDep
from app.services.order_service import OrderService

# CUSTOMER only (section 9.5)
router = APIRouter(prefix="/orders", tags=["orders"])


def get_service(session: SessionDep, user: CustomerUser) -> OrderService:
    return OrderService(session, user)


Service = Annotated[OrderService, Depends(get_service)]


@router.post("", status_code=status.HTTP_201_CREATED)
async def place_order(
    data: OrderCreate,
    response: Response,
    service: Service,
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> OrderOut:
    order, created = await service.place(data, idempotency_key)
    if not created:
        response.status_code = status.HTTP_200_OK  # a retry of an already placed order
    return order


@router.get("")
async def list_orders(
    service: Service,
    statuses: StatusFilter,
    scope: OrderScope | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> Page[OrderSummary]:
    return await service.history(scope=scope, statuses=statuses, page=page, page_size=page_size)


@router.get(
    "/{order_id}",
    response_model=OrderOut,
    responses={304: {"description": "Не изменился с версии из If-None-Match"}},
)
async def get_order(
    order_id: UUID, request: Request, response: Response, service: Service
) -> OrderOut | Response:
    order = await service.get(order_id)
    # The version changes with every transition, so it is a cheap ETag for polling (13)
    etag = f'"{order.version}"'
    headers = {"ETag": etag, "Cache-Control": "private, no-cache"}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    response.headers.update(headers)
    return order


@router.post("/{order_id}/cancel")
async def cancel_order(
    order_id: UUID, service: Service, data: OrderCancel | None = None
) -> OrderOut:
    return await service.cancel(order_id, data.reason if data else None)
