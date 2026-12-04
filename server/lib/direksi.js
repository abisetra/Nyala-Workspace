/**
 * Satu-satunya definisi "flag direksi" di aplikasi: anggota yang terdaftar
 * sebagai approver final perjalanan dinas (system_config kategori 'perdin',
 * key 'final_approver_ids'). Checkbox di halaman Tim bernama "Direksi".
 *
 * Divisi maupun level TIDAK dipakai: anggota divisi "Board of Directors" yang
 * bukan approver final tetap ikut klasemen. Syarat SQL memakai alias `m`.
 */
const DAFTAR_DIREKSI =
  "(SELECT value FROM json_each(COALESCE((SELECT value FROM system_config WHERE category = 'perdin' AND key = 'final_approver_ids'), '[]')))";

export const SYARAT_DIREKSI = `(m.id IN ${DAFTAR_DIREKSI} OR LOWER(COALESCE(m.role, '')) = 'bod' OR LOWER(COALESCE(m.level, '')) = 'direksi')`;

export const SYARAT_BUKAN_DIREKSI = `NOT ${SYARAT_DIREKSI}`;

export function adalahDireksi(db, memberId) {
  if (!memberId) return false;
  return Boolean(
    db.prepare(`SELECT 1 FROM members m WHERE m.id = ? AND (${SYARAT_DIREKSI})`).get(memberId)
  );
}
