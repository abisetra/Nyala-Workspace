#!/usr/bin/env bash
# Deploy / update Nyala Workspace di VPS.
#
# Jalankan DI VPS, dari folder project:
#   cd /opt/nyala-workspace && ./deploy/deploy-vps.sh
#
# Skrip ini idempoten: boleh dijalankan berulang untuk update.
# Database (server/db/) dan uploads TIDAK pernah ditimpa karena di-bind-mount
# dan hanya berisi data yang dikirim manual.

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-5373}"
DOMAIN="${DOMAIN:-workspace.nyalanesia.id}"

cd "$APP_DIR"
echo "==> Deploy dari $APP_DIR"

# 1) Pastikan folder data ada
mkdir -p server/db server/db/backups uploads/pm-attachments

# 2) Backup database sebelum build/restart
if [ -f server/db/nyalaos.sqlite ]; then
  STAMP="$(date +%F-%H%M)"
  cp server/db/nyalaos.sqlite "server/db/backups/predeploy-$STAMP.sqlite"
  echo "==> Backup DB: server/db/backups/predeploy-$STAMP.sqlite"
fi

# 3) Build & jalankan
docker compose -f docker-compose.prod.yml up -d --build

# 4) Tunggu sehat
echo -n "==> Menunggu container sehat"
for i in $(seq 1 40); do
  STATUS="$(docker inspect -f '{{.State.Health.Status}}' nyala-api 2>/dev/null || echo starting)"
  if [ "$STATUS" = "healthy" ]; then echo " OK"; break; fi
  if [ "$i" -eq 40 ]; then echo " GAGAL"; docker logs --tail 40 nyala-api; exit 1; fi
  echo -n "."
  sleep 3
done

# 5) Cek endpoint
echo "==> Cek http://127.0.0.1:$PORT"
code_ui=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")
code_api=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/session")
echo "    UI=$code_ui  API=$code_api (401 = benar, belum login)"
[ "$code_ui" = "200" ] || { echo "UI tidak 200"; exit 1; }
[ "$code_api" = "401" ] || { echo "API tidak 401"; exit 1; }

# 6) Cek domain (kalau DNS & nginx sudah siap)
if command -v getent >/dev/null && getent hosts "$DOMAIN" >/dev/null; then
  echo -n "==> Cek https://$DOMAIN : "
  curl -s -o /dev/null -w '%{http_code}\n' "https://$DOMAIN" || true
fi

# Peringatan dini: lampiran yang catatannya ada tetapi berkasnya hilang.
echo "==> Cek kelengkapan berkas lampiran"
docker exec -w /app/server nyala-api node scripts/check-missing-attachments.js 2>/dev/null ||   echo "    PERINGATAN: ada lampiran tanpa berkas fisik di server (lihat daftar di atas)."

echo "==> Selesai. Log: docker logs -f nyala-api"
