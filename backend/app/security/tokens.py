import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt

from app.config import Settings
from app.models import User

ALGORITHM = "HS256"


def create_access_token(user: User, settings: Settings) -> str:
    """JWT with sub, role, rid (managers only), exp, iat, jti (section 8.1)."""
    now = datetime.now(UTC)
    claims: dict[str, Any] = {
        "sub": str(user.id),
        "role": user.role.value,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_ttl_min),
        "jti": uuid.uuid4().hex,
    }
    if user.restaurant_id is not None:
        claims["rid"] = str(user.restaurant_id)
    return jwt.encode(claims, settings.jwt_secret, algorithm=ALGORITHM)


def decode_access_token(token: str, settings: Settings) -> dict[str, Any]:
    """Raises jwt.PyJWTError for a bad signature, expired or malformed token."""
    return jwt.decode(
        token, settings.jwt_secret, algorithms=[ALGORITHM], options={"require": ["sub", "exp"]}
    )


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


def hash_refresh_token(token: str) -> str:
    """Only the SHA-256 of a refresh token is stored in the database."""
    return hashlib.sha256(token.encode()).hexdigest()
