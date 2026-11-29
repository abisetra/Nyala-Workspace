// Pencarian global: task, workspace, anggota, dan objective.
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth, aksesEksternal } from "../middleware/auth.js";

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
  // Semua pengguna (termasuk admin/helpdesk) hanya melihat task/workspace
  // tempat ia owner/member. Jangan bocorkan workspace privat orang lain.
  const aksesWorkspace =
    " AND (w.owner_id = ? OR EXISTS (SELECT 1 FROM pm_workspace_members wm WHERE wm.workspace_id = w.id AND wm.member_id = ?))";

  try {
    const paramsTask = [like, like, req.user.id, req.user.id];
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

    const paramsWorkspace = [like, req.user.id, req.user.id];
    const workspaces = db
      .prepare(
        `SELECT w.id, w.name, w.description
           FROM pm_workspaces w
          WHERE w.name LIKE ? AND COALESCE(w.status, 'active') = 'active'${aksesWorkspace}
          ORDER BY w.name
          LIMIT 5`
      )
      .all(...paramsWorkspace);

    // Akun eksternal tidak melihat direktori karyawan maupun OKR.
    const eksternal = aksesEksternal(req.user);
    const members = eksternal ? [] : db
      .prepare(
        `SELECT id, name, short, role
           FROM members
          WHERE (name LIKE ? OR short LIKE ?) AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1 AND is_bot = 0
          ORDER BY name
          LIMIT 5`
      )
      .all(like, like);

    const objectives = eksternal ? [] : db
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
