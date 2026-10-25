// Workspaces Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { createNotification } from "./notifications.js";

const router = Router();

// Get all workspaces (filtered by user's KRs, or all if admin/direksi)
router.get("/api/workspaces", requireAuth, (req, res) => {
  // Admin and direksi can see all workspaces
  if (req.user.is_admin || req.user.role === 'direksi') {
    const workspaces = db.prepare(`
      SELECT w.*,
        m.name as creator_name, m.short as creator_short, m.color as creator_color,
        kr.name as kr_name,
        obj.name as objective_name
      FROM workspaces w
      LEFT JOIN members m ON w.created_by = m.id
      LEFT JOIN okr_key_results kr ON w.kr_id = kr.id
      LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
      ORDER BY w.created_at DESC
    `).all();
    return res.json(workspaces);
  }

  // Regular users: filter by their KRs
  const userKrIds = db.prepare(`
    SELECT id FROM okr_key_results
    WHERE leader_id = ? OR assignee_id = ?
  `).all(req.user.id, req.user.id).map(kr => kr.id);

  if (userKrIds.length === 0) {
    return res.json([]);
  }

  const placeholders = userKrIds.map(() => '?').join(',');
  const workspaces = db.prepare(`
    SELECT w.*,
      m.name as creator_name, m.short as creator_short, m.color as creator_color,
      kr.name as kr_name,
      obj.name as objective_name
    FROM workspaces w
    LEFT JOIN members m ON w.created_by = m.id
    LEFT JOIN okr_key_results kr ON w.kr_id = kr.id
    LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
    WHERE w.kr_id IN (${placeholders})
    ORDER BY w.created_at DESC
  `).all(...userKrIds);

  res.json(workspaces);
});

// Get workspace by ID
router.get("/api/workspaces/:id", requireAuth, (req, res) => {
  const workspace = db.prepare(`
    SELECT w.*,
      m.name as creator_name, m.short as creator_short, m.color as creator_color
    FROM workspaces w
    LEFT JOIN members m ON w.created_by = m.id
    WHERE w.id = ?
  `).get(req.params.id);

  if (!workspace) {
    return res.status(404).json({ error: "Workspace not found" });
  }

  res.json(workspace);
});

// Create workspace
router.post("/api/workspaces", requireAuth, (req, res) => {
  const { name, description, kr_id } = req.body;

  if (!kr_id) {
    return res.status(400).json({ error: "kr_id is required" });
  }

  // Verify user has access to this KR
  const kr = db.prepare(`
    SELECT id FROM okr_key_results
    WHERE id = ? AND (leader_id = ? OR assignee_id = ?)
  `).get(kr_id, req.user.id, req.user.id);

  if (!kr) {
    return res.status(403).json({ error: "Not authorized for this KR" });
  }

  const id = "ws_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO workspaces (id, name, description, kr_id, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, name, description, kr_id, req.user.id, now);

  const workspace = db.prepare(`
    SELECT w.*,
      m.name as creator_name, m.short as creator_short, m.color as creator_color,
      kr.name as kr_name,
      obj.name as objective_name
    FROM workspaces w
    LEFT JOIN members m ON w.created_by = m.id
    LEFT JOIN okr_key_results kr ON w.kr_id = kr.id
    LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
    WHERE w.id = ?
  `).get(id);

  res.json(workspace);
});

// Update workspace
router.patch("/api/workspaces/:id", requireAuth, (req, res) => {
  const { name, description, my_tasks_label } = req.body;

  // Verify user has access to this workspace via KR
  const workspace = db.prepare(`
    SELECT w.kr_id FROM workspaces w
    LEFT JOIN okr_key_results kr ON w.kr_id = kr.id
    WHERE w.id = ? AND (kr.leader_id = ? OR kr.assignee_id = ?)
  `).get(req.params.id, req.user.id, req.user.id);

  if (!workspace) {
    return res.status(403).json({ error: "Not authorized" });
  }

  const updates = [];
  const values = [];

  if (name !== undefined) {
    updates.push("name = ?");
    values.push(name);
  }

  if (description !== undefined) {
    updates.push("description = ?");
    values.push(description);
  }

  if (my_tasks_label !== undefined) {
    updates.push("my_tasks_label = ?");
    values.push(my_tasks_label);
  }

  if (updates.length > 0) {
    values.push(req.params.id);
    db.prepare(`UPDATE workspaces SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  res.json({ success: true });
});

// Delete workspace
router.delete("/api/workspaces/:id", requireAuth, (req, res) => {
  // Verify user has access to this workspace via KR
  const workspace = db.prepare(`
    SELECT w.kr_id FROM workspaces w
    LEFT JOIN okr_key_results kr ON w.kr_id = kr.id
    WHERE w.id = ? AND (kr.leader_id = ? OR kr.assignee_id = ?)
  `).get(req.params.id, req.user.id, req.user.id);

  if (!workspace) {
    return res.status(403).json({ error: "Not authorized" });
  }

  db.prepare("DELETE FROM workspaces WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// Get workspace tasks
router.get("/api/workspaces/:id/tasks", requireAuth, (req, res) => {
  // Admin and direksi can see all tasks
  if (req.user.is_admin || req.user.role === 'direksi') {
    const tasks = db.prepare(`
      SELECT t.*,
        m.name as assignee_name, m.short as assignee_short, m.color as assignee_color,
        kr.name as kr_name, kr.tipe_okr as kr_type,
        obj.name as objective_name,
        (SELECT COUNT(*) FROM workspace_task_comments WHERE task_id = t.id) as comment_count,
        (SELECT COUNT(*) FROM workspace_task_attachments WHERE task_id = t.id) as attachment_count
      FROM workspace_tasks t
      LEFT JOIN members m ON t.assignee_id = m.id
      LEFT JOIN okr_key_results kr ON t.kr_id = kr.id
      LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
      WHERE t.workspace_id = ?
      ORDER BY t.done ASC, t.created_at DESC
    `).all(req.params.id);
    return res.json(tasks);
  }

  // Regular users: filter by their KRs
  const userKrIds = db.prepare(`
    SELECT id FROM okr_key_results
    WHERE leader_id = ? OR assignee_id = ?
  `).all(req.user.id, req.user.id).map(kr => kr.id);

  if (userKrIds.length === 0) {
    return res.json([]);
  }

  // Get all tasks from those KRs (team visibility)
  const placeholders = userKrIds.map(() => '?').join(',');
  const tasks = db.prepare(`
    SELECT t.*,
      m.name as assignee_name, m.short as assignee_short, m.color as assignee_color,
      kr.name as kr_name, kr.tipe_okr as kr_type,
      obj.name as objective_name,
      (SELECT COUNT(*) FROM workspace_task_comments WHERE task_id = t.id) as comment_count,
      (SELECT COUNT(*) FROM workspace_task_attachments WHERE task_id = t.id) as attachment_count
    FROM workspace_tasks t
    LEFT JOIN members m ON t.assignee_id = m.id
    LEFT JOIN okr_key_results kr ON t.kr_id = kr.id
    LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
    WHERE t.workspace_id = ? AND t.kr_id IN (${placeholders})
    ORDER BY t.done ASC, t.created_at DESC
  `).all(req.params.id, ...userKrIds);

  res.json(tasks);
});

// Get available Key Results for workspace
router.get("/api/workspaces/:id/key-results", requireAuth, (req, res) => {
  // Admin and direksi can see all KRs from active period
  if (req.user.is_admin || req.user.role === 'direksi') {
    const keyResults = db.prepare(`
      SELECT kr.id, kr.name, kr.tipe_okr, kr.assignee_id,
        obj.name as objective_name,
        obj.period_id,
        p.name as period_name
      FROM okr_key_results kr
      LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
      LEFT JOIN okr_periods p ON obj.period_id = p.id
      WHERE p.status = 'active'
      ORDER BY obj.name, kr.name
    `).all();
    return res.json(keyResults);
  }

  // Regular users: filter by their KRs
  const keyResults = db.prepare(`
    SELECT kr.id, kr.name, kr.tipe_okr, kr.assignee_id,
      obj.name as objective_name,
      obj.period_id,
      p.name as period_name
    FROM okr_key_results kr
    LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
    LEFT JOIN okr_periods p ON obj.period_id = p.id
    WHERE (kr.assignee_id = ? OR kr.leader_id = ?)
      AND p.status = 'active'
    ORDER BY obj.name, kr.name
  `).all(req.user.id, req.user.id);

  res.json(keyResults);
});

// Create workspace task
router.post("/api/workspaces/:id/tasks", requireAuth, (req, res) => {
  const { text, assignee_id, kr_id, due } = req.body;

  if (!kr_id) {
    return res.status(400).json({ error: "kr_id is required" });
  }

  const taskId = "wst_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO workspace_tasks (id, workspace_id, kr_id, text, assignee_id, due, done, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(taskId, req.params.id, kr_id, text, assignee_id, due, req.user.id, now);

  const task = db.prepare(`
    SELECT t.*,
      m.name as assignee_name, m.short as assignee_short, m.color as assignee_color,
      kr.name as kr_name, kr.tipe_okr as kr_type,
      obj.name as objective_name,
      (SELECT COUNT(*) FROM workspace_task_comments WHERE task_id = t.id) as comment_count,
      (SELECT COUNT(*) FROM workspace_task_attachments WHERE task_id = t.id) as attachment_count
    FROM workspace_tasks t
    LEFT JOIN members m ON t.assignee_id = m.id
    LEFT JOIN okr_key_results kr ON t.kr_id = kr.id
    LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
    WHERE t.id = ?
  `).get(taskId);

  // Create notification if task is assigned to someone
  if (assignee_id && assignee_id !== req.user.id) {
    const workspace = db.prepare("SELECT name FROM workspaces WHERE id = ?").get(req.params.id);
    createNotification(
      assignee_id,
      'task_assigned',
      'Task baru ditugaskan',
      `Anda mendapat task "${text}" di workspace "${workspace?.name || 'Unknown'}"`,
      `/workspace/${req.params.id}/tasks`
    );
  }

  res.json(task);
});

// Update workspace task
router.patch("/api/workspaces/:id/tasks/:taskId", requireAuth, (req, res) => {
  const { text, assignee_id, due, done } = req.body;

  // Get old task data for comparison
  const oldTask = db.prepare("SELECT * FROM workspace_tasks WHERE id = ?").get(req.params.taskId);

  const updates = [];
  const values = [];

  if (text !== undefined) {
    updates.push("text = ?");
    values.push(text);
  }

  if (assignee_id !== undefined) {
    updates.push("assignee_id = ?");
    values.push(assignee_id);
  }

  if (due !== undefined) {
    updates.push("due = ?");
    values.push(due);
  }

  if (done !== undefined) {
    updates.push("done = ?");
    values.push(done ? 1 : 0);
  }

  if (updates.length > 0) {
    values.push(req.params.taskId);
    db.prepare(`UPDATE workspace_tasks SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  const task = db.prepare(`
    SELECT t.*,
      m.name as assignee_name, m.short as assignee_short, m.color as assignee_color,
      kr.name as kr_name, kr.tipe_okr as kr_type,
      obj.name as objective_name,
      (SELECT COUNT(*) FROM workspace_task_comments WHERE task_id = t.id) as comment_count,
      (SELECT COUNT(*) FROM workspace_task_attachments WHERE task_id = t.id) as attachment_count
    FROM workspace_tasks t
    LEFT JOIN members m ON t.assignee_id = m.id
    LEFT JOIN okr_key_results kr ON t.kr_id = kr.id
    LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
    WHERE t.id = ?
  `).get(req.params.taskId);

  // Create notifications for changes
  const workspace = db.prepare("SELECT name FROM workspaces WHERE id = ?").get(req.params.id);

  // Notify if assignee changed
  if (assignee_id !== undefined && assignee_id !== oldTask.assignee_id && assignee_id && assignee_id !== req.user.id) {
    createNotification(
      assignee_id,
      'task_assigned',
      'Task ditugaskan kepada Anda',
      `Task "${text || oldTask.text}" di workspace "${workspace?.name || 'Unknown'}" telah ditugaskan kepada Anda`,
      `/workspace/${req.params.id}/tasks`
    );
  }

  // Notify if deadline changed
  if (due !== undefined && due !== oldTask.due && oldTask.assignee_id && oldTask.assignee_id !== req.user.id) {
    createNotification(
      oldTask.assignee_id,
      'deadline_changed',
      'Deadline task berubah',
      `Deadline task "${text || oldTask.text}" di workspace "${workspace?.name || 'Unknown'}" telah diubah${due ? ` menjadi ${new Date(due).toLocaleDateString('id-ID')}` : ' (dihapus)'}`,
      `/workspace/${req.params.id}/tasks`
    );
  }

  res.json(task);
});

// Delete workspace task
router.delete("/api/workspaces/:id/tasks/:taskId", requireAuth, (req, res) => {
  db.prepare("DELETE FROM workspace_tasks WHERE id = ?").run(req.params.taskId);
  res.json({ success: true });
});

// Get task comments
router.get("/api/workspaces/:id/tasks/:taskId/comments", requireAuth, (req, res) => {
  const comments = db.prepare(`
    SELECT c.*,
      m.name as author_name, m.short as author_short, m.color as author_color
    FROM workspace_task_comments c
    LEFT JOIN members m ON c.author_id = m.id
    WHERE c.task_id = ?
    ORDER BY c.created_at ASC
  `).all(req.params.taskId);

  res.json(comments);
});

// Add task comment
router.post("/api/workspaces/:id/tasks/:taskId/comments", requireAuth, (req, res) => {
  const { text } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: "Text required" });
  }

  const commentId = "cmt_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO workspace_task_comments (id, task_id, author_id, text, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(commentId, req.params.taskId, req.user.id, text.trim(), now);

  const comment = db.prepare(`
    SELECT c.*,
      m.name as author_name, m.short as author_short, m.color as author_color
    FROM workspace_task_comments c
    LEFT JOIN members m ON c.author_id = m.id
    WHERE c.id = ?
  `).get(commentId);

  res.json(comment);
});

// Delete task comment
router.delete("/api/workspaces/:id/tasks/:taskId/comments/:commentId", requireAuth, (req, res) => {
  const comment = db.prepare("SELECT author_id FROM workspace_task_comments WHERE id = ?").get(req.params.commentId);

  if (!comment) {
    return res.status(404).json({ error: "Comment not found" });
  }

  if (comment.author_id !== req.user.id && !req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "Not authorized" });
  }

  db.prepare("DELETE FROM workspace_task_comments WHERE id = ?").run(req.params.commentId);
  res.json({ success: true });
});

// Get task attachments
router.get("/api/workspaces/:id/tasks/:taskId/attachments", requireAuth, (req, res) => {
  const attachments = db.prepare(`
    SELECT a.*,
      m.name as uploader_name, m.short as uploader_short, m.color as uploader_color
    FROM workspace_task_attachments a
    LEFT JOIN members m ON a.uploaded_by = m.id
    WHERE a.task_id = ?
    ORDER BY a.uploaded_at DESC
  `).all(req.params.taskId);

  res.json(attachments);
});

// Add task attachment
router.post("/api/workspaces/:id/tasks/:taskId/attachments", requireAuth, (req, res) => {
  const { filename, original_name } = req.body;

  if (!filename || !original_name) {
    return res.status(400).json({ error: "Filename and original_name required" });
  }

  const attachmentId = "att_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO workspace_task_attachments (id, task_id, filename, original_name, uploaded_by, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(attachmentId, req.params.taskId, filename, original_name, req.user.id, now);

  const attachment = db.prepare(`
    SELECT a.*,
      m.name as uploader_name, m.short as uploader_short, m.color as uploader_color
    FROM workspace_task_attachments a
    LEFT JOIN members m ON a.uploaded_by = m.id
    WHERE a.id = ?
  `).get(attachmentId);

  res.json(attachment);
});

// Delete task attachment
router.delete("/api/workspaces/:id/tasks/:taskId/attachments/:attachmentId", requireAuth, (req, res) => {
  const attachment = db.prepare("SELECT uploaded_by FROM workspace_task_attachments WHERE id = ?").get(req.params.attachmentId);

  if (!attachment) {
    return res.status(404).json({ error: "Attachment not found" });
  }

  if (attachment.uploaded_by !== req.user.id && !req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "Not authorized" });
  }

  db.prepare("DELETE FROM workspace_task_attachments WHERE id = ?").run(req.params.attachmentId);
  res.json({ success: true });
});

export default router;
