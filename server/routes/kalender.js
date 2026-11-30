/**
 * Endpoint halaman "Kalender" (/api/kalender) dan CRUD Agenda (/api/kalender/agendas).
 * Kalender menggabungkan tugas PM (berdasarkan due_date) dan agenda jadwal
 * (pribadi maupun tim) yang otomatis tampil juga di halaman Tugas Saya.
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth, aksesEksternal } from "../middleware/auth.js";
import { createNotification } from "./notifications.js";
import { ambilWorkspaceDanList } from "./saya.js";
import { uid } from "../utils.js";

const router = Router();

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

function validTanggal(v) {
  return typeof v === "string" && ISO_DATE_RE.test(v);
}

function validJam(v) {
  return !v || (typeof v === "string" && TIME_RE.test(v));
}

function formatAgendaDenganPeserta(agendaRows, currentUser) {
  if (!agendaRows.length) return [];
  const ids = agendaRows.map((a) => a.id);
  const ph = ids.map(() => "?").join(",");
  const parts = db
    .prepare(
      `SELECT p.agenda_id, m.id, m.name, m.short, m.init, m.color
       FROM calendar_agenda_participants p
       JOIN members m ON p.member_id = m.id
       WHERE p.agenda_id IN (${ph})`
    )
    .all(...ids);

  const map = {};
  for (const r of parts) {
    (map[r.agenda_id] = map[r.agenda_id] || []).push({
      id: r.id,
      name: r.name,
      short: r.short,
      init: r.init,
      color: r.color,
    });
  }

  const isAdmin = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");
  return agendaRows.map((a) => ({
    ...a,
    participants: map[a.id] || [],
    can_edit: isAdmin || a.created_by === currentUser?.id,
  }));
}

// ============================================================
// GET /api/kalender?year=2026&month=11&scope=all|mine
// ============================================================
router.get("/api/kalender", requireAuth, (req, res) => {
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
  const year = Math.max(2020, Math.min(2100, parseInt(req.query.year, 10) || nowWib.getUTCFullYear()));
  const month = Math.max(1, Math.min(12, parseInt(req.query.month, 10) || nowWib.getUTCMonth() + 1));
  const scope = req.query.scope === "mine" ? "mine" : "all";
  const userId = req.user.id;

  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  // 1. Tugas PM pada bulan ini (dari workspace aktif yang boleh diakses user)
  const filterWs = aksesEksternal(req.user)
    ? "(w.owner_id = ? OR wm.member_id IS NOT NULL)"
    : "(w.owner_id = ? OR wm.member_id IS NOT NULL OR COALESCE(w.is_private, 0) = 0)";

  const mineTaskSql =
    scope === "mine"
      ? "AND (t.leader_id = ? OR t.assignee_id = ? OR EXISTS (SELECT 1 FROM task_assignees ta2 WHERE ta2.task_id = t.id AND ta2.member_id = ?))"
      : "";
  const taskParams =
    scope === "mine"
      ? [userId, userId, monthStart, monthEnd, monthStart, monthEnd, userId, userId, userId]
      : [userId, userId, monthStart, monthEnd, monthStart, monthEnd];

  const tasks = db
    .prepare(
      `SELECT DISTINCT
         t.*,
         l.name AS list_name,
         w.name AS workspace_name,
         w.color AS workspace_color,
         m2.name AS assignee_name, m2.short AS assignee_short, m2.color AS assignee_color
       FROM pm_tasks t
       JOIN pm_workspaces w ON t.workspace_id = w.id
       LEFT JOIN pm_workspace_members wm ON w.id = wm.workspace_id AND wm.member_id = ?
       LEFT JOIN pm_lists l ON t.list_id = l.id
       LEFT JOIN members m2 ON t.assignee_id = m2.id
       WHERE ${filterWs}
         AND (w.status = 'active' OR w.status IS NULL)
         AND (
           (t.due_date >= ? AND t.due_date <= ?)
           OR ((t.due_date IS NULL OR t.due_date = '') AND t.start_date >= ? AND t.start_date <= ?)
         )
         ${mineTaskSql}
       ORDER BY COALESCE(t.due_date, t.start_date) ASC, t.updated_at DESC`
    )
    .all(...taskParams);

  // 2. Agenda pada bulan ini (agenda pribadi hanya terlihat pembuat & peserta; agenda 'all' terlihat semua)
  const agendaRows = db
    .prepare(
      `SELECT DISTINCT a.*,
         m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
       FROM calendar_agendas a
       LEFT JOIN members m ON a.created_by = m.id
       LEFT JOIN calendar_agenda_participants p ON p.agenda_id = a.id
       WHERE a.start_date <= ?
         AND COALESCE(a.end_date, a.start_date) >= ?
         AND (a.scope = 'all' OR a.created_by = ? OR p.member_id = ?)
       ORDER BY a.start_date ASC, COALESCE(a.start_time, '99:99') ASC, a.created_at ASC`
    )
    .all(monthEnd, monthStart, userId, userId);

  const agendas = formatAgendaDenganPeserta(agendaRows, req.user);
  const workspacesLists = ambilWorkspaceDanList(req.user);

  res.json({
    year,
    month,
    month_start: monthStart,
    month_end: monthEnd,
    scope,
    tasks,
    agendas,
    workspaces_lists: workspacesLists,
  });
});

// ============================================================
// POST /api/kalender/agendas — Buat agenda baru
// ============================================================
router.post("/api/kalender/agendas", requireAuth, (req, res) => {
  const {
    title,
    description = "",
    start_date,
    end_date = null,
    start_time = null,
    end_time = null,
    location = "",
    color = "#2F5BEA",
    scope = "personal",
    participant_ids = [],
  } = req.body || {};

  const judul = String(title || "").trim();
  if (!judul) return res.status(400).json({ error: "Judul agenda wajib diisi" });
  if (!validTanggal(start_date)) return res.status(400).json({ error: "Tanggal mulai tidak valid (YYYY-MM-DD)" });
  const tglSelesai = end_date && validTanggal(end_date) ? (end_date >= start_date ? end_date : start_date) : start_date;
  if (!validJam(start_time) || !validJam(end_time)) {
    return res.status(400).json({ error: "Format jam tidak valid (HH:MM)" });
  }

  const scopeVal = scope === "all" ? "all" : "personal";
  const id = `ag_${uid()}_${Date.now().toString(36)}`;
  const now = Date.now();
  const pesertaUnik = [...new Set((Array.isArray(participant_ids) ? participant_ids : []).filter(Boolean))];

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO calendar_agendas
         (id, title, description, start_date, end_date, start_time, end_time, location, color, scope, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      judul,
      String(description || "").trim() || null,
      start_date,
      tglSelesai,
      start_time || null,
      end_time || null,
      String(location || "").trim() || null,
      String(color || "#2F5BEA").slice(0, 24),
      scopeVal,
      req.user.id,
      now,
      now
    );

    const insP = db.prepare(
      "INSERT OR IGNORE INTO calendar_agenda_participants (agenda_id, member_id) VALUES (?, ?)"
    );
    for (const mid of pesertaUnik) {
      insP.run(id, mid);
    }
  });
  tx();

  // Notifikasi peserta yang diundang (selain pembuat)
  for (const mid of pesertaUnik) {
    if (mid === req.user.id) continue;
    try {
      createNotification(
        mid,
        "agenda_invited",
        "Agenda Baru",
        `${req.user.name} mengundang Anda ke agenda "${judul}" (${start_date}${start_time ? " " + start_time : ""})`,
        "kalender"
      );
    } catch {
      // Abaikan jika member tidak valid
    }
  }

  recordLog({
    actorId: req.user.id,
    action: "create",
    entityType: "agenda",
    entityId: id,
    entityName: judul,
    summary: `Membuat agenda "${judul}" (${start_date})`,
  });

  const row = db
    .prepare(
      `SELECT a.*, m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
       FROM calendar_agendas a
       LEFT JOIN members m ON a.created_by = m.id
       WHERE a.id = ?`
    )
    .get(id);

  res.status(201).json(formatAgendaDenganPeserta([row], req.user)[0]);
});

// ============================================================
// PATCH /api/kalender/agendas/:id — Ubah / geser tanggal agenda
// ============================================================
router.patch("/api/kalender/agendas/:id", requireAuth, (req, res) => {
  const existing = db.prepare("SELECT * FROM calendar_agendas WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Agenda tidak ditemukan" });

  const isAdmin = !!(req.user.is_admin || req.user.role === "helpdesk");
  if (!isAdmin && existing.created_by !== req.user.id) {
    return res.status(403).json({ error: "Hanya pembuat agenda atau admin yang dapat mengubah agenda ini" });
  }

  const body = req.body || {};
  const title = body.title !== undefined ? String(body.title || "").trim() : existing.title;
  if (!title) return res.status(400).json({ error: "Judul agenda tidak boleh kosong" });

  const startDate = body.start_date !== undefined ? body.start_date : existing.start_date;
  if (!validTanggal(startDate)) return res.status(400).json({ error: "Tanggal mulai tidak valid" });

  let endDate = body.end_date !== undefined ? body.end_date : existing.end_date;
  if (!endDate || !validTanggal(endDate) || endDate < startDate) endDate = startDate;

  const startTime = body.start_time !== undefined ? (body.start_time || null) : existing.start_time;
  const endTime = body.end_time !== undefined ? (body.end_time || null) : existing.end_time;
  if (!validJam(startTime) || !validJam(endTime)) {
    return res.status(400).json({ error: "Format jam tidak valid (HH:MM)" });
  }

  const description = body.description !== undefined ? (String(body.description || "").trim() || null) : existing.description;
  const location = body.location !== undefined ? (String(body.location || "").trim() || null) : existing.location;
  const color = body.color !== undefined ? String(body.color || "#2F5BEA").slice(0, 24) : existing.color;
  const scopeVal = body.scope !== undefined ? (body.scope === "all" ? "all" : "personal") : existing.scope;
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE calendar_agendas
       SET title = ?, description = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?,
           location = ?, color = ?, scope = ?, updated_at = ?
       WHERE id = ?`
    ).run(title, description, startDate, endDate, startTime, endTime, location, color, scopeVal, now, existing.id);

    if (Array.isArray(body.participant_ids)) {
      db.prepare("DELETE FROM calendar_agenda_participants WHERE agenda_id = ?").run(existing.id);
      const insP = db.prepare(
        "INSERT OR IGNORE INTO calendar_agenda_participants (agenda_id, member_id) VALUES (?, ?)"
      );
      for (const mid of [...new Set(body.participant_ids.filter(Boolean))]) {
        insP.run(existing.id, mid);
      }
    }
  });
  tx();

  recordLog({
    actorId: req.user.id,
    action: "update",
    entityType: "agenda",
    entityId: existing.id,
    entityName: title,
    summary: `Memperbarui agenda "${title}" (${startDate})`,
  });

  const row = db
    .prepare(
      `SELECT a.*, m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
       FROM calendar_agendas a
       LEFT JOIN members m ON a.created_by = m.id
       WHERE a.id = ?`
    )
    .get(existing.id);

  res.json(formatAgendaDenganPeserta([row], req.user)[0]);
});

// ============================================================
// DELETE /api/kalender/agendas/:id — Hapus agenda
// ============================================================
router.delete("/api/kalender/agendas/:id", requireAuth, (req, res) => {
  const existing = db.prepare("SELECT * FROM calendar_agendas WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Agenda tidak ditemukan" });

  const isAdmin = !!(req.user.is_admin || req.user.role === "helpdesk");
  if (!isAdmin && existing.created_by !== req.user.id) {
    return res.status(403).json({ error: "Hanya pembuat agenda atau admin yang dapat menghapus agenda ini" });
  }

  db.prepare("DELETE FROM calendar_agendas WHERE id = ?").run(existing.id);
  recordLog({
    actorId: req.user.id,
    action: "delete",
    entityType: "agenda",
    entityId: existing.id,
    entityName: existing.title,
    summary: `Menghapus agenda "${existing.title}"`,
  });
  res.json({ ok: true });
});

export default router;
