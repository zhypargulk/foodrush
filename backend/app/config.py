from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://foodrush:change-me@localhost:5432/foodrush"
    jwt_secret: str = Field(
        min_length=32, default="change-me-to-a-random-string-of-at-least-32-bytes"
    )
    access_token_ttl_min: int = 15
    refresh_token_ttl_days: int = 7
    cookie_secure: bool = False
    seed_admin_email: str = "admin@foodrush.local"
    seed_admin_password: str = "change-me"
    seed_demo_data: bool = True
    seed_demo_password: str = "demo12345"
    login_attempts_per_minute: int = 5  # per IP + email (section 15)
    log_level: str = "INFO"


@lru_cache
def get_settings() -> Settings:
    return Settings()
