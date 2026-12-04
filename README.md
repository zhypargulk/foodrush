# FoodRush

Монорепозиторий учебного сервиса доставки еды.

## Запуск

```bash
cp .env.example .env
docker compose up --build
```

Приложение: <http://localhost:8080>  
API-документация: <http://localhost:8080/api/docs>

## Демо-учётные записи

При старте контейнер `api` применяет миграции и запускает `python -m app.seed` (повторный запуск ничего не дублирует).

| Роль | Email | Пароль |
| --- | --- | --- |
| Администратор | `admin@foodrush.local` | `SEED_ADMIN_PASSWORD` из `.env` |
| Менеджер Burger Point | `manager.burger@foodrush.local` | `SEED_DEMO_PASSWORD` (по умолчанию `demo12345`) |
| Менеджер Pizza Roma | `manager.pizza@foodrush.local` | `SEED_DEMO_PASSWORD` |
| Менеджер Sushi Go | `manager.sushi@foodrush.local` | `SEED_DEMO_PASSWORD` |
| Клиент | `customer@foodrush.local` | `SEED_DEMO_PASSWORD` |

Рестораны: Burger Point (бургер 150 Kč, салат 120 Kč), Pizza Roma (пицца 200 Kč), Sushi Go (не принимает заказы).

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

Проверки: `ruff check . && mypy app && pytest` в `backend/` (интеграционным тестам нужен Docker или `TEST_DATABASE_URL` с пустой БД), `npm run lint && npm run build && npm test` в `frontend/`.

Следующий этап разработки: каталог ресторанов (этап 3).
