#!/usr/bin/env bash
# Jalankan Nyala Workspace di laptop (DB hasil salinan produksi).
#
#   ./dev-local.sh              -> API :5170 + UI :5173
#   CTRL+C                      -> kedua proses berhenti
#
# Node 20 wajib: better-sqlite3 11.x tidak bisa dikompilasi di Node 26
# (mesin ini default-nya Node 26), jadi skrip memakai nvm use 20.20.2
# yang sama persis dengan versi Node di container produksi.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
# shellcheck disable=SC1091
. "$NVM_DIR/nvm.sh"
nvm use 20.20.2 >/dev/null 2>&1 || { echo "Node 20.20.2 belum ada. Jalankan: nvm install 20.20.2"; exit 1; }

if [ ! -f server/db/nyalaos.sqlite ]; then
  echo "DB belum ada. Ambil dulu dari produksi: ./pull-prod-db.sh"
  exit 1
fi

[ -d server/node_modules ] || { echo "==> install server"; npm --prefix server install; }
[ -d client/node_modules ] || { echo "==> install client"; npm --prefix client install; }

echo "==> API  http://localhost:5170"
echo "==> UI   http://localhost:5173"
echo "==> DB   server/db/nyalaos.sqlite ($(du -h server/db/nyalaos.sqlite | cut -f1))"

# Vite jalan di :5173 dan bukan bagian ALLOWED_ORIGINS bawaan app.js, sehingga
# login dari browser ditolak 403 "Origin tidak diizinkan" (curl lolos karena
# tidak mengirim header Origin). Set eksplisit untuk mode dev.
export ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-http://localhost:5173,http://127.0.0.1:5173,http://localhost:5170,http://127.0.0.1:5170}"

node server/index.js &
API_PID=$!
npm --prefix client run dev --silent &
UI_PID=$!

cleanup() {
  echo
  echo "==> menghentikan..."
  kill "$API_PID" "$UI_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

wait -n "$API_PID" "$UI_PID" 2>/dev/null || wait "$API_PID" || true
