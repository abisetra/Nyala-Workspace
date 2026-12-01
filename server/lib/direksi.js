/**
 * Satu-satunya definisi "flag direksi" di aplikasi.
 *
 * Flag direksi = kolom `members.is_direksi` (dicentang manual di halaman Tim).
 * Divisi maupun level TIDAK dipakai: anggota divisi "Board of Directors" yang
 * tidak dicentang tetap ikut klasemen. Syarat SQL memakai alias `m`.
 */
export const SYARAT_DIREKSI = "COALESCE(m.is_direksi, 0) = 1";

export const SYARAT_BUKAN_DIREKSI = "COALESCE(m.is_direksi, 0) = 0";

export function adalahDireksi(db, memberId) {
  if (!memberId) return false;
  return Boolean(
    db.prepare(`SELECT 1 FROM members m WHERE m.id = ? AND (${SYARAT_DIREKSI})`).get(memberId)
  );
}
