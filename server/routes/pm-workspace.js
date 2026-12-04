// Project Management Workspace Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth, requirePermission, aksesEksternal } from "../middleware/auth.js";
import { createNotification } from "./notifications.js";
import { notifyMentions } from "../lib/mentions.js";
import {
  sinkronkanPmTaskKeInitiative,
  sinkronkanSubtaskPmKeInitiative,
  hapusInitiativeUntukPmTask,
} from "../services/okr-workspace.js";
import {
  requireWorkspaceAccess,
  requireWorkspaceOwner,
  requireListAccess,
  requireTaskAccess,
  requireCategoryAccess,
  requireCommentAccess
} from "../middleware/pm-access.js";

const router = Router();

// ============================================================
// WORKSPACES
// ============================================================

// Menambahkan `visibility` hasil turunan is_private supaya klien tidak perlu
// menebak: "public" = semua orang, "private" = hanya pemilik & anggota.
function denganVisibilitas(w) {
  if (!w) return w;
  return { ...w, visibility: Number(w.is_private) === 1 ? "private" : "public" };
}

// Get all workspaces (user has access to)
router.get("/api/pm/workspaces", requireAuth, requirePermission("pm_workspace", "view"), (req, res) => {
  const { status } = req.query; // 'active' or 'archived'
  const statusFilter = status === 'archived' ? 'archived' : 'active';

  // Publik: terlihat semua orang. Privat: hanya pemilik & anggota yang
  // di-assign. (Admin platform tidak otomatis melihat workspace privat.)
  // Akun eksternal hanya melihat workspace tempat ia pemilik/anggota.
  const filterAkses = aksesEksternal(req.user)
    ? "(w.owner_id = ? OR wm.member_id IS NOT NULL)"
    : "(w.owner_id = ? OR wm.member_id IS NOT NULL OR COALESCE(w.is_private, 0) = 0)";
  const params = [req.user.id, req.user.id, req.user.id, statusFilter, statusFilter];

  const workspaces = db.prepare(`
    SELECT w.*,
      w.owner_id as created_by,
      m.name as owner_name, m.short as owner_short, m.color as owner_color,
      wm.role as my_role,
      COUNT(DISTINCT CASE WHEN n.is_read = 0 THEN n.id END) as unread_count
    FROM pm_workspaces w
    LEFT JOIN members m ON w.owner_id = m.id
    LEFT JOIN pm_workspace_members wm ON w.id = wm.workspace_id AND wm.member_id = ?
    LEFT JOIN notifications n ON n.user_id = ? AND (
        n.link LIKE ('workspaces:' || w.id || '%')
        OR n.link LIKE ('/pm/workspace/' || w.id || '%')
      ) AND n.is_read = 0
    WHERE ${filterAkses}
      AND (w.status = ? OR (w.status IS NULL AND ? = 'active'))
    GROUP BY w.id
    ORDER BY w.updated_at DESC
  `).all(...params);

  res.json(workspaces.map(denganVisibilitas));
});

// Get single workspace
router.get("/api/pm/workspaces/:id", requireAuth, requirePermission("pm_workspace", "view"), (req, res) => {
  const workspace = db.prepare(`
    SELECT w.*,
      m.name as owner_name, m.short as owner_short, m.color as owner_color,
      (SELECT role FROM pm_workspace_members WHERE workspace_id = w.id AND member_id = ?) as my_role
    FROM pm_workspaces w
    LEFT JOIN members m ON w.owner_id = m.id
    WHERE w.id = ?
  `).get(req.user.id, req.params.id);

  if (!workspace) {
    return res.status(404).json({ error: "Workspace not found" });
  }

  // Check access
  const access = db.prepare(`
    SELECT role FROM pm_workspace_members WHERE workspace_id = ? AND member_id = ?
  `).get(req.params.id, req.user.id);

  const bolehPublik = Number(workspace.is_private) !== 1 && !aksesEksternal(req.user);
  if (workspace.owner_id !== req.user.id && !access && !bolehPublik) {
    return res.status(403).json({ error: "Access denied" });
  }

  res.json(denganVisibilitas(workspace));
});

// Create workspace
router.post("/api/pm/workspaces", requireAuth, (req, res) => {
  const { name, description, color, icon, is_private } = req.body;
  const id = "pmw_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();

  db.prepare(`
    INSERT INTO pm_workspaces (id, name, description, color, icon, owner_id, is_private, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(id, name, description || null, color || "#E8590C", icon || null, req.user.id, is_private ? 1 : 0, now, now);

  // Add owner as member
  db.prepare(`
    INSERT INTO pm_workspace_members (workspace_id, member_id, role, added_at)
    VALUES (?, ?, 'owner', ?)
  `).run(id, req.user.id, now);

  // Anggota yang dipilih saat membuat workspace langsung ditambahkan,
  // sehingga pengaturan awal tidak perlu dibuka dua kali.
  const anggotaAwal = Array.isArray(req.body?.member_ids) ? req.body.member_ids : [];
  if (anggotaAwal.length) {
    const tambah = db.prepare(`
      INSERT OR IGNORE INTO pm_workspace_members (workspace_id, member_id, role, added_at)
      VALUES (?, ?, 'member', ?)
    `);
    anggotaAwal.forEach((memberId) => {
      if (!memberId || memberId === req.user.id) return;
      tambah.run(id, memberId, now);
      try {
        createNotification(
          memberId,
          "workspace_added",
          "Ditambahkan ke Workspace",
          `Anda ditambahkan ke workspace "${name}"`,
          `workspaces:${id}`
        );
      } catch {
        /* notifikasi opsional */
      }
    });
  }

  recordLog({
    actorId: req.user.id,
    action: "buat",
    entityType: "workspace",
    entityId: id,
    entityName: name,
    summary: `Membuat workspace "${name}" (${is_private ? "privat" : "publik"}, ${anggotaAwal.length} anggota)`,
    changes: { is_private: is_private ? 1 : 0 },
  });

  res.json({ id, anggota: anggotaAwal.length });
});

// Update workspace
router.patch("/api/pm/workspaces/:id", requireAuth, (req, res) => {
  const { name, description, color, icon, status, is_private, visibility } = req.body;

  // Check ownership
  const workspace = db.prepare("SELECT owner_id FROM pm_workspaces WHERE id = ?").get(req.params.id);
  if (!workspace || workspace.owner_id !== req.user.id) {
    return res.status(403).json({ error: "Access denied" });
  }

  // Klien boleh mengirim `is_private` (0/1) atau `visibility` ("public"/"private").
  let privat;
  if (is_private !== undefined) privat = is_private ? 1 : 0;
  else if (visibility !== undefined) privat = visibility === "private" ? 1 : 0;

  const updates = [];
  const values = [];

  if (name !== undefined) { updates.push("name = ?"); values.push(name); }
  if (description !== undefined) { updates.push("description = ?"); values.push(description); }
  if (color !== undefined) { updates.push("color = ?"); values.push(color); }
  if (icon !== undefined) { updates.push("icon = ?"); values.push(icon); }
  if (status !== undefined) { updates.push("status = ?"); values.push(status); }
  if (privat !== undefined) { updates.push("is_private = ?"); values.push(privat); }

  if (updates.length > 0) {
    updates.push("updated_at = ?");
    values.push(Date.now());
    values.push(req.params.id);
    db.prepare(`UPDATE pm_workspaces SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  const sesudah = db.prepare("SELECT is_private FROM pm_workspaces WHERE id = ?").get(req.params.id);

  if (privat !== undefined) {
    const nama = db.prepare("SELECT name FROM pm_workspaces WHERE id = ?").get(req.params.id);
    recordLog({
      actorId: req.user.id,
      action: "ubah-visibilitas",
      entityType: "workspace",
      entityId: req.params.id,
      entityName: nama?.name || null,
      summary: `Mengubah visibilitas workspace "${nama?.name || req.params.id}" menjadi ${privat ? "privat (hanya anggota)" : "publik"}`,
      changes: { is_private: privat },
    });
  }

  res.json({ success: true, ...denganVisibilitas(sesudah) });
});

// Delete workspace
router.delete("/api/pm/workspaces/:id", requireAuth, (req, res) => {
  const workspace = db.prepare("SELECT owner_id FROM pm_workspaces WHERE id = ?").get(req.params.id);
  if (!workspace || workspace.owner_id !== req.user.id) {
    return res.status(403).json({ error: "Access denied" });
  }

  const namaWs = db.prepare("SELECT name FROM pm_workspaces WHERE id = ?").get(req.params.id);
  db.prepare("DELETE FROM pm_workspaces WHERE id = ?").run(req.params.id);
  recordLog({
    actorId: req.user.id,
    action: "hapus",
    entityType: "workspace",
    entityId: req.params.id,
    entityName: namaWs?.name || null,
    summary: `Menghapus workspace "${namaWs?.name || req.params.id}"`,
  });
  res.json({ success: true });
});

// ============================================================
// WORKSPACE MEMBERS
// ============================================================

// Get workspace members
router.get("/api/pm/workspaces/:id/members", requireAuth, requireWorkspaceAccess, (req, res) => {
  const members = db.prepare(`
    SELECT m.id, m.name, m.short, m.color, m.email, m.level,
           d.name as division_name,
           wm.role, wm.added_at
    FROM pm_workspace_members wm
    LEFT JOIN members m ON wm.member_id = m.id
    LEFT JOIN divisions d ON m.division_id = d.id
    WHERE wm.workspace_id = ?
      AND COALESCE(m.is_active, 1) = 1
    ORDER BY wm.added_at
  `).all(req.params.id);

  res.json(members);
});

// Add member to workspace
router.post("/api/pm/workspaces/:id/members", requireAuth, requireWorkspaceOwner, (req, res) => {
  const { member_id, role } = req.body;

  // Get workspace name for notification
  const workspace = db.prepare("SELECT name FROM pm_workspaces WHERE id = ?").get(req.params.id);

  const now = Date.now();
  db.prepare(`
    INSERT OR IGNORE INTO pm_workspace_members (workspace_id, member_id, role, added_at)
    VALUES (?, ?, ?, ?)
  `).run(req.params.id, member_id, role || "member", now);

  // Send notification
  if (member_id !== req.user.id) {
    createNotification(
      member_id,
      "workspace_added",
      "Ditambahkan ke Workspace",
      `Anda ditambahkan ke workspace "${workspace.name}"`,
      `workspaces:${req.params.id}`
    );
  }

  res.json({ success: true });
});

// Remove member from workspace
router.delete("/api/pm/workspaces/:id/members/:memberId", requireAuth, requireWorkspaceOwner, (req, res) => {
  db.prepare(`
    DELETE FROM pm_workspace_members WHERE workspace_id = ? AND member_id = ?
  `).run(req.params.id, req.params.memberId);

  res.json({ success: true });
});

// ============================================================
// CATEGORIES
// ============================================================

// Get categories in workspace
router.get("/api/pm/workspaces/:id/categories", requireAuth, requireWorkspaceAccess, (req, res) => {
  const categories = db.prepare(`
    SELECT * FROM pm_categories
    WHERE workspace_id = ?
    ORDER BY position
  `).all(req.params.id);

  res.json(categories);
});

// Create category
router.post("/api/pm/workspaces/:id/categories", requireAuth, requireWorkspaceAccess, (req, res) => {
  const { name, color } = req.body;
  const id = "pmc_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();

  const maxPos = db.prepare(`
    SELECT COALESCE(MAX(position), -1) + 1 as pos FROM pm_categories WHERE workspace_id = ?
  `).get(req.params.id);

  db.prepare(`
    INSERT INTO pm_categories (id, workspace_id, name, color, position, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, req.params.id, name, color || null, maxPos.pos, now);

  res.json({ id });
});

// Update category
router.patch("/api/pm/categories/:id", requireAuth, requireCategoryAccess, (req, res) => {
  const { name, color, collapsed } = req.body;
  const updates = [];
  const values = [];

  if (name !== undefined) { updates.push("name = ?"); values.push(name); }
  if (color !== undefined) { updates.push("color = ?"); values.push(color); }
  if (collapsed !== undefined) { updates.push("collapsed = ?"); values.push(collapsed ? 1 : 0); }

  if (updates.length > 0) {
    values.push(req.params.id);
    db.prepare(`UPDATE pm_categories SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  res.json({ success: true });
});

// Delete category
router.delete("/api/pm/categories/:id", requireAuth, requireCategoryAccess, (req, res) => {
  db.prepare("DELETE FROM pm_categories WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// ============================================================
// LISTS
// ============================================================

// Get lists in workspace
router.get("/api/pm/workspaces/:id/lists", requireAuth, requireWorkspaceAccess, (req, res) => {
  const lists = db.prepare(`
    SELECT l.*, c.name as category_name
    FROM pm_lists l
    LEFT JOIN pm_categories c ON l.category_id = c.id
    WHERE l.workspace_id = ?
    ORDER BY c.position, l.position
  `).all(req.params.id);

  res.json(lists);
});

// Create list
router.post("/api/pm/workspaces/:id/lists", requireAuth, requireWorkspaceAccess, (req, res) => {
  const { name, category_id, color } = req.body;
  const id = "pml_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();

  const maxPos = db.prepare(`
    SELECT COALESCE(MAX(position), -1) + 1 as pos FROM pm_lists
    WHERE workspace_id = ? AND ${category_id ? 'category_id = ?' : 'category_id IS NULL'}
  `).get(category_id ? [req.params.id, category_id] : [req.params.id]);

  db.prepare(`
    INSERT INTO pm_lists (id, workspace_id, category_id, name, color, position, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.params.id, category_id || null, name, color || null, maxPos.pos, now);

  res.json({ id });
});

// Update list
router.patch("/api/pm/lists/:id", requireAuth, requireListAccess, (req, res) => {
  const { name, color, category_id } = req.body;
  const updates = [];
  const values = [];

  if (name !== undefined) { updates.push("name = ?"); values.push(name); }
  if (color !== undefined) { updates.push("color = ?"); values.push(color); }
  if (category_id !== undefined) { updates.push("category_id = ?"); values.push(category_id); }

  if (updates.length > 0) {
    values.push(req.params.id);
    db.prepare(`UPDATE pm_lists SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  res.json({ success: true });
});

// Delete list
router.delete("/api/pm/lists/:id", requireAuth, requireListAccess, (req, res) => {
  db.prepare("DELETE FROM pm_lists WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// ============================================================
// TASKS
// ============================================================

// Get tasks in workspace
router.get("/api/pm/workspaces/:id/tasks", requireAuth, requireWorkspaceAccess, (req, res) => {
  const { list_id, assignee_id } = req.query;

  let query = `
    SELECT t.*,
      l.name as list_name,
      leader.name as leader_name, leader.short as leader_short, leader.color as leader_color,
      GROUP_CONCAT(DISTINCT ta.member_id) as assignee_ids,
      GROUP_CONCAT(DISTINCT assignee.name) as assignee_names,
      GROUP_CONCAT(DISTINCT assignee.short) as assignee_shorts,
      GROUP_CONCAT(DISTINCT assignee.color) as assignee_colors,
      creator.name as created_by_name,
      ini.id as okr_initiative_id,
      COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id) as resolved_kr_id,
      kr.name as kr_name,
      obj.name as objective_name
    FROM pm_tasks t
    LEFT JOIN pm_lists l ON t.list_id = l.id
    LEFT JOIN members leader ON t.leader_id = leader.id
    LEFT JOIN task_assignees ta ON t.id = ta.task_id
    LEFT JOIN members assignee ON ta.member_id = assignee.id
    LEFT JOIN members creator ON t.created_by = creator.id
    LEFT JOIN okr_kr_initiatives ini ON ini.pm_task_id = t.id
    LEFT JOIN pm_tasks pt ON pt.id = t.parent_id
    LEFT JOIN okr_kr_initiatives pini ON pini.pm_task_id = pt.id
    LEFT JOIN okr_key_results kr ON kr.id = COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id)
    LEFT JOIN okr_objectives obj ON obj.id = kr.objective_id
    WHERE t.workspace_id = ?
  `;

  const params = [req.params.id];

  if (list_id) {
    query += " AND t.list_id = ?";
    params.push(list_id);
  }

  if (assignee_id) {
    query += " AND ta.member_id = ?";
    params.push(assignee_id);
  }

  query += " GROUP BY t.id ORDER BY t.position, t.created_at";

  const tasks = db.prepare(query).all(...params);
  res.json(tasks);
});

// Get my assigned tasks
router.get("/api/pm/tasks/my-assigned", requireAuth, requirePermission("pm_workspace", "view"), (req, res) => {
  const tasks = db.prepare(`
    SELECT t.*,
      w.name as workspace_name, w.color as workspace_color,
      l.name as list_name,
      leader.name as leader_name, leader.short as leader_short, leader.color as leader_color
    FROM pm_tasks t
    LEFT JOIN task_assignees ta ON t.id = ta.task_id
    LEFT JOIN pm_workspaces w ON t.workspace_id = w.id
    LEFT JOIN pm_lists l ON t.list_id = l.id
    LEFT JOIN members leader ON t.leader_id = leader.id
    WHERE ta.member_id = ?
    GROUP BY t.id
    ORDER BY t.due_date IS NULL, t.due_date, t.created_at DESC
  `).all(req.user.id);

  res.json(tasks);
});

// Create task
router.post("/api/pm/lists/:listId/tasks", requireAuth, requireListAccess, (req, res) => {
  const { name, description, leader_id, assignee_ids, status, priority, start_date, due_date, kr_id, parent_id } = req.body;

  console.log("[CREATE TASK] Request body:", req.body);
  console.log("[CREATE TASK] assignee_ids:", assignee_ids, "Type:", typeof assignee_ids, "IsArray:", Array.isArray(assignee_ids));

  const id = "pmt_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();

  const maxPos = db.prepare(`
    SELECT COALESCE(MAX(position), -1) + 1 as pos FROM pm_tasks WHERE list_id = ?
  `).get(req.params.listId);

  // Task dan seluruh assignee-nya disimpan dalam satu transaksi: dulu galat
  // di tengah perulangan (ReferenceError `taskId`) membuat assignee ke-2 dst.
  // hilang diam-diam sementara API tetap membalas 200.
  const assigneeBaru = [...new Set((Array.isArray(assignee_ids) ? assignee_ids : []).filter(Boolean))];
  try {
    db.transaction(() => {
      db.prepare(`
        INSERT INTO pm_tasks (
          id, list_id, workspace_id, name, description, leader_id, assignee_id,
          status, priority, start_date, due_date, kr_id, parent_id, position, created_at, updated_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, req.params.listId, req.workspaceId, name, description || null,
        leader_id || null, null,
        status || "todo", priority || "medium",
        start_date || null, due_date || null,
        kr_id || null, parent_id || null,
        maxPos.pos, now, now, req.user.id
      );
      const insertAssignee = db.prepare("INSERT INTO task_assignees (task_id, member_id) VALUES (?, ?)");
      for (const assigneeId of assigneeBaru) insertAssignee.run(id, assigneeId);
    })();
  } catch (err) {
    console.error("Failed to insert task:", err);
    return res.status(500).json({ error: "Failed to create task: " + err.message });
  }

  // Notifikasi dikirim setelah transaksi sukses; kegagalan notifikasi tidak
  // membatalkan task yang sudah tersimpan.
  if (assigneeBaru.length > 0) {
    const workspace = db.prepare("SELECT name FROM pm_workspaces WHERE id = ?").get(req.workspaceId);
    for (const assigneeId of assigneeBaru) {
      if (assigneeId === req.user.id) continue;
      try {
        createNotification(
          assigneeId,
          "task_assigned",
          "Task Baru Ditugaskan",
          `Anda ditugaskan task "${name}" di workspace "${workspace?.name || 'Unknown'}"`,
          `workspaces:${req.workspaceId}:task:${id}`
        );
      } catch (err) {
        console.error("Failed to notify assignee:", err);
      }
    }
  }

  res.json({ id });
});

// Get task details
router.get("/api/pm/tasks/:id", requireAuth, requireTaskAccess, (req, res) => {
  const task = db.prepare(`
    SELECT t.*,
      l.name as leader_name, l.short as leader_short, l.color as leader_color,
      GROUP_CONCAT(DISTINCT ta.member_id) as assignee_ids,
      GROUP_CONCAT(DISTINCT assignee.name) as assignee_names,
      GROUP_CONCAT(DISTINCT assignee.short) as assignee_shorts,
      GROUP_CONCAT(DISTINCT assignee.color) as assignee_colors,
      w.name as workspace_name,
      ini.id as okr_initiative_id,
      COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id) as resolved_kr_id,
      kr.name as kr_name,
      obj.name as objective_name
    FROM pm_tasks t
    LEFT JOIN members l ON t.leader_id = l.id
    LEFT JOIN task_assignees ta ON t.id = ta.task_id
    LEFT JOIN members assignee ON ta.member_id = assignee.id
    LEFT JOIN pm_workspaces w ON t.workspace_id = w.id
    LEFT JOIN okr_kr_initiatives ini ON ini.pm_task_id = t.id
    LEFT JOIN pm_tasks pt ON pt.id = t.parent_id
    LEFT JOIN okr_kr_initiatives pini ON pini.pm_task_id = pt.id
    LEFT JOIN okr_key_results kr ON kr.id = COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id)
    LEFT JOIN okr_objectives obj ON obj.id = kr.objective_id
    WHERE t.id = ?
    GROUP BY t.id
  `).get(req.params.id);

  if (!task) {
    return res.status(404).json({ error: "Task not found" });
  }

  res.json(task);
});

// Get subtasks of a task
router.get("/api/pm/tasks/:id/subtasks", requireAuth, requireTaskAccess, (req, res) => {
  const rows = db.prepare(`
    SELECT t.*,
      GROUP_CONCAT(DISTINCT ta.member_id) as assignee_ids,
      GROUP_CONCAT(DISTINCT assignee.name) as assignee_names,
      ini.id as okr_initiative_id,
      COALESCE(t.leader_id, ini.leader_id) as leader_id,
      ini.qty_target as qty_target,
      ini.qty_result as qty_result,
      ini.unit as unit,
      COALESCE(NULLIF(t.description, ''), ini.description) as description,
      COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id) as resolved_kr_id,
      kr.name as kr_name
    FROM pm_tasks t
    LEFT JOIN task_assignees ta ON t.id = ta.task_id
    LEFT JOIN members assignee ON ta.member_id = assignee.id
    LEFT JOIN okr_kr_initiatives ini ON ini.pm_task_id = t.id
    LEFT JOIN pm_tasks pt ON pt.id = t.parent_id
    LEFT JOIN okr_kr_initiatives pini ON pini.pm_task_id = pt.id
    LEFT JOIN okr_key_results kr ON kr.id = COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id)
    WHERE t.parent_id = ?
    GROUP BY t.id
    ORDER BY
      CASE WHEN t.status = 'done' THEN 1 ELSE 0 END ASC,
      t.position ASC,
      t.created_at ASC
  `).all(req.params.id);
  res.json(rows);
});

// Create subtask under a parent task
router.post("/api/pm/tasks/:id/subtasks", requireAuth, requireTaskAccess, (req, res) => {
  const parent = db.prepare("SELECT * FROM pm_tasks WHERE id = ?").get(req.params.id);
  if (!parent) return res.status(404).json({ error: "Parent task not found" });

  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Judul subtugas wajib diisi" });

  const id = "pmt_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();
  const maxPos = db.prepare(
    "SELECT COALESCE(MAX(position), -1) + 1 as pos FROM pm_tasks WHERE parent_id = ?"
  ).get(parent.id);

  const assigneeIds = Array.isArray(req.body?.assignee_ids) && req.body.assignee_ids.length
    ? [...new Set(req.body.assignee_ids.filter(Boolean))]
    : [req.user.id];

  const parentIni = db.prepare("SELECT kr_id FROM okr_kr_initiatives WHERE pm_task_id = ?").get(parent.id);
  const inheritedKrId = parent.kr_id || parentIni?.kr_id || null;

  db.transaction(() => {
    db.prepare(`
      INSERT INTO pm_tasks (
        id, list_id, workspace_id, name, description, leader_id, assignee_id,
        status, priority, start_date, due_date, kr_id, parent_id, position, created_at, updated_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      parent.list_id,
      parent.workspace_id,
      name,
      req.body?.description || null,
      null,
      assigneeIds[0] || null,
      "todo",
      req.body?.priority || parent.priority || "medium",
      req.body?.start_date || null,
      req.body?.due_date || null,
      inheritedKrId,
      parent.id,
      maxPos.pos,
      now,
      now,
      req.user.id
    );
    const insA = db.prepare("INSERT OR IGNORE INTO task_assignees (task_id, member_id) VALUES (?, ?)");
    for (const mid of assigneeIds) insA.run(id, mid);
  })();

  try {
    sinkronkanSubtaskPmKeInitiative(db, id, req.user.id);
  } catch (syncErr) {
    console.error("[okr-workspace] sync balik subtugas ke initiative gagal:", syncErr.message);
  }

  const created = db.prepare(`
    SELECT t.*,
      GROUP_CONCAT(DISTINCT ta.member_id) as assignee_ids,
      GROUP_CONCAT(DISTINCT assignee.name) as assignee_names,
      ini.id as okr_initiative_id,
      COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id) as resolved_kr_id,
      kr.name as kr_name
    FROM pm_tasks t
    LEFT JOIN task_assignees ta ON t.id = ta.task_id
    LEFT JOIN members assignee ON ta.member_id = assignee.id
    LEFT JOIN okr_kr_initiatives ini ON ini.pm_task_id = t.id
    LEFT JOIN pm_tasks pt ON pt.id = t.parent_id
    LEFT JOIN okr_kr_initiatives pini ON pini.pm_task_id = pt.id
    LEFT JOIN okr_key_results kr ON kr.id = COALESCE(t.kr_id, ini.kr_id, pt.kr_id, pini.kr_id)
    WHERE t.id = ?
    GROUP BY t.id
  `).get(id);
  res.status(201).json(created);
});

// Update task
router.patch("/api/pm/tasks/:id", requireAuth, requireTaskAccess, (req, res) => {
  try {
    const allowedFields = [
      "name", "description", "leader_id", "status",
      "priority", "start_date", "due_date", "completed_at", "kr_id", "parent_id", "list_id"
    ];

    const updates = [];
    const values = [];

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(req.body[field] === "" && (field === "kr_id" || field === "parent_id") ? null : req.body[field]);
      }
    });

    // Otomatis catat / bersihkan completed_at saat status berubah ke/dari "done"
    if (req.body.status !== undefined && req.body.completed_at === undefined) {
      updates.push("completed_at = ?");
      values.push(req.body.status === "done" ? Date.now() : null);
    }

    if (updates.length > 0) {
      updates.push("updated_at = ?");
      values.push(Date.now());
      values.push(req.params.id);
      db.prepare(`UPDATE pm_tasks SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

    // Handle assignees update
    if (req.body.assignee_ids !== undefined) {

      const task = db.prepare(`
        SELECT t.name, w.name as workspace_name, w.id as workspace_id
        FROM pm_tasks t
        LEFT JOIN pm_workspaces w ON t.workspace_id = w.id
        WHERE t.id = ?
      `).get(req.params.id);

      // Get old assignees
      const oldAssignees = db.prepare("SELECT member_id FROM task_assignees WHERE task_id = ?").all(req.params.id).map(a => a.member_id);

      // Ganti assignee dalam satu transaksi: kalau satu insert gagal, tugas
      // tidak ditinggalkan tanpa assignee.
      const assigneeBaru = (Array.isArray(req.body.assignee_ids) ? req.body.assignee_ids : []).filter(Boolean);
      db.transaction(() => {
        db.prepare("DELETE FROM task_assignees WHERE task_id = ?").run(req.params.id);
        const insertAssignee = db.prepare("INSERT INTO task_assignees (task_id, member_id) VALUES (?, ?)");
        for (const assigneeId of assigneeBaru) insertAssignee.run(req.params.id, assigneeId);
      })();

      // Notifikasi dikirim setelah transaksi sukses, hanya untuk assignee baru.
      for (const assigneeId of assigneeBaru) {
        if (!oldAssignees.includes(assigneeId) && assigneeId !== req.user.id) {
          createNotification(
            assigneeId,
            "task_assigned",
            "Task Ditugaskan",
            `Anda ditugaskan task "${task.name}" di workspace "${task.workspace_name}"`,
            `workspaces:${task.workspace_id}:task:${task.id}`
          );
        }
      }
    }

    try {
      sinkronkanPmTaskKeInitiative(db, req.params.id);
    } catch (syncErr) {
      console.error("[okr-workspace] sync balik task ke initiative gagal:", syncErr.message);
    }

    res.json({ success: true });
  } catch (err) {
    console.error("[UPDATE TASK ERROR]", err);
    res.status(500).json({ error: "Gagal memperbarui task" });
  }
});

// Delete task
router.delete("/api/pm/tasks/:id", requireAuth, requireTaskAccess, (req, res) => {
  try {
    hapusInitiativeUntukPmTask(db, req.params.id);
  } catch (syncErr) {
    console.error("[okr-workspace] sync hapus initiative dari task gagal:", syncErr.message);
  }
  db.prepare("DELETE FROM pm_tasks WHERE parent_id = ?").run(req.params.id);
  db.prepare("DELETE FROM pm_tasks WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// ============================================================
// COMMENTS
// ============================================================

// Get comments for task
router.get("/api/pm/tasks/:id/comments", requireAuth, requireTaskAccess, (req, res) => {
  const comments = db.prepare(`
    SELECT c.*,
      m.name as author_name, m.short as author_short, m.color as author_color
    FROM pm_task_comments c
    LEFT JOIN members m ON c.author_id = m.id
    WHERE c.task_id = ?
    ORDER BY c.created_at
  `).all(req.params.id);

  // Fetch attachments for each comment
  const attachments = db.prepare(`
    SELECT a.*,
      m.name as uploader_name, m.short as uploader_short, m.color as uploader_color
    FROM pm_task_attachments a
    LEFT JOIN members m ON a.uploaded_by = m.id
    WHERE a.task_id = ?
    ORDER BY a.uploaded_at
  `).all(req.params.id);

  // Group attachments by comment_id
  const attachmentsByComment = {};
  const standaloneAttachments = [];

  attachments.forEach(att => {
    if (att.comment_id) {
      if (!attachmentsByComment[att.comment_id]) {
        attachmentsByComment[att.comment_id] = [];
      }
      attachmentsByComment[att.comment_id].push(att);
    } else {
      standaloneAttachments.push(att);
    }
  });

  // Attach attachments to their comments
  const commentsWithAttachments = comments.map(comment => ({
    ...comment,
    attachments: attachmentsByComment[comment.id] || []
  }));

  res.json({
    comments: commentsWithAttachments,
    standaloneAttachments
  });
});

// Add comment
router.post("/api/pm/tasks/:id/comments", requireAuth, requireTaskAccess, (req, res) => {
  const { content } = req.body;
  const id = "pmcmt_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();

  db.prepare(`
    INSERT INTO pm_task_comments (id, task_id, author_id, content, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, req.params.id, req.user.id, content, now);

  const taskRow = db.prepare("SELECT name, workspace_id FROM pm_tasks WHERE id = ?").get(req.params.id);
  notifyMentions(db, {
    text: content,
    author: req.user,
    contextTitle: taskRow?.name || "Tugas Workspace",
    link: taskRow?.workspace_id ? `workspaces:${taskRow.workspace_id}:task:${req.params.id}` : `task:${req.params.id}`,
    createNotification,
  });

  res.json({ id });
});

// Update comment
router.patch("/api/pm/comments/:id", requireAuth, requireCommentAccess, (req, res) => {
  const { content } = req.body;
  const now = Date.now();

  if (typeof content !== "string" || !content.trim()) {
    return res.status(400).json({ error: "Isi komentar wajib diisi" });
  }

  const info = db.prepare(`
    UPDATE pm_task_comments SET content = ?, updated_at = ?
    WHERE id = ? AND author_id = ?
  `).run(content, now, req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: "Komentar tidak ditemukan" });

  res.json({ success: true });
});

// Delete comment
router.delete("/api/pm/comments/:id", requireAuth, requireCommentAccess, (req, res) => {
  db.prepare(`
    DELETE FROM pm_task_comments WHERE id = ? AND author_id = ?
  `).run(req.params.id, req.user.id);

  res.json({ success: true });
});

export default router;
