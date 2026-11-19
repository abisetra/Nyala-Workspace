// Pencarian global: task, workspace, anggota, dan objective.
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

/**
 * GET /api/search?q=...
 * Hasil dibatasi per kategori agar ringan dan relevan.
 */
router.get("/api/search", requireAuth, (req, res) => {
  const q = String(req.query.q || "").trim();

  if (q.length < 2) {
    return res.json({ query: q, tasks: [], workspaces: [], members: [], objectives: [] });
  }

  const like = `%${q}%`;
  // Admin/helpdesk adalah pengawas global. Pengguna lain hanya boleh melihat
  // workspace tempat ia owner/member — jangan bocorkan task workspace orang lain.
  const privileged = !!(req.user?.is_admin || req.user?.role === "helpdesk");
  const aksesWorkspace = privileged
    ? ""
    : " AND (w.owner_id = ? OR EXISTS (SELECT 1 FROM pm_workspace_members wm WHERE wm.workspace_id = w.id AND wm.member_id = ?))";

  try {
    const paramsTask = [like, like];
    if (!privileged) paramsTask.push(req.user.id, req.user.id);
    const tasks = db
      .prepare(
        `SELECT t.id, t.name, t.status, t.due_date, t.workspace_id,
                w.name AS workspace_name, l.name AS list_name
           FROM pm_tasks t
           LEFT JOIN pm_workspaces w ON w.id = t.workspace_id
           LEFT JOIN pm_lists l ON l.id = t.list_id
          WHERE (t.name LIKE ? OR COALESCE(t.description, '') LIKE ?)${aksesWorkspace}
          ORDER BY CASE WHEN t.status = 'done' THEN 1 ELSE 0 END,
                   COALESCE(t.updated_at, t.created_at) DESC
          LIMIT 8`
      )
      .all(...paramsTask);

    const paramsWorkspace = [like];
    if (!privileged) paramsWorkspace.push(req.user.id, req.user.id);
    const workspaces = db
      .prepare(
        `SELECT w.id, w.name, w.description
           FROM pm_workspaces w
          WHERE w.name LIKE ? AND COALESCE(w.status, 'active') = 'active'${aksesWorkspace}
          ORDER BY w.name
          LIMIT 5`
      )
      .all(...paramsWorkspace);

    const members = db
      .prepare(
        `SELECT id, name, short, role
           FROM members
          WHERE name LIKE ? OR short LIKE ?
          ORDER BY name
          LIMIT 5`
      )
      .all(like, like);

    const objectives = db
      .prepare(
        `SELECT o.id, o.name, p.name AS period_name
           FROM okr_objectives o
           LEFT JOIN okr_periods p ON p.id = o.period_id
          WHERE o.name LIKE ?
          ORDER BY COALESCE(o.created_at, 0) DESC
          LIMIT 5`
      )
      .all(like);

    res.json({ query: q, tasks, workspaces, members, objectives });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
