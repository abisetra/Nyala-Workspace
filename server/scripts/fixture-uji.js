/**
 * Siapkan database KOSONG (hasil seed) agar cocok dengan anggapan
 * scripts/perdin-smoke.js, yang ditulis berdasarkan peran anggota produksi:
 *   u25 = Manager + HR (bukan admin), u9 = Manager, u17 = Direksi + admin,
 *   helpdesk_acc = akun Helpdesk.
 *
 * Hanya untuk CI / uji lokal. Menolak berjalan tanpa IZINKAN_FIXTURE=1 dan
 * DB_PATH eksplisit, supaya tidak pernah menyentuh database produksi.
 *
 * Pakai:
 *   IZINKAN_FIXTURE=1 DB_PATH=/tmp/ci.sqlite node scripts/fixture-uji.js
 */
if (process.env.IZINKAN_FIXTURE !== "1" || !process.env.DB_PATH) {
  console.error("[fixture-uji] Ditolak: set IZINKAN_FIXTURE=1 dan DB_PATH ke database uji.");
  process.exit(2);
}

const { db, initDb } = await import("../db/connection.js");
initDb();

const peran = (key) => db.prepare("SELECT key, name FROM roles WHERE key = ?").get(key);

function aturAnggota(id, { role, is_admin = 0, is_hr = 0, nama, divisi = "dv7" }) {
  const r = peran(role);
  if (!r) throw new Error("role tidak ada: " + role);
  const ada = db.prepare("SELECT id FROM members WHERE id = ?").get(id);
  if (ada) {
    db.prepare("UPDATE members SET role = ?, level = ?, is_admin = ?, is_hr = ? WHERE id = ?").run(
      r.key, r.name, is_admin, is_hr, id
    );
  } else {
    db.prepare(
      `INSERT INTO members (id, name, short, init, color, division_id, is_bot, level, role, is_admin, is_hr, created_at)
       VALUES (?, ?, ?, ?, '#94A3B8', ?, 0, ?, ?, ?, ?, ?)`
    ).run(id, nama || id, (nama || id).slice(0, 10), (nama || id).slice(0, 2).toUpperCase(), divisi, r.name, r.key, is_admin, is_hr, Date.now());
  }
}

aturAnggota("u25", { role: "manager", is_hr: 1 });
aturAnggota("u9", { role: "manager" });
aturAnggota("u17", { role: "bod", is_admin: 1 });
aturAnggota("helpdesk_acc", { role: "helpdesk", is_admin: 1, nama: "Helpdesk Account" });

console.log("[fixture-uji] anggota uji siap");
db.close();
