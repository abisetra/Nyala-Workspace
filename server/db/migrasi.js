/**
 * Runner migrasi bernomor berbasis PRAGMA user_version.
 *
 * Aturan (lihat DEVELOPMENT.md, bagian "Perubahan skema"):
 * - Setiap perubahan skema baru = satu berkas server/db/migrations/NNN-nama.js
 *   yang mengekspor `naik(db)`, lalu didaftarkan di migrations/index.js.
 *   Nomor tidak boleh dipakai ulang atau diubah setelah masuk main.
 * - Migrasi dijalankan berurutan, masing-masing dalam satu transaksi. Bila
 *   gagal, transaksi dibatalkan, user_version tidak naik, dan server berhenti
 *   (lebih baik gagal start daripada jalan dengan skema setengah jadi).
 * - Jangan pernah mengubah skema langsung di database produksi.
 *
 * Migrasi lama sebelum 2.3.0 (cek-kolom di connection.js) tetap dijalankan
 * lebih dulu sebagai "baseline"; runner ini meneruskan dari situ.
 */
import { MIGRASI } from "./migrations/index.js";

export function jalankanMigrasi(db, daftar = MIGRASI) {
  const nomor = daftar.map((m) => m.nomor);
  const urut = [...nomor].sort((a, b) => a - b);
  if (new Set(nomor).size !== nomor.length || nomor.some((n, i) => n !== urut[i])) {
    throw new Error("[migrasi] nomor migrasi harus unik dan berurutan: " + nomor.join(", "));
  }

  const versi = db.pragma("user_version", { simple: true });
  for (const m of daftar) {
    if (m.nomor <= versi) continue;
    const terapkan = db.transaction(() => {
      m.naik(db);
      db.pragma(`user_version = ${m.nomor}`);
    });
    terapkan();
    console.log(`[migrasi] ${String(m.nomor).padStart(3, "0")}-${m.nama} diterapkan`);
  }
  return db.pragma("user_version", { simple: true });
}
