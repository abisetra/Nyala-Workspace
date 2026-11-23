#!/usr/bin/env bash
# Auto-update berbasis tarikan (tanpa GitHub Secrets).
#
# Dipasang di VPS sebagai systemd timer: tiap 2 menit mengecek origin/main,
# kalau ada commit baru -> git pull + build + restart. Kalau tidak ada
# perubahan, tidak melakukan apa pun (murah).
#
# Pasang:
#   chmod +x /opt/nyala-workspace/deploy/auto-update.sh
#   cp /opt/nyala-workspace/deploy/nyala-autoupdate.service /etc/systemd/system/
#   cp /opt/nyala-workspace/deploy/nyala-autoupdate.timer   /etc/systemd/system/
#   systemctl daemon-reload && systemctl enable --now nyala-autoupdate.timer

set -euo pipefail

# DINONAKTIFKAN sejak 2.3.0: deploy hanya lewat GitHub Actions, yang
# menjalankan build + smoke test lebih dulu (gerbang uji). Auto-update ini
# men-deploy tanpa uji, jadi berhenti di sini kecuali dinyalakan eksplisit.
# Matikan timer-nya di VPS:  systemctl disable --now nyala-autoupdate.timer
if [ "${AUTO_UPDATE_AKTIF:-0}" != "1" ]; then
  exit 0
fi

APP_DIR="${APP_DIR:-/opt/nyala-workspace}"
BRANCH="${BRANCH:-main}"
LOG="${LOG:-/var/log/nyala-autoupdate.log}"

cd "$APP_DIR"

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }

# Harus repo git
if [ ! -d .git ]; then
  log "BUKAN repo git di $APP_DIR — auto-update dilewati"
  exit 0
fi

SEBELUM="$(git rev-parse HEAD)"
git fetch --quiet origin "$BRANCH"
SESUDAH="$(git rev-parse "origin/$BRANCH")"

if [ "$SEBELUM" = "$SESUDAH" ]; then
  exit 0   # tidak ada perubahan; jangan berisik di log
fi

log "commit baru ${SEBELUM:0:7} -> ${SESUDAH:0:7}, mulai deploy"

# File yang diubah tidak boleh menimpa data: server/db & uploads di-ignore.
git reset --hard "origin/$BRANCH"

chmod +x deploy/deploy-vps.sh
if ./deploy/deploy-vps.sh >>"$LOG" 2>&1; then
  log "deploy sukses (${SESUDAH:0:7})"
else
  log "DEPLOY GAGAL (${SESUDAH:0:7}) — cek: docker logs nyala-api"
  exit 1
fi
