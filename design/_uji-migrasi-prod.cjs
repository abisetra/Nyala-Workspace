// Uji migrasi pada SALINAN database produksi (bukan produksi asli).
const fs = require("node:fs");
const Database = require("better-sqlite3");

const sumber = "/tmp/prod.sqlite";
const uji = "/tmp/prod-uji.sqlite";
fs.copyFileSync(sumber, uji);

const db = new Database(uji);

function kolom(t) {
  return db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
}

const sebelum = {
  members: db.prepare("SELECT COUNT(*) c FROM members").get().c,
  okr_key_results: db.prepare("SELECT COUNT(*) c FROM okr_key_results").get().c,
  okr_yearly_key_results: db.prepare("SELECT COUNT(*) c FROM okr_yearly_key_results").get().c,
  pm_tasks: db.prepare("SELECT COUNT(*) c FROM pm_tasks").get().c,
};

console.log("== Sebelum migrasi ==");
console.log(sebelum);

// --- migrasi yang sama dengan server/db/connection.js ---
for (const t of ["okr_key_results", "okr_yearly_key_results"]) {
  if (!kolom(t).includes("checklist")) db.exec(`ALTER TABLE ${t} ADD COLUMN checklist TEXT DEFAULT NULL`);
  if (!kolom(t).includes("durasi_hari")) db.exec(`ALTER TABLE ${t} ADD COLUMN durasi_hari INTEGER DEFAULT 0`);
}
if (!kolom("members").includes("is_hr")) {
  db.exec("ALTER TABLE members ADD COLUMN is_hr INTEGER NOT NULL DEFAULT 0");
}

for (const t of ["okr_key_results", "okr_yearly_key_results"]) {
  db.exec(`UPDATE ${t} SET capping_point = 'Cap 100%'
            WHERE tipe_okr = 'Cap 100%' AND (capping_point IS NULL OR capping_point = 'unlimited')`);
  db.exec(`UPDATE ${t} SET tipe_okr = 'Kuantitas' WHERE tipe_okr = 'Cap 100%'`);
  db.exec(`UPDATE ${t} SET tipe_okr = 'Kuantitas' WHERE tipe_okr = 'Kualitas'`);
  db.exec(`UPDATE ${t} SET tipe_okr = '1 Atau 0', qty_target = 1 WHERE tipe_okr = 'Biner'`);
  db.exec(`UPDATE ${t} SET tipe_okr = '1 Atau 0', qty_target = 1 WHERE tipe_okr = '1 atau 0'`);
}

const sesudah = {
  members: db.prepare("SELECT COUNT(*) c FROM members").get().c,
  okr_key_results: db.prepare("SELECT COUNT(*) c FROM okr_key_results").get().c,
  okr_yearly_key_results: db.prepare("SELECT COUNT(*) c FROM okr_yearly_key_results").get().c,
  pm_tasks: db.prepare("SELECT COUNT(*) c FROM pm_tasks").get().c,
};

console.log("\n== Sesudah migrasi ==");
console.log(sesudah);

console.log("\n== Kolom baru ==");
console.log("members.is_hr:", kolom("members").includes("is_hr"));
console.log("okr_key_results.checklist:", kolom("okr_key_results").includes("checklist"));
console.log("okr_key_results.durasi_hari:", kolom("okr_key_results").includes("durasi_hari"));
console.log("okr_yearly_key_results.checklist:", kolom("okr_yearly_key_results").includes("checklist"));

console.log("\n== Tipe OKR setelah normalisasi ==");
console.log(db.prepare("SELECT tipe_okr, capping_point, COUNT(*) c FROM okr_key_results GROUP BY tipe_okr, capping_point").all());
console.log(db.prepare("SELECT tipe_okr, capping_point, COUNT(*) c FROM okr_yearly_key_results GROUP BY tipe_okr, capping_point").all());

const sama =
  JSON.stringify(sebelum) === JSON.stringify(sesudah);
console.log("\nHASIL:", sama ? "jumlah baris TIDAK berubah — migrasi aman" : "ADA PERUBAHAN JUMLAH BARIS — periksa!");

db.close();
