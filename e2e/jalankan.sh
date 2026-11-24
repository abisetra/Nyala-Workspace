#!/usr/bin/env bash
# Jalankan seluruh pengujian E2E.
#
#   ./e2e/jalankan.sh                 # semua skenario, headless
#   ./e2e/jalankan.sh --headed        # tampilkan browser
#   ./e2e/jalankan.sh tests/02-*      # satu berkas saja
#
# Laporan: e2e/laporan/html (buka dengan `npm --prefix e2e run report`)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

NODE20="${NVM_DIR:-$HOME/.nvm}/versions/node/v20.20.2/bin"
[ -d "$NODE20" ] && export PATH="$NODE20:$PATH"

[ -d node_modules/@playwright/test ] || PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-audit --no-fund
chmod +x scripts/mulai-server.sh

exec npx playwright test "$@"
