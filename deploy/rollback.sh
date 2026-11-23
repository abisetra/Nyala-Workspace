#!/usr/bin/env bash
# Rollback produksi ke tag (atau branch) tertentu lewat GitHub Actions.
#
#   ./deploy/rollback.sh v2.1.0        # kembali ke rilis sebelumnya
#   ./deploy/rollback.sh main          # maju lagi ke main
#
# Data tidak tersentuh: server/db/ dan uploads/ di-bind-mount dan tidak
# di-track git, jadi checkout tag lama hanya mengganti kode.
set -euo pipefail

REF="${1:-}"
if [ -z "$REF" ]; then
  echo "Pakai: ./deploy/rollback.sh <tag|branch>"
  echo
  echo "Tag yang tersedia:"
  git tag -l 'v*' --sort=-v:refname | head -10 | sed 's/^/  /'
  exit 1
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if ! command -v gh >/dev/null 2>&1; then
  echo "gh CLI wajib untuk rollback. Install: brew install gh && gh auth login"
  exit 1
fi

echo "==> Deploy ulang ref: $REF"
gh workflow run deploy.yml -f "ref=$REF"

sleep 8
RUN="$(gh run list --workflow=deploy.yml --limit=1 --json databaseId --jq '.[0].databaseId')"
echo "==> Run $RUN — memantau..."
gh run watch "$RUN" --exit-status || {
  echo "Rollback GAGAL. Cek log: gh run view $RUN --log"; exit 1;
}

echo "==> Produksi sekarang berjalan di ref: $REF"
curl -s -o /dev/null -w "   UI=%{http_code}\n" https://workspace.nyalanesia.id/
curl -s -o /dev/null -w "   API=%{http_code} (401 = benar)\n" https://workspace.nyalanesia.id/api/session
