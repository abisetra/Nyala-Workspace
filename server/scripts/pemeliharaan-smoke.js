/**
 * Uji pekerjaan pemeliharaan di DB yang sedang dipakai.
 *   cd server && DB_PATH=/tmp/pemeliharaan.sqlite node scripts/pemeliharaan-smoke.js
 *
 * Skrip ini menambah baris bertanda `uji-retensi-` lalu menghapusnya lagi,
 * jadi aman dijalankan di DB salinan. Jangan jalankan di produksi.
 */
import { db, initDb } from "../db/connection.js";
import {
  bersihkanNotifikasi,
  bersihkanActivityLog,
  optimalkanDatabase,
  periksaIntegritas,
  jalankanRetensi,
} from "../jobs/pemeliharaan.js";

let lulus = 0;
let gagal = 0;

function cek(nama, kondisi, info = "") {
  if (kondisi) {
    lulus += 1;
    console.log(`  ✓ ${nama}`);
  } else {
    gagal += 1;
    console.log(`  ✗ ${nama}${info ? ` — ${info}` : ""}`);
  }
}

const HARI = 24 * 60 * 60 * 1000;
const sekarang = Date.now();
const awalNotif = db.prepare("SELECT COUNT(*) n FROM notifications").get().n;
const awalLog = db.prepare("SELECT COUNT(*) n FROM activity_log").get().n;

// Skrip berdiri sendiri: jalankan skema + migrasi + seed config dulu, seperti app.js.
initDb();

console.log("[pemeliharaan-smoke] mulai");

// --- config default tersedia ---
const kunci = db
  .prepare("SELECT key, value FROM system_config WHERE category = 'pemeliharaan' ORDER BY key")
  .all();
cek("config pemeliharaan terpasang (4 kunci)", kunci.length === 4, JSON.stringify(kunci.map((k) => k.key)));
cek("retensi notifikasi bawaan 90 hari", kunci.find((k) => k.key === "retensi_notifikasi_hari")?.value === "90");

// --- siapkan baris uji ---
const tambahNotif = db.prepare(
  "INSERT INTO notifications (id, user_id, type, title, message, is_read, created_at) VALUES (?, 'u1', 'uji', 'uji', 'uji', ?, ?)"
);
const anggotaAda = db.prepare("SELECT 1 FROM members WHERE id = 'u1'").get();
if (!anggotaAda) {
  console.log("  ! anggota u1 tidak ada; pakai anggota pertama");
}
const userUji = anggotaAda ? "u1" : db.prepare("SELECT id FROM members LIMIT 1").get()?.id;
db.prepare("DELETE FROM notifications WHERE id LIKE 'uji-retensi-%'").run();

const masukkan = (id, dibaca, umurHari) =>
  db
    .prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, is_read, created_at) VALUES (?, ?, 'uji', 'uji', 'uji', ?, ?)"
    )
    .run(id, userUji, dibaca, sekarang - umurHari * HARI);

masukkan("uji-retensi-lama-dibaca", 1, 200);
masukkan("uji-retensi-lama-belum", 0, 200);
masukkan("uji-retensi-baru-dibaca", 1, 5);

const logSebelum = db.prepare("SELECT COUNT(*) n FROM activity_log").get().n;
db.prepare(
  "INSERT INTO activity_log (id, actor_id, action, entity_type, entity_id, entity_name, summary, changes, created_at) VALUES ('uji-retensi-log-lama', ?, 'uji', 'uji', 'uji', 'uji', 'uji', '{}', ?)"
).run(userUji, sekarang - 800 * HARI);

// --- retensi notifikasi ---
const hapusNotif = bersihkanNotifikasi(sekarang);
cek("notifikasi lama & sudah dibaca dihapus", hapusNotif >= 1, `changes ${hapusNotif}`);
cek(
  "notifikasi lama yang BELUM dibaca dipertahankan",
  !!db.prepare("SELECT 1 FROM notifications WHERE id = 'uji-retensi-lama-belum'").get()
);
cek(
  "notifikasi baru dipertahankan",
  !!db.prepare("SELECT 1 FROM notifications WHERE id = 'uji-retensi-baru-dibaca'").get()
);

// --- retensi activity log ---
const hapusLog = bersihkanActivityLog(sekarang);
cek("activity log lebih tua dari 24 bulan dihapus", hapusLog >= 1, `changes ${hapusLog}`);
cek(
  "jejak audit baru tetap ada",
  !db.prepare("SELECT 1 FROM activity_log WHERE id = 'uji-retensi-log-lama'").get()
);

// --- ambang 0 = simpan semua ---
db.prepare("UPDATE system_config SET value = '0' WHERE category = 'pemeliharaan' AND key = 'retensi_notifikasi_hari'").run();
const nol = bersihkanNotifikasi(sekarang);
cek("ambang 0 menonaktifkan penghapusan", nol === 0, `changes ${nol}`);
db.prepare("UPDATE system_config SET value = '90' WHERE category = 'pemeliharaan' AND key = 'retensi_notifikasi_hari'").run();

// --- optimasi & integritas ---
cek("PRAGMA optimize berjalan", optimalkanDatabase() === true);
const integritas = periksaIntegritas();
cek("integrity_check = ok", integritas === "ok", integritas);

// --- gabungan ---
const gabungan = jalankanRetensi(sekarang);
cek("jalankanRetensi mengembalikan hitungan", typeof gabungan.notifikasi === "number" && typeof gabungan.log === "number");

// --- bersih-bersih ---
db.prepare("DELETE FROM notifications WHERE id LIKE 'uji-retensi-%'").run();
db.prepare("DELETE FROM activity_log WHERE id LIKE 'uji-retensi-%'").run();
const akhirNotif = db.prepare("SELECT COUNT(*) n FROM notifications").get().n;
const akhirLog = db.prepare("SELECT COUNT(*) n FROM activity_log").get().n;
cek("tidak ada sisa baris uji", akhirNotif <= awalNotif && akhirLog === logSebelum, `${awalNotif}->${akhirNotif}, ${logSebelum}->${akhirLog}`);

console.log(`\n[pemeliharaan-smoke] selesai: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
