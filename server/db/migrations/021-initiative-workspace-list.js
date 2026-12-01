/**
 * Migrasi 021: Tautkan Initiative & Subtugas OKR (`okr_kr_initiatives`) ke
 * List & Task pada Workspace OKR (`pm_lists` & `pm_tasks`).
 */

function punyaKolom(db, tabel, kolom) {
  return db
    .prepare(`PRAGMA table_info(${tabel})`)
    .all()
    .some((c) => c.name === kolom);
}

export function naik(db) {
  if (!punyaKolom(db, "okr_kr_initiatives", "pm_list_id")) {
    db.exec("ALTER TABLE okr_kr_initiatives ADD COLUMN pm_list_id TEXT REFERENCES pm_lists(id) ON DELETE SET NULL");
  }
  if (!punyaKolom(db, "okr_kr_initiatives", "pm_task_id")) {
    db.exec("ALTER TABLE okr_kr_initiatives ADD COLUMN pm_task_id TEXT REFERENCES pm_tasks(id) ON DELETE SET NULL");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_kri_pm_list ON okr_kr_initiatives(pm_list_id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_kri_pm_task ON okr_kr_initiatives(pm_task_id)");
}
