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

## Разработка

```bash
cp docker-compose.override.yml.example docker-compose.override.yml  # открывает порт 5432
docker compose up db

cd backend
python3.12 -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload

cd frontend
npm install
npm run dev          # Vite проксирует /api на localhost:8000
npm run gen:api      # типы из OpenAPI в src/api/schema.d.ts
```

Проверки: `ruff check . && mypy app && pytest` в `backend/`, `npm run lint && npm run build && npm test` в `frontend/`.

Следующий этап разработки: модели БД, первая миграция и seed (этап 1).
