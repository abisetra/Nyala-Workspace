#!/usr/bin/env bash
set -e
CD="E:/workspace.nyalanesia.id/workspace.nyalanesia.id"
cd "$CD"

OBJ=obj_revenue
COOKIE="Cookie: nyalaos_session=devadm"
URL="http://localhost:5370/api/okr/key-results"

buat () {
  curl -s -X POST -H "$COOKIE" -H "Content-Type: application/json" -d "$1" "$URL" | head -c 120
  echo
}

echo "=== 1) 1 Atau 0 (kirim target 99) ==="
buat "{\"objective_id\":\"$OBJ\",\"name\":\"UJI-1ATAU0\",\"leader_id\":\"u1\",\"tipe_okr\":\"1 Atau 0\",\"qty_target\":99,\"qty_result\":1,\"bobot\":1,\"start_date\":\"2026-07-01\",\"due_date\":\"2026-07-31\"}"

echo "=== 2) %check (3 item, 2 selesai) ==="
buat "{\"objective_id\":\"$OBJ\",\"name\":\"UJI-CHECK\",\"leader_id\":\"u1\",\"tipe_okr\":\"%check\",\"checklist\":[{\"id\":\"a\",\"label\":\"a\",\"done\":true},{\"id\":\"b\",\"label\":\"b\",\"done\":true},{\"id\":\"c\",\"label\":\"c\",\"done\":false}],\"bobot\":1,\"start_date\":\"2026-07-01\",\"due_date\":\"2026-07-31\"}"

echo "=== 3) waktu (10 hari) ==="
buat "{\"objective_id\":\"$OBJ\",\"name\":\"UJI-WAKTU\",\"leader_id\":\"u1\",\"tipe_okr\":\"waktu\",\"durasi_hari\":10,\"bobot\":1,\"start_date\":\"2026-07-01\",\"due_date\":\"2026-07-31\"}"

echo "=== 4) Kuantitas Cap 150% (30/20) ==="
buat "{\"objective_id\":\"$OBJ\",\"name\":\"UJI-CAP150\",\"leader_id\":\"u1\",\"tipe_okr\":\"Kuantitas\",\"capping_point\":\"Cap 150%\",\"qty_target\":20,\"qty_result\":30,\"bobot\":1,\"start_date\":\"2026-07-01\",\"due_date\":\"2026-07-31\"}"

echo "=== 5) tipe lama Cap 100% (harus jadi Kuantitas + cap 100) ==="
buat "{\"objective_id\":\"$OBJ\",\"name\":\"UJI-LEGACY\",\"leader_id\":\"u1\",\"tipe_okr\":\"Cap 100%\",\"qty_target\":100,\"qty_result\":250,\"bobot\":1,\"start_date\":\"2026-07-01\",\"due_date\":\"2026-07-31\"}"

echo "=== hasil di DB ==="
docker compose exec -T api node -e "
const D=require('better-sqlite3');const db=new D('/app/server/db/nyalaos.sqlite');
const rows = db.prepare(\"SELECT name,tipe_okr,capping_point,qty_target,qty_result,durasi_hari,checklist FROM okr_key_results WHERE name LIKE 'UJI-%' ORDER BY name\").all();
rows.forEach(r => console.log(r.name.padEnd(12), '| tipe:', String(r.tipe_okr).padEnd(11), '| cap:', String(r.capping_point).padEnd(9), '| target:', r.qty_target, '| hasil:', r.qty_result, '| durasi:', r.durasi_hari, '| item:', r.checklist ? JSON.parse(r.checklist).length : 0));
"

echo "=== persen menurut service (lewat ringkasan publik) ==="
curl -s "http://localhost:5370/api/public/okr-summary" | python -c "
import json,sys
d=json.load(sys.stdin)
for o in d['rincian']:
    for kr in o['keyResults']:
        if kr['name'].startswith('UJI-'):
            print(kr['name'].ljust(12), '->', str(kr['percent']) + '%')
"

echo "=== bersihkan data uji ==="
docker compose exec -T api node -e "
const D=require('better-sqlite3');const db=new D('/app/server/db/nyalaos.sqlite');
console.log('dihapus:', db.prepare(\"DELETE FROM okr_key_results WHERE name LIKE 'UJI-%'\").run().changes);
"
curl -s "http://localhost:5370/api/public/okr-summary" | python -c "
import json,sys
d=json.load(sys.stdin)
print('rata-rata setelah bersih:', d['average'], '% | objective:', d['objectives'], '| KR:', d['keyResults'])
"
