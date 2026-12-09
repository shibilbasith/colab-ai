#!/usr/bin/env bash
#
# run.sh — start Colab AI locally.
#
#   ./run.sh            API (:3001) + Vite (:5173), watch mode  [default]
#   ./run.sh dev        same as above
#   ./run.sh api        only the API / collaboration server
#   ./run.sh web        only Vite
#   ./run.sh build      typecheck + production bundle into dist/
#   ./run.sh start      production: serve dist/ from the API process
#   ./run.sh migrate    apply Prisma migrations (prisma migrate dev)
#   ./run.sh studio     open Prisma Studio
#
set -euo pipefail
cd "$(dirname "$0")"

CMD="${1:-dev}"

die() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }
note() { printf '\033[36m%s\033[0m\n' "$*"; }

# --- preflight -------------------------------------------------------------

node -e 'process.exit(process.versions.node.split(".").map(Number)[0] >= 22 ? 0 : 1)' \
  || die "Node 22+ required (found $(node -v)). Try: nvm use 22"

[ -d node_modules ] || { note "node_modules missing — installing…"; npm install; }

if [ ! -f .env ]; then
  die ".env missing. Run: cp .env.example .env  and fill DATABASE_URL + JWT_SECRET"
fi

grep -q '^DATABASE_URL=' .env || die "DATABASE_URL not set in .env"
grep -q '^JWT_SECRET=' .env   || die "JWT_SECRET not set in .env — generate one with:
  node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\""

# Is the database actually listening? Parse host:port out of DATABASE_URL.
db_url=$(grep -m1 '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"'"'")
db_hostport=$(sed -E 's#^[a-z]+://[^@]*@([^/?]+).*#\1#' <<<"$db_url")
db_host=${db_hostport%%:*}
db_port=${db_hostport##*:}
[ "$db_port" = "$db_host" ] && db_port=5432

if ! timeout 3 bash -c "cat < /dev/null > /dev/tcp/$db_host/$db_port" 2>/dev/null; then
  die "No PostgreSQL listening on $db_host:$db_port — start it first (e.g. sudo systemctl start postgresql)"
fi

# Prisma client is generated on postinstall, but regenerate if the schema moved.
[ -d node_modules/.prisma/client ] || { note "Generating Prisma client…"; npx prisma generate; }

# Port 3001 / 5173 already taken? Say so plainly instead of failing cryptically.
port_busy() { timeout 1 bash -c "cat < /dev/null > /dev/tcp/127.0.0.1/$1" 2>/dev/null; }
case "$CMD" in
  dev|api)  port_busy 3001 && die "Port 3001 is already in use — another API instance is running." ;;
esac
case "$CMD" in
  dev|web)  port_busy 5173 && die "Port 5173 is already in use — another Vite instance is running." ;;
esac

# --- run -------------------------------------------------------------------

case "$CMD" in
  dev)
    note "API  → http://localhost:3001"
    note "App  → http://localhost:5173"
    exec npm run dev
    ;;
  api)     exec npm run dev:api ;;
  web)     exec npm run dev:web ;;
  build)   exec npm run build ;;
  start)   npm run build && exec npm start ;;
  migrate) exec npm run db:migrate ;;
  studio)  exec npm run db:studio ;;
  *)       die "Unknown command: $CMD (try: dev, api, web, build, start, migrate, studio)" ;;
esac
