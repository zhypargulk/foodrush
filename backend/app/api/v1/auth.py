from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response, status

from app.config import Settings
from app.domain.errors import AppError, InvalidCredentials
from app.schemas.auth import AuthOut, LoginIn, RegisterIn
from app.schemas.user import UserOut
from app.security.deps import SessionDep, SettingsDep
from app.security.rate_limit import login_limiter
from app.services.auth_service import AuthService, Session

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "refresh_token"
REFRESH_COOKIE_PATH = "/api/v1/auth"

RefreshCookie = Annotated[str | None, Cookie(alias=REFRESH_COOKIE)]


def get_service(session: SessionDep, settings: SettingsDep) -> AuthService:
    return AuthService(session, settings)


Service = Annotated[AuthService, Depends(get_service)]


def set_refresh_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=settings.refresh_token_ttl_days * 24 * 3600,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
    )


def clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        REFRESH_COOKIE,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
    )


def auth_response(response: Response, session: Session, settings: Settings) -> AuthOut:
    set_refresh_cookie(response, session.refresh_token, settings)
    return AuthOut(access_token=session.access_token, user=UserOut.from_user(session.user))


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    data: RegisterIn, response: Response, service: Service, settings: SettingsDep
) -> AuthOut:
    return auth_response(response, await service.register(data), settings)


@router.post("/login", responses={429: {"description": "RATE_LIMITED"}})
async def login(
    data: LoginIn, request: Request, response: Response, service: Service, settings: SettingsDep
) -> AuthOut:
    client = request.client.host if request.client else "unknown"
    key = f"{client}|{data.email.strip().lower()}"
    login_limiter.check(key, settings.login_attempts_per_minute)
    try:
        session = await service.login(data)
    except InvalidCredentials:
        login_limiter.record(key)
        raise
    return auth_response(response, session, settings)


@router.post("/refresh")
async def refresh(
    response: Response, service: Service, settings: SettingsDep, refresh_token: RefreshCookie = None
) -> AuthOut:
    try:
        session = await service.refresh(refresh_token)
    except AppError as exc:
        # A dead cookie is useless; drop it so the browser stops sending it
        cleared = Response()
        clear_refresh_cookie(cleared, settings)
        exc.headers["set-cookie"] = cleared.headers["set-cookie"]
        raise
    return auth_response(response, session, settings)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response, service: Service, settings: SettingsDep, refresh_token: RefreshCookie = None
) -> None:
    await service.logout(refresh_token)
    clear_refresh_cookie(response, settings)
