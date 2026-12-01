// Notifications Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { ambilPengumumanUntukUser } from "./announcements.js";
import { hariIniWIB } from "./saya.js";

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

// Get sidebar unread & pending counts (Pengumuman, Agenda, DM, Tugas Saya)
router.get("/api/sidebar-counts", requireAuth, (req, res) => {
  const uid = req.user.id;
  const today = hariIniWIB();

  let pengumuman = 0;
  try {
    pengumuman = ambilPengumumanUntukUser(req.user, today).length;
  } catch {
    pengumuman = 0;
  }

  let agenda = 0;
  try {
    const row = db
      .prepare(`
        SELECT COUNT(DISTINCT a.id) AS c
        FROM calendar_agendas a
        LEFT JOIN calendar_agenda_participants p ON p.agenda_id = a.id AND p.member_id = ?
        WHERE a.start_date >= ?
          AND (a.scope = 'all' OR p.member_id IS NOT NULL)
          AND COALESCE(p.rsvp_status, 'pending') = 'pending'
      `)
      .get(uid, today);
    agenda = Number(row?.c || 0);
  } catch {
    agenda = 0;
  }

  let dm = 0;
  try {
    const row = db
      .prepare(`
        SELECT COUNT(*) AS c
        FROM dm_messages m
        JOIN dm_conversations c ON c.id = m.conversation_id
        WHERE (c.user1_id = ? OR c.user2_id = ?)
          AND m.sender_id != ?
          AND m.is_read = 0
      `)
      .get(uid, uid, uid);
    dm = Number(row?.c || 0);
  } catch {
    dm = 0;
  }

  let tugasSaya = 0;
  try {
    const pmActive = db
      .prepare(`
        SELECT COUNT(DISTINCT t.id) AS c
        FROM pm_tasks t
        JOIN pm_workspaces w ON t.workspace_id = w.id
        LEFT JOIN task_assignees ta ON ta.task_id = t.id
        WHERE (w.status = 'active' OR w.status IS NULL)
          AND t.status != 'done'
          AND (t.leader_id = ? OR t.assignee_id = ? OR ta.member_id = ?)
      `)
      .get(uid, uid, uid);
    const iniActive = db
      .prepare(`
        SELECT COUNT(DISTINCT i.id) AS c
        FROM okr_kr_initiatives i
        WHERE i.status != 'done'
          AND i.pm_task_id IS NULL
          AND (
            i.assignee_id = ?
            OR (i.assignee_id IS NULL AND i.created_by = ?)
            OR EXISTS (SELECT 1 FROM okr_initiative_collaborators ic WHERE ic.initiative_id = i.id AND ic.member_id = ?)
          )
      `)
      .get(uid, uid, uid);
    tugasSaya = Number(pmActive?.c || 0) + Number(iniActive?.c || 0);
  } catch {
    tugasSaya = 0;
  }

  res.json({
    pengumuman,
    agenda,
    dm,
    tugas_saya: tugasSaya,
  });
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
