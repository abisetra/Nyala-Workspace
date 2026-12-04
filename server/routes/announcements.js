/**
 * Endpoint Pengumuman (/api/announcements).
 * Hanya akun dengan role VP, Direksi, flag HR, atau Admin/Helpdesk yang dapat
 * membuat, mengubah, dan menghapus pengumuman.
 * Target penerima: 'all' (semua), 'division' (per divisi), 'members' (per orang).
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth } from "../middleware/auth.js";
import { createNotification, hapusNotifikasiPengumuman } from "./notifications.js";
import { hariIniWIB } from "./saya.js";
import { memberService } from "../services/member-service.js";
import { whatsappService } from "../services/whatsapp-service.js";
import { uid } from "../utils.js";

const router = Router();

export function bolehKelolaPengumuman(user) {
  if (!user) return false;
  const role = String(user.role || "").toLowerCase();
  const level = String(user.level || "").toLowerCase();
  return Boolean(
    user.is_admin ||
    role === "helpdesk" ||
    Number(user.is_hr) === 1 ||
    role === "vp" ||
    level === "vice president" ||
    role === "bod" ||
    role === "direksi" ||
    level === "direksi"
  );
}

function parseIds(raw) {
  if (Array.isArray(raw)) return [...new Set(raw.filter(Boolean).map(String))];
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? [...new Set(parsed.filter(Boolean).map(String))] : [];
  } catch {
    return [];
  }
}

function ambilTargetAnggotaPengumuman(ann) {
  const targetIds = parseIds(ann.target_ids);
  if (ann.target_type === "all") {
    return memberService.getActiveInternalWithDivision();
  }
  if (ann.target_type === "division" && targetIds.length) {
    return memberService.getActiveInternalWithDivision({ divisionIds: targetIds });
  }
  if (ann.target_type === "members" && targetIds.length) {
    return memberService.getActiveInternalWithDivision({ memberIds: targetIds });
  }
  return [];
}

function formatBarisPengumuman(rows, todayIso) {
  const divisions = db.prepare("SELECT id, name FROM divisions").all();
  const divMap = Object.fromEntries(divisions.map((d) => [String(d.id), d.name]));
  const members = db.prepare("SELECT id, name, short, division_id, is_bot, is_external, is_active FROM members").all();
  const memMap = Object.fromEntries(members.map((m) => [String(m.id), m.short || m.name]));
  const activeMembers = members.filter(
    (m) => !m.is_bot && Number(m.is_external ?? 0) === 0 && Number(m.is_active ?? 1) !== 0
  );

  // Hitung jumlah pembaca per pengumuman
  const readCounts = {};
  if (rows.length) {
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => "?").join(",");
    const rcRows = db
      .prepare(`SELECT announcement_id, COUNT(*) AS cnt FROM announcement_reads WHERE announcement_id IN (${ph}) GROUP BY announcement_id`)
      .all(...ids);
    for (const rc of rcRows) readCounts[rc.announcement_id] = Number(rc.cnt) || 0;
  }

  return rows.map((r) => {
    const targetIds = parseIds(r.target_ids);
    const targetLabels =
      r.target_type === "all"
        ? ["Semua Karyawan"]
        : r.target_type === "division"
          ? targetIds.map((id) => divMap[id] || id)
          : targetIds.map((id) => memMap[id] || id);
    const totalTargets =
      r.target_type === "all"
        ? activeMembers.length
        : r.target_type === "division"
          ? activeMembers.filter((m) => m.division_id && targetIds.includes(String(m.division_id))).length
          : targetIds.length;
    const isExpired = Boolean(r.expires_at && r.expires_at < todayIso);
    return {
      ...r,
      target_ids: targetIds,
      target_labels: targetLabels,
      is_expired: isExpired,
      read_count: readCounts[r.id] || 0,
      total_targets: totalTargets,
    };
  });
}

export function ambilPengumumanUntukUser(user, todayIso = hariIniWIB()) {
  const myId = String(user?.id || "");
  const rows = db
    .prepare(
      `SELECT a.*,
         m.name AS creator_name, m.short AS creator_short, m.role AS creator_role, m.level AS creator_level,
         ach.id AS achievement_id, ach.tier AS achievement_tier
       FROM announcements a
       LEFT JOIN members m ON a.created_by = m.id
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.member_id = ?
       LEFT JOIN achievements ach ON ach.announcement_id = a.id
       WHERE a.is_active = 1
         AND ar.member_id IS NULL
         AND (a.expires_at IS NULL OR a.expires_at = '' OR a.expires_at >= ?)
       ORDER BY a.created_at DESC`
    )
    .all(myId, todayIso);

  const formatted = formatBarisPengumuman(rows, todayIso);
  const myDiv = String(user?.division_id || "");

  return formatted.filter(
    (r) =>
      r.target_type === "all" ||
      (r.target_type === "division" && myDiv && r.target_ids.includes(myDiv)) ||
      (r.target_type === "members" && myId && r.target_ids.includes(myId))
  );
}

export function ambilSemuaPengumuman(todayIso = hariIniWIB(), userId = null) {
  const myId = String(userId || "");
  const rows = db
    .prepare(
      `SELECT a.*,
         m.name AS creator_name, m.short AS creator_short, m.role AS creator_role, m.level AS creator_level,
         ar.read_at AS my_read_at
       FROM announcements a
       LEFT JOIN members m ON a.created_by = m.id
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.member_id = ?
       WHERE a.is_active = 1
       ORDER BY a.created_at DESC`
    )
    .all(myId);
  return formatBarisPengumuman(rows, todayIso).map((r) => ({
    ...r,
    is_read: Boolean(r.my_read_at),
    read_at: r.my_read_at || null,
  }));
}

/**
 * Seluruh pengumuman yang ditujukan ke user (baik belum/sudah dibaca maupun
 * aktif/kedaluwarsa) untuk halaman menu Pengumuman.
 */
export function ambilPengumumanHalamanUser(user, todayIso = hariIniWIB()) {
  const myId = String(user?.id || "");
  const myDiv = String(user?.division_id || "");
  return ambilSemuaPengumuman(todayIso, myId).filter(
    (r) =>
      r.target_type === "all" ||
      (r.target_type === "division" && myDiv && r.target_ids.includes(myDiv)) ||
      (r.target_type === "members" && myId && r.target_ids.includes(myId))
  );
}

// GET /api/announcements
router.get("/api/announcements", requireAuth, (req, res) => {
  const canManage = bolehKelolaPengumuman(req.user);
  const today = hariIniWIB();
  res.json({
    can_manage: canManage,
    today,
    announcements: canManage
      ? ambilSemuaPengumuman(today, req.user.id)
      : ambilPengumumanHalamanUser(req.user, today),
  });
});

// POST /api/announcements
router.post("/api/announcements", requireAuth, (req, res) => {
  if (!bolehKelolaPengumuman(req.user)) {
    return res.status(403).json({ error: "Hanya VP, Direksi, atau HR yang dapat membuat pengumuman" });
  }

  const body = req.body || {};
  const title = String(body.title || "").trim();
  const content = String(body.content || "").trim();
  if (!title) return res.status(400).json({ error: "Judul pengumuman wajib diisi" });
  if (!content) return res.status(400).json({ error: "Isi pengumuman wajib diisi" });

  const targetType = ["all", "division", "members"].includes(body.target_type) ? body.target_type : "all";
  const targetIds = targetType === "all" ? [] : parseIds(body.target_ids);
  if (targetType !== "all" && targetIds.length === 0) {
    return res.status(400).json({ error: targetType === "division" ? "Pilih minimal satu divisi" : "Pilih minimal satu karyawan" });
  }

  const expiresAt = body.expires_at && /^\d{4}-\d{2}-\d{2}$/.test(body.expires_at) ? body.expires_at : null;
  const id = `ann_${uid()}_${Date.now().toString(36)}`;
  const now = Date.now();

  db.prepare(
    `INSERT INTO announcements (id, title, content, target_type, target_ids, expires_at, is_active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  ).run(id, title, content, targetType, JSON.stringify(targetIds), expiresAt, req.user.id, now, now);

  // Kirim notifikasi ke penerima yang ditargetkan (via MemberService)
  let recipients = [];
  if (targetType === "all") {
    recipients = memberService.getActiveInternalIds();
  } else if (targetType === "division") {
    recipients = memberService.getActiveInternalIdsByDivisions(targetIds);
  } else {
    recipients = targetIds;
  }

  for (const mid of recipients) {
    if (String(mid) === String(req.user.id)) continue;
    try {
      createNotification(mid, "announcement", `Pengumuman: ${title}`, content.slice(0, 140), `pengumuman:${id}`);
    } catch {
      // Abaikan jika member tidak ditemukan
    }
  }

  // Notifikasi WhatsApp non-blocking ke penerima pengumuman
  whatsappService.notifyAnnouncement(req.user, recipients, { id, title, content });

  recordLog({
    actorId: req.user.id,
    action: "create",
    entityType: "announcement",
    entityId: id,
    entityName: title,
    summary: `Membuat pengumuman "${title}" (target: ${targetType})`,
  });

  const created = ambilSemuaPengumuman().find((a) => a.id === id);
  res.status(201).json(created || { id });
});

// PATCH /api/announcements/:id
router.patch("/api/announcements/:id", requireAuth, (req, res) => {
  if (!bolehKelolaPengumuman(req.user)) {
    return res.status(403).json({ error: "Hanya VP, Direksi, atau HR yang dapat mengubah pengumuman" });
  }
  const existing = db.prepare("SELECT * FROM announcements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Pengumuman tidak ditemukan" });

  const body = req.body || {};
  const title = body.title !== undefined ? String(body.title || "").trim() : existing.title;
  const content = body.content !== undefined ? String(body.content || "").trim() : existing.content;
  if (!title || !content) return res.status(400).json({ error: "Judul dan isi pengumuman wajib diisi" });

  const targetType = body.target_type && ["all", "division", "members"].includes(body.target_type)
    ? body.target_type
    : existing.target_type;
  const targetIds = body.target_ids !== undefined
    ? (targetType === "all" ? [] : parseIds(body.target_ids))
    : parseIds(existing.target_ids);
  if (targetType !== "all" && targetIds.length === 0) {
    return res.status(400).json({ error: "Target penerima wajib dipilih" });
  }

  const expiresAt = body.expires_at !== undefined
    ? (body.expires_at && /^\d{4}-\d{2}-\d{2}$/.test(body.expires_at) ? body.expires_at : null)
    : existing.expires_at;

  db.prepare(
    `UPDATE announcements
     SET title = ?, content = ?, target_type = ?, target_ids = ?, expires_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(title, content, targetType, JSON.stringify(targetIds), expiresAt, Date.now(), existing.id);

  recordLog({
    actorId: req.user.id,
    action: "update",
    entityType: "announcement",
    entityId: existing.id,
    entityName: title,
    summary: `Memperbarui pengumuman "${title}"`,
  });

  const updated = ambilSemuaPengumuman().find((a) => a.id === existing.id);
  res.json(updated || { id: existing.id });
});

// POST /api/announcements/:id/read — Tandai pengumuman sudah dibaca oleh user saat ini
router.post("/api/announcements/:id/read", requireAuth, (req, res) => {
  const existing = db.prepare("SELECT id, title FROM announcements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Pengumuman tidak ditemukan" });

  const now = Date.now();
  db.prepare(
    `INSERT INTO announcement_reads (announcement_id, member_id, read_at)
     VALUES (?, ?, ?)
     ON CONFLICT(announcement_id, member_id) DO NOTHING`
  ).run(existing.id, req.user.id, now);

  res.json({ ok: true, read_at: now });
});

// GET /api/announcements/:id/readers — Detail siapa yang sudah dan belum membaca
router.get("/api/announcements/:id/readers", requireAuth, (req, res) => {
  if (!bolehKelolaPengumuman(req.user)) {
    return res.status(403).json({ error: "Hanya VP, Direksi, atau HR yang dapat melihat detail pembaca" });
  }
  const existing = db.prepare("SELECT * FROM announcements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Pengumuman tidak ditemukan" });

  const targets = ambilTargetAnggotaPengumuman(existing);
  const readRows = db
    .prepare(
      `SELECT ar.member_id, ar.read_at, m.name, m.short, m.color, d.name AS division_name
       FROM announcement_reads ar
       JOIN members m ON ar.member_id = m.id
       LEFT JOIN divisions d ON m.division_id = d.id
       WHERE ar.announcement_id = ?
       ORDER BY ar.read_at DESC`
    )
    .all(existing.id);

  const readMap = new Map(readRows.map((r) => [String(r.member_id), r]));
  const readers = readRows.map((r) => ({
    id: r.member_id,
    name: r.name,
    short: r.short,
    color: r.color,
    division_name: r.division_name || null,
    read_at: r.read_at,
  }));
  const unread = targets
    .filter((t) => !readMap.has(String(t.id)))
    .map((t) => ({
      id: t.id,
      name: t.name,
      short: t.short,
      color: t.color,
      division_name: t.division_name || null,
    }));

  res.json({
    announcement_id: existing.id,
    title: existing.title,
    total_targets: targets.length,
    read_count: readers.length,
    unread_count: unread.length,
    readers,
    unread,
  });
});

// DELETE /api/announcements/:id
router.delete("/api/announcements/:id", requireAuth, (req, res) => {
  if (!bolehKelolaPengumuman(req.user)) {
    return res.status(403).json({ error: "Hanya VP, Direksi, atau HR yang dapat menghapus pengumuman" });
  }
  const existing = db.prepare("SELECT * FROM announcements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Pengumuman tidak ditemukan" });

  db.prepare("DELETE FROM announcements WHERE id = ?").run(existing.id);
  hapusNotifikasiPengumuman(existing);
  recordLog({
    actorId: req.user.id,
    action: "delete",
    entityType: "announcement",
    entityId: existing.id,
    entityName: existing.title,
    summary: `Menghapus pengumuman "${existing.title}"`,
  });
  res.json({ ok: true });
});

export default router;
