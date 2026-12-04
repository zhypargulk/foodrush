from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import cache
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.domain.errors import EmailTaken, InvalidCredentials, InvalidRefresh, UserBlocked
from app.domain.roles import UserRole
from app.models import RefreshToken, User
from app.repositories import users as users_repo
from app.schemas.auth import LoginIn, RegisterIn
from app.schemas.user import MeUpdate
from app.security.passwords import hash_password, needs_rehash, verify_password
from app.security.tokens import create_access_token, hash_refresh_token, new_refresh_token

# A token revoked by rotation less than this long ago is treated as a race between two tabs
# refreshing at once, not as theft: the request fails, but other sessions are not revoked.
REFRESH_REUSE_GRACE = timedelta(seconds=30)


@cache
def _dummy_hash() -> str:
    return hash_password("dummy-password-1")


@dataclass
class Session:
    user: User
    access_token: str
    refresh_token: str


class AuthService:
    """Use cases of FR-1. Each public method is one transaction and commits on success."""

    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self.session = session
        self.settings = settings

    async def register(self, data: RegisterIn) -> Session:
        if await users_repo.email_exists(self.session, data.email):
            raise EmailTaken()
        user = User(
            email=data.email,
            full_name=data.full_name,
            password_hash=hash_password(data.password),
            role=UserRole.CUSTOMER,  # self-registration never creates other roles (A4)
        )
        self.session.add(user)
        try:
            await self.session.flush()
        except IntegrityError as exc:  # concurrent registration with the same email
            raise EmailTaken() from exc
        return await self._start_session(user)

    async def login(self, data: LoginIn) -> Session:
        user = await users_repo.get_by_email(self.session, data.email.strip())
        if user is None:
            verify_password(_dummy_hash(), data.password)  # same timing as a wrong password
            raise InvalidCredentials()
        if not verify_password(user.password_hash, data.password):
            raise InvalidCredentials()
        if not user.is_active:
            raise UserBlocked()
        if needs_rehash(user.password_hash):
            user.password_hash = hash_password(data.password)
        return await self._start_session(user)

    async def refresh(self, raw_token: str | None) -> Session:
        """Rotation: the old token is revoked and a new one issued (8.1)."""
        if not raw_token:
            raise InvalidRefresh()
        token = await self.session.scalar(
            select(RefreshToken)
            .where(RefreshToken.token_hash == hash_refresh_token(raw_token))
            .with_for_update()
        )
        now = datetime.now(UTC)
        if token is None or token.expires_at <= now:
            raise InvalidRefresh()
        if token.revoked_at is not None:
            if now - token.revoked_at > REFRESH_REUSE_GRACE:
                # Reuse of an old token: assume it was stolen and end every session of the user
                await self._revoke_all(token.user_id, now)
                await self.session.commit()
            raise InvalidRefresh()

        user = await users_repo.get_by_id(self.session, token.user_id)
        if user is None or not user.is_active:
            await self._revoke_all(token.user_id, now)
            await self.session.commit()
            raise UserBlocked()

        token.revoked_at = now
        return await self._start_session(user)

    async def logout(self, raw_token: str | None) -> None:
        if not raw_token:
            return
        await self.session.execute(
            update(RefreshToken)
            .where(
                RefreshToken.token_hash == hash_refresh_token(raw_token),
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
        await self.session.commit()

    async def update_profile(self, user: User, data: MeUpdate) -> User:
        for field in data.model_fields_set:
            setattr(user, field, getattr(data, field))
        await self.session.commit()
        return await self._reload(user)

    async def _start_session(self, user: User) -> Session:
        raw = new_refresh_token()
        self.session.add(
            RefreshToken(
                user_id=user.id,
                token_hash=hash_refresh_token(raw),
                expires_at=datetime.now(UTC) + timedelta(days=self.settings.refresh_token_ttl_days),
            )
        )
        await self.session.commit()
        user = await self._reload(user)
        return Session(user, create_access_token(user, self.settings), raw)

    async def _reload(self, user: User) -> User:
        reloaded = await users_repo.get_by_id(self.session, user.id)
        assert reloaded is not None
        return reloaded

    async def _revoke_all(self, user_id: UUID, now: datetime) -> None:
        await self.session.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
