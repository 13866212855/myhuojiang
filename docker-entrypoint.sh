#!/bin/sh
set -e

DATA_DIR="${DATA_DIR:-/app/data}"
mkdir -p "$DATA_DIR"

if [ "$(id -u)" = "0" ]; then
  chown nextjs:nodejs "$DATA_DIR" 2>/dev/null || true
  exec setpriv --reuid=1001 --regid=1001 --init-groups "$@"
fi

exec "$@"
