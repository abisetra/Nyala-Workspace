// Diagnosa sementara: kenapa task yang jatuh tempo HARI INI tidak muncul di dry-run.
const Database = require("/app/server/node_modules/better-sqlite3");
const d = new Database("/app/server/db/nyalaos.sqlite", { readonly: true });

const today = "2026-11-23";
const rows = d.prepare("SELECT id, name, due_date, completed_at, workspace_id, assignee_id FROM pm_tasks WHERE due_date LIKE ?").all(`${today}%`);
console.log(`task dengan due_date ${today}: ${rows.length}`);
for (const t of rows) {
  const ws = d.prepare("SELECT id, name, status FROM pm_workspaces WHERE id = ?").get(t.workspace_id);
  const asg = d.prepare("SELECT member_id FROM task_assignees WHERE task_id = ?").all(t.id);
  const m = t.assignee_id ? d.prepare("SELECT name FROM members WHERE id = ?").get(t.assignee_id) : null;
  console.log(`  ${t.name.slice(0, 28).padEnd(28)} ws=${t.workspace_id} (${ws ? ws.status : "TIDAK ADA"}) assignee=${t.assignee_id || "-"} ${m ? m.name : ""} task_assignees=${asg.length} completed=${t.completed_at}`);
}

console.log("\n-- yang LOLOS join notifier untuk tanggal itu --");
const lolos = d.prepare(`
  SELECT t.id, t.name, t.due_date, m.name AS anggota
  FROM pm_tasks t
  JOIN pm_workspaces w ON w.id = t.workspace_id
  JOIN (
    SELECT task_id, member_id FROM task_assignees WHERE member_id IS NOT NULL
    UNION
    SELECT id, assignee_id FROM pm_tasks WHERE assignee_id IS NOT NULL
  ) a ON a.task_id = t.id
  JOIN members m ON m.id = a.member_id
  WHERE (t.completed_at IS NULL OR t.completed_at = 0)
    AND t.due_date LIKE ?
    AND COALESCE(w.status, 'active') = 'active'
    AND COALESCE(m.is_bot, 0) = 0
`).all(`${today}%`);
console.log(`jumlah: ${lolos.length}`);
for (const r of lolos) console.log(`  ${r.name.slice(0, 30).padEnd(30)} ${r.anggota}`);

console.log("\n-- sebaran semua due_date yang lolos join, 10 terdekat --");
const seb = d.prepare(`
  SELECT substr(t.due_date,1,10) d, COUNT(*) n
  FROM pm_tasks t
  JOIN pm_workspaces w ON w.id = t.workspace_id
  JOIN (
    SELECT task_id, member_id FROM task_assignees WHERE member_id IS NOT NULL
    UNION
    SELECT id, assignee_id FROM pm_tasks WHERE assignee_id IS NOT NULL
  ) a ON a.task_id = t.id
  JOIN members m ON m.id = a.member_id
  WHERE (t.completed_at IS NULL OR t.completed_at = 0)
    AND t.due_date IS NOT NULL AND t.due_date <> ''
    AND COALESCE(w.status, 'active') = 'active'
    AND COALESCE(m.is_bot, 0) = 0
    AND substr(t.due_date,1,10) >= '2026-11-20'
  GROUP BY d ORDER BY d LIMIT 10
`).all();
for (const s of seb) console.log(`  ${s.d}  ${s.n}`);
