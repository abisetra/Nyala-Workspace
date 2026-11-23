/**
 * task_assignees dipakai sebagai tabel assignee tugas PM (pm_tasks), tetapi
 * schema.sql lama mendefinisikan FK ke tabel `tasks` (model lama). Database
 * produksi sudah diubah manual ke pm_tasks; install baru belum. Migrasi ini
 * menyamakan keduanya. No-op bila FK sudah benar.
 */
export function naik(db) {
  const fk = db.prepare("PRAGMA foreign_key_list(task_assignees)").all();
  const keTasks = fk.some((f) => f.from === "task_id" && f.table === "tasks");
  if (!keTasks) return;

  db.exec(`
    CREATE TABLE task_assignees_baru (
      task_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      PRIMARY KEY (task_id, member_id),
      FOREIGN KEY (task_id) REFERENCES pm_tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );
    INSERT OR IGNORE INTO task_assignees_baru (task_id, member_id)
      SELECT ta.task_id, ta.member_id FROM task_assignees ta
       WHERE ta.task_id IN (SELECT id FROM pm_tasks)
         AND ta.member_id IN (SELECT id FROM members);
    DROP TABLE task_assignees;
    ALTER TABLE task_assignees_baru RENAME TO task_assignees;
  `);
}
