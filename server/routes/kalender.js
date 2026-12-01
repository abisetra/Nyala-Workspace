/**
 * Endpoint halaman "Kalender" (/api/kalender), halaman "Agenda" (/api/kalender/agendas),
 * CRUD Agenda, serta konfirmasi kehadiran (RSVP) peserta.
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth, aksesEksternal } from "../middleware/auth.js";
import { createNotification } from "./notifications.js";
import { ambilWorkspaceDanList, hariIniWIB } from "./saya.js";
import { uid } from "../utils.js";

const router = Router();

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const KATEGORI_VALID = ["Meeting", "Kegiatan kantor", "Event", "Pelatihan", "Lainnya"];

function validTanggal(v) {
  return typeof v === "string" && ISO_DATE_RE.test(v);
}

function validJam(v) {
  return !v || (typeof v === "string" && TIME_RE.test(v));
}

function ambilAnggotaAktifIds() {
  return db
    .prepare("SELECT id FROM members WHERE is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
    .all()
    .map((m) => m.id);
}

function formatAgendaDenganPeserta(agendaRows, currentUser) {
  if (!agendaRows.length) return [];
  const ids = agendaRows.map((a) => a.id);
  const ph = ids.map(() => "?").join(",");
  const parts = db
    .prepare(
      `SELECT p.agenda_id, p.rsvp_status, p.rsvp_reason, p.rsvp_at,
              m.id, m.name, m.short, m.init, m.color,
              d.name AS division_name
       FROM calendar_agenda_participants p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN divisions d ON m.division_id = d.id
       WHERE p.agenda_id IN (${ph})
       ORDER BY
         CASE p.rsvp_status WHEN 'attending' THEN 0 WHEN 'declined' THEN 1 ELSE 2 END,
         m.name ASC`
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
      division_name: r.division_name || null,
      rsvp_status: r.rsvp_status || "pending",
      rsvp_reason: r.rsvp_reason || "",
      rsvp_at: r.rsvp_at || null,
    });
  }

  const isAdmin = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");
  const myId = String(currentUser?.id || "");

  return agendaRows.map((a) => {
    const participants = map[a.id] || [];
    let attending = 0;
    let declined = 0;
    let pending = 0;
    let myPart = null;
    for (const p of participants) {
      if (p.rsvp_status === "attending") attending += 1;
      else if (p.rsvp_status === "declined") declined += 1;
      else pending += 1;
      if (String(p.id) === myId) myPart = p;
    }

    const canRsvp = Boolean(myPart || a.scope === "all");
    return {
      ...a,
      category: a.category || "Meeting",
      attendance_type: a.attendance_type || "optional",
      participants,
      rsvp_summary: {
        attending,
        declined,
        pending,
        total: participants.length,
      },
      my_rsvp: myPart
        ? { status: myPart.rsvp_status, reason: myPart.rsvp_reason, at: myPart.rsvp_at, invited: true }
        : a.scope === "all"
          ? { status: "pending", reason: "", at: null, invited: true }
          : null,
      can_rsvp: canRsvp,
      can_edit: isAdmin || String(a.created_by) === myId,
    };
  });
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

  // 2. Agenda pada bulan ini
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
// GET /api/kalender/agendas?scope=mine|all — Daftar Agenda (halaman #agenda)
// ============================================================
router.get("/api/kalender/agendas", requireAuth, (req, res) => {
  const scope = req.query.scope === "all" ? "all" : "mine";
  const userId = req.user.id;
  const today = hariIniWIB();

  let agendaRows;
  if (scope === "all") {
    agendaRows = db
      .prepare(
        `SELECT DISTINCT a.*,
           m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM calendar_agendas a
         LEFT JOIN members m ON a.created_by = m.id
         LEFT JOIN calendar_agenda_participants p ON p.agenda_id = a.id
         WHERE a.scope = 'all' OR a.created_by = ? OR p.member_id = ?
         ORDER BY a.start_date ASC, COALESCE(a.start_time, '99:99') ASC, a.created_at DESC`
      )
      .all(userId, userId);
  } else {
    agendaRows = db
      .prepare(
        `SELECT DISTINCT a.*,
           m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM calendar_agendas a
         LEFT JOIN members m ON a.created_by = m.id
         LEFT JOIN calendar_agenda_participants p ON p.agenda_id = a.id
         WHERE a.created_by = ? OR p.member_id = ? OR a.scope = 'all'
         ORDER BY a.start_date ASC, COALESCE(a.start_time, '99:99') ASC, a.created_at DESC`
      )
      .all(userId, userId);
  }

  const formatted = formatAgendaDenganPeserta(agendaRows, req.user);
  const agendas =
    scope === "mine"
      ? formatted.filter(
          (ag) =>
            String(ag.created_by) === String(userId) ||
            ag.participants.some((p) => String(p.id) === String(userId)) ||
            ag.scope === "all"
        )
      : formatted;

  res.json({ today, scope, agendas });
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
    category = "Meeting",
    online_link = "",
    attendance_type = "optional",
    rsvp_deadline = null,
    preparation = "",
    participant_ids = [],
  } = req.body || {};

  const judul = String(title || "").trim();
  if (!judul) return res.status(400).json({ error: "Judul agenda wajib diisi" });
  if (!validTanggal(start_date)) return res.status(400).json({ error: "Tanggal mulai tidak valid (YYYY-MM-DD)" });
  const tglSelesai = end_date && validTanggal(end_date) ? (end_date >= start_date ? end_date : start_date) : start_date;
  if (!validJam(start_time) || !validJam(end_time)) {
    return res.status(400).json({ error: "Format jam tidak valid (HH:MM)" });
  }
  const rsvpDeadlineVal = rsvp_deadline && validTanggal(rsvp_deadline) ? rsvp_deadline : null;
  const kategoriVal = KATEGORI_VALID.includes(category) ? category : "Meeting";
  const attendanceVal = attendance_type === "required" ? "required" : "optional";
  const scopeVal = scope === "all" ? "all" : "personal";
  const id = `ag_${uid()}_${Date.now().toString(36)}`;
  const now = Date.now();

  let pesertaUnik = [...new Set((Array.isArray(participant_ids) ? participant_ids : []).filter(Boolean).map(String))];
  if (scopeVal === "all" && pesertaUnik.length === 0) {
    pesertaUnik = ambilAnggotaAktifIds();
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO calendar_agendas
         (id, title, description, start_date, end_date, start_time, end_time, location, color, scope,
          category, online_link, attendance_type, rsvp_deadline, preparation,
          created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      kategoriVal,
      String(online_link || "").trim() || null,
      attendanceVal,
      rsvpDeadlineVal,
      String(preparation || "").trim() || null,
      req.user.id,
      now,
      now
    );

    const insP = db.prepare(
      "INSERT OR IGNORE INTO calendar_agenda_participants (agenda_id, member_id, rsvp_status) VALUES (?, ?, 'pending')"
    );
    for (const mid of pesertaUnik) {
      insP.run(id, mid);
    }
  });
  tx();

  // Notifikasi peserta yang diundang (selain pembuat)
  for (const mid of pesertaUnik) {
    if (String(mid) === String(req.user.id)) continue;
    try {
      createNotification(
        mid,
        "agenda_invited",
        "Undangan Agenda",
        `${req.user.name} mengundang Anda ke agenda "${judul}" (${start_date}${start_time ? " " + start_time : ""})`,
        "agenda"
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
  const kategoriVal = body.category !== undefined
    ? (KATEGORI_VALID.includes(body.category) ? body.category : "Meeting")
    : (existing.category || "Meeting");
  const onlineLink = body.online_link !== undefined ? (String(body.online_link || "").trim() || null) : existing.online_link;
  const attendanceVal = body.attendance_type !== undefined
    ? (body.attendance_type === "required" ? "required" : "optional")
    : (existing.attendance_type || "optional");
  const rsvpDeadline = body.rsvp_deadline !== undefined
    ? (body.rsvp_deadline && validTanggal(body.rsvp_deadline) ? body.rsvp_deadline : null)
    : existing.rsvp_deadline;
  const preparation = body.preparation !== undefined ? (String(body.preparation || "").trim() || null) : existing.preparation;
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE calendar_agendas
       SET title = ?, description = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?,
           location = ?, color = ?, scope = ?, category = ?, online_link = ?, attendance_type = ?,
           rsvp_deadline = ?, preparation = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      title, description, startDate, endDate, startTime, endTime,
      location, color, scopeVal, kategoriVal, onlineLink, attendanceVal,
      rsvpDeadline, preparation, now, existing.id
    );

    if (Array.isArray(body.participant_ids)) {
      const nextIds = new Set(body.participant_ids.filter(Boolean).map(String));
      const existingParts = db
        .prepare("SELECT member_id FROM calendar_agenda_participants WHERE agenda_id = ?")
        .all(existing.id)
        .map((r) => String(r.member_id));

      // Hapus hanya peserta yang dikeluarkan, pertahankan status RSVP peserta yang masih diundang
      const delP = db.prepare("DELETE FROM calendar_agenda_participants WHERE agenda_id = ? AND member_id = ?");
      for (const oldId of existingParts) {
        if (!nextIds.has(oldId)) delP.run(existing.id, oldId);
      }
      const insP = db.prepare(
        "INSERT OR IGNORE INTO calendar_agenda_participants (agenda_id, member_id, rsvp_status) VALUES (?, ?, 'pending')"
      );
      for (const mid of nextIds) {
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
// POST /api/kalender/agendas/:id/rsvp — Konfirmasi kehadiran peserta
// ============================================================
router.post("/api/kalender/agendas/:id/rsvp", requireAuth, (req, res) => {
  const existing = db.prepare("SELECT * FROM calendar_agendas WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Agenda tidak ditemukan" });

  const status = String(req.body?.status || "").trim();
  if (!["attending", "declined"].includes(status)) {
    return res.status(400).json({ error: "Status kehadiran harus 'attending' (hadir) atau 'declined' (tidak hadir)" });
  }
  const reason = status === "declined" ? String(req.body?.reason || "").trim().slice(0, 300) : "";

  const myId = req.user.id;
  const sudahPeserta = db
    .prepare("SELECT 1 FROM calendar_agenda_participants WHERE agenda_id = ? AND member_id = ?")
    .get(existing.id, myId);

  if (!sudahPeserta && existing.scope !== "all" && String(existing.created_by) !== String(myId)) {
    return res.status(403).json({ error: "Anda tidak terdaftar sebagai undangan pada agenda ini" });
  }

  const now = Date.now();
  db.prepare(
    `INSERT INTO calendar_agenda_participants (agenda_id, member_id, rsvp_status, rsvp_reason, rsvp_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(agenda_id, member_id)
     DO UPDATE SET rsvp_status = excluded.rsvp_status, rsvp_reason = excluded.rsvp_reason, rsvp_at = excluded.rsvp_at`
  ).run(existing.id, myId, status, reason || null, now);

  recordLog({
    actorId: myId,
    action: "update",
    entityType: "agenda_rsvp",
    entityId: existing.id,
    entityName: existing.title,
    summary: `Konfirmasi ${status === "attending" ? "hadir" : "tidak hadir"} pada agenda "${existing.title}"`,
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
