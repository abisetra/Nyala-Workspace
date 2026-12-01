/**
 * Migrasi 017 — Inisiatif KR lebih lengkap.
 *
 * Menambah: leader, target & realisasi (qty), satuan, kolaborator, dan komentar
 * pada okr_kr_initiatives. Sub-tugas memakai tabel yang sama (parent_id).
 */
export function naik(db) {
  const kolom = db.prepare("PRAGMA table_info(okr_kr_initiatives)").all().map((c) => c.name);
  const tambah = [
    ["leader_id", "TEXT"],
    ["qty_target", "REAL"],
    ["qty_result", "REAL"],
    ["unit", "TEXT"],
  ];
  for (const [nama, tipe] of tambah) {
    if (!kolom.includes(nama)) db.exec(`ALTER TABLE okr_kr_initiatives ADD COLUMN ${nama} ${tipe}`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS okr_initiative_collaborators (
      initiative_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (initiative_id, member_id),
      FOREIGN KEY (initiative_id) REFERENCES okr_kr_initiatives(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS okr_initiative_comments (
      id TEXT PRIMARY KEY,
      initiative_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (initiative_id) REFERENCES okr_kr_initiatives(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES members(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_initiative_comments ON okr_initiative_comments(initiative_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_initiative_collab ON okr_initiative_collaborators(initiative_id);
  `);
}
