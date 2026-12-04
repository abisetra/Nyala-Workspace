/**
 * Migrasi 026 — Urutan (Ordering) Objective & Key Result Bulanan/Tahunan:
 * - Menambah kolom `position INTEGER NOT NULL DEFAULT 0` pada:
 *   okr_objectives, okr_key_results, okr_yearly_objectives, okr_yearly_key_results
 * - Menginisialisasi nilai `position` awal secara berurutan per induk (period_id / objective_id)
 *   berdasarkan `created_at ASC` agar urutan lama tidak berubah.
 */
export function naik(db) {
  const addColIfMissing = (table, col, def) => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!tables) return false;
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      return true;
    }
    return false;
  };

  const initOrder = (table, groupCol) => {
    const rows = db
      .prepare(`SELECT id, ${groupCol} AS grp FROM ${table} ORDER BY ${groupCol} ASC, created_at ASC, id ASC`)
      .all();
    const upd = db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`);
    const counters = {};
    for (const r of rows) {
      const k = String(r.grp || "");
      const pos = counters[k] || 0;
      upd.run(pos, r.id);
      counters[k] = pos + 1;
    }
  };

  if (addColIfMissing("okr_objectives", "position", "INTEGER NOT NULL DEFAULT 0")) {
    initOrder("okr_objectives", "period_id");
  }
  if (addColIfMissing("okr_key_results", "position", "INTEGER NOT NULL DEFAULT 0")) {
    initOrder("okr_key_results", "objective_id");
  }
  if (addColIfMissing("okr_yearly_objectives", "position", "INTEGER NOT NULL DEFAULT 0")) {
    initOrder("okr_yearly_objectives", "period_id");
  }
  if (addColIfMissing("okr_yearly_key_results", "position", "INTEGER NOT NULL DEFAULT 0")) {
    initOrder("okr_yearly_key_results", "objective_id");
  }
}
