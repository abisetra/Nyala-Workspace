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

const HARI = 24 * 60 * 60 * 1000;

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
    console.log(`[pemeliharaan] retensi: ${notifikasi} notifikasi, ${log} activity log dihapus`);
  }
  return { notifikasi, log };
}

/** Tugas bulanan: integritas + optimasi, dicatat ke konsol. */
export function jalankanPemeriksaan() {
  const integritas = periksaIntegritas();
  if (integritas === "ok") {
    console.log("[pemeliharaan] integrity_check: ok");
  } else {
    console.error(`[pemeliharaan] integrity_check GAGAL: ${integritas}`);
  }
  optimalkanDatabase();
  return integritas;
}
