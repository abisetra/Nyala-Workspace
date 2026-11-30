/**
 * Migrasi 014 — Hapus ambang performa duplikat dari `system_config`.
 *
 * Sebelumnya ambang status performa disimpan di dua tempat:
 *   1. system_config kategori 'performance' (bad_performer_max, dst) — tidak
 *      dipakai perhitungan mana pun;
 *   2. tabel performance_thresholds (Bad/Low/Middle/High/Super + warna +
 *      konsekuensi) — inilah yang dipakai okr-performance, karyawan, dan OKR.
 * Sumber kedua dipertahankan (Pengaturan → Threshold Performa); baris lama
 * dibuang supaya tidak ada dua tempat pengaturan yang bisa berbeda nilai.
 */
export function naik(db) {
  db.exec("DELETE FROM system_config WHERE category = 'performance'");
}
