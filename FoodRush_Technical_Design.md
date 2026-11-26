# FoodRush — Технический дизайн

**Версия:** 1.0 · 26.11.2026 · **Автор:** Кубанова Жыпаргул (ИВТм-1-26) · **Основа:** FoodRush PRD v1.0

## Содержание

- [1. Введение](#1-введение)
- [2. Глоссарий](#2-глоссарий)
- [3. Допущения и принятые решения](#3-допущения-и-принятые-решения)
- [4. Архитектура системы](#4-архитектура-системы)
- [5. Технологический стек](#5-технологический-стек)
- [6. Модель данных](#6-модель-данных)
- [7. Жизненный цикл заказа](#7-жизненный-цикл-заказа)
- [8. Аутентификация и авторизация](#8-аутентификация-и-авторизация)
- [9. REST API](#9-rest-api)
- [10. Ключевые сценарии по шагам](#10-ключевые-сценарии-по-шагам)
- [11. Бизнес-правила и валидация](#11-бизнес-правила-и-валидация)
- [12. Конкурентность и целостность данных](#12-конкурентность-и-целостность-данных)
- [13. Обновление статусов на экране](#13-обновление-статусов-на-экране)
- [14. Frontend](#14-frontend)
- [15. Безопасность](#15-безопасность)
- [16. Нефункциональные требования](#16-нефункциональные-требования)
- [17. Тестирование](#17-тестирование)
- [18. Структура проекта, запуск и развёртывание](#18-структура-проекта-запуск-и-развёртывание)
- [19. План разработки](#19-план-разработки)
- [20. Трассировка требований и расширения](#20-трассировка-требований-и-расширения)

## 1. Введение

FoodRush строится как веб-приложение из трёх частей: SPA на React, REST API на FastAPI и база PostgreSQL; всё запускается одной командой через Docker Compose. Документ описывает, как устроена система и в каком порядке её разрабатывать, так что по нему можно писать код без дополнительных вопросов.

**Источник требований:** FoodRush Product Requirements Specification, версия 1.0 (FR-1…FR-8, бизнес-правила, сценарии A–F, критерии приёмки).

**Что входит в систему (scope):**

- Один город, три роли: клиент, менеджер ресторана, администратор платформы.
- Каталог ресторанов с поиском, меню, корзина, оформление заказа на доставку по адресу клиента.
- Обработка заказа рестораном по строгому жизненному циклу и отслеживание статуса клиентом.
- Управление рестораном и меню; администрирование ресторанов и пользователей.

**Что не входит:** реальные платежи (оплата имитируется), приложение курьера и трекинг доставки, промокоды, бонусы, рейтинги, разделённая оплата, внешние интеграции.

**Читатели документа:** разработчики backend и frontend, тестировщик, преподаватель как проверяющий.

## 2. Глоссарий

| Термин | Значение в системе |
| --- | --- |
| Клиент (CUSTOMER) | Зарегистрированный пользователь, который заказывает еду |
| Менеджер (MANAGER) | Сотрудник ресторана, привязанный ровно к одному ресторану; ведёт меню и обрабатывает заказы |
| Администратор (ADMIN) | Управляет ресторанами и доступом пользователей на всей платформе |
| Ресторан активен (`is_active`) | Флаг администратора: ресторан существует на платформе и виден в каталоге |
| Принимает заказы (`accepting_orders`) | Флаг менеджера: ресторан сейчас готов принимать новые заказы |
| Можно заказать (`can_order`) | Вычисляемое поле: `is_active AND accepting_orders` |
| Блюдо доступно (`is_available`) | Блюдо можно добавить в корзину и заказать |
| Активное меню | Блюда ресторана без отметки удаления (`deleted_at IS NULL`) |
| Корзина | Черновик заказа клиента, хранится на сервере, одна на клиента, только из одного ресторана |
| Снимок (snapshot) | Копия названия и цены блюда, адреса и телефона, сохранённая в заказе на момент оформления |
| Номер заказа | Человекочитаемый уникальный номер вида `FR-000123` |
| Терминальный статус | COMPLETED, CANCELLED, REJECTED — после них переходов нет |
| Минорные единицы | Цена в целых сотых долях валюты (галержи): 150 CZK = 15000 |

## 3. Допущения и принятые решения

PRD оставляет несколько вопросов открытыми; ниже — как они решены. Этот список же идёт в обязательный документ «Допущения» из раздела 7 PRD.

| # | Вопрос | Решение | Почему |
| --- | --- | --- | --- |
| A1 | Нужен ли вход для просмотра каталога? | Нет: каталог и меню публичны. Корзина и заказ — только после входа | FR-4 требует входа для заказа; серверная корзина проще гостевой с слиянием |
| A2 | Где хранится корзина? | В БД, одна на клиента. Цены в корзине не хранятся, берутся из меню в момент чтения | Корзина видна с любого устройства, сервер всегда показывает актуальную доступность (сценарий F) |
| A3 | Сколько менеджеров у ресторана? | У ресторана может быть несколько менеджеров; менеджер привязан ровно к одному ресторану | «Сотрудники» во множественном числе в FR-5; один ресторан на менеджера упрощает проверку доступа |
| A4 | Как появляется менеджер? | Администратор создаёт учётную запись с ролью MANAGER или назначает существующего пользователя по email. Самостоятельная регистрация создаёт только CUSTOMER | FR-1 описывает регистрацию только для клиентов; FR-8 — назначение администратором |
| A5 | Как появляется первый администратор? | Создаётся скриптом начальных данных (seed) из переменных окружения | Нет публичного способа стать администратором |
| A6 | Виден ли деактивированный ресторан в каталоге? | Нет, скрыт из каталога и поиска. В истории заказов виден. Ресторан с `accepting_orders = false` в каталоге виден с пометкой «Не принимает заказы» | FR-2 требует показывать не принимающие; деактивация — это удаление с платформы |
| A7 | Что с заказами в работе при деактивации или выключении приёма? | Уже оформленные заказы менеджер обрабатывает до конца; блокируется только создание новых | FR-8: «существующие заказы остаются»; клиент не должен терять заказ |
| A8 | Удаление блюда | Мягкое удаление (`deleted_at`). Удалённое блюдо исчезает из меню и всех корзин | История заказов всё равно хранит снимок, но ссылка на блюдо сохраняется для отчётов |
| A9 | Валюта и формат цены | Одна валюта — CZK, как в сценариях PRD. Храним целым числом в минорных единицах | Нет ошибок округления float; один город — одна валюта |
| A10 | Оплата | Шаг «Оплатить» на фронтенде — заглушка; в заказе пишется `payment_status = SIMULATED_PAID` | PRD: оплата имитируется |
| A11 | Как клиент узнаёт о смене статуса? | Опрос сервера (polling) раз в 5 с, пока заказ не в терминальном статусе (раздел 13) | Простая реализация, требование «клиент видит каждый статус» выполнено |
| A12 | Причина отказа и отмены | Необязательный текст до 500 символов, показывается клиенту | Не требуется PRD, но полезно для демонстрации |
| A13 | Ограничения количества | Количество одного блюда — от 1 до 50; в корзине не более 50 позиций | Защита от ошибочного ввода и переполнения |
| A14 | Адрес доставки | В профиле один адрес по умолчанию; на шаге оформления его можно изменить только для этого заказа. Адрес — свободный текст, без геокодинга | Логистика вне рамок проекта |

## 4. Архитектура системы

FoodRush — монолит из трёх контейнеров (web, api, db): для одного города и учебной нагрузки микросервисы и очереди не нужны, а одна база даёт транзакции на всё оформление заказа.

```mermaid
flowchart TB
    C["Клиент<br/>каталог, корзина, заказы"] --> SPA
    M["Менеджер ресторана<br/>меню и обработка заказов"] --> SPA
    A["Администратор<br/>рестораны и доступ"] --> SPA
    SPA["React SPA (TypeScript, TanStack Query)<br/>три зоны по ролям · опрос статусов раз в 5 с"] -->|"REST/JSON, Bearer JWT"| NG
    NG["Nginx :8080<br/>статика SPA · прокси /api/*"] -->|"/api/* → api:8000"| R
    subgraph API["FastAPI · Python 3.12 · Uvicorn, 2 воркера"]
        R["Роутеры api/v1<br/>Pydantic-схемы, коды ошибок"] --> S["Сервисы<br/>Cart, Order, Menu, Admin"]
        S --> REP["Репозитории<br/>SQLAlchemy, фильтр владельца"]
        R --> SEC["Безопасность<br/>JWT, require_role"]
        S --> D["Домен<br/>автомат статусов, итог"]
    end
    REP -->|"SQL, транзакции"| DB[("PostgreSQL 16<br/>10 таблиц · блокировки строк · CHECK")]
    style D stroke-width:3px
```

*Все бизнес-правила проверяются в API и базе, а не в браузере.*

Запрос проходит сверху вниз: роутер проверяет токен и схему, сервис открывает транзакцию и спрашивает домен, разрешено ли действие, репозиторий читает и пишет только данные владельца.

| Компонент | Отвечает за | Не делает |
| --- | --- | --- |
| React SPA | Экраны, формы, кэш запросов, опрос статусов | Не считает итог заказа и не решает, какие переходы допустимы |
| Nginx | Статика, прокси `/api`, gzip, заголовки безопасности | — |
| Роутеры | HTTP: пути, валидация входа, коды ответов | Не обращаются к БД напрямую |
| Сервисы | Сценарии (добавить в корзину, оформить, сменить статус), границы транзакций | Не знают про HTTP |
| Домен | Автомат статусов, расчёт итога, доменные ошибки | Не зависит ни от БД, ни от FastAPI |
| Репозитории | SQL-запросы, блокировки, фильтр владельца | Не содержат бизнес-правил |
| PostgreSQL | Хранение, транзакции, последняя линия защиты через ограничения | — |

## 5. Технологический стек

Стек выбран так, чтобы все бизнес-правила проверялись на сервере и в БД, а проект поднимался одной командой.

| Слой | Технология | Зачем |
| --- | --- | --- |
| Backend | Python 3.12, FastAPI | Автодокументация OpenAPI/Swagger, валидация через Pydantic, внедрение зависимостей для проверки ролей |
| ORM и миграции | SQLAlchemy 2.0, Alembic | Типизированные модели, транзакции, `SELECT … FOR UPDATE`, версионируемая схема |
| База данных | PostgreSQL 16 | Транзакции ACID, ENUM, CHECK-ограничения, частичные индексы, полнотекстовый поиск (`pg_trgm`) |
| Аутентификация | JWT (PyJWT), хеши паролей Argon2 (argon2-cffi) | Stateless access-токен + refresh-токен в httpOnly cookie |
| Frontend | React 18, TypeScript, Vite | SPA с типами, сгенерированными из OpenAPI (`openapi-typescript`) |
| Данные на клиенте | TanStack Query, React Router, React Hook Form + Zod | Кэш запросов и polling (`refetchInterval`), валидация форм |
| UI | Tailwind CSS | Быстрая вёрстка без отдельного дизайнера |
| Тесты | pytest, httpx, Testcontainers (PostgreSQL); Vitest; Playwright | Unit, интеграционные на настоящей БД, end-to-end по сценариям PRD |
| Качество кода | ruff, mypy, ESLint, Prettier, pre-commit | Единый стиль, ошибки типов до запуска |
| Запуск | Docker, Docker Compose, Nginx | Одна команда `docker compose up`; Nginx отдаёт SPA и проксирует `/api` |
| CI | GitHub Actions | Линтеры и тесты на каждый push |

Альтернатива: если команда лучше знает JavaScript, backend можно написать на NestJS + Prisma без изменения остальной части документа: API, схема БД и правила не зависят от языка.

## 6. Модель данных

База состоит из 10 таблиц; главное решение — заказ хранит снимок блюд, цен и адреса, поэтому правки меню никогда не меняют старые заказы (сценарий B).

### 6.1 Сущности и связи

| Таблица | Что хранит | Связи |
| --- | --- | --- |
| `users` | Все учётные записи, роль, профиль, адрес по умолчанию | 1 : 1 `carts`, 1 : N `orders` |
| `restaurants` | Карточка ресторана и два флага доступности | 1 : N `dishes`, `orders`, `restaurant_managers` |
| `restaurant_managers` | Привязка менеджера к ресторану | N : 1 `restaurants`, 1 : 1 `users` |
| `dishes` | Блюда меню, текущая цена и доступность | N : 1 `restaurants` |
| `carts` | Корзина клиента и её ресторан | 1 : 1 `users`, 1 : N `cart_items` |
| `cart_items` | Блюдо и количество, без цены | N : 1 `carts`, N : 1 `dishes` |
| `orders` | Заказ: статус, итог, снимок адреса | N : 1 `users`, `restaurants`; 1 : N `order_items`, `order_status_events` |
| `order_items` | Снимок позиции: название, цена, количество | N : 1 `orders`; ссылка на `dishes` необязательна |
| `order_status_events` | История переходов: кто, когда, из какого статуса в какой | N : 1 `orders`, `users` |
| `refresh_tokens` | Хеши refresh-токенов для выхода и отзыва | N : 1 `users` |

### 6.2 Схема (DDL)

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE user_role    AS ENUM ('CUSTOMER', 'MANAGER', 'ADMIN');
CREATE TYPE order_status AS ENUM ('PLACED', 'ACCEPTED', 'PREPARING', 'READY',
                                  'COMPLETED', 'CANCELLED', 'REJECTED');

CREATE TABLE users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email            CITEXT NOT NULL UNIQUE,
  password_hash    TEXT   NOT NULL,
  full_name        VARCHAR(100) NOT NULL,
  role             user_role NOT NULL DEFAULT 'CUSTOMER',
  phone            VARCHAR(20),
  default_address  VARCHAR(300),
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE restaurants (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             VARCHAR(120) NOT NULL,
  cuisine          VARCHAR(60)  NOT NULL,
  description      VARCHAR(500) NOT NULL DEFAULT '',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,   -- флаг администратора
  accepting_orders BOOLEAN NOT NULL DEFAULT FALSE,  -- флаг менеджера
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_restaurants_name_trgm ON restaurants USING gin (name gin_trgm_ops);
CREATE INDEX ix_restaurants_cuisine   ON restaurants (lower(cuisine));

CREATE TABLE restaurant_managers (
  user_id          UUID PRIMARY KEY REFERENCES users(id),   -- один ресторан на менеджера
  restaurant_id    UUID NOT NULL REFERENCES restaurants(id),
  assigned_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  assigned_by      UUID NOT NULL REFERENCES users(id)
);
CREATE INDEX ix_rm_restaurant ON restaurant_managers (restaurant_id);

CREATE TABLE dishes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id    UUID NOT NULL REFERENCES restaurants(id),
  name             VARCHAR(120) NOT NULL,
  description      VARCHAR(500) NOT NULL DEFAULT '',
  price_minor      INTEGER NOT NULL CHECK (price_minor > 0 AND price_minor <= 10000000),
  is_available     BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at       TIMESTAMPTZ,                     -- мягкое удаление
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_dishes_menu ON dishes (restaurant_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_dishes_name ON dishes (restaurant_id, lower(name))
  WHERE deleted_at IS NULL;                          -- DISH_NAME_TAKEN

CREATE TABLE carts (
  user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id    UUID REFERENCES restaurants(id),  -- NULL, когда корзина пуста
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cart_items (
  user_id          UUID NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE,
  dish_id          UUID NOT NULL REFERENCES dishes(id),
  quantity         SMALLINT NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  added_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dish_id)
);

CREATE SEQUENCE order_number_seq START 1;

CREATE TABLE orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number     VARCHAR(20) NOT NULL UNIQUE,      -- 'FR-' || lpad(nextval, 6, '0')
  customer_id      UUID NOT NULL REFERENCES users(id),
  restaurant_id    UUID NOT NULL REFERENCES restaurants(id),
  status           order_status NOT NULL DEFAULT 'PLACED',
  total_minor      INTEGER NOT NULL CHECK (total_minor > 0),
  currency         CHAR(3) NOT NULL DEFAULT 'CZK',
  delivery_address VARCHAR(300) NOT NULL,            -- снимок
  contact_phone    VARCHAR(20)  NOT NULL,            -- снимок
  restaurant_name  VARCHAR(120) NOT NULL,            -- снимок для истории
  payment_status   VARCHAR(20)  NOT NULL DEFAULT 'SIMULATED_PAID',
  status_reason    VARCHAR(500),                     -- причина отказа/отмены
  idempotency_key  UUID NOT NULL,
  version          INTEGER NOT NULL DEFAULT 1,       -- оптимистическая блокировка
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (customer_id, idempotency_key)
);
CREATE INDEX ix_orders_customer   ON orders (customer_id, created_at DESC);
CREATE INDEX ix_orders_restaurant ON orders (restaurant_id, status, created_at DESC);

CREATE TABLE order_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id          UUID REFERENCES dishes(id),       -- для отчётов, не для показа
  dish_name        VARCHAR(120) NOT NULL,            -- снимок
  unit_price_minor INTEGER  NOT NULL CHECK (unit_price_minor > 0),
  quantity         SMALLINT NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  line_total_minor INTEGER  NOT NULL,
  CHECK (line_total_minor = unit_price_minor * quantity)
);
CREATE INDEX ix_order_items_order ON order_items (order_id);

CREATE TABLE order_status_events (
  id               BIGSERIAL PRIMARY KEY,
  order_id         UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status      order_status,                     -- NULL для создания
  to_status        order_status NOT NULL,
  actor_id         UUID NOT NULL REFERENCES users(id),
  reason           VARCHAR(500),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_ose_order ON order_status_events (order_id, created_at);

CREATE TABLE refresh_tokens (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash       CHAR(64) NOT NULL UNIQUE,         -- SHA-256
  expires_at       TIMESTAMPTZ NOT NULL,
  revoked_at       TIMESTAMPTZ
);
```

### 6.3 Ключевые решения по схеме

- **Деньги — целые числа** (`*_minor`). Сценарий A: 2 × 15000 + 1 × 12000 = 42000, то есть 420 CZK. На фронтенде перевод в строку через `Intl.NumberFormat('cs-CZ', {style:'currency', currency:'CZK'})`.
- **Снимок в заказе.** `order_items` хранит `dish_name` и `unit_price_minor`; история и детали заказа читают только его, никогда не `dishes`.
- **Итог хранится, а не вычисляется.** `orders.total_minor` = сумма `line_total_minor`; сервис считает его один раз при создании, интеграционный тест проверяет равенство.
- **Мягкое удаление блюд.** Физически строка остаётся, из меню и корзин она уходит (при удалении сервис в той же транзакции делает `DELETE FROM cart_items WHERE dish_id = :id`).
- **Ничего не удаляется физически** для ресторанов, заказов и пользователей: только флаги `is_active`.
- **`updated_at`** обновляется в ORM (`onupdate=func.now()`), триггеры не нужны.
- **Расширения PostgreSQL:** `pg_trgm` для поиска по подстроке, `citext` для email без учёта регистра (включаются первой миграцией).

## 7. Жизненный цикл заказа

Заказ — конечный автомат из 7 состояний и 6 разрешённых переходов; любой другой переход сервер отклоняет с `409 INVALID_STATUS_TRANSITION`.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PLACED: клиент оформил
    PLACED --> ACCEPTED: менеджер
    PLACED --> REJECTED: менеджер
    PLACED --> CANCELLED: клиент
    ACCEPTED --> PREPARING: менеджер
    PREPARING --> READY: менеджер
    READY --> COMPLETED: менеджер
    COMPLETED --> [*]
    CANCELLED --> [*]
    REJECTED --> [*]
```

*Заказ идёт только вперёд; отмена и отказ возможны лишь из PLACED. Пропуск шага или возврат → `409 INVALID_STATUS_TRANSITION`.*

Всё, что идёт после ACCEPTED, отменить нельзя: клиент влияет на заказ только пока ресторан его не принял.

### 7.1 Таблица переходов

| Из | В | Кто может | Доп. условия |
| --- | --- | --- | --- |
| — | PLACED | Клиент (создание заказа) | Все проверки раздела 11.2 |
| PLACED | ACCEPTED | Менеджер ресторана заказа | — |
| PLACED | REJECTED | Менеджер ресторана заказа | Причина необязательна |
| PLACED | CANCELLED | Клиент-владелец заказа | Только пока статус PLACED |
| ACCEPTED | PREPARING | Менеджер | — |
| PREPARING | READY | Менеджер | — |
| READY | COMPLETED | Менеджер | — |

COMPLETED, CANCELLED и REJECTED — терминальные: из них переходов нет. Администратор статусы заказов не меняет.

### 7.2 Реализация

Правила живут в одном месте — чистом модуле `domain/order_state.py` без зависимости от БД, чтобы его можно было покрыть unit-тестами полностью:

```python
class OrderStatus(StrEnum):
    PLACED = "PLACED"; ACCEPTED = "ACCEPTED"; PREPARING = "PREPARING"
    READY = "READY"; COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"; REJECTED = "REJECTED"

class Actor(StrEnum):
    CUSTOMER = "CUSTOMER"; MANAGER = "MANAGER"

TRANSITIONS: dict[tuple[OrderStatus, OrderStatus], Actor] = {
    (OrderStatus.PLACED,    OrderStatus.ACCEPTED):  Actor.MANAGER,
    (OrderStatus.PLACED,    OrderStatus.REJECTED):  Actor.MANAGER,
    (OrderStatus.PLACED,    OrderStatus.CANCELLED): Actor.CUSTOMER,
    (OrderStatus.ACCEPTED,  OrderStatus.PREPARING): Actor.MANAGER,
    (OrderStatus.PREPARING, OrderStatus.READY):     Actor.MANAGER,
    (OrderStatus.READY,     OrderStatus.COMPLETED): Actor.MANAGER,
}
TERMINAL = {OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.REJECTED}

def assert_transition(current: OrderStatus, target: OrderStatus, actor: Actor) -> None:
    allowed = TRANSITIONS.get((current, target))
    if allowed is None:
        raise InvalidStatusTransition(current, target)      # 409
    if allowed != actor:
        raise ForbiddenTransition(current, target, actor)   # 403

def next_actions(current: OrderStatus, actor: Actor) -> list[OrderStatus]:
    return [t for (f, t), a in TRANSITIONS.items() if f == current and a == actor]
```

`next_actions` возвращается в API как `allowed_actions`, и фронтенд рисует только допустимые кнопки. Проверка на сервере остаётся обязательной: сценарий E (PLACED → COMPLETED) проверяется прямым запросом к API в тесте.

Каждый успешный переход в одной транзакции: (1) условный `UPDATE orders` (раздел 12), (2) вставка строки в `order_status_events`. История статусов показывается клиенту как таймлайн на странице заказа.

## 8. Аутентификация и авторизация

Доступ проверяется в два слоя: роль из JWT открывает группу эндпоинтов, а проверка владения в SQL-запросе ограничивает данные своими заказами или своим рестораном.

### 8.1 Токены

- **Access-токен:** JWT HS256, срок 15 минут, передаётся в заголовке `Authorization: Bearer <token>`. Хранится на фронтенде только в памяти, не в localStorage.
- **Claims:** `sub` (user id), `role`, `rid` (id ресторана, только у MANAGER), `exp`, `iat`, `jti`.
- **Refresh-токен:** случайные 32 байта, срок 7 дней, в cookie `refresh_token` с флагами `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. В БД лежит только SHA-256 хеш.
- **Ротация:** каждый `POST /auth/refresh` отзывает старый refresh и выдаёт новый. Повторное использование отозванного токена отзывает все токены пользователя.
- **Выход:** `POST /auth/logout` отзывает refresh и чистит cookie; access истекает сам через ≤ 15 минут.
- **Актуальность прав:** зависимость `get_current_user` на каждом запросе читает пользователя из БД (один запрос по PK). Деактивированный пользователь или снятый менеджер теряет доступ сразу, а не через 15 минут.

### 8.2 Пароли

- Argon2id (параметры argon2-cffi по умолчанию). Правила: 8–128 символов, хотя бы одна буква и одна цифра.
- При неверном email или пароле — одинаковый ответ `401 INVALID_CREDENTIALS`, чтобы не раскрывать, какие email зарегистрированы.

### 8.3 Матрица доступа

| Действие | Гость | CUSTOMER | MANAGER | ADMIN |
| --- | --- | --- | --- | --- |
| Каталог, поиск, меню | да | да | да | да |
| Регистрация | да | — | — | — |
| Профиль: просмотр, адрес, телефон | — | свой | свой | свой |
| Корзина, оформление заказа | — | да | — | — |
| Просмотр заказа | — | свои | своего ресторана | все (только чтение) |
| Отмена заказа | — | свой, в PLACED | — | — |
| Принять / отклонить / следующий статус | — | — | своего ресторана | — |
| Профиль ресторана, приём заказов | — | — | своего | — |
| Блюда: создать, изменить, удалить | — | — | своего | — |
| Создать / деактивировать ресторан | — | — | — | да |
| Назначить / снять менеджера | — | — | — | да |
| Блокировать / разблокировать пользователя | — | — | — | да, кроме себя |

### 8.4 Как это выглядит в коде

```python
def require_role(*roles: UserRole):
    def dep(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise Forbidden()                      # 403 FORBIDDEN
        return user
    return dep

# владение проверяется фильтром в запросе, а не после чтения
async def get_order_for_manager(order_id, manager, session):
    order = await session.scalar(
        select(Order).where(Order.id == order_id,
                            Order.restaurant_id == manager.restaurant_id))
    if order is None:
        raise NotFound("ORDER_NOT_FOUND")          # 404, не 403
    return order
```

Чужой заказ возвращает `404`, а не `403`: так нельзя узнать перебором, существует ли заказ с таким id. Критерий приёмки «менеджер не может управлять чужими заказами» проверяется именно этим кодом.

## 9. REST API

API живёт под префиксом `/api/v1`, говорит JSON в UTF-8 и документируется автоматически на `/api/docs` (Swagger UI). Даты — ISO 8601 в UTC, деньги — целые числа в минорных единицах, id — UUID.

### 9.1 Общие соглашения

- **Пагинация:** `?page=1&page_size=20` (максимум 100). Ответ: `{"items": [...], "page": 1, "page_size": 20, "total": 57}`.
- **Ошибки** всегда в одном формате (коды — в разделе 11.3):

```json
{
  "error": {
    "code": "DISH_UNAVAILABLE",
    "message": "Некоторые блюда больше недоступны",
    "details": { "dish_ids": ["5b1e…"] },
    "request_id": "c0a8…"
  }
}
```

- **Идемпотентность:** `POST /orders` требует заголовок `Idempotency-Key: <uuid>` (раздел 12.3).
- **CORS** не нужен: Nginx отдаёт SPA и `/api` с одного домена.

### 9.2 Аутентификация и профиль (FR-1)

| Метод и путь | Доступ | Тело запроса | Успешный ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `POST /auth/register` | гость | `full_name`, `email`, `password` | `201` + `UserOut`, access-токен, refresh-cookie | `409 EMAIL_TAKEN`, `422` |
| `POST /auth/login` | гость | `email`, `password` | `200` `{access_token, user}` + cookie | `401 INVALID_CREDENTIALS`, `403 USER_BLOCKED` |
| `POST /auth/refresh` | cookie | — | `200` `{access_token}` + новая cookie | `401 INVALID_REFRESH` |
| `POST /auth/logout` | cookie | — | `204` | — |
| `GET /me` | любая роль | — | `200 UserOut` (+ `restaurant` у менеджера) | `401` |
| `PATCH /me` | любая роль | `full_name?`, `phone?`, `default_address?` | `200 UserOut` | `422` |

### 9.3 Каталог (FR-2)

| Метод и путь | Доступ | Параметры | Ответ |
| --- | --- | --- | --- |
| `GET /restaurants` | все | `q` (подстрока имени или кухни), `cuisine`, `accepting` (bool), пагинация | Список `RestaurantCard`: `id, name, cuisine, description, accepting_orders`. Только `is_active = true`; сначала принимающие, затем по имени |
| `GET /restaurants/{id}` | все | — | `RestaurantDetail` + `menu: [DishOut]` (только не удалённые, включая недоступные с `is_available: false`). `404` для неактивного |
| `GET /cuisines` | все | — | `["Итальянская", …]` — уникальные кухни активных ресторанов для фильтра |

`DishOut`: `id, name, description, price_minor, is_available`.

### 9.4 Корзина (FR-3), только CUSTOMER

| Метод и путь | Тело | Успех | Ошибки |
| --- | --- | --- | --- |
| `GET /cart` | — | `200 CartOut` | — |
| `POST /cart/items` | `dish_id`, `quantity` (1–50), `replace_cart` (bool, по умолчанию `false`) | `200 CartOut`. Если блюдо уже в корзине — количество складывается | `409 CART_RESTAURANT_CONFLICT`, `409 DISH_UNAVAILABLE`, `404 DISH_NOT_FOUND`, `422 QUANTITY_OUT_OF_RANGE` |
| `PATCH /cart/items/{dish_id}` | `quantity` (1–50) | `200 CartOut` | `404 CART_ITEM_NOT_FOUND`, `422` |
| `DELETE /cart/items/{dish_id}` | — | `200 CartOut` | `404` |
| `DELETE /cart` | — | `204` | — |

`CartOut` всегда считается по текущим ценам и состоянию меню:

```json
{
  "restaurant": { "id": "…", "name": "Burger Point", "can_order": true },
  "items": [
    { "dish_id": "…", "name": "Бургер", "unit_price_minor": 15000,
      "quantity": 2, "line_total_minor": 30000, "is_available": true },
    { "dish_id": "…", "name": "Салат", "unit_price_minor": 12000,
      "quantity": 1, "line_total_minor": 12000, "is_available": true }
  ],
  "total_minor": 42000,
  "currency": "CZK",
  "can_checkout": true,
  "problems": []
}
```

`problems` — список причин, по которым нельзя оформить заказ: `{"code": "DISH_UNAVAILABLE", "dish_id": "…"}`, `{"code": "RESTAURANT_NOT_ACCEPTING"}`, `{"code": "CART_EMPTY"}`. Недоступное блюдо остаётся в корзине с пометкой, чтобы клиент сам его удалил (сценарий F).

### 9.5 Заказы клиента (FR-4, FR-5, FR-6)

| Метод и путь | Тело / параметры | Успех | Ошибки |
| --- | --- | --- | --- |
| `POST /orders` | Заголовок `Idempotency-Key`; тело: `delivery_address`, `contact_phone`, `expected_total_minor` | `201 OrderOut` (`status: PLACED`, `order_number`) | `409 CART_EMPTY`, `409 DISH_UNAVAILABLE`, `409 RESTAURANT_NOT_ACCEPTING`, `409 PRICE_CHANGED`, `422` |
| `GET /orders` | `status` (несколько через запятую), `scope=active\|past`, пагинация | `200` список `OrderSummary`, новые сверху | — |
| `GET /orders/{id}` | — | `200 OrderOut` | `404 ORDER_NOT_FOUND` (и для чужого) |
| `POST /orders/{id}/cancel` | `reason?` | `200 OrderOut` (`CANCELLED`) | `409 INVALID_STATUS_TRANSITION`, `404` |

`OrderOut`:

```json
{
  "id": "…", "order_number": "FR-000123",
  "restaurant": { "id": "…", "name": "Burger Point" },
  "status": "PLACED",
  "items": [ { "dish_name": "Бургер", "unit_price_minor": 15000,
               "quantity": 2, "line_total_minor": 30000 } ],
  "total_minor": 42000, "currency": "CZK",
  "delivery_address": "…", "contact_phone": "+420…",
  "status_reason": null, "version": 1,
  "history": [ { "status": "PLACED", "at": "2026-11-26T12:40:00Z" } ],
  "allowed_actions": ["CANCELLED"],
  "created_at": "2026-11-26T12:40:00Z"
}
```

`OrderSummary` — то же без `history` и `allowed_actions`; поля FR-6 (ресторан, номер, дата, блюда, количества, итог, адрес, статус) все есть.

### 9.6 Кабинет менеджера (FR-5, FR-7), только MANAGER

Все пути работают с рестораном текущего менеджера; id ресторана в пути не передаётся, чтобы его нельзя было подменить.

| Метод и путь | Тело / параметры | Ответ / ошибки |
| --- | --- | --- |
| `GET /manager/restaurant` | — | `RestaurantDetail` |
| `PATCH /manager/restaurant` | `description?`, `cuisine?`, `accepting_orders?` | `200`; `409 RESTAURANT_INACTIVE` при попытке включить приём у деактивированного |
| `GET /manager/dishes` | — | Все не удалённые блюда |
| `POST /manager/dishes` | `name`, `description`, `price_minor`, `is_available` | `201 DishOut`; `422` |
| `PATCH /manager/dishes/{id}` | любые поля блюда | `200 DishOut`; `404` |
| `DELETE /manager/dishes/{id}` | — | `204` (мягкое удаление + чистка корзин) |
| `GET /manager/orders` | `status`, `scope=active\|past`, пагинация | Заказы ресторана; активные — старые сверху (FIFO) |
| `GET /manager/orders/{id}` | — | `OrderOut` (+ `customer_name`); `404` |
| `POST /manager/orders/{id}/status` | `status` (целевой), `reason?`, `expected_version` | `200 OrderOut`; `409 INVALID_STATUS_TRANSITION`, `409 ORDER_VERSION_CONFLICT`, `404` |

### 9.7 Администрирование (FR-8), только ADMIN

| Метод и путь | Тело / параметры | Ответ / ошибки |
| --- | --- | --- |
| `GET /admin/restaurants` | `q`, `is_active`, пагинация | Все рестораны, включая неактивные, со списком менеджеров |
| `POST /admin/restaurants` | `name`, `cuisine`, `description` | `201` (`is_active: true`, `accepting_orders: false`) |
| `PATCH /admin/restaurants/{id}` | `name?`, `cuisine?`, `description?`, `is_active?` | `200`. При `is_active: false` сервер также ставит `accepting_orders: false` |
| `PUT /admin/restaurants/{id}/managers/{user_id}` | — | `204`; пользователь получает роль MANAGER; `409 MANAGER_ALREADY_ASSIGNED`, `409 USER_IS_ADMIN` |
| `DELETE /admin/restaurants/{id}/managers/{user_id}` | — | `204`; роль возвращается в CUSTOMER |
| `GET /admin/users` | `q` (email/имя), `role`, пагинация | Список пользователей |
| `POST /admin/users` | `full_name`, `email`, `password`, `role` (CUSTOMER\|MANAGER) | `201`; `409 EMAIL_TAKEN` |
| `PATCH /admin/users/{id}` | `is_active` | `200`; `409 CANNOT_BLOCK_SELF`. Блокировка отзывает все refresh-токены |
| `GET /admin/orders` | `restaurant_id`, `status`, пагинация | Все заказы, только чтение (для поддержки) |

### 9.8 Служебные

| Метод и путь | Назначение |
| --- | --- |
| `GET /health` | `200 {"status":"ok","db":"ok"}` — проверка для Docker healthcheck |
| `GET /api/docs`, `GET /api/openapi.json` | Swagger UI и схема для генерации типов фронтенда |

## 10. Ключевые сценарии по шагам

Каждый сценарий расписан до уровня запросов и проверок; буквы в скобках — сценарии PRD.

### 10.1 Добавление в корзину и смена ресторана (A, C)

1. Клиент нажимает «В корзину» → `POST /cart/items {dish_id, quantity: 1}`.
2. Сервис читает блюдо и его ресторан. Блюдо удалено или ресторан неактивен → `404 DISH_NOT_FOUND`. `is_available = false` → `409 DISH_UNAVAILABLE`.
3. Сервис блокирует строку корзины (`SELECT … FOR UPDATE`, создаёт её при отсутствии).
4. Если корзина не пуста и `carts.restaurant_id` ≠ ресторан блюда:
   - `replace_cart = false` → `409 CART_RESTAURANT_CONFLICT` с `details: {current_restaurant: {id, name}}`;
   - фронтенд показывает диалог: «В одном заказе могут быть блюда только из одного ресторана. Очистить корзину из «Burger Point» и добавить блюдо?»;
   - «Да» → повтор запроса с `replace_cart = true`: сервис удаляет все `cart_items` и меняет `restaurant_id`. «Нет» → ничего не меняется.
5. `INSERT … ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`; итог > 50 → `422 QUANTITY_OUT_OF_RANGE`.
6. Ответ — свежий `CartOut` (для A: итог 42000 = 420 CZK). Удаление последней позиции обнуляет `carts.restaurant_id`.

### 10.2 Оформление заказа (A, B, F)

1. На странице «Оформление» фронтенд запрашивает `GET /cart` и `GET /me`, подставляет адрес и телефон из профиля. Если `can_checkout = false`, кнопка неактивна, а `problems` показаны текстом.
2. При открытии страницы фронтенд генерирует `Idempotency-Key` (UUID v4) и держит его до успеха.
3. Клиент нажимает «Подтвердить и оплатить» → `POST /orders {delivery_address, contact_phone, expected_total_minor: 42000}`.
4. Сервис открывает транзакцию и выполняет проверки по порядку:
   1. заказ с таким `(customer_id, idempotency_key)` уже есть → вернуть его с `200` и ничего не создавать;
   2. блокировка корзины `FOR UPDATE`; нет позиций → `409 CART_EMPTY`;
   3. `SELECT … FROM restaurants WHERE id = :rid FOR SHARE`; `NOT (is_active AND accepting_orders)` → `409 RESTAURANT_NOT_ACCEPTING`;
   4. `SELECT … FROM dishes WHERE id = ANY(:ids) FOR SHARE`; есть удалённые или недоступные → `409 DISH_UNAVAILABLE` со списком `dish_ids` (F);
   5. подсчёт итога по текущим ценам; ≠ `expected_total_minor` → `409 PRICE_CHANGED` с новым итогом в `details`.
5. В той же транзакции: `nextval('order_number_seq')` → `FR-000123`; `INSERT orders` со снимком адреса, телефона и имени ресторана; `INSERT order_items` со снимком названий и цен (B); `INSERT order_status_events (NULL → PLACED)`; очистка корзины.
6. `COMMIT` → `201 OrderOut`. Фронтенд переходит на `/orders/{id}` и показывает номер заказа.
7. При `409` фронтенд перезапрашивает корзину, подсвечивает проблемные позиции или новый итог и просит подтвердить ещё раз.

### 10.3 Обработка заказа рестораном (D, E)

1. Доска заказов менеджера опрашивает `GET /manager/orders?scope=active` раз в 5 с; колонки: Новые / Приняты / Готовятся / Готовы. Новый заказ подсвечивается и сопровождается звуком.
2. На карточке видны только кнопки из `allowed_actions` (для PLACED — «Принять» и «Отклонить»).
3. Нажатие → `POST /manager/orders/{id}/status {status: "ACCEPTED", expected_version: 1}`.
4. Сервис: поиск заказа с фильтром по ресторану менеджера → `assert_transition(current, target, MANAGER)` → условный `UPDATE` → событие в историю → `COMMIT`.
5. Дальше так же: PREPARING → READY → COMPLETED. Страница клиента видит каждый статус со следующим опросом (D).
6. Запрос PLACED → COMPLETED (через API напрямую) → `409 INVALID_STATUS_TRANSITION` с `details: {from: "PLACED", to: "COMPLETED", allowed: ["ACCEPTED", "REJECTED"]}`; заказ не меняется (E).

### 10.4 Отмена клиентом

1. На странице заказа кнопка «Отменить» видна, только пока `allowed_actions` содержит `CANCELLED`.
2. Подтверждение в диалоге → `POST /orders/{id}/cancel`.
3. Сервис делает `UPDATE orders SET status='CANCELLED' … WHERE id=:id AND customer_id=:uid AND status='PLACED'`.
4. Обновлена 1 строка → `200`. 0 строк → заказ уже принят или отклонён → `409 INVALID_STATUS_TRANSITION`, фронтенд перезагружает заказ и показывает новый статус.

### 10.5 Деактивация ресторана

1. Администратор → `PATCH /admin/restaurants/{id} {is_active: false}`.
2. Сервис ставит `is_active = false, accepting_orders = false` — ресторан исчезает из каталога.
3. Корзины с этим рестораном не удаляются, но `CartOut` вернёт `problems: [RESTAURANT_NOT_ACCEPTING]`, а `POST /orders` откажет.
4. Заказы, уже находящиеся в работе, менеджер обрабатывает до конца (A7); история клиентов сохраняется.

## 11. Бизнес-правила и валидация

Каждое правило PRD защищено на сервере; фронтенд лишь дублирует часть проверок для удобства. Где возможно, правило дополнительно закреплено ограничением БД.

### 11.1 Правила и где они проверяются

| Правило PRD | Сервис | БД |
| --- | --- | --- |
| Один ресторан на заказ | `CartService.add_item` сравнивает `carts.restaurant_id`; `OrderService.place` берёт блюда только с `restaurant_id = carts.restaurant_id` | У заказа один `restaurant_id` |
| Итог = Σ цена × количество, без доставки и налога | `pricing.calculate_total(items)` — единственная функция, вызываемая и корзиной, и заказом | `CHECK (line_total_minor = unit_price_minor * quantity)` |
| Итог заказа не меняется при смене цены | Заказ никогда не читает цену из `dishes`; нет API для изменения позиций заказа | Снимок в `order_items` |
| Блюдо доступно и ресторан принимает заказы в момент подтверждения | Проверка внутри транзакции с блокировками (10.2, шаг 4) | `FOR SHARE` на строки ресторана и блюд |
| Жизненный цикл заказа | `order_state.assert_transition` | Условный `UPDATE … WHERE status = :expected` |
| Нельзя изменить состав заказа | Нет эндпоинта для этого | У роли приложения в БД нет прав `UPDATE`/`DELETE` на `order_items` |
| Доступ только к своим данным | Фильтр владельца в каждом запросе репозитория (8.4) | — |
| Недоступное блюдо нельзя добавить в корзину | `CartService.add_item` | — |
| Заказ содержит хотя бы одно блюдо | `OrderService.place` | `CHECK (total_minor > 0)` |

### 11.2 Валидация входных данных (Pydantic)

| Поле | Правило |
| --- | --- |
| `email` | `EmailStr`, до 254 символов, приводится к нижнему регистру |
| `password` | 8–128 символов, буква + цифра |
| `full_name` | 2–100 символов после `strip()` |
| `phone`, `contact_phone` | Формат E.164: `^\+[1-9]\d{7,14}$` |
| `delivery_address` | 5–300 символов; обязателен при оформлении |
| `restaurant.name` | 2–120 символов |
| `cuisine` | 2–60 символов |
| `description` | до 500 символов |
| `dish.name` | 2–120 символов, уникально в активном меню ресторана (без учёта регистра) |
| `price_minor` | целое, 1 … 10 000 000 (до 100 000 CZK) |
| `quantity` | целое, 1–50 |
| `reason` | до 500 символов |
| Неизвестные поля | Запрещены (`extra = "forbid"`), чтобы нельзя было передать `role` или `status` там, где не надо |

Ошибки валидации приводятся к общему формату: `422 VALIDATION_ERROR`, `details.fields = {"email": "Некорректный email"}`.

### 11.3 Коды ошибок

| HTTP | Код | Когда |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | Нет или истёк access-токен |
| 401 | `INVALID_CREDENTIALS` | Неверный email или пароль |
| 401 | `INVALID_REFRESH` | Refresh-токен отозван, истёк или не найден |
| 403 | `USER_BLOCKED` | Учётная запись деактивирована |
| 403 | `FORBIDDEN` | Роль не даёт права на эндпоинт |
| 404 | `RESTAURANT_NOT_FOUND`, `DISH_NOT_FOUND`, `ORDER_NOT_FOUND`, `CART_ITEM_NOT_FOUND`, `USER_NOT_FOUND` | Объекта нет или он чужой |
| 409 | `EMAIL_TAKEN` | Email уже зарегистрирован |
| 409 | `CART_RESTAURANT_CONFLICT` | Блюдо из другого ресторана (сценарий C) |
| 409 | `DISH_UNAVAILABLE` | Блюдо недоступно (сценарий F) |
| 409 | `RESTAURANT_NOT_ACCEPTING` | Ресторан не принимает заказы или деактивирован |
| 409 | `CART_EMPTY` | Оформление пустой корзины |
| 409 | `PRICE_CHANGED` | Итог изменился между просмотром и подтверждением |
| 409 | `INVALID_STATUS_TRANSITION` | Переход не разрешён автоматом (сценарий E) |
| 409 | `ORDER_VERSION_CONFLICT` | Заказ уже изменил кто-то другой |
| 409 | `RESTAURANT_INACTIVE` | Включение приёма у деактивированного ресторана |
| 409 | `MANAGER_ALREADY_ASSIGNED`, `USER_IS_ADMIN`, `CANNOT_BLOCK_SELF` | Ошибки администрирования |
| 409 | `DISH_NAME_TAKEN` | Блюдо с таким названием уже есть в меню |
| 422 | `VALIDATION_ERROR`, `QUANTITY_OUT_OF_RANGE` | Некорректные данные |
| 429 | `RATE_LIMITED` | Слишком много попыток входа |
| 500 | `INTERNAL_ERROR` | Непредвиденная ошибка; детали только в логе по `request_id` |

## 12. Конкурентность и целостность данных

Четыре гонки реально возможны, и каждая закрыта средствами PostgreSQL. Уровень изоляции — `READ COMMITTED` (по умолчанию); одна транзакция на HTTP-запрос, открывается в зависимости `get_session` и коммитится при успешном ответе.

### 12.1 Менеджер принимает, а клиент в ту же секунду отменяет

Оба действия — условный `UPDATE` с проверкой текущего статуса, поэтому победит ровно одно:

```sql
UPDATE orders
SET    status = :target, version = version + 1, updated_at = now(),
       status_reason = :reason
WHERE  id = :id AND status = :current AND version = :expected_version
RETURNING *;
```

0 обновлённых строк → сервис перечитывает заказ и возвращает `409 INVALID_STATUS_TRANSITION` (если статус уже другой) или `409 ORDER_VERSION_CONFLICT` (если совпал статус, но не версия). Для отмены клиентом `expected_version` не нужен: достаточно `status = 'PLACED'`. Вторая вкладка менеджера со старым состоянием получит конфликт версии и перерисует карточку.

### 12.2 Менеджер выключает блюдо, пока клиент оформляет заказ

Оформление читает ресторан и блюда с `FOR SHARE`, а изменение блюда или флага приёма — обычный `UPDATE`, который ждёт освобождения блокировки. Итог: либо заказ проверен и создан до изменения меню, либо оформление увидит уже изменённое блюдо и откажет. Промежуточного состояния нет. Блюда блокируются в порядке `ORDER BY id`, чтобы исключить взаимные блокировки.

### 12.3 Двойное нажатие «Подтвердить» и повтор запроса при обрыве сети

- Кнопка блокируется на время запроса — первая линия.
- `Idempotency-Key` + `UNIQUE (customer_id, idempotency_key)` — гарантия. Два одновременных запроса с одним ключом сериализуются на блокировке корзины; второй после ожидания находит уже созданный заказ и возвращает его. Если всё же сработало уникальное ограничение, `IntegrityError` перехватывается, и возвращается существующий заказ.
- Номер заказа берётся из последовательности, поэтому уникален без блокировок. Дыры в нумерации после откатов допустимы.

### 12.4 Одновременная правка корзины с двух вкладок

Все изменения корзины начинаются с `SELECT … FROM carts WHERE user_id = :uid FOR UPDATE`, так что правило «один ресторан» нельзя нарушить двумя параллельными добавлениями.

## 13. Обновление статусов на экране

Для MVP выбран опрос сервера (polling) через TanStack Query: он выполняет требование «клиент видит каждый новый статус» без отдельной инфраструктуры.

| Экран | Запрос | Интервал | Когда останавливается |
| --- | --- | --- | --- |
| Страница заказа клиента | `GET /orders/{id}` | 5 с | Статус терминальный или вкладка скрыта |
| Список активных заказов клиента | `GET /orders?scope=active` | 15 с | Вкладка скрыта |
| Доска заказов менеджера | `GET /manager/orders?scope=active` | 5 с | Никогда (даже в фоне — нельзя пропустить новый заказ) |
| Корзина | `GET /cart` | при фокусе окна | — |

Оценка нагрузки: 50 открытых страниц заказа + 10 досок менеджеров = 12 запросов в секунду, каждый — один-два запроса по индексу. Для учебного проекта это пренебрежимо мало.

Чтобы удешевить опрос, `GET /orders/{id}` отдаёт `ETag: "<version>"`; при неизменном заказе сервер отвечает `304 Not Modified` без тела.

**Путь развития:** Server-Sent Events — `GET /events` с каналом на пользователя или ресторан, события публикуются через PostgreSQL `LISTEN/NOTIFY` после коммита перехода. Фронтенд при получении события просто инвалидирует кэш, так что переход не меняет API.

## 14. Frontend

SPA состоит из трёх зон по ролям; серверные данные живут только в кэше TanStack Query, а локальное состояние — это только access-токен и текущий пользователь.

### 14.1 Маршруты

| Путь | Роль | Страница | API |
| --- | --- | --- | --- |
| `/` | все | Каталог: поиск, фильтр по кухне, карточки с пометкой «Не принимает заказы» | `GET /restaurants`, `GET /cuisines` |
| `/restaurants/:id` | все | Меню; кнопка «В корзину» скрыта у недоступных блюд и всего меню, если ресторан не принимает заказы | `GET /restaurants/{id}`, `POST /cart/items` |
| `/login`, `/register` | гость | Вход и регистрация; после входа — возврат на исходную страницу (`?next=`) | `/auth/*` |
| `/cart` | CUSTOMER | Корзина: количества, удаление, подитоги, итог, проблемы | `/cart*` |
| `/checkout` | CUSTOMER | Проверка корзины, адреса, телефона и итога; имитация оплаты | `GET /cart`, `POST /orders` |
| `/orders` | CUSTOMER | История: вкладки «Активные» и «Прошлые» (включая отменённые и отклонённые) | `GET /orders` |
| `/orders/:id` | CUSTOMER | Детали, таймлайн статусов, кнопка «Отменить» | `GET /orders/{id}`, `POST /orders/{id}/cancel` |
| `/profile` | все вошедшие | Имя, email, телефон, адрес по умолчанию | `GET/PATCH /me` |
| `/manager/orders` | MANAGER | Доска заказов по колонкам статусов + архив | `/manager/orders*` |
| `/manager/menu` | MANAGER | Таблица блюд: создать, изменить, переключатель доступности, удалить | `/manager/dishes*` |
| `/manager/restaurant` | MANAGER | Описание, кухня, переключатель «Принимаем заказы» | `/manager/restaurant` |
| `/admin/restaurants` | ADMIN | Рестораны: создать, деактивировать, назначить менеджера | `/admin/restaurants*` |
| `/admin/users` | ADMIN | Пользователи: поиск, создание менеджера, блокировка | `/admin/users*` |

После входа пользователь попадает на свою стартовую страницу: CUSTOMER → `/`, MANAGER → `/manager/orders`, ADMIN → `/admin/restaurants`. Защита маршрутов — компонент `<RequireRole roles={[...]}>`; это только UX, настоящая проверка на сервере.

### 14.2 Данные и состояние

- **API-клиент** `src/api/client.ts` — обёртка над `fetch`: подставляет `Authorization`, при `401` один раз вызывает `/auth/refresh` и повторяет запрос, превращает ответ об ошибке в `ApiError {status, code, message, details}`.
- **Типы** генерируются командой `npm run gen:api` из `/api/openapi.json` — фронтенд не расходится с бэкендом.
- **Ключи кэша:** `['restaurants', filters]`, `['restaurant', id]`, `['cart']`, `['orders', scope]`, `['order', id]`, `['manager','orders', scope]`, `['manager','dishes']`.
- **Мутации** корзины кладут ответ сервера прямо в `['cart']` (сервер возвращает всю корзину) — без оптимистичных обновлений, чтобы итог всегда был серверным. Смена статуса заказа инвалидирует `['order', id]` и списки.
- **Счётчик корзины** в шапке читает тот же `['cart']`.

### 14.3 Ключевые компоненты

| Компонент | Назначение |
| --- | --- |
| `RestaurantCard` | Название, кухня, описание, бейдж приёма заказов |
| `DishRow` | Блюдо, цена, «В корзину» или «Недоступно» |
| `SwitchRestaurantDialog` | Диалог из сценария C при `409 CART_RESTAURANT_CONFLICT` |
| `QuantityStepper` | − / число / + в границах 1–50 |
| `CartSummary` | Подитоги, итог, список `problems` |
| `OrderStatusBadge` | Цвет и подпись статуса на русском: Оформлен, Принят, Готовится, Готов, Выполнен, Отменён, Отклонён |
| `OrderTimeline` | История переходов со временем |
| `OrderActions` | Кнопки из `allowed_actions`; отказ и отмена — с подтверждением и полем причины |
| `Money` | Форматирование `price_minor` в «420 Kč» |
| `ErrorBanner` | Перевод `ApiError.code` в понятный текст (словарь `errors.ru.ts`) |

## 15. Безопасность

Основные угрозы для такой системы — доступ к чужим данным и подмена цены/статуса с клиента; обе закрыты тем, что сервер ничему из присланного не доверяет.

| Угроза | Защита |
| --- | --- |
| Доступ к чужому заказу по id (IDOR) | Фильтр владельца в SQL, ответ `404`; UUID вместо порядковых id |
| Подмена цены в запросе | Цена никогда не принимается от клиента; `expected_total_minor` только сравнивается |
| Повышение привилегий через лишние поля (`role`, `status`) | Pydantic `extra="forbid"`, отдельные схемы ввода на каждую операцию |
| SQL-инъекции | Только параметризованные запросы SQLAlchemy; строка поиска экранируется для `ILIKE` (`%`, `_`) |
| XSS | React экранирует вывод; `dangerouslySetInnerHTML` запрещён правилом ESLint; заголовок `Content-Security-Policy: default-src 'self'` |
| Кража токена | Access в памяти, refresh в `HttpOnly` cookie; ротация и отзыв (8.1) |
| CSRF через refresh-cookie | `SameSite=Strict`, cookie только на `/api/v1/auth`; все остальные запросы требуют заголовок `Authorization` |
| Перебор паролей | Ограничение 5 попыток входа в минуту на IP + email (slowapi, счётчики в памяти каждого воркера: при 2 воркерах фактически до 10 попыток, для учебного проекта достаточно), затем `429` |
| Утечка паролей из БД | Argon2id; в логи не пишутся пароли, токены, тела запросов `/auth` |
| Секреты в репозитории | `JWT_SECRET`, пароль БД и администратора — только через `.env`; в репозитории лежит `.env.example` |
| Детали ошибок наружу | Глобальный обработчик исключений отдаёт `500 INTERNAL_ERROR` и `request_id`, стек — только в логе |

Для демонстрации HTTPS не обязателен (localhost), но флаг `Secure` у cookie включается переменной `COOKIE_SECURE=true` при развёртывании на сервере.

## 16. Нефункциональные требования

Цели рассчитаны на один город и учебную демонстрацию; все цифры — наши допущения, PRD их не задаёт.

| Характеристика | Цель | Как достигается |
| --- | --- | --- |
| Объём данных | до 200 ресторанов, 10 000 блюд, 50 000 клиентов, 1 000 заказов в день | Одна инстанция PostgreSQL, индексы из 6.2 |
| Время ответа API | p95 < 300 мс для чтения, < 500 мс для `POST /orders` | Запросы по индексу, без N+1 (`selectinload` для позиций), асинхронный драйвер asyncpg |
| Одновременные пользователи | 200 | Uvicorn, 2 воркера, пул соединений с БД = 10 на воркер |
| Загрузка первой страницы | < 2 с на 4G | Vite-сборка, разделение кода по зонам (клиент / менеджер / админ), gzip в Nginx |
| Свежесть статуса заказа | ≤ 5 с | Polling (раздел 13) |
| Целостность | Ни одного заказа с недоступным блюдом или неверным итогом | Транзакции, блокировки, CHECK-ограничения |
| Надёжность | Перезапуск без потери данных | Данные в Docker volume; `restart: unless-stopped`; healthcheck `/health` |
| Резервное копирование | Раз в сутки | `pg_dump` по cron в отдельном контейнере (необязательно для демо) |
| Логирование | JSON-строка на каждый запрос | structlog: `request_id`, `user_id`, метод, путь, статус, длительность; отдельная запись на каждую смену статуса заказа |
| Трассировка запросов | `X-Request-ID` | Middleware генерирует или принимает заголовок и возвращает его в ответе и в теле ошибки |
| Доступность интерфейса | WCAG 2.1 AA по контрасту и клавиатуре | Семантичная разметка, `aria-live` для смены статуса |
| Адаптивность | От 360 px | Tailwind, mobile-first |
| Язык интерфейса | Русский | Все строки в `src/i18n/ru.ts`, чтобы потом добавить другие языки |
| Время | Хранение в UTC, показ в часовом поясе браузера | `TIMESTAMPTZ`, `Intl.DateTimeFormat` |

## 17. Тестирование

Каждый из 13 критериев приёмки PRD закрыт автоматическим тестом; тесты идут в CI на каждый push, цель покрытия backend — ≥ 80% строк, `domain/` — 100%.

### 17.1 Уровни

| Уровень | Инструмент | Что проверяем |
| --- | --- | --- |
| Unit | pytest | Конечный автомат: все 49 пар (из, в) × 2 роли — разрешённые проходят, остальные падают; `calculate_total`; валидация схем |
| Интеграционный | pytest + httpx + Testcontainers PostgreSQL | Каждый эндпоинт: успех, ошибки, доступ для чужой роли и чужого владельца. Каждый тест — в транзакции с откатом |
| Конкурентные | pytest + `asyncio.gather` | Принять и отменить одновременно → ровно один успех; два `POST /orders` с одним ключом → один заказ |
| Компоненты UI | Vitest + Testing Library | `SwitchRestaurantDialog`, `OrderActions`, `CartSummary`, `Money` |
| End-to-end | Playwright | Сценарии A–F в браузере на поднятом `docker compose` с seed-данными |

### 17.2 Критерии приёмки → тесты

| Критерий PRD | Тест |
| --- | --- |
| Регистрация, вход, профиль | `test_auth.py::test_register_login_me`; e2e `auth.spec.ts` |
| Поиск ресторанов и меню | `test_catalog.py::test_search_by_name_and_cuisine`, `test_inactive_hidden` |
| Несколько блюд и количеств в корзине | `test_cart.py::test_scenario_a_total_420` |
| Нельзя смешать рестораны | `test_cart.py::test_scenario_c_conflict`, `test_replace_cart` |
| Заказ и уникальный номер | `test_orders.py::test_place_order_number_unique` |
| Цены заказа не меняются | `test_orders.py::test_scenario_b_price_snapshot` (200 → 230, заказ остаётся 200) |
| Недоступное блюдо не попадает в заказ | `test_orders.py::test_scenario_f_unavailable_blocks_checkout` |
| Допустимые переходы | `test_processing.py::test_scenario_d_full_flow` |
| Недопустимые переходы | `test_processing.py::test_scenario_e_placed_to_completed_409`; unit `test_order_state.py` |
| Отмена только в PLACED | `test_orders.py::test_cancel_placed_ok`, `test_cancel_accepted_409` |
| История с отменёнными | `test_orders.py::test_history_includes_cancelled_rejected` |
| Менеджер не управляет чужим рестораном | `test_access.py::test_manager_foreign_order_404`, `test_manager_foreign_dish_404` |
| Администратор создаёт и деактивирует | `test_admin.py::test_create_deactivate_restaurant_orders_remain` |

### 17.3 Seed-данные для демонстрации

`python -m app.seed` создаёт: администратора `admin@foodrush.local`; 3 ресторана (Burger Point — бургер 150 CZK, салат 120 CZK; Pizza Roma — пицца 200 CZK; Sushi Go — не принимает заказы); по менеджеру на ресторан; клиента `customer@foodrush.local` с адресом. Цены совпадают со сценариями PRD, чтобы демонстрация шла по тексту PRD. Скрипт идемпотентен: он запускается при каждом старте контейнера и ничего не дублирует. Пароли берутся из `.env`.

### 17.4 Демонстрация (раздел 7 PRD)

1. Клиент собирает заказ из сценария A (420 CZK) и оформляет его.
2. Попытка добавить пиццу — диалог смены ресторана (недопустимое действие № 1).
3. Менеджер в соседнем окне проводит заказ до Completed; клиент видит каждый статус.
4. Попытка отменить принятый заказ и запрос PLACED → COMPLETED через Swagger — оба отклонены (№ 2, № 3).
5. Менеджер меняет цену бургера — в истории клиента старая цена (сценарий B).

## 18. Структура проекта, запуск и развёртывание

Один репозиторий (монорепо) с двумя приложениями; backend построен слоями, и бизнес-правила не зависят от FastAPI.

### 18.1 Дерево каталогов

```text
foodrush/
├── backend/
│   ├── app/
│   │   ├── main.py              # создание FastAPI, middleware, обработчики ошибок
│   │   ├── config.py            # Settings из .env (pydantic-settings)
│   │   ├── api/v1/              # роутеры: auth, me, catalog, cart, orders, manager, admin
│   │   ├── schemas/             # Pydantic-схемы ввода и вывода
│   │   ├── services/            # CartService, OrderService, MenuService, AdminService
│   │   ├── domain/              # order_state.py, pricing.py, errors.py — без БД и HTTP
│   │   ├── repositories/        # запросы с фильтром владельца
│   │   ├── models/              # SQLAlchemy-модели
│   │   ├── security/            # JWT, пароли, зависимости get_current_user / require_role
│   │   ├── db.py                # движок, сессия, get_session
│   │   └── seed.py
│   ├── migrations/              # Alembic
│   ├── tests/{unit,integration}/
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/                 # client.ts, schema.d.ts (сгенерирован), хуки useCart, useOrder…
│   │   ├── features/            # catalog, cart, checkout, orders, manager, admin, auth
│   │   ├── components/          # общие: Money, OrderStatusBadge, ErrorBanner…
│   │   ├── routes.tsx
│   │   └── i18n/ru.ts
│   ├── e2e/                     # Playwright
│   ├── package.json
│   └── Dockerfile               # сборка + Nginx
├── nginx.conf
├── docker-compose.yml
├── .env.example
├── .github/workflows/ci.yml
└── README.md                    # инструкция по запуску и руководство пользователя
```

Правило зависимостей: `api → services → repositories / domain → models`. Роутер не обращается к БД напрямую; `domain` ничего не импортирует из других слоёв.

### 18.2 Конфигурация (`.env.example`)

```bash
POSTGRES_DB=foodrush
POSTGRES_USER=foodrush
POSTGRES_PASSWORD=change-me
DATABASE_URL=postgresql+asyncpg://foodrush:change-me@db:5432/foodrush
JWT_SECRET=change-me-32-bytes-min
ACCESS_TOKEN_TTL_MIN=15
REFRESH_TOKEN_TTL_DAYS=7
COOKIE_SECURE=false
SEED_ADMIN_EMAIL=admin@foodrush.local
SEED_ADMIN_PASSWORD=change-me
SEED_DEMO_DATA=true
```

### 18.3 Docker Compose

| Сервис | Образ | Порт | Назначение |
| --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | 5432 — только в docker-compose.override.yml для разработки | БД, volume `pgdata`, healthcheck `pg_isready` |
| `api` | `./backend` | — | При старте: `alembic upgrade head` → `python -m app.seed` → `uvicorn app.main:app --workers 2` |
| `web` | `./frontend` | `8080:80` | Nginx: SPA (`try_files $uri /index.html`) + `location /api/ { proxy_pass http://api:8000; }` |

### 18.4 Как запустить

1. `cp .env.example .env` и задать пароли.
2. `docker compose up --build`.
3. Открыть `http://localhost:8080` (приложение) и `http://localhost:8080/api/docs` (Swagger).
4. Войти под seed-учётными записями из README.

Режим разработки: `docker compose up db`, затем `uvicorn app.main:app --reload` в `backend/` и `npm run dev` в `frontend/` (Vite проксирует `/api` на `localhost:8000`).

### 18.5 CI (GitHub Actions)

1. `ruff check` + `mypy` + `pytest --cov` (PostgreSQL через Testcontainers).
2. `npm ci` + `eslint` + `tsc --noEmit` + `vitest run`.
3. `docker compose up -d` + `npx playwright test` — только для `main` и pull request.
4. Проверка, что типы фронтенда совпадают с OpenAPI: `npm run gen:api && git diff --exit-code`.

## 19. План разработки

Работа идёт вертикальными срезами: после каждого этапа есть работающая функция с тестами, backend и экран вместе. Даты не заданы — порядок и критерий готовности важнее.

| Этап | Что делаем | Готово, когда |
| --- | --- | --- |
| 0. Каркас | Репозиторий, Docker Compose, FastAPI + `/health`, Vite + React, Alembic, CI с линтерами | `docker compose up` поднимает пустое приложение, CI зелёный |
| 1. Схема БД | Модели и первая миграция по разделу 6, seed-скрипт | `alembic upgrade head` создаёт все таблицы, seed заполняет демо-данные |
| 2. Аутентификация | Register / login / refresh / logout / me, `require_role`, страницы входа и профиля | Критерий приёмки № 1 проходит тестом |
| 3. Каталог | `GET /restaurants`, поиск, страница меню | Критерий № 2 |
| 4. Меню менеджера | CRUD блюд, профиль ресторана, переключатель приёма | Менеджер меняет меню, чужое блюдо → `404` |
| 5. Корзина | Все `/cart*`, диалог смены ресторана, `problems` | Сценарии A и C, критерии № 3–4 |
| 6. Оформление заказа | `POST /orders` со снимками, идемпотентностью и блокировками; страницы checkout, заказ, история | Сценарии B и F, критерии № 5–7, № 11 |
| 7. Обработка заказа | `order_state.py`, `POST /manager/orders/{id}/status`, отмена клиентом, доска менеджера, polling | Сценарии D и E, критерии № 8–10, № 12, конкурентные тесты |
| 8. Администрирование | Рестораны, назначение менеджеров, блокировка пользователей | Критерий № 13 |
| 9. Шлифовка | Адаптивность, тексты ошибок, пустые состояния, rate limit, логи | Lighthouse ≥ 90 по Accessibility |
| 10. Сдача | Playwright по A–F, README (запуск + руководство), документ допущений (раздел 3), репетиция демо (17.4) | Все 13 критериев зелёные, все 4 артефакта раздела 7 PRD готовы |

Этапы 3 и 4 можно делать параллельно; этапы 5 → 6 → 7 — строго последовательно, потому что каждый опирается на предыдущий.

## 20. Трассировка требований и расширения

### 20.1 Где реализовано каждое требование PRD

| Требование | Данные | API | Логика и проверки | Экран |
| --- | --- | --- | --- | --- |
| FR-1 Учётная запись и профиль | `users`, `refresh_tokens` | 9.2 | 8.1–8.4 | `/login`, `/register`, `/profile` |
| FR-2 Поиск ресторанов | `restaurants` | 9.3 | A6 | `/`, `/restaurants/:id` |
| FR-3 Меню и корзина | `dishes`, `carts`, `cart_items` | 9.4 | 10.1, 11.1, 12.4 | `/cart` |
| FR-4 Оформление заказа | `orders`, `order_items` | 9.5 | 10.2, 12.2–12.3 | `/checkout` |
| FR-5 Обработка и отслеживание | `orders.status`, `order_status_events` | 9.5, 9.6 | 7, 10.3–10.4, 12.1, 13 | `/orders/:id`, `/manager/orders` |
| FR-6 История заказов | `orders`, `order_items` | 9.5 | Снимок (6.3) | `/orders` |
| FR-7 Управление рестораном | `restaurants`, `dishes` | 9.6 | A8, 8.3 | `/manager/menu`, `/manager/restaurant` |
| FR-8 Администрирование | `restaurants.is_active`, `restaurant_managers`, `users.is_active` | 9.7 | A4, A7, 10.5 | `/admin/*` |

### 20.2 Как дизайн выдержит необязательные расширения PRD

| Расширение | Что добавить | Что не меняется |
| --- | --- | --- |
| Часы работы ресторана | Таблица `opening_hours (restaurant_id, weekday, opens, closes)`; `can_order` учитывает текущее время | Автомат заказа, API корзины |
| Оценка времени приготовления | Поле `estimated_ready_at` в `orders`, задаётся при ACCEPTED | Переходы |
| Отзывы | Таблица `reviews (order_id UNIQUE, rating, text)`, только для COMPLETED | Заказы |
| Промокоды | Таблица `discount_codes`; в `orders` — `subtotal_minor`, `discount_minor`; `calculate_total` получает скидку | Снимок позиций |
| Заказ на время | Поле `scheduled_for`; список менеджера сортируется по нему | Переходы |
| Push-обновления | SSE + `LISTEN/NOTIFY` (раздел 13) | REST API |

### 20.3 Открытые вопросы к преподавателю

- Подтвердить допущение A1: каталог доступен без входа, корзина — только после входа.
- Подтвердить A7: можно ли доводить до конца заказы деактивированного ресторана или их нужно отклонять автоматически.
- Нужна ли реальная деплой-среда или достаточно запуска на localhost через Docker Compose.
