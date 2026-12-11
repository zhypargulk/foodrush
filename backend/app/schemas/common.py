import re
from typing import Annotated, ClassVar, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

# Validation rules from section 11.2


class InputModel(BaseModel):
    """Unknown fields are rejected so `role` or `status` can't be smuggled in."""

    model_config = ConfigDict(extra="forbid")


class PatchModel(InputModel):
    """PATCH body: omitted fields stay unchanged; only `nullable` fields may be set to null."""

    nullable: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def no_nulls(self) -> Self:
        for field in self.model_fields_set - self.nullable:
            if getattr(self, field) is None:
                raise ValueError(f"Поле {field} не может быть пустым")
        return self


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
RestaurantName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)
]
Cuisine = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
DishName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
PriceMinor = Annotated[int, Field(strict=True, ge=1, le=10_000_000)]  # up to 100 000 CZK
# A photo: one of the bundled /images/... files or any https:// address (CSP allows https images)
ImageUrl = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, max_length=500, pattern=r"^(https://|/images/)[^\s\"'<>()]+$"
    ),
]
Quantity = Annotated[int, Field(strict=True, ge=1, le=50)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class Page[T](BaseModel):
    """Paginated list (section 9.1)."""

    items: list[T]
    page: int
    page_size: int
    total: int
