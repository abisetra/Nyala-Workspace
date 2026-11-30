/**
 * Migrasi 013 — Tabel Pengumuman (`announcements`).
 * Dibuat oleh akun dengan flag Direksi, HR, atau Admin/Helpdesk.
 * Target dapat berupa: 'all' (semua), 'division' (per divisi), atau 'members' (per orang).
 */
export function naik(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'all', -- 'all' | 'division' | 'members'
      target_ids TEXT NOT NULL DEFAULT '[]',   -- JSON array of division_id or member_id
      expires_at TEXT DEFAULT NULL,            -- YYYY-MM-DD (opsional)
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements(is_active, created_at DESC);
  `);
}
