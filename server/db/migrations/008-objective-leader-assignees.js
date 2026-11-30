/**
 * Objective punya leader dan assignee (bukan hanya owner tunggal).
 *
 * - `leader_id`: satu penanggung jawab objective.
 * - `okr_objective_assignees`: banyak anggota yang mengampu objective tersebut.
 *
 * Dipakai raport per orang: selain key result, orang yang menjadi leader/assignee
 * objective juga melihat nilai objective-nya.
 */
export function naik(db) {
  const kolom = db.prepare("PRAGMA table_info(okr_objectives)").all().map((c) => c.name);
  if (!kolom.includes("leader_id")) {
    db.exec("ALTER TABLE okr_objectives ADD COLUMN leader_id TEXT REFERENCES members(id) ON DELETE SET NULL");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS okr_objective_assignees (
      objective_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      PRIMARY KEY (objective_id, member_id),
      FOREIGN KEY (objective_id) REFERENCES okr_objectives(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    )
  `);
  db.exec("CREATE INDEX IF NOT EXISTS idx_okr_objective_assignees_member ON okr_objective_assignees(member_id)");
}
