/**
 * Migrasi 011 — Fitur lengkap Tugas Saya:
 * 1. Tautan Tugas <-> Key Result (`pm_tasks.kr_id`) untuk Initiatives.
 * 2. Subtugas berjenjang (`pm_tasks.parent_id`).
 * 3. Riwayat Check-in Mingguan KR M1–M4 (`okr_kr_checkins`).
 * 4. Teks konsekuensi/reward pada `performance_thresholds.consequence`.
 */
export function naik(db) {
  const pmCols = db.prepare("PRAGMA table_info(pm_tasks)").all().map((c) => c.name);
  if (!pmCols.includes("kr_id")) {
    db.exec("ALTER TABLE pm_tasks ADD COLUMN kr_id TEXT DEFAULT NULL");
  }
  if (!pmCols.includes("parent_id")) {
    db.exec("ALTER TABLE pm_tasks ADD COLUMN parent_id TEXT DEFAULT NULL");
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_pm_tasks_kr ON pm_tasks(kr_id);
    CREATE INDEX IF NOT EXISTS idx_pm_tasks_parent ON pm_tasks(parent_id);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS okr_kr_checkins (
      id TEXT PRIMARY KEY,
      kr_id TEXT NOT NULL,
      week INTEGER NOT NULL,              -- 1, 2, 3, 4 (M1–M4)
      qty_result REAL NOT NULL DEFAULT 0,
      monitoring TEXT,
      note TEXT,
      updated_by TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(kr_id, week),
      FOREIGN KEY (kr_id) REFERENCES okr_key_results(id) ON DELETE CASCADE,
      FOREIGN KEY (updated_by) REFERENCES members(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_okr_kr_checkins_kr ON okr_kr_checkins(kr_id);
  `);

  const thCols = db.prepare("PRAGMA table_info(performance_thresholds)").all().map((c) => c.name);
  if (!thCols.includes("consequence")) {
    db.exec("ALTER TABLE performance_thresholds ADD COLUMN consequence TEXT DEFAULT NULL");
  }

  // Isi teks konsekuensi/reward bawaan hanya untuk baris yang masih NULL
  const defaults = {
    bad: "SP1 + TP Tidak Cair",
    low: "Evaluasi & Pembinaan",
    middle: "Sesuai Standar",
    high: "Apresiasi Kinerja",
    super: "Reward Super Performer",
  };
  const upd = db.prepare(
    "UPDATE performance_thresholds SET consequence = ? WHERE status = ? AND (consequence IS NULL OR consequence = '')"
  );
  for (const [status, text] of Object.entries(defaults)) {
    upd.run(text, status);
  }
}
