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

/**
 * Hapus seluruh notifikasi undangan agenda yang terkait dengan agenda yang dihapus.
 * Mendukung tautan baru (`agenda:<id>`) maupun tautan lama (`agenda` / `kalender`)
 * yang diidentifikasi dari judul agenda di dalam pesan notifikasi.
 */
export function hapusNotifikasiAgenda(agenda, conn = db) {
  if (!agenda) return 0;
  let total = 0;
  if (agenda.id) {
    total += conn
      .prepare("DELETE FROM notifications WHERE type = 'agenda_invited' AND link = ?")
      .run(`agenda:${agenda.id}`).changes;
  }
  const judul = String(agenda.title || "").trim();
  if (judul) {
    // Hanya hapus notifikasi lama tanpa ID bila judulnya sama persis dan tidak ada
    // agenda lain yang masih memakai judul identik.
    const masihAda = conn
      .prepare("SELECT 1 FROM calendar_agendas WHERE title = ? LIMIT 1")
      .get(judul);
    if (!masihAda) {
      total += conn
        .prepare(
          `DELETE FROM notifications
           WHERE type = 'agenda_invited'
             AND (link IS NULL OR link IN ('agenda', 'kalender'))
             AND message LIKE ?`
        )
        .run(`%agenda "${judul}"%`).changes;
    }
  }
  return total;
}

/**
 * Hapus seluruh notifikasi pengumuman yang terkait dengan pengumuman yang dihapus.
 * Mendukung tautan baru (`pengumuman:<id>`) maupun tautan lama (`tugas-saya` / `pengumuman`).
 */
export function hapusNotifikasiPengumuman(ann, conn = db) {
  if (!ann) return 0;
  let total = 0;
  if (ann.id) {
    total += conn
      .prepare("DELETE FROM notifications WHERE type = 'announcement' AND link = ?")
      .run(`pengumuman:${ann.id}`).changes;
  }
  const judul = String(ann.title || "").trim();
  if (judul) {
    const masihAda = conn
      .prepare("SELECT 1 FROM announcements WHERE is_active = 1 AND title = ? LIMIT 1")
      .get(judul);
    if (!masihAda) {
      total += conn
        .prepare(
          `DELETE FROM notifications
           WHERE type = 'announcement'
             AND (link IS NULL OR link IN ('tugas-saya', 'pengumuman'))
             AND title = ?`
        )
        .run(`Pengumuman: ${judul}`).changes;
    }
  }
  return total;
}

/**
 * Bersihkan notifikasi yatim (agenda / pengumuman yang sudah dihapus sebelum
 * fitur hapus berantai aktif atau saat hapus massal). Aman dijalankan berulang.
 */
export function bersihkanNotifikasiYatim(conn = db) {
  let terhapus = 0;

  // 1. Notifikasi agenda yang agendanya sudah tidak ada
  try {
    const agendas = conn.prepare("SELECT id, title FROM calendar_agendas").all();
    const idAgenda = new Set(agendas.map((a) => String(a.id)));
    const judulAgenda = new Set(agendas.map((a) => String(a.title || "").trim().toLowerCase()));
    const notifAgenda = conn
      .prepare("SELECT id, link, message FROM notifications WHERE type = 'agenda_invited'")
      .all();
    const hapusStmt = conn.prepare("DELETE FROM notifications WHERE id = ?");
    for (const n of notifAgenda) {
      const link = String(n.link || "").trim();
      let yatim = false;
      if (link.startsWith("agenda:")) {
        const agId = link.slice("agenda:".length).trim();
        if (agId && !idAgenda.has(agId)) yatim = true;
      } else {
        const cocok = String(n.message || "").match(/agenda\s+"([^"]+)"/i);
        if (cocok?.[1] && !judulAgenda.has(cocok[1].trim().toLowerCase())) yatim = true;
      }
      if (yatim) terhapus += hapusStmt.run(n.id).changes;
    }
  } catch (err) {
    console.warn("[notifications] lewati bersihkan agenda yatim:", err.message);
  }

  // 2. Notifikasi pengumuman yang pengumumannya sudah tidak ada
  try {
    const anns = conn.prepare("SELECT id, title FROM announcements WHERE is_active = 1").all();
    const idAnn = new Set(anns.map((a) => String(a.id)));
    const judulAnn = new Set(anns.map((a) => String(a.title || "").trim().toLowerCase()));
    const notifAnn = conn
      .prepare("SELECT id, link, title FROM notifications WHERE type = 'announcement'")
      .all();
    const hapusStmt = conn.prepare("DELETE FROM notifications WHERE id = ?");
    for (const n of notifAnn) {
      const link = String(n.link || "").trim();
      let yatim = false;
      if (link.startsWith("pengumuman:")) {
        const annId = link.slice("pengumuman:".length).trim();
        if (annId && !idAnn.has(annId)) yatim = true;
      } else {
        const judul = String(n.title || "").replace(/^Pengumuman:\s*/i, "").trim().toLowerCase();
        if (judul && !judulAnn.has(judul)) yatim = true;
      }
      if (yatim) terhapus += hapusStmt.run(n.id).changes;
    }
  } catch (err) {
    console.warn("[notifications] lewati bersihkan pengumuman yatim:", err.message);
  }

  return terhapus;
}

export default router;
