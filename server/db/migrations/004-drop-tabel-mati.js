/**
 * Fase D: buang tabel model lama yang sudah tidak dipakai kode aplikasi
 * (spaces/lists/tasks/goals, workspace generasi 1, DM generasi 1) beserta
 * `automations` yang FK-nya menggantung ke `lists`.
 *
 * Aman dijalankan berulang (DROP IF EXISTS) dan di DB kosong. Backup pra-deploy
 * di VPS menyimpan data lama sebelum migrasi ini berjalan.
 */
const TABEL = [
  // anak dulu, induk terakhir (FK)
  "comments",
  "list_members",
  "tasks",
  "goal_comments",
  "goal_members",
  "goals",
  "automations",
  "lists",
  "folders",
  "spaces",
  "workspace_task_attachments",
  "workspace_task_comments",
  "workspace_tasks",
  "workspace_lists",
  "workspace_categories",
  "workspace_members",
  "project_workspaces",
  "direct_messages",
  "workspaces",
];

export function naik(db) {
  const ada = (nama) =>
    !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);

  // FK dimatikan selama drop agar urutan tidak menjadi masalah; pragma ini
  // tidak bisa diubah di dalam transaksi, jadi diatur sebelum loop.
  db.pragma("foreign_keys = OFF");
  try {
    for (const t of TABEL) {
      if (ada(t)) db.exec(`DROP TABLE IF EXISTS ${t}`);
    }
  } finally {
    db.pragma("foreign_keys = ON");
  }
}
