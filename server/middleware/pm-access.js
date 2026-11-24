// PM Workspace Access Control Middleware
import { db } from "../db/connection.js";

/**
 * Check if user has access to a workspace
 * @param {string} workspaceId
 * @param {string} userId
 * @returns {object|null} { role, isOwner } or null if no access
 */
/**
 * Workspace adalah ruang privat pemilik/anggota. Tidak ada bypass untuk
 * admin/helpdesk: mereka hanya melihat workspace yang diikuti, sama seperti
 * pengguna lain. Hak admin platform (role, settings, dll.) tetap terpisah.
 */
export function isPrivilegedUser() {
  return false;
}

export function checkWorkspaceAccess(workspaceId, userId) {
  const access = db.prepare(`
    SELECT w.owner_id, w.is_private, wm.role,
      (SELECT COALESCE(is_external, 0) FROM members WHERE id = ?) AS pemanggil_eksternal,
      (SELECT CASE WHEN is_admin = 1 OR role = 'helpdesk' THEN 1 ELSE 0 END FROM members WHERE id = ?) AS pemanggil_admin
    FROM pm_workspaces w
    LEFT JOIN pm_workspace_members wm
      ON w.id = wm.workspace_id AND wm.member_id = ?
    WHERE w.id = ?
  `).get(userId, userId, userId, workspaceId);

  if (!access) return null;

  // Owner selalu punya akses penuh.
  if (access.owner_id === userId) {
    return { role: 'owner', isOwner: true, readOnly: false };
  }

  // Anggota yang di-assign: akses penuh sesuai perannya.
  if (access.role) {
    return { role: access.role, isOwner: false, readOnly: false };
  }

  // Workspace publik: terlihat semua orang, tetapi hanya lihat — kecuali akun
  // eksternal, yang hanya boleh melihat workspace tempat ia diundang.
  const eksternal = Number(access.pemanggil_eksternal) === 1 && Number(access.pemanggil_admin) !== 1;
  if (Number(access.is_private) !== 1 && !eksternal) {
    return { role: 'viewer', isOwner: false, readOnly: true };
  }

  return null;
}

/**
 * Workspace publik boleh dibaca siapa saja yang login, tetapi perubahan data
 * (tugas, list, kategori, komentar, lampiran) hanya untuk pemilik/anggota.
 * Dipakai oleh SEMUA penjaga di bawah; sebelumnya hanya requireWorkspaceAccess
 * yang mengeceknya sehingga non-anggota bisa mengubah lewat ID list/task.
 * Mengembalikan true bila respons 403 sudah dikirim.
 */
export function tolakJikaHanyaBaca(access, req, res) {
  if (access?.readOnly && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    res.status(403).json({
      error: "Workspace publik hanya bisa dilihat. Minta ditambahkan sebagai anggota untuk mengubah.",
    });
    return true;
  }
  return false;
}

/**
 * Middleware to require workspace access
 * Usage: router.get("/api/pm/workspaces/:id/...", requireAuth, requireWorkspaceAccess, ...)
 */
export function requireWorkspaceAccess(req, res, next) {
  const workspaceId = req.params.id || req.params.workspaceId;

  if (!workspaceId) {
    return res.status(400).json({ error: "Workspace ID required" });
  }

  const access = checkWorkspaceAccess(workspaceId, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }

  if (tolakJikaHanyaBaca(access, req, res)) return;

  // Attach access info and workspace ID to request for later use
  req.workspaceAccess = access;
  req.workspaceId = workspaceId;
  next();
}

/**
 * Middleware to require workspace ownership
 * Usage: router.delete("/api/pm/workspaces/:id", requireAuth, requireWorkspaceOwner, ...)
 */
export function requireWorkspaceOwner(req, res, next) {
  const workspaceId = req.params.id || req.params.workspaceId;

  if (!workspaceId) {
    return res.status(400).json({ error: "Workspace ID required" });
  }

  const access = checkWorkspaceAccess(workspaceId, req.user.id);

  if (!access || !access.isOwner) {
    return res.status(403).json({ error: "Owner access required" });
  }

  req.workspaceAccess = access;
  req.workspaceId = workspaceId;
  next();
}

/**
 * Get workspace ID from a list ID
 */
export function getWorkspaceFromList(listId) {
  const list = db.prepare("SELECT workspace_id FROM pm_lists WHERE id = ?").get(listId);
  return list?.workspace_id || null;
}

/**
 * Get workspace ID from a task ID
 */
export function getWorkspaceFromTask(taskId) {
  const task = db.prepare("SELECT workspace_id FROM pm_tasks WHERE id = ?").get(taskId);
  return task?.workspace_id || null;
}

/**
 * Get workspace ID from a category ID
 */
export function getWorkspaceFromCategory(categoryId) {
  const category = db.prepare("SELECT workspace_id FROM pm_categories WHERE id = ?").get(categoryId);
  return category?.workspace_id || null;
}

/**
 * Middleware to require access via list ID
 */
export function requireListAccess(req, res, next) {
  const listId = req.params.listId || req.params.id;
  const workspaceId = getWorkspaceFromList(listId);

  if (!workspaceId) {
    return res.status(404).json({ error: "List not found" });
  }

  const access = checkWorkspaceAccess(workspaceId, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }
  if (tolakJikaHanyaBaca(access, req, res)) return;

  req.workspaceAccess = access;
  req.workspaceId = workspaceId;
  next();
}

/**
 * Middleware to require access via task ID
 */
export function requireTaskAccess(req, res, next) {
  const taskId = req.params.id || req.params.taskId || req.params.task_id;
  const workspaceId = getWorkspaceFromTask(taskId);

  if (!workspaceId) {
    return res.status(404).json({ error: "Task not found" });
  }

  const access = checkWorkspaceAccess(workspaceId, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }
  if (tolakJikaHanyaBaca(access, req, res)) return;

  req.workspaceAccess = access;
  req.workspaceId = workspaceId;
  next();
}

/**
 * Middleware to require access via category ID
 */
export function requireCategoryAccess(req, res, next) {
  const categoryId = req.params.id || req.params.categoryId;
  const workspaceId = getWorkspaceFromCategory(categoryId);

  if (!workspaceId) {
    return res.status(404).json({ error: "Category not found" });
  }

  const access = checkWorkspaceAccess(workspaceId, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }
  if (tolakJikaHanyaBaca(access, req, res)) return;

  req.workspaceAccess = access;
  req.workspaceId = workspaceId;
  next();
}

/**
 * Get workspace ID from a comment ID
 */
export function getWorkspaceFromComment(commentId) {
  const comment = db.prepare(`
    SELECT t.workspace_id
    FROM pm_task_comments c
    JOIN pm_tasks t ON c.task_id = t.id
    WHERE c.id = ?
  `).get(commentId);
  return comment?.workspace_id || null;
}

/**
 * Check if user owns a comment
 */
export function checkCommentOwnership(commentId, userId) {
  const comment = db.prepare("SELECT author_id FROM pm_task_comments WHERE id = ?").get(commentId);
  return comment?.author_id === userId;
}

/**
 * Middleware to require comment access (workspace member or comment author for modifications)
 */
export function requireCommentAccess(req, res, next) {
  const commentId = req.params.id || req.params.commentId;
  const workspaceId = getWorkspaceFromComment(commentId);

  if (!workspaceId) {
    return res.status(404).json({ error: "Comment not found" });
  }

  const access = checkWorkspaceAccess(workspaceId, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }
  if (tolakJikaHanyaBaca(access, req, res)) return;

  // For PATCH/DELETE, also check ownership
  if (req.method === 'PATCH' || req.method === 'DELETE') {
    if (!checkCommentOwnership(commentId, req.user.id)) {
      return res.status(403).json({ error: "You can only modify your own comments" });
    }
  }

  req.workspaceAccess = access;
  req.workspaceId = workspaceId;
  next();
}
