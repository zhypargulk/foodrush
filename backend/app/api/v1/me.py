from fastapi import APIRouter

from app.schemas.user import MeUpdate, UserOut
from app.security.deps import CurrentUser, SessionDep, SettingsDep
from app.services.auth_service import AuthService

router = APIRouter(prefix="/me", tags=["profile"])


@router.get("")
async def get_me(user: CurrentUser) -> UserOut:
    return UserOut.from_user(user)


@router.patch("")
async def update_me(
    data: MeUpdate, user: CurrentUser, session: SessionDep, settings: SettingsDep
) -> UserOut:
    updated = await AuthService(session, settings).update_profile(user, data)
    return UserOut.from_user(updated)
