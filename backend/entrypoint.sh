#!/bin/sh
set -e

alembic upgrade head
if [ -f app/seed.py ]; then
  python -m app.seed
fi
# The API is reachable only through nginx, so its X-Forwarded-For is trusted (real client IP
# for the login rate limit); the JSON access log replaces uvicorn's own
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 \
  --proxy-headers --forwarded-allow-ips="*" --no-access-log
