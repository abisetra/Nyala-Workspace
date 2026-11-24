/**
 * Siapkan database KOSONG khusus pengujian E2E.
 *
 * Database dibuat ulang dari seed (35 karyawan contoh + divisi) lalu lima akun
 * uji diberi email + kata sandi, satu per peran utama. Tidak pernah menyentuh
 * database produksi/salinan lokal: menolak berjalan tanpa IZINKAN_FIXTURE=1 dan
 * DB_PATH yang berada di folder e2e/.data.
 *
 * Dijalankan dari folder server/ (agar node_modules server terpakai):
 *   IZINKAN_FIXTURE=1 DB_PATH=../e2e/.data/e2e.sqlite node ../e2e/scripts/siapkan-db.mjs
 */
import { existsSync, rmSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { AKUN, KATA_SANDI, PLOTTING_HAK_AKSES } from "../akun-uji.mjs";

const dbPath = process.env.DB_PATH ? resolve(process.env.DB_PATH) : "";
if (process.env.IZINKAN_FIXTURE !== "1" || !dbPath.includes("/e2e/.data/")) {
  console.error("[e2e] Ditolak: set IZINKAN_FIXTURE=1 dan DB_PATH di dalam e2e/.data/.");
  process.exit(2);
}

// Mulai dari nol setiap kali agar hasil uji deterministik.
mkdirSync(dirname(dbPath), { recursive: true });
for (const ekor of ["", "-wal", "-shm"]) {
  if (existsSync(dbPath + ekor)) rmSync(dbPath + ekor);
}

const serverDir = resolve(process.cwd());
const require = createRequire(serverDir + "/package.json");
const bcrypt = require("bcryptjs");

const { db, initDb } = await import(serverDir + "/db/connection.js");
initDb();

// Plotting Level & Hak Akses disamakan dengan produksi. Sejak BUG-01
// diperbaiki, install baru sudah menghasilkan plotting yang sama (diuji H08);
// langkah ini menjaga database uji tetap sama walau bawaan berubah kelak.
if (process.env.E2E_PLOTTING_BAWAAN !== "1") {
  const cariIzin = db.prepare("SELECT id FROM permissions WHERE module = ? AND action = ?");
  const tambahIzin = db.prepare(
    "INSERT INTO permissions (id, module, action, description, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const roleId = db.prepare("SELECT id FROM roles WHERE key = ?");
  const beri = db.prepare("INSERT OR IGNORE INTO role_permissions (role_id, permission_id, granted_at) VALUES (?, ?, ?)");
  db.transaction(() => {
    for (const [key, daftar] of Object.entries(PLOTTING_HAK_AKSES)) {
      const r = roleId.get(key);
      if (!r) throw new Error(`role ${key} tidak ada`);
      db.prepare("DELETE FROM role_permissions WHERE role_id = ?").run(r.id);
      for (const izin of daftar) {
        const [modul, aksi] = izin.split(".");
        let p = cariIzin.get(modul, aksi);
        if (!p) {
          p = { id: `perm_e2e_${modul}_${aksi}` };
          tambahIzin.run(p.id, modul, aksi, `${aksi} ${modul}`, Date.now());
        }
        beri.run(r.id, p.id, Date.now());
      }
    }
  })();
}

const hash = bcrypt.hashSync(KATA_SANDI, 10);
const peran = (key) => db.prepare("SELECT key, name FROM roles WHERE key = ?").get(key);

for (const a of Object.values(AKUN)) {
  if (a.baru && !db.prepare("SELECT 1 FROM members WHERE id = ?").get(a.id)) {
    db.prepare(
      `INSERT INTO members (id, name, short, init, color, division_id, is_bot, level, role, created_at)
       VALUES (?, ?, ?, ?, '#9D174D', NULL, 0, ?, ?, ?)`
    ).run(a.id, a.nama, a.nama.split(" ")[0], "MV", a.level, a.role, Date.now());
  }
  const r = peran(a.role);
  if (!r) throw new Error(`role "${a.role}" tidak ada di tabel roles`);
  const hasil = db
    .prepare(
      `UPDATE members SET email = ?, password_hash = ?, role = ?, level = ?, is_admin = ?, is_hr = ?, is_external = ?
       WHERE id = ?`
    )
    .run(a.email, hash, r.key, a.level, a.is_admin ? 1 : 0, a.is_hr ? 1 : 0, a.is_external ? 1 : 0, a.id);
  if (hasil.changes !== 1) throw new Error(`anggota ${a.id} tidak ditemukan`);
}

// Perjalanan dinas: Direksi uji = approver final (Dirut).
db.prepare("UPDATE system_config SET value = ? WHERE category = 'perdin' AND key = 'final_approver_ids'").run(
  JSON.stringify([AKUN.direksi.id])
);

// Kosongkan email/sandi bawaan seed supaya hanya akun uji yang bisa masuk.
const idUji = Object.values(AKUN).map((a) => a.id);
db.prepare(
  `UPDATE members SET email = NULL, password_hash = NULL WHERE id NOT IN (${idUji.map(() => "?").join(",")})`
).run(...idUji);

console.log(`[e2e] database uji siap: ${dbPath}`);
console.log(
  "[e2e] akun:",
  Object.entries(AKUN)
    .map(([k, a]) => `${k}=${a.email}`)
    .join(", ")
);
db.close();
