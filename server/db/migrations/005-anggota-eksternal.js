/**
 * Penanda akun EKSTERNAL (mitra/vendor/freelancer) pada members.
 *
 * Akun eksternal hanya boleh memakai modul Workspace — itu pun hanya workspace
 * tempat ia menjadi pemilik/anggota — plus pengaturan pribadinya sendiri.
 * Penegakan ada di middleware/auth.js (batasiAkunEksternal) dan
 * middleware/pm-access.js; kolom ini hanya menyimpan penandanya.
 */
export function naik(db) {
  const kolom = db.prepare("PRAGMA table_info(members)").all().map((c) => c.name);
  if (!kolom.includes("is_external")) {
    db.exec("ALTER TABLE members ADD COLUMN is_external INTEGER NOT NULL DEFAULT 0");
  }
}
