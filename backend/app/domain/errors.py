from typing import Any


class AppError(Exception):
    """Business error rendered as {"error": {code, message, details, request_id}} (section 9.1)."""

    status_code = 400
    code = "BAD_REQUEST"
    message = "Некорректный запрос"

    def __init__(
        self,
        code: str | None = None,
        message: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        self.code = code or self.code
        self.message = message or self.message
        self.details = details or {}
        super().__init__(self.message)


class NotFound(AppError):
    status_code = 404
    code = "NOT_FOUND"
    message = "Не найдено"


class Forbidden(AppError):
    status_code = 403
    code = "FORBIDDEN"
    message = "Недостаточно прав"


class Unauthorized(AppError):
    status_code = 401
    code = "UNAUTHORIZED"
    message = "Требуется вход"


class Conflict(AppError):
    status_code = 409
    code = "CONFLICT"
    message = "Конфликт состояния"
