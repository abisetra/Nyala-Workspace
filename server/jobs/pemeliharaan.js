/**
 * Pekerjaan pemeliharaan database: retensi notifikasi & activity log, optimasi
 * indeks, dan pemeriksaan integritas.
 *
 * Kenapa ada:
 * - `notifications` tumbuh paling cepat (satu baris per kejadian per anggota) dan
 *   yang sudah dibaca tidak lagi berguna selamanya.
 * - `activity_log` adalah jejak audit; disimpan lama, tetapi tidak selamanya.
 * - `PRAGMA optimize` memberi SQLite kesempatan memperbarui statistik setelah
 *   banyak tulis, tanpa mengunci tabel lama.
 * - `PRAGMA integrity_check` mendeteksi kerusakan berkas lebih awal, sebelum
 *   pengguna menemukannya sebagai error 500.
 *
 * Semua ambang dibaca dari `system_config` kategori `pemeliharaan` supaya bisa
 * diubah admin tanpa deploy.
 */
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";

const HARI = 24 * 60 * 60 * 1000;

/**
 * Pemeliharaan tidak punya pelaku manusia. Log ditulis atas nama anggota bot
 * (is_bot = 1) supaya tetap muncul di menu Activity Log; kalau tidak ada akun
 * bot, cukup diamkan (jangan mengotori log container).
 */
function aktorSistem() {
  try {
    return db.prepare("SELECT id FROM members WHERE is_bot = 1 LIMIT 1").get()?.id || null;
  } catch {
    return null;
  }
}

function catat(action, summary, changes) {
  const actorId = aktorSistem();
  if (!actorId) return;
  try {
    recordLog({ actorId, action, entityType: "sistem", entityName: "Pemeliharaan database", summary, changes });
  } catch (err) {
    console.error("[pemeliharaan] gagal mencatat Activity Log:", err.message);
  }
}

function bacaAngka(key, bawaan) {
  const row = db.prepare("SELECT value FROM system_config WHERE category = 'pemeliharaan' AND key = ?").get(key);
  const nilai = Number(row?.value);
  return Number.isFinite(nilai) && nilai >= 0 ? nilai : bawaan;
}

function bacaBoolean(key, bawaan) {
  const row = db.prepare("SELECT value FROM system_config WHERE category = 'pemeliharaan' AND key = ?").get(key);
  if (!row) return bawaan;
  return String(row.value).toLowerCase() === "true";
}

/** Hapus notifikasi yang sudah dibaca dan lebih tua dari ambang. */
export function bersihkanNotifikasi(sekarang = Date.now()) {
  const hari = bacaAngka("retensi_notifikasi_hari", 90);
  if (hari === 0) return 0; // 0 = jangan hapus
  const batas = sekarang - hari * HARI;
  const hasil = db.prepare("DELETE FROM notifications WHERE is_read = 1 AND created_at < ?").run(batas);
  return Number(hasil.changes) || 0;
}

/** Hapus jejak audit yang lebih tua dari ambang (bulan). */
export function bersihkanActivityLog(sekarang = Date.now()) {
  const bulan = bacaAngka("retensi_activity_bulan", 24);
  if (bulan === 0) return 0;
  const batas = sekarang - bulan * 30 * HARI;
  const hasil = db.prepare("DELETE FROM activity_log WHERE created_at < ?").run(batas);
  return Number(hasil.changes) || 0;
}

/** Minta SQLite memperbarui statistik rencana query. */
export function optimalkanDatabase() {
  if (!bacaBoolean("optimalkan_mingguan", true)) return false;
  db.exec("PRAGMA optimize");
  return true;
}

/** Periksa integritas berkas; kembalikan teks hasil (`ok` bila sehat). */
export function periksaIntegritas() {
  const row = db.prepare("PRAGMA integrity_check").get();
  return row?.integrity_check || "tidak diketahui";
}

/**
 * Tugas harian: retensi notifikasi + activity log.
 * Tidak melempar error ke pemanggil job — kegagalan dicatat, aplikasi tetap jalan.
 */
export function jalankanRetensi(sekarang = Date.now()) {
  const notifikasi = bersihkanNotifikasi(sekarang);
  const log = bersihkanActivityLog(sekarang);
  if (notifikasi || log) {
    catat("pemeliharaan_retensi", `Retensi harian: ${notifikasi} notifikasi dan ${log} activity log dihapus`, {
      notifikasi,
      activity_log: log,
    });
  }
  return { notifikasi, log };
}

/** Tugas bulanan: integritas + optimasi, dicatat ke konsol. */
export function jalankanPemeriksaan() {
  const integritas = periksaIntegritas();
  catat(
    integritas === "ok" ? "pemeliharaan_integritas" : "pemeliharaan_integritas_gagal",
    `Pemeriksaan integritas: ${integritas}`,
    { hasil: integritas }
  );
  // Hanya kegagalan yang perlu terlihat di `docker logs`; keberhasilan sudah
  // tercatat di Activity Log.
  if (integritas !== "ok") console.error(`[pemeliharaan] integrity_check GAGAL: ${integritas}`);
  optimalkanDatabase();
  return integritas;
}
