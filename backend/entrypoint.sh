#!/bin/sh
set -e

alembic upgrade head
if [ -f app/seed.py ]; then
  python -m app.seed
fi
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers
