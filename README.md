# FoodRush

Учебный сервис доставки еды: React SPA + FastAPI + PostgreSQL, запускается одной командой через Docker Compose.

- [Быстрый запуск на Mac](#быстрый-запуск-на-mac)
- [Демо-учётные записи](#демо-учётные-записи)
- [Управление и решение проблем](#управление-и-решение-проблем)
- [Разработка без Docker](#разработка-без-docker-необязательно)
- [Структура](#структура)

## Быстрый запуск на Mac

Нужно только: macOS 13 или новее, около 5 ГБ свободного места и интернет. Python и Node.js для запуска **не нужны** — всё собирается внутри Docker.

Все команды выполняются в приложении **Терминал** (Программы → Утилиты → Терминал).

### 1. Установить Homebrew

[Homebrew](https://brew.sh) — менеджер пакетов для macOS. Проверьте, установлен ли он:

```bash
brew --version
```

Если команда не найдена, установите:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

В конце установщик выведет блок **Next steps** с двумя командами `echo ... >> ~/.zprofile` и `eval ...` — выполните их, затем закройте и снова откройте Терминал.

### 2. Установить Git

```bash
brew install git
git --version
```

### 3. Установить и запустить Docker

**Вариант А — Docker Desktop** (проще, с графическим интерфейсом):

```bash
brew install --cask docker-desktop
open -a Docker
```

При первом запуске примите соглашение и дождитесь, пока значок кита в строке меню перестанет анимироваться. Docker Desktop бесплатен для учебных и личных проектов.

**Вариант Б — Colima** (без графического интерфейса, полностью бесплатно):

```bash
brew install colima docker docker-compose
mkdir -p ~/.docker/cli-plugins
ln -sfn "$(brew --prefix)/opt/docker-compose/bin/docker-compose" ~/.docker/cli-plugins/docker-compose
colima start --cpu 2 --memory 4
```

После перезагрузки Mac Colima нужно запускать снова: `colima start`.

Проверьте, что Docker работает (для обоих вариантов):

```bash
docker run --rm hello-world
docker compose version
```

### 4. Скачать проект

```bash
cd ~/Desktop
git clone https://github.com/zhypargulk/technical-design.git foodrush
cd foodrush
```

### 5. Создать файл настроек

```bash
cp .env.example .env
```

Для локальной демонстрации значения по умолчанию подходят. Если меняете `JWT_SECRET`, он должен быть **не короче 32 символов**, иначе API не запустится.

### 6. Запустить

```bash
docker compose up --build
```

Первая сборка занимает 3–10 минут (скачиваются образы и зависимости), следующие запуски — секунды. Сервисы стартуют по порядку: база данных → API (миграции и демо-данные) → веб-сервер. Готово, когда в логе появится строка `Application startup complete`.

Откройте в браузере:

- Приложение: <http://localhost:8080>
- Документация API (Swagger): <http://localhost:8080/api/docs>

Остановить — `Ctrl+C` в этом окне Терминала.

## Демо-учётные записи

При каждом старте контейнер `api` применяет миграции и заполняет демо-данные (повторный запуск ничего не дублирует).

| Роль | Email | Пароль |
| --- | --- | --- |
| Клиент | `customer@foodrush.local` | `demo12345` |
| Менеджер Burger Point | `manager.burger@foodrush.local` | `demo12345` |
| Менеджер Pizza Roma | `manager.pizza@foodrush.local` | `demo12345` |
| Менеджер Sushi Go | `manager.sushi@foodrush.local` | `demo12345` |
| Администратор | `admin@foodrush.local` | `change-me` |

Пароли задаются в `.env`: `SEED_DEMO_PASSWORD` и `SEED_ADMIN_PASSWORD`. Они применяются только при создании учётных записей, то есть при первом запуске на пустой базе.

Рестораны: Burger Point (бургер 150 Kč, салат 120 Kč), Pizza Roma (пицца 200 Kč), Sushi Go (не принимает заказы).

## Управление и решение проблем

| Задача | Команда |
| --- | --- |
| Запустить в фоне | `docker compose up --build -d` |
| Посмотреть состояние | `docker compose ps` |
| Логи API / веб-сервера | `docker compose logs -f api` / `docker compose logs -f web` |
| Остановить | `docker compose down` |
| Удалить все данные и начать с чистой базы | `docker compose down -v` |
| Обновить код и перезапустить | `git pull && docker compose up --build` |

**`Cannot connect to the Docker daemon`** — Docker не запущен: откройте Docker Desktop (`open -a Docker`) или выполните `colima start`.

**`port is already allocated` / `address already in use` для порта 8080** — порт занят другой программой. Найти её: `lsof -i :8080`. Либо смените порт в `docker-compose.yml` (`"8081:80"`) и откройте <http://localhost:8081>.

**API постоянно перезапускается** — смотрите `docker compose logs api`. Частая причина — слишком короткий `JWT_SECRET` в `.env` (нужно ≥ 32 символов).

**Изменили пароли в `.env`, но вход не работает** — демо-пользователи уже созданы со старыми паролями. Пересоздайте базу: `docker compose down -v && docker compose up --build`.

**Сборка падает с ошибкой сети или нехватки места** — повторите команду; в Docker Desktop проверьте Settings → Resources (нужно ≥ 4 ГБ памяти), освободить место: `docker system prune`.

## Разработка без Docker (необязательно)

Нужно только тем, кто меняет код и хочет автоперезагрузку. База данных при этом всё равно запускается в Docker.

### Установка инструментов

```bash
brew install python@3.12 node@24
echo 'export PATH="$(brew --prefix)/opt/node@24/bin:$PATH"' >> ~/.zprofile
source ~/.zprofile
python3.12 --version   # 3.12.x
node --version         # v24.x
```

### Запуск

В трёх отдельных окнах Терминала, из корня проекта:

```bash
# 1. База данных на localhost:5432
cp docker-compose.override.yml.example docker-compose.override.yml
docker compose up db
```

```bash
# 2. API на http://localhost:8000
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
export DATABASE_URL=postgresql+asyncpg://foodrush:change-me@localhost:5432/foodrush
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

```bash
# 3. Frontend на http://localhost:5173 (Vite проксирует /api на localhost:8000)
cd frontend
npm install
npm run dev
```

Если у вас уже установлен свой PostgreSQL на порту 5432, остановите его (`brew services stop postgresql`) или поменяйте порт в `docker-compose.override.yml` и в `DATABASE_URL`.

### Проверки и тесты

```bash
# backend/ (с активированным .venv)
ruff check . && mypy app && pytest     # интеграционные тесты сами поднимают PostgreSQL в Docker

# frontend/
npm run lint && npm run build && npm test
npm run gen:api                        # обновить типы из OpenAPI (API должен быть запущен)
```

## Структура

- `backend/` — FastAPI API: роутеры, сервисы, модели SQLAlchemy, миграции Alembic, тесты
- `frontend/` — React/TypeScript SPA (Vite, TanStack Query, Tailwind)
- `docker-compose.yml` — PostgreSQL, API и Nginx
- `FoodRush_Technical_Design.md` — технический дизайн

Следующий этап разработки: каталог ресторанов (этап 3).
