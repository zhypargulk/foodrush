from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import FullName, InputModel, Password
from app.schemas.user import UserOut


class RegisterIn(InputModel):
    full_name: FullName
    email: EmailStr = Field(max_length=254)
    password: Password

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str) -> str:
        return value.lower()


class LoginIn(InputModel):
    # No format rules on login: wrong input is just INVALID_CREDENTIALS (8.2)
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class AuthOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut
