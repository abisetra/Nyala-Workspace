#!/usr/bin/env bash
# Tarik salinan database + lampiran dari VPS produksi ke laptop.
#
#   ./pull-prod-db.sh
#
# Memakai `sqlite3 .backup` (BUKAN cp/scp file mentah): produksi berjalan
# dengan WAL, sehingga file .sqlite saja bisa kehilangan data terbaru yang
# masih di nyalaos.sqlite-wal. Snapshot .backup konsisten.
#
# File lama di server/db/nyalaos.sqlite otomatis diarsipkan ke backups-local/
# sebelum ditimpa.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

VPS="${VPS:-vps-nyala}"
REMOTE_APP="${REMOTE_APP:-/opt/nyala-workspace}"
STAMP="$(date '+%Y-%m-%d-%H%M')"
mkdir -p backups-local

echo "==> Snapshot DB di $VPS"
ssh -o BatchMode=yes "$VPS" bash -s <<EOF
set -e
sqlite3 $REMOTE_APP/server/db/nyalaos.sqlite ".backup '/tmp/nyalaos-prod-$STAMP.sqlite'"
sqlite3 /tmp/nyalaos-prod-$STAMP.sqlite "PRAGMA integrity_check;"
tar -czf /tmp/nyala-uploads-$STAMP.tar.gz -C $REMOTE_APP uploads
ls -lh /tmp/nyalaos-prod-$STAMP.sqlite /tmp/nyala-uploads-$STAMP.tar.gz
EOF

if [ -f server/db/nyalaos.sqlite ]; then
  cp server/db/nyalaos.sqlite "backups-local/nyalaos-sebelum-pull-$STAMP.sqlite"
  echo "==> DB lama diarsipkan: backups-local/nyalaos-sebelum-pull-$STAMP.sqlite"
fi

echo "==> Unduh ke laptop"
scp -q -o BatchMode=yes "$VPS:/tmp/nyalaos-prod-$STAMP.sqlite" server/db/nyalaos.sqlite
scp -q -o BatchMode=yes "$VPS:/tmp/nyala-uploads-$STAMP.tar.gz" "backups-local/nyala-uploads-$STAMP.tar.gz"

echo "==> Ekstrak lampiran ke uploads/"
mkdir -p uploads
tar -xzf "backups-local/nyala-uploads-$STAMP.tar.gz" -C .

# Bersihkan file sementara di VPS
ssh -o BatchMode=yes "$VPS" "rm -f /tmp/nyalaos-prod-$STAMP.sqlite /tmp/nyala-uploads-$STAMP.tar.gz" || true

echo "==> Verifikasi"
sqlite3 server/db/nyalaos.sqlite "PRAGMA integrity_check;"
sqlite3 server/db/nyalaos.sqlite \
  "SELECT 'pm_tasks', COUNT(*) FROM pm_tasks UNION ALL SELECT 'members', COUNT(*) FROM members UNION ALL SELECT 'okr_key_results', COUNT(*) FROM okr_key_results;"
echo "==> Selesai: server/db/nyalaos.sqlite + uploads/ ($(find uploads -type f | wc -l | tr -d ' ') berkas)"
