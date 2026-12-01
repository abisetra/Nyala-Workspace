/**
 * Migrasi 019: Fitur Achievement (feed pengakuan & apresiasi capaian kerja).
 * - `achievements`: data capaian + tier ('ceo' | 'boss' | 'peer' | 'self') + tautan pengumuman otomatis
 * - `achievement_recipients`: penerima achievement (multi-pilih)
 * - `achievement_comments`: balasan / ucapan selamat inline pada setiap achievement
 */
export function naik(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      achieved_date TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'peer',
      announcement_id TEXT,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS achievement_recipients (
      achievement_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      PRIMARY KEY (achievement_id, member_id),
      FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS achievement_comments (
      id TEXT PRIMARY KEY,
      achievement_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_achievements_created ON achievements(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_achievement_recipients_member ON achievement_recipients(member_id);
    CREATE INDEX IF NOT EXISTS idx_achievement_comments_ach ON achievement_comments(achievement_id, created_at ASC);
  `);
}
