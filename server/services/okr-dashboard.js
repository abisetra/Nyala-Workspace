/**
 * Sumber tunggal data dashboard OKR.
 *
 * Dipakai bersama oleh endpoint internal (`/api/okr/periods/active`) dan
 * endpoint publik untuk landing page (`/api/public/okr-summary`), supaya angka
 * di halaman publik selalu sama dengan yang dilihat pengguna setelah login.
 */
import { db } from "../db/connection.js";
import { getActiveOKRPeriod } from "../db/settings.js";
import { persenKR, tipeNormal, normalisasiKR, daftarChecklist, hariBerjalan, krTidakBerlaku, krBerlaku } from "./okr-tipe.js";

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
export { persenKR, tipeNormal, normalisasiKR, daftarChecklist, hariBerjalan };

/** Rata-rata progres satu periode: rata-rata persentase tiap objective. */
export function rataRataPeriode(periodId) {
  const objectives = ambilObjective(periodId);
  if (!objectives.length) return 0;
  const semua = ambilKR(periodId);
  // Objective yang seluruh KR-nya N/A (target 0) tidak ikut dirata-rata.
  const nilai = objectives
    .map((o) => krBerlaku(semua.filter((kr) => kr.objective_id === o.id)))
    .filter((daftar) => daftar.length)
    .map((daftar) => rataRataSederhana(daftar));
  if (!nilai.length) return 0;
  return Math.round((nilai.reduce((a, b) => a + b, 0) / nilai.length) * 100) / 100;
}

/** Status capaian dari persentase. */
const NILAI_MONITORING = ["kick off", "on track", "problem", "tertinggal"];

/** Nilai monitoring apa adanya, dengan fallback "kick off". */
export function normalMonitoring(nilai) {
  const kunci = String(nilai || "kick off").toLowerCase().trim();
  return NILAI_MONITORING.includes(kunci) ? kunci : "kick off";
}


/** Rata-rata berbobot sekumpulan key result (KR N/A / target 0 dilewati). */
export function rataRataBerbobot(daftarSemua) {
  const daftar = krBerlaku(daftarSemua);
  const bobot = daftar.reduce((jumlah, kr) => jumlah + (Number(kr.bobot) || 1), 0);
  if (!bobot) return 0;
  const skor = daftar.reduce(
    (jumlah, kr) => jumlah + persenKR(kr) * (Number(kr.bobot) || 1),
    0
  );
  return Math.round((skor / bobot) * 100) / 100;
}

/**
 * Rata-rata SEDERHANA: tiap key result dihitung setara, bobot diabaikan.
 * Ini angka utama yang ditampilkan; nilai berbobot tetap tersedia sebagai
 * pembanding (lihat `rataRataBerbobot`).
 */
export function rataRataSederhana(daftarSemua) {
  const daftar = krBerlaku(daftarSemua);
  if (!daftar.length) return 0;
  const total = daftar.reduce((jumlah, kr) => jumlah + persenKR(kr), 0);
  return Math.round((total / daftar.length) * 100) / 100;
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
        WHERE period_id = ? ORDER BY position ASC, created_at ASC`
    )
    .all(periodId);
}

/** Tren rata-rata progres beberapa periode terakhir (urut lama → baru). */
export function buildTrend(batas = 6) {
  const periode = db
    .prepare(
      // Periode yang disembunyikan tidak ditampilkan di grafik tren maupun
      // riwayat profil karyawan. Datanya tidak dihapus — cukup aktifkan lagi
      // periodenya untuk memunculkannya kembali.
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
        `SELECT id, name, month, year, start_date, due_date, revenue_target, revenue_actual
           FROM okr_periods WHERE id = ?`
      )
      .get(periodId) || null;

  if (!period) {
    return {
      period: null,
      objectives: 0,
      keyResults: 0,
      average: 0,
      average_berbobot: 0,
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
      percent: rataRataSederhana(daftar),
      percent_berbobot: rataRataBerbobot(daftar),
      tidak_berlaku: daftar.length > 0 && krBerlaku(daftar).length === 0,
      keyResults: daftar.map((kr) => ({
        name: kr.name,
        percent: krTidakBerlaku(kr) ? 0 : persenKR(kr),
        tidak_berlaku: krTidakBerlaku(kr),
        hasil: Number(kr.qty_result) || 0,
        target: Number(kr.qty_target) || 0,
        tipe: kr.tipe_okr || "",
        status: normalMonitoring(kr.monitoring),
        due_date: kr.due_date || null,
      })),
    };
  });

  // Rata-rata keseluruhan = rata-rata persentase tiap objective, sama persis
  // dengan perhitungan di dashboard internal. Objective N/A tidak dihitung.
  const rincianBerlaku = rincian.filter((o) => !o.tidak_berlaku);
  const average = rincianBerlaku.length
    ? Math.round((rincianBerlaku.reduce((jumlah, o) => jumlah + o.percent, 0) / rincianBerlaku.length) * 100) / 100
    : 0;

  // Revenue periode (bulanan): target, realisasi, dan persentase pencapaian.
  const targetRevenue = Number(period.revenue_target) || 0;
  const aktualRevenue = Number(period.revenue_actual) || 0;
  const revenue = {
    month: targetRevenue, // nama lama, dipakai halaman publik versi sebelumnya
    target: targetRevenue,
    actual: aktualRevenue,
    percent: targetRevenue > 0 ? (aktualRevenue / targetRevenue) * 100 : 0,
  };

  const jatuhTempo = period.due_date ? new Date(period.due_date) : null;

  return {
    period,
    objectives: objectives.length,
    keyResults: semuaKR.length,
    average,
    average_berbobot: rincianBerlaku.length
      ? Math.round((rincianBerlaku.reduce((jumlah, o) => jumlah + o.percent_berbobot, 0) / rincianBerlaku.length) * 100) / 100
      : 0,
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
