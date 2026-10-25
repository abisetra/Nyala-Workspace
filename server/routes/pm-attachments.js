// PM Task Attachments Routes
import { Router } from "express";
import multer from "multer";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { requireTaskAccess } from "../middleware/pm-access.js";
import path, { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const uploadsDir = join(__dirname, "..", "..", "uploads", "pm-attachments");

console.log("[pm-attachments] Upload directory:", uploadsDir);

// Ensure uploads directory exists
if (!existsSync(uploadsDir)) {
  mkdirSync(uploadsDir, { recursive: true });
  console.log("[pm-attachments] Created upload directory");
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.random().toString(36).slice(2, 9);
    const base = path
      .basename(file.originalname || "file")
      .replace(/[^\w.\- ]+/g, "_")
      .slice(-120);
    cb(null, uniqueSuffix + "-" + base);
  }
});

// Ekstensi yang diizinkan. Tanpa whitelist, file .html/.svg/.js bisa diunggah
// dan berpotensi menjadi stored XSS saat dibuka di browser.
const ALLOWED_EXT = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp",
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".txt", ".csv", ".zip", ".rar", ".7z",
]);

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10MB max, 1 file
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return cb(new Error("Tipe file tidak diizinkan: " + (ext || "tanpa ekstensi")));
    }
    cb(null, true);
  },
});

const router = Router();

// Upload attachment to task
router.post("/api/pm/tasks/:task_id/attachments", requireAuth, requireTaskAccess, upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  console.log("[pm-attachments] File uploaded:", req.file.filename, "to", req.file.path);

  const id = "pmatt_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();
  const commentId = req.body.comment_id || null; // Optional comment_id from request body

  db.prepare(`
    INSERT INTO pm_task_attachments (id, task_id, filename, original_name, mimetype, file_size, uploaded_by, uploaded_at, comment_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.params.task_id,
    req.file.filename,
    req.file.originalname,
    req.file.mimetype,
    req.file.size,
    req.user.id,
    now,
    commentId
  );

  res.json({
    id,
    filename: req.file.filename,
    original_name: req.file.originalname,
    file_size: req.file.size,
    comment_id: commentId
  });
});

// Get attachments for a task
router.get("/api/pm/tasks/:task_id/attachments", requireAuth, requireTaskAccess, (req, res) => {
  const attachments = db.prepare(`
    SELECT a.*,
      m.name as uploader_name,
      m.short as uploader_short,
      m.color as uploader_color
    FROM pm_task_attachments a
    LEFT JOIN members m ON a.uploaded_by = m.id
    WHERE a.task_id = ?
    ORDER BY a.uploaded_at DESC
  `).all(req.params.task_id);

  res.json(attachments);
});

// Download attachment
router.get("/api/pm/attachments/:id/download", requireAuth, async (req, res) => {
  const attachment = db.prepare(`
    SELECT a.*, t.workspace_id
    FROM pm_task_attachments a
    JOIN pm_tasks t ON a.task_id = t.id
    WHERE a.id = ?
  `).get(req.params.id);

  if (!attachment) {
    return res.status(404).json({ error: "Attachment not found" });
  }

  // Check workspace access
  const { checkWorkspaceAccess } = await import("../middleware/pm-access.js");
  const access = checkWorkspaceAccess(attachment.workspace_id, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }

  const filePath = join(uploadsDir, attachment.filename);

  if (!existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }

  res.download(filePath, attachment.original_name);
});

// Delete attachment
router.delete("/api/pm/attachments/:id", requireAuth, async (req, res) => {
  const attachment = db.prepare(`
    SELECT a.*, t.workspace_id
    FROM pm_task_attachments a
    JOIN pm_tasks t ON a.task_id = t.id
    WHERE a.id = ?
  `).get(req.params.id);

  if (!attachment) {
    return res.status(404).json({ error: "Attachment not found" });
  }

  // Check workspace access
  const { checkWorkspaceAccess } = await import("../middleware/pm-access.js");
  const access = checkWorkspaceAccess(attachment.workspace_id, req.user.id);

  if (!access) {
    return res.status(403).json({ error: "Access denied" });
  }

  // Only uploader or workspace owner can delete
  if (attachment.uploaded_by !== req.user.id && !access.isOwner) {
    return res.status(403).json({ error: "Only uploader or workspace owner can delete attachments" });
  }

  db.prepare("DELETE FROM pm_task_attachments WHERE id = ?").run(req.params.id);

  // Delete file from filesystem
  const filePath = join(uploadsDir, attachment.filename);
  if (existsSync(filePath)) {
    try {
      const fs = await import("node:fs/promises");
      await fs.unlink(filePath);
    } catch (err) {
      console.error("Failed to delete file:", err);
    }
  }

  res.json({ success: true });
});

export default router;
