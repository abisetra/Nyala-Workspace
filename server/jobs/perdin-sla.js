import { db } from "../db/connection.js";
import { configPerdin } from "../services/perdin-workflow.js";
import { ambilPengajuan } from "../db/perdin.js";
import { kabariPerdin } from "../services/perdin-notifikasi.js";

/**
 * Pengingat SLA tahap approval Perdin.
 *
 * Jalan sekali sehari (lihat server/index.js). Hari kerja = Senin–Jumat,
 * dikurangi tanggal di system_config perdin.holidays. Satu pengajuan hanya
 * dikirimi pengingat sekali per hari per penanggung jawab.
 *
 * Uji tanpa mengirim: `npm run perdin:sla -- --dry`
 */

const TAHAP = ["pic_confirm", "hcga_review", "vp_review", "director_review"];

function tanggalLokal(waktu = Date.now()) {
  const d = new Date(waktu);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hariKerjaSejak(mulai, holidays) {
  if (!mulai) return 0;
  const libur = new Set(Array.isArray(holidays) ? holidays : []);
  let jumlah = 0;
  const cursor = new Date(mulai);
  cursor.setHours(0, 0, 0, 0);
  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);

  while (cursor < hariIni) {
    cursor.setDate(cursor.getDate() + 1);
    const hari = cursor.getDay(); // 0 = Minggu, 6 = Sabtu
    if (hari === 0 || hari === 6) continue;
    if (libur.has(tanggalLokal(cursor.getTime()))) continue;
    jumlah += 1;
  }
  return jumlah;
}

function penanggungJawab(pengajuan, cfg) {
  switch (pengajuan.status) {
    case "pic_confirm":
      return [pengajuan.pic_id];
    case "hcga_review":
      return db
        .prepare("SELECT id FROM members WHERE is_hr = 1 AND is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
        .all()
        .map((r) => r.id)
        .filter((id) => id !== pengajuan.pic_id && id !== pengajuan.created_by);
    case "vp_review":
      return [pengajuan.vp_project_id];
    case "director_review":
      return (cfg.final_approver_ids || []).filter(
        (id) => id !== pengajuan.pic_id && id !== pengajuan.created_by
      );
    default:
      return [];
  }
}

function sudahDikirimHariIni(requestId) {
  const awalHari = new Date();
  awalHari.setHours(0, 0, 0, 0);
  return !!db
    .prepare(
      "SELECT 1 FROM notifications WHERE type = 'perdin_sla_overdue' AND link = ? AND created_at >= ? LIMIT 1"
    )
    .get(`#perdin:${requestId}`, awalHari.getTime());
}

export function checkPerdinSla({ dry = false } = {}) {
  const cfg = configPerdin();
  const sla = cfg.sla_days || {};
  const baris = db
    .prepare(
      `SELECT id, code, status, stage_entered_at, pic_id, created_by, vp_project_id
         FROM travel_requests
        WHERE deleted_at IS NULL AND status IN (${TAHAP.map(() => "?").join(",")})`
    )
    .all(...TAHAP);

  let terlapor = 0;
  let terkirim = 0;

  for (const r of baris) {
    const batas = Number(sla[r.status] || 0);
    if (!batas) continue;
    const lewat = hariKerjaSejak(r.stage_entered_at, cfg.holidays);
    if (lewat <= batas) continue;

    terlapor += 1;
    const penerima = penanggungJawab(r, cfg);
    if (!penerima.length) continue;
    if (!dry && sudahDikirimHariIni(r.id)) continue;

    const lengkap = ambilPengajuan(r.id);
    if (!lengkap) continue;

    if (dry) {
      console.log(
        `[perdin-sla][dry] ${r.code} tahap ${r.status} ${lewat} hari kerja (SLA ${batas}) → ${penerima.join(", ")}`
      );
      continue;
    }

    kabariPerdin("sla_overdue", lengkap, { penerimaIds: penerima, tahap: r.status });
    terkirim += 1;
  }

  console.log(`[perdin-sla] ${dry ? "(dry) " : ""}${terlapor} pengajuan melewati SLA, ${terkirim} notifikasi terkirim`);
  return { terlapor, terkirim };
}

if (process.argv.includes("--dry") || process.argv[1]?.endsWith("perdin-sla.js")) {
  checkPerdinSla({ dry: process.argv.includes("--dry") });
}
