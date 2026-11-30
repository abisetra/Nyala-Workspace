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
import { createNotification } from "./notifications.js";
import { hariIniWIB } from "./saya.js";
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

function formatBarisPengumuman(rows, todayIso) {
  const divisions = db.prepare("SELECT id, name FROM divisions").all();
  const divMap = Object.fromEntries(divisions.map((d) => [String(d.id), d.name]));
  const members = db.prepare("SELECT id, name, short FROM members").all();
  const memMap = Object.fromEntries(members.map((m) => [String(m.id), m.short || m.name]));

  return rows.map((r) => {
    const targetIds = parseIds(r.target_ids);
    const targetLabels =
      r.target_type === "all"
        ? ["Semua Karyawan"]
        : r.target_type === "division"
          ? targetIds.map((id) => divMap[id] || id)
          : targetIds.map((id) => memMap[id] || id);
    const isExpired = Boolean(r.expires_at && r.expires_at < todayIso);
    return {
      ...r,
      target_ids: targetIds,
      target_labels: targetLabels,
      is_expired: isExpired,
    };
  });
}

export function ambilPengumumanUntukUser(user, todayIso = hariIniWIB()) {
  const rows = db
    .prepare(
      `SELECT a.*,
         m.name AS creator_name, m.short AS creator_short, m.role AS creator_role, m.level AS creator_level
       FROM announcements a
       LEFT JOIN members m ON a.created_by = m.id
       WHERE a.is_active = 1
         AND (a.expires_at IS NULL OR a.expires_at = '' OR a.expires_at >= ?)
       ORDER BY a.created_at DESC`
    )
    .all(todayIso);

  const formatted = formatBarisPengumuman(rows, todayIso);
  const myId = String(user?.id || "");
  const myDiv = String(user?.division_id || "");

  return formatted.filter(
    (r) =>
      r.target_type === "all" ||
      (r.target_type === "division" && myDiv && r.target_ids.includes(myDiv)) ||
      (r.target_type === "members" && myId && r.target_ids.includes(myId))
  );
}

export function ambilSemuaPengumuman(todayIso = hariIniWIB()) {
  const rows = db
    .prepare(
      `SELECT a.*,
         m.name AS creator_name, m.short AS creator_short, m.role AS creator_role, m.level AS creator_level
       FROM announcements a
       LEFT JOIN members m ON a.created_by = m.id
       WHERE a.is_active = 1
       ORDER BY a.created_at DESC`
    )
    .all();
  return formatBarisPengumuman(rows, todayIso);
}

// GET /api/announcements
router.get("/api/announcements", requireAuth, (req, res) => {
  const canManage = bolehKelolaPengumuman(req.user);
  res.json({
    can_manage: canManage,
    today: hariIniWIB(),
    announcements: canManage ? ambilSemuaPengumuman() : ambilPengumumanUntukUser(req.user),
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

  // Kirim notifikasi ke penerima yang ditargetkan
  let recipients = [];
  if (targetType === "all") {
    recipients = db
      .prepare("SELECT id FROM members WHERE is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
      .all()
      .map((m) => m.id);
  } else if (targetType === "division") {
    const ph = targetIds.map(() => "?").join(",");
    recipients = db
      .prepare(`SELECT id FROM members WHERE division_id IN (${ph}) AND is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1`)
      .all(...targetIds)
      .map((m) => m.id);
  } else {
    recipients = targetIds;
  }

  for (const mid of recipients) {
    if (String(mid) === String(req.user.id)) continue;
    try {
      createNotification(mid, "announcement", `Pengumuman: ${title}`, content.slice(0, 140), "tugas-saya");
    } catch {
      // Abaikan jika member tidak ditemukan
    }
  }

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

// DELETE /api/announcements/:id
router.delete("/api/announcements/:id", requireAuth, (req, res) => {
  if (!bolehKelolaPengumuman(req.user)) {
    return res.status(403).json({ error: "Hanya VP, Direksi, atau HR yang dapat menghapus pengumuman" });
  }
  const existing = db.prepare("SELECT * FROM announcements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Pengumuman tidak ditemukan" });

  db.prepare("DELETE FROM announcements WHERE id = ?").run(existing.id);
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
