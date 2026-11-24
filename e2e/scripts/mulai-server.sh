#!/usr/bin/env bash
# Menyalakan server Nyala Workspace KHUSUS UJI untuk Playwright (webServer).
#
#   1. build klien (client/dist) — UI disajikan server yang sama, persis produksi
#   2. buat ulang database uji kosong di e2e/.data/e2e.sqlite + akun uji
#   3. jalankan API + UI di port E2E_PORT (bawaan 5199)
#
# Tidak pernah memakai server/db/nyalaos.sqlite (salinan produksi).
set -euo pipefail

AKAR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
E2E="$AKAR/e2e"
PORT="${E2E_PORT:-5199}"
DB="${E2E_DB:-$E2E/.data/e2e.sqlite}"

# Node 20 wajib (better-sqlite3 dikompilasi untuk Node 20, sama dengan produksi).
NODE20="${NVM_DIR:-$HOME/.nvm}/versions/node/v20.20.2/bin"
[ -d "$NODE20" ] && export PATH="$NODE20:$PATH"
case "$(node -v)" in
  v20.*) ;;
  *) echo "[e2e] butuh Node 20 (dapat $(node -v)). Jalankan: nvm install 20.20.2" >&2; exit 1 ;;
esac

if [ "${E2E_LEWATI_BUILD:-0}" != "1" ]; then
  echo "[e2e] build klien..."
  npm run build --prefix "$AKAR/client" --silent >/dev/null
fi

echo "[e2e] menyiapkan database uji..."
(cd "$AKAR/server" && IZINKAN_FIXTURE=1 DB_PATH="$DB" node "$E2E/scripts/siapkan-db.mjs")

CHROME_MAC="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -z "${CHROME_PATH:-}" ] && [ -x "$CHROME_MAC" ] && export CHROME_PATH="$CHROME_MAC"

cd "$AKAR/server"
export DB_PATH="$DB" PORT="$PORT" SERVE_CLIENT=1 TZ="${TZ:-Asia/Jakarta}"
export ALLOWED_ORIGINS="http://localhost:$PORT,http://127.0.0.1:$PORT"
echo "[e2e] server uji: http://localhost:$PORT"
exec node index.js
