/**
 * Sumber tunggal data dashboard OKR.
 *
 * Dipakai bersama oleh endpoint internal (`/api/okr/periods/active`) dan
 * endpoint publik untuk landing page (`/api/public/okr-summary`), supaya angka
 * di halaman publik selalu sama dengan yang dilihat pengguna setelah login.
 */
import { db } from "../db/connection.js";
import { getActiveOKRPeriod } from "../db/settings.js";

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** Periode OKR yang sedang aktif (dipakai di seluruh aplikasi). */
export function resolveActivePeriod() {
  // Sumber utama: periode yang dipilih admin sebagai "OKR aktif"
  // (system_settings.active_okr_period) — sama dengan yang dipakai dashboard.
  const dipilih = getActiveOKRPeriod();
  if (dipilih) return dipilih;

  const aktif = db
    .prepare(
      `SELECT * FROM okr_periods
        WHERE status = 'active'
        ORDER BY year DESC, date(start_date) DESC
        LIMIT 1`
    )
    .get();
  if (aktif) return aktif;

  // Tidak ada yang berstatus aktif: pakai periode yang mencakup hari ini.
  const hariIni = new Date().toISOString().slice(0, 10);
  return (
    db
      .prepare(
        `SELECT * FROM okr_periods
          WHERE date(start_date) <= date(?) AND date(due_date) >= date(?)
          ORDER BY date(start_date) DESC
          LIMIT 1`
      )
      .get(hariIni, hariIni) || null
  );
}

/** Persentase capaian satu key result (0–100, dibatasi). */
const TIPE_DIDUKUNG = ["Kuantitas", "%progress", "1 Atau 0", "%check", "waktu"];

/** Tipe lama "Cap 100%" diperlakukan seperti Kuantitas. */
export function tipeNormal(tipe) {
  const t = String(tipe || "Kuantitas").trim();
  if (t === "Cap 100%" || t === "Kualitas" || t === "Biner") return "Kuantitas";
  if (t.toLowerCase() === "check") return "%check";
  if (t.toLowerCase() === "waktu") return "waktu";
  return TIPE_DIDUKUNG.includes(t) ? t : "Kuantitas";
}

/** Batas maksimum persen sesuai capping_point (null = tanpa batas). */
export function batasCapping(cappingPoint) {
  const cap = String(cappingPoint || "").toLowerCase();
  const angka = ["200", "150", "125", "100"].find((n) => cap.includes("cap") && cap.includes(n));
  return angka ? Number(angka) : null;
}

/** Item checklist KR (aman untuk string JSON maupun array). */
export function daftarChecklist(kr) {
  const mentah = kr?.checklist;
  if (!mentah) return [];
  if (Array.isArray(mentah)) return mentah;
  try {
    const hasil = JSON.parse(mentah);
    return Array.isArray(hasil) ? hasil : [];
  } catch {
    return [];
  }
}

/** Hari berjalan sejak start_date (inklusif). */
export function hariBerjalan(kr, hariIni = new Date()) {
  if (!kr?.start_date) return 0;
  const mulai = new Date(kr.start_date);
  if (Number.isNaN(mulai.getTime())) return 0;
  return Math.max(0, Math.floor((hariIni.getTime() - mulai.getTime()) / 86400000) + 1);
}

/** Persen capaian KR sesuai tipe & aturan capping. */
export function persenKR(kr) {
  const tipe = tipeNormal(kr.tipe_okr);

  if (tipe === "1 Atau 0") {
    // target hanya 1 atau 0 (sudah / belum)
    return Number(kr.qty_result) >= 1 ? 100 : 0;
  }

  if (tipe === "%check") {
    const item = daftarChecklist(kr);
    if (!item.length) return 0;
    return Math.round((item.filter((x) => x && x.done).length / item.length) * 100);
  }

  if (tipe === "waktu") {
    const durasi = Number(kr.durasi_hari) || 0;
    if (!durasi) return 0;
    return Math.max(0, Math.min(100, Math.round((hariBerjalan(kr) / durasi) * 100)));
  }

  const target = Number(kr.qty_target) || 0;
  const hasil = Number(kr.qty_result) || 0;
  if (!target) return 0;

  let persen = (hasil / target) * 100;
  const batas = batasCapping(kr.capping_point);
  if (batas !== null) persen = Math.min(persen, batas);

  return Math.max(0, Math.round(persen));
}


/** Rata-rata progres satu periode: rata-rata persentase tiap objective. */
export function rataRataPeriode(periodId) {
  const objectives = ambilObjective(periodId);
  if (!objectives.length) return 0;
  const semua = ambilKR(periodId);
  const nilai = objectives.map((o) => rataRataBerbobot(semua.filter((kr) => kr.objective_id === o.id)));
  return Math.round(nilai.reduce((a, b) => a + b, 0) / nilai.length);
}

/** Status capaian dari persentase. */
const NILAI_MONITORING = ["kick off", "on track", "problem", "tertinggal"];

/** Nilai monitoring apa adanya, dengan fallback "kick off". */
export function normalMonitoring(nilai) {
  const kunci = String(nilai || "kick off").toLowerCase().trim();
  return NILAI_MONITORING.includes(kunci) ? kunci : "kick off";
}

export function statusDariPersen(persen) {
  if (persen >= 100) return "tercapai";
  if (persen >= 85) return "sehat";
  if (persen >= 60) return "perlu";
  return "berisiko";
}

/** Rata-rata berbobot sekumpulan key result. */
export function rataRataBerbobot(daftar) {
  const bobot = daftar.reduce((jumlah, kr) => jumlah + (Number(kr.bobot) || 1), 0);
  if (!bobot) return 0;
  const skor = daftar.reduce(
    (jumlah, kr) => jumlah + Math.round(persenKR(kr)) * (Number(kr.bobot) || 1),
    0
  );
  return Math.round(skor / bobot);
}

function ambilKR(periodId) {
  return db
    .prepare(
      `SELECT kr.id, kr.objective_id, kr.name, kr.qty_target, kr.qty_result, kr.bobot,
              kr.tipe_okr, kr.capping_point, kr.start_date, kr.due_date, kr.monitoring,
              kr.checklist, kr.durasi_hari
         FROM okr_key_results kr
         JOIN okr_objectives o ON o.id = kr.objective_id
        WHERE o.period_id = ?`
    )
    .all(periodId);
}

function ambilObjective(periodId) {
  return db
    .prepare(
      `SELECT id, name, description FROM okr_objectives
        WHERE period_id = ? ORDER BY created_at`
    )
    .all(periodId);
}

/** Tren rata-rata progres beberapa periode terakhir (urut lama → baru). */
export function buildTrend(batas = 6) {
  const periode = db
    .prepare(
      `SELECT id, month, year FROM okr_periods
        WHERE status IN ('active', 'closed') AND COALESCE(is_hidden, 0) = 0
        ORDER BY date(start_date) DESC
        LIMIT ?`
    )
    .all(batas);

  return periode
    .map((p) => {
      const daftar = ambilKR(p.id);
      // Periode tanpa key result / belum ada capaian tidak ikut tren supaya
      // grafik tidak jatuh ke 0% tanpa alasan yang jelas.
      const adaCapaian = daftar.some((kr) => (Number(kr.qty_result) || 0) > 0);
      if (!daftar.length || !adaCapaian) return null;
      return {
        label: `${String(p.month).slice(0, 3)} ${String(p.year).slice(2)}`,
        // Sama dengan kartu "Rata-rata progres": rata-rata persentase objective.
        value: rataRataPeriode(p.id),
      };
    })
    .filter(Boolean)
    .reverse();
}

/**
 * Ringkasan lengkap satu periode.
 * Hanya berisi angka agregat: tanpa nama anggota, email, atau nilai per orang,
 * sehingga aman dipakai halaman publik maupun internal.
 */
export function buildDashboard(periodId) {
  const period =
    db
      .prepare(
        `SELECT id, name, month, year, start_date, due_date, revenue_target
           FROM okr_periods WHERE id = ?`
      )
      .get(periodId) || null;

  if (!period) {
    return {
      period: null,
      objectives: 0,
      keyResults: 0,
      average: 0,
      monitoring: { "kick off": 0, "on track": 0, problem: 0, tertinggal: 0 },
      trend: [],
      rincian: [],
      deadline: null,
    };
  }

  const objectives = ambilObjective(periodId);
  const semuaKR = ambilKR(periodId);

  // Sebaran memakai kolom `monitoring` (diisi leader) — sesuai sistem asli.
  const monitoring = { "kick off": 0, "on track": 0, problem: 0, tertinggal: 0 };
  semuaKR.forEach((kr) => {
    monitoring[normalMonitoring(kr.monitoring)] += 1;
  });

  const rincian = objectives.map((o) => {
    const daftar = semuaKR.filter((kr) => kr.objective_id === o.id);
    return {
      id: o.id,
      name: o.name,
      description: o.description || "",
      percent: rataRataBerbobot(daftar),
      keyResults: daftar.map((kr) => ({
        name: kr.name,
        percent: Math.round(persenKR(kr)),
        hasil: Number(kr.qty_result) || 0,
        target: Number(kr.qty_target) || 0,
        tipe: kr.tipe_okr || "",
        status: normalMonitoring(kr.monitoring),
        due_date: kr.due_date || null,
      })),
    };
  });

  // Rata-rata keseluruhan = rata-rata persentase tiap objective, sama persis
  // dengan perhitungan di dashboard internal.
  const average = rincian.length
    ? Math.round(rincian.reduce((jumlah, o) => jumlah + o.percent, 0) / rincian.length)
    : 0;

  // Target revenue periode (bulanan) — bukan target tahunan.
  const revenue = { month: Number(period.revenue_target) || 0 };

  const jatuhTempo = period.due_date ? new Date(period.due_date) : null;

  return {
    period,
    objectives: objectives.length,
    keyResults: semuaKR.length,
    average,
    monitoring,
    trend: buildTrend(),
    revenue,
    rincian,
    deadline: jatuhTempo
      ? {
          due_date: period.due_date,
          days_left: Math.ceil((jatuhTempo.getTime() - Date.now()) / 86400000),
        }
      : null,
  };
}

/** Ringkasan untuk periode aktif (dipakai landing page). */
export function buildActiveDashboard() {
  const period = resolveActivePeriod();
  if (!period) return buildDashboard(null);
  return buildDashboard(period.id);
}
