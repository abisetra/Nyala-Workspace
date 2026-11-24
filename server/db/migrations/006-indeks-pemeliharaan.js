/**
 * Indeks untuk pekerjaan pemeliharaan & daftar pengajuan dinas.
 *
 * - `travel_requests`: daftar memakai `WHERE deleted_at IS NULL ORDER BY created_at DESC`;
 *   tanpa indeks, SQLite memindai seluruh tabel lalu menyortir di B-tree sementara.
 *   Dengan volume kecil tidak terasa, tetapi biayanya naik linear terhadap jumlah pengajuan.
 * - `notifications`: pembersihan berkala menghapus `is_read = 1 AND created_at < ?`.
 *   Indeks gabungan membuat DELETE menyasar baris yang dimaksud, bukan memindai tabel
 *   yang tumbuh paling cepat.
 */
export function naik(db) {
  db.exec("CREATE INDEX IF NOT EXISTS idx_tr_deleted_created ON travel_requests(deleted_at, created_at)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_notifications_read_created ON notifications(is_read, created_at)");
}
