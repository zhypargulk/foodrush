# FoodRush

Монорепозиторий учебного сервиса доставки еды.

## Запуск

```bash
cp .env.example .env
docker compose up --build
```

Приложение: <http://localhost:8080>  
API-документация: <http://localhost:8080/api/docs>

## Структура

- `backend/` — FastAPI API
- `frontend/` — React/TypeScript SPA
- `docker-compose.yml` — PostgreSQL, API и Nginx

Следующий этап разработки: аутентификация и первая миграция PostgreSQL.
