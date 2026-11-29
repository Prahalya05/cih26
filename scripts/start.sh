#!/bin/sh
# Container start (Step 13.2): bring the database up to date, load the knowledge base, start the server.
set -e

attempt=1
max_attempts=5
retry_delay="${MIGRATE_RETRY_DELAY:-10}"
while [ "$attempt" -le "$max_attempts" ]; do
  if err=$(python scripts/migrate.py 2>&1); then
    printf '%s\n' "$err"
    break
  fi
  printf 'migrate.py attempt %d/%d failed: %s\n' "$attempt" "$max_attempts" "$err" >&2
  if [ "$attempt" -eq "$max_attempts" ]; then
    exit 1
  fi
  attempt=$((attempt + 1))
  sleep "$retry_delay"
done

python scripts/load_kb.py
cd apps/api
# --proxy-headers: the host's load balancer terminates HTTPS in front of us.
exec python -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" --proxy-headers --forwarded-allow-ips '*' --no-access-log
