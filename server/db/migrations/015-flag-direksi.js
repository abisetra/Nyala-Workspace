/**
 * Migrasi 015 — kolom `members.is_direksi` sebagai flag direksi eksplisit.
 *
 * Sebelumnya status direksi disimpulkan dari level/role, sehingga anggota yang
 * berada di divisi Board of Directors (mis. SVP) ikut dianggap direksi dan
 * hilang dari klasemen. Flag ini bisa dicentang manual di halaman Tim.
 *
 * Backfill: anggota berlevel Direksi (role 'bod'/'direksi') yang TIDAK punya
 * jabatan dianggap direksi (direktur murni). Yang punya jabatan (mis. "SVP
 * Bisdev") dibiarkan 0 supaya tetap muncul di klasemen.
 */
export function naik(db) {
  const kolom = db.prepare("PRAGMA table_info(members)").all().map((c) => c.name);
  if (!kolom.includes("is_direksi")) {
    db.exec("ALTER TABLE members ADD COLUMN is_direksi INTEGER NOT NULL DEFAULT 0");
  }
  db.prepare(
    `UPDATE members
        SET is_direksi = 1
      WHERE COALESCE(is_direksi, 0) = 0
        AND (lower(COALESCE(role, '')) IN ('bod', 'direksi') OR lower(COALESCE(level, '')) = 'direksi')
        AND (jabatan IS NULL OR trim(jabatan) = '')`
  ).run();
}
