import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints

# Validation rules from section 11.2


class InputModel(BaseModel):
    """Unknown fields are rejected so `role` or `status` can't be smuggled in."""

    model_config = ConfigDict(extra="forbid")


def _check_password(value: str) -> str:
    if not re.search(r"[^\W\d_]", value) or not re.search(r"\d", value):
        raise ValueError("Пароль должен содержать хотя бы одну букву и одну цифру")
    return value


FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
Password = Annotated[
    str, StringConstraints(min_length=8, max_length=128), AfterValidator(_check_password)
]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\+[1-9]\d{7,14}$")]
Address = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)]


class Page[T](BaseModel):
    """Paginated list (section 9.1)."""

    items: list[T]
    page: int
    page_size: int
    total: int
