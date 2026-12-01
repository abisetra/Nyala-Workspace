/**
 * Satu-satunya definisi "flag direksi" di aplikasi.
 *
 * Flag direksi = level anggota "Direksi" (kunci role 'bod'; data lama memakai
 * 'direksi'). DIVISI TIDAK DIPAKAI: anggota yang masuk divisi
 * "Board of Directors" tetapi tidak berlevel Direksi tetap ikut klasemen.
 * Syarat SQL ditulis dengan alias `m` (tabel members).
 */
export const SYARAT_DIREKSI =
  "lower(COALESCE(m.level, '')) = 'direksi' OR lower(COALESCE(m.role, '')) IN ('bod', 'direksi')";

export const SYARAT_BUKAN_DIREKSI =
  "lower(COALESCE(m.level, '')) <> 'direksi' AND lower(COALESCE(m.role, '')) NOT IN ('bod', 'direksi')";

export function adalahDireksi(db, memberId) {
  if (!memberId) return false;
  return Boolean(
    db.prepare(`SELECT 1 FROM members m WHERE m.id = ? AND (${SYARAT_DIREKSI})`).get(memberId)
  );
}
