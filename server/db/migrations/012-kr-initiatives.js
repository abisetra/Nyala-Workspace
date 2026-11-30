/**
 * Migrasi 012 — Initiatives & Subtugas yang menempel langsung ke tiap Key Result.
 * User dapat menambah initiative dan subtugas (1 level) langsung pada KR
 * tanpa harus membuat Workspace/List terlebih dahulu.
 */
export function naik(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS okr_kr_initiatives (
      id TEXT PRIMARY KEY,
      kr_id TEXT NOT NULL,
      parent_id TEXT DEFAULT NULL,        -- NULL = initiative utama, terisi = subtugas (1 level)
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'todo', -- 'todo' | 'in_progress' | 'review' | 'blocked' | 'done'
      priority TEXT NOT NULL DEFAULT 'medium', -- 'low' | 'medium' | 'high' | 'urgent'
      assignee_id TEXT,
      start_date TEXT,                    -- YYYY-MM-DD
      due_date TEXT,                      -- YYYY-MM-DD
      completed_at INTEGER,
      position INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (kr_id) REFERENCES okr_key_results(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES okr_kr_initiatives(id) ON DELETE CASCADE,
      FOREIGN KEY (assignee_id) REFERENCES members(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_okr_kr_init_kr ON okr_kr_initiatives(kr_id);
    CREATE INDEX IF NOT EXISTS idx_okr_kr_init_parent ON okr_kr_initiatives(parent_id);
    CREATE INDEX IF NOT EXISTS idx_okr_kr_init_assignee ON okr_kr_initiatives(assignee_id);
  `);
}
