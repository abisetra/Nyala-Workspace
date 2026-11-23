// Notifications Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// Get user notifications
router.get("/api/notifications", requireAuth, (req, res) => {
  const { limit = 50, unread_only } = req.query;
  // Batasi 1..100: nilai -1/0 sebelumnya mengembalikan seluruh tabel pada
  // endpoint yang dipanggil tiap beberapa detik oleh setiap klien.
  const batas = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));

  let query = `
    SELECT * FROM notifications
    WHERE user_id = ?
  `;

  const params = [req.user.id];

  if (unread_only === "true") {
    query += " AND is_read = 0";
  }

  query += " ORDER BY created_at DESC LIMIT ?";
  params.push(batas);

  const notifications = db.prepare(query).all(...params);
  res.json(notifications);
});

// Get unread count
router.get("/api/notifications/unread-count", requireAuth, (req, res) => {
  const count = db.prepare(`
    SELECT COUNT(*) as count FROM notifications
    WHERE user_id = ? AND is_read = 0
  `).get(req.user.id);

  res.json({ count: count.count });
});

// Mark notification as read
router.patch("/api/notifications/:id/read", requireAuth, (req, res) => {
  db.prepare(`
    UPDATE notifications
    SET is_read = 1
    WHERE id = ? AND user_id = ?
  `).run(req.params.id, req.user.id);

  res.json({ success: true });
});

// Mark all as read
router.post("/api/notifications/mark-all-read", requireAuth, (req, res) => {
  db.prepare(`
    UPDATE notifications
    SET is_read = 1
    WHERE user_id = ?
  `).run(req.user.id);

  res.json({ success: true });
});

// Delete notification
router.delete("/api/notifications/:id", requireAuth, (req, res) => {
  db.prepare(`
    DELETE FROM notifications
    WHERE id = ? AND user_id = ?
  `).run(req.params.id, req.user.id);

  res.json({ success: true });
});

// Helper function to create notification (exported for use in other routes)
export function createNotification(userId, type, title, message, link = null) {
  const id = "notif_" + Date.now() + Math.random().toString(36).slice(2, 9);
  const now = Date.now();

  console.log(`[NOTIFICATION] Creating notification for user ${userId}: ${title}`);

  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, message, link, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, type, title, message, link, now);

  console.log(`[NOTIFICATION] Successfully created notification ${id}`);

  return id;
}

export default router;
