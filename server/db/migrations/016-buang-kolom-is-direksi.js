/**
 * Migrasi 016 — buang kolom `members.is_direksi`.
 *
 * Flag direksi tidak lagi disimpan terpisah: patokannya anggota yang menjadi
 * approver final perjalanan dinas (system_config perdin.final_approver_ids),
 * dicentang lewat checkbox "Direksi" di halaman Tim.
 */
export function naik(db) {
  const kolom = db.prepare("PRAGMA table_info(members)").all().map((c) => c.name);
  if (!kolom.includes("is_direksi")) return;
  try {
    db.exec("ALTER TABLE members DROP COLUMN is_direksi");
  } catch (err) {
    console.warn("[migrasi] kolom is_direksi tidak bisa dibuang:", err.message);
  }
}
