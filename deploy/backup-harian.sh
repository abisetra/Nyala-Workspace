#!/usr/bin/env bash
# Backup harian database Nyala Workspace (dipanggil systemd timer
# nyala-backup.timer). Hasil: server/db/backups/harian-<waktu>.sqlite.gz,
# rotasi 14 hari (RETENSI_HARI).
#
# Salinan ke luar VPS (sangat disarankan): set BACKUP_REMOTE ke tujuan rclone,
# mis. "gdrive:nyala-backup", di /etc/default/nyala-backup. Tanpa itu backup
# hanya ada di disk VPS yang sama dengan database.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/nyala-workspace}"
cd "$APP_DIR"

docker exec -e RETENSI_HARI="${RETENSI_HARI:-14}" -w /app/server nyala-api node scripts/backup-db.js

if [ -n "${BACKUP_REMOTE:-}" ]; then
  if command -v rclone >/dev/null; then
    TERBARU="$(ls -t server/db/backups/harian-*.sqlite.gz | head -1)"
    rclone copy "$TERBARU" "$BACKUP_REMOTE" && echo "[backup] disalin ke $BACKUP_REMOTE"
  else
    echo "[backup] PERINGATAN: BACKUP_REMOTE diset tetapi rclone tidak terpasang" >&2
    exit 1
  fi
fi
