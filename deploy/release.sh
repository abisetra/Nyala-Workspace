#!/usr/bin/env bash
# Rilis baru: beri tag, push, lalu tunggu deploy di GitHub Actions.
#
#   ./deploy/release.sh 2.1.1 "perbaikan header mobile"
#
# Alur: commit di main -> tag v2.1.1 -> push main + tag -> Actions deploy.
# Tag jadi titik rollback: kapan pun bisa di-deploy ulang lewat rollback.sh.
set -euo pipefail

VERSI="${1:-}"
PESAN="${2:-}"
if [ -z "$VERSI" ]; then
  echo "Pakai: ./deploy/release.sh <versi tanpa v> [pesan]"
  echo "Contoh: ./deploy/release.sh 2.1.1 \"perbaikan header mobile\""
  exit 1
fi
TAG="v${VERSI#v}"

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# 1. Pastikan tidak ada perubahan yang belum di-commit dan kita di main.
if [ -n "$(git status --porcelain)" ]; then
  echo "Masih ada perubahan belum di-commit:"; git status --short; exit 1
fi
CABANG="$(git rev-parse --abbrev-ref HEAD)"
if [ "$CABANG" != "main" ]; then
  echo "Rilis hanya dari branch main (sekarang: $CABANG)"; exit 1
fi

# 2. Tag tidak boleh sudah dipakai.
if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  echo "Tag $TAG sudah ada. Pilih nomor versi lain."; exit 1
fi

git fetch --tags --quiet origin

# 3. Uji cepat sebelum produksi disentuh (opsional bila server lokal mati).
if [ "${SKIP_SMOKE:-0}" != "1" ]; then
  echo "==> Smoke test API"
  # Kalau stack Docker lokal hidup, jalankan di dalam container: skrip smoke
  # menulis ke SQLite, dan menulis DB yang sama dari host saat container
  # berjalan bisa memicu SQLITE_IOERR_SHORT_READ.
  if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "nyala-api-local"; then
    docker exec nyala-api-local sh -c "cd /app/server && npm run smoke" || {
      echo "Smoke test gagal. Perbaiki dulu, atau jalankan dengan SKIP_SMOKE=1."; exit 1;
    }
  else
    npm --prefix server run smoke || {
      echo "Smoke test gagal. Perbaiki dulu, atau jalankan dengan SKIP_SMOKE=1."; exit 1;
    }
  fi
fi

# 4. Tag + push (push ini yang memicu deploy).
git tag -a "$TAG" -m "$TAG${PESAN:+ — $PESAN}"
echo "==> Push main + $TAG"
git push origin main
git push origin "$TAG"

# 5. Tunggu hasil deploy di Actions.
if command -v gh >/dev/null 2>&1; then
  echo "==> Menunggu workflow deploy..."
  sleep 5
  gh run watch "$(gh run list --workflow=deploy.yml --limit=1 --json databaseId --jq '.[0].databaseId')" --exit-status \
    || { echo "Deploy GAGAL. Rollback: ./deploy/rollback.sh <tag-sebelumnya>"; exit 1; }
  echo "==> $TAG ter-deploy."
else
  echo "gh CLI tidak ada — pantau manual di tab Actions."
fi
