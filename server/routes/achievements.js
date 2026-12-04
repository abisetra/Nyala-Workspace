/**
 * Endpoint Achievement (/api/achievements).
 * Feed pengakuan & apresiasi capaian kerja:
 * - Siapa saja (anggota internal aktif) dapat memposting Achievement.
 * - Tier otomatis ditentukan berdasarkan hubungan pengirim & penerima:
 *   - 'self': pengirim ikut menjadi penerima (Apresiasi diri)
 *   - 'ceo': pengirim berstatus Direksi / BOD (Dari Direksi)
 *   - 'boss': pengirim berstatus VP / Manager / HR / Admin (Dari atasan)
 *   - 'peer': pengirim rekan sejawat (Dari rekan)
 * - Setiap Achievement yang diposting otomatis juga dibuatkan pengumuman
 *   di `announcements` (target: 'all') agar tampil di Tugas Saya semua karyawan
 *   sampai masing-masing menekan "Dibaca".
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth } from "../middleware/auth.js";
import { createNotification, hapusNotifikasiPengumuman } from "./notifications.js";
import { hariIniWIB } from "./saya.js";
import { uid } from "../utils.js";

const router = Router();
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function tentukanTier(user, recipientIds) {
  const myId = String(user?.id || "");
  // "Apresiasi Diri" (self) HANYA jika penerimanya semata-mata diri sendiri.
  // Jika mengirim ke orang lain atau tim/divisi/semua (meski diri sendiri ikut tercantum),
  // tier mengikuti hubungan pengirim (Direksi / Atasan / Rekan).
  const isOnlySelf = recipientIds.length > 0 && recipientIds.every((id) => String(id) === myId);
  if (isOnlySelf) return "self";
  const role = String(user?.role || "").toLowerCase();
  const level = String(user?.level || "").toLowerCase();
  if (role === "bod" || role === "direksi" || level === "direksi") return "ceo";
  if (
    user?.is_admin ||
    role === "helpdesk" ||
    role === "vp" ||
    level === "vice president" ||
    role === "manager" ||
    level === "manager" ||
    Number(user?.is_hr) === 1
  ) {
    return "boss";
  }
  return "peer";
}

function formatAchievements(rows, currentUser) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => "?").join(",");

  const recRows = db
    .prepare(
      `SELECT ar.achievement_id, m.id, m.name, m.short, m.init, m.color, d.name AS division_name
       FROM achievement_recipients ar
       JOIN members m ON ar.member_id = m.id
       LEFT JOIN divisions d ON m.division_id = d.id
       WHERE ar.achievement_id IN (${ph})
       ORDER BY m.name ASC`
    )
    .all(...ids);

  const recMap = {};
  for (const r of recRows) {
    (recMap[r.achievement_id] = recMap[r.achievement_id] || []).push({
      id: r.id,
      name: r.name,
      short: r.short,
      init: r.init,
      color: r.color,
      division_name: r.division_name || null,
    });
  }

  const comRows = db
    .prepare(
      `SELECT c.id, c.achievement_id, c.member_id, c.content, c.created_at,
              m.name AS author_name, m.short AS author_short, m.color AS author_color
       FROM achievement_comments c
       JOIN members m ON c.member_id = m.id
       WHERE c.achievement_id IN (${ph})
       ORDER BY c.created_at ASC`
    )
    .all(...ids);

  const comMap = {};
  for (const c of comRows) {
    (comMap[c.achievement_id] = comMap[c.achievement_id] || []).push(c);
  }

  const isAdmin = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");
  const myId = String(currentUser?.id || "");

  return rows.map((a) => ({
    ...a,
    recipients: recMap[a.id] || [],
    comments: comMap[a.id] || [],
    can_delete: isAdmin || String(a.created_by) === myId,
  }));
}

// GET /api/achievements?member_id=&division_id=&limit=
router.get("/api/achievements", requireAuth, (req, res) => {
  const memberId = String(req.query.member_id || "").trim();
  const divisionId = String(req.query.division_id || "").trim();
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));

  let rows;
  if (memberId) {
    rows = db
      .prepare(
        `SELECT DISTINCT a.*,
           m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM achievements a
         JOIN achievement_recipients ar ON ar.achievement_id = a.id
         LEFT JOIN members m ON a.created_by = m.id
         WHERE ar.member_id = ?
         ORDER BY a.achieved_date DESC, a.created_at DESC
         LIMIT ?`
      )
      .all(memberId, limit);
  } else if (divisionId) {
    rows = db
      .prepare(
        `SELECT DISTINCT a.*,
           m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM achievements a
         JOIN achievement_recipients ar ON ar.achievement_id = a.id
         JOIN members rm ON rm.id = ar.member_id
         LEFT JOIN members m ON a.created_by = m.id
         WHERE rm.division_id = ?
         ORDER BY a.achieved_date DESC, a.created_at DESC
         LIMIT ?`
      )
      .all(divisionId, limit);
  } else {
    rows = db
      .prepare(
        `SELECT a.*,
           m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM achievements a
         LEFT JOIN members m ON a.created_by = m.id
         ORDER BY a.created_at DESC
         LIMIT ?`
      )
      .all(limit);
  }

  const achievements = formatAchievements(rows, req.user);
  const ym = hariIniWIB().slice(0, 7); // YYYY-MM
  const monthItems = achievements.filter((a) => String(a.achieved_date || "").startsWith(ym));
  const uniquePeople = new Set();
  for (const a of monthItems) {
    for (const r of a.recipients) uniquePeople.add(String(r.id));
  }

  res.json({
    summary: {
      total: achievements.length,
      month_count: monthItems.length,
      people_count: uniquePeople.size,
    },
    achievements,
  });
});

// POST /api/achievements
router.post("/api/achievements", requireAuth, (req, res) => {
  const body = req.body || {};
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const achievedDate = body.achieved_date && ISO_DATE_RE.test(body.achieved_date)
    ? body.achieved_date
    : hariIniWIB();
  const recipientIds = [...new Set((Array.isArray(body.recipient_ids) ? body.recipient_ids : []).filter(Boolean).map(String))];

  if (!title) return res.status(400).json({ error: "Judul capaian wajib diisi" });
  if (!description) return res.status(400).json({ error: "Deskripsi capaian wajib diisi" });
  if (recipientIds.length === 0) return res.status(400).json({ error: "Pilih minimal satu penerima achievement" });

  const tier = tentukanTier(req.user, recipientIds);
  const id = `ach_${uid()}_${Date.now().toString(36)}`;
  const annId = `ann_${uid()}_${Date.now().toString(36)}`;
  const now = Date.now();

  const ph = recipientIds.map(() => "?").join(",");
  const recNames = db
    .prepare(`SELECT name FROM members WHERE id IN (${ph}) ORDER BY name ASC`)
    .all(...recipientIds)
    .map((m) => m.name);

  const annTitle = `Achievement: ${title}`;
  const annContent = `Selamat kepada ${recNames.join(", ")}!\n\n${description}`;

  db.transaction(() => {
    // Otomatis umumkan ke semua karyawan lewat Pengumuman (tampil di Tugas Saya sampai Dibaca)
    db.prepare(
      `INSERT INTO announcements
         (id, title, content, target_type, target_ids, expires_at, is_active, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'all', '[]', NULL, 1, ?, ?, ?)`
    ).run(annId, annTitle, annContent, req.user.id, now, now);

    db.prepare(
      `INSERT INTO achievements (id, title, description, achieved_date, tier, announcement_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, title, description, achievedDate, tier, annId, req.user.id, now);

    const insRec = db.prepare(
      "INSERT OR IGNORE INTO achievement_recipients (achievement_id, member_id) VALUES (?, ?)"
    );
    for (const mid of recipientIds) {
      insRec.run(id, mid);
    }
  })();

  // Notifikasi ke penerima (selain pembuat)
  for (const mid of recipientIds) {
    if (String(mid) === String(req.user.id)) continue;
    try {
      createNotification(
        mid,
        "achievement",
        `Achievement: ${title}`,
        `${req.user.name} memberikan apresiasi capaian kepada Anda: ${description.slice(0, 120)}`,
        "dashboard"
      );
    } catch {
      // Abaikan jika member tidak ditemukan
    }
  }

  recordLog({
    actorId: req.user.id,
    action: "create",
    entityType: "achievement",
    entityId: id,
    entityName: title,
    summary: `Memposting achievement "${title}" untuk ${recNames.join(", ")}`,
  });

  const row = db
    .prepare(
      `SELECT a.*, m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
       FROM achievements a
       LEFT JOIN members m ON a.created_by = m.id
       WHERE a.id = ?`
    )
    .get(id);

  res.status(201).json(formatAchievements([row], req.user)[0]);
});

// POST /api/achievements/:id/comments — Balas / beri ucapan pada achievement
router.post("/api/achievements/:id/comments", requireAuth, (req, res) => {
  const existing = db.prepare("SELECT * FROM achievements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Achievement tidak ditemukan" });

  const content = String(req.body?.content || "").trim();
  if (!content) return res.status(400).json({ error: "Isi balasan wajib diisi" });

  const cid = `ac_${uid()}_${Date.now().toString(36)}`;
  const now = Date.now();
  db.prepare(
    "INSERT INTO achievement_comments (id, achievement_id, member_id, content, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(cid, existing.id, req.user.id, content.slice(0, 1000), now);

  const comment = db
    .prepare(
      `SELECT c.id, c.achievement_id, c.member_id, c.content, c.created_at,
              m.name AS author_name, m.short AS author_short, m.color AS author_color
       FROM achievement_comments c
       JOIN members m ON c.member_id = m.id
       WHERE c.id = ?`
    )
    .get(cid);

  res.status(201).json(comment);
});

// DELETE /api/achievements/:id
router.delete("/api/achievements/:id", requireAuth, (req, res) => {
  const existing = db.prepare("SELECT * FROM achievements WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Achievement tidak ditemukan" });

  const isAdmin = !!(req.user.is_admin || req.user.role === "helpdesk");
  if (!isAdmin && String(existing.created_by) !== String(req.user.id)) {
    return res.status(403).json({ error: "Hanya pembuat atau admin yang dapat menghapus achievement ini" });
  }

  const linkedAnn = existing.announcement_id
    ? db.prepare("SELECT id, title FROM announcements WHERE id = ?").get(existing.announcement_id)
    : null;

  db.transaction(() => {
    db.prepare("DELETE FROM achievements WHERE id = ?").run(existing.id);
    if (existing.announcement_id) {
      db.prepare("DELETE FROM announcements WHERE id = ?").run(existing.announcement_id);
    }
  })();

  if (linkedAnn) hapusNotifikasiPengumuman(linkedAnn);
  db.prepare("DELETE FROM notifications WHERE type = 'achievement' AND title = ?").run(`Achievement: ${existing.title}`);

  recordLog({
    actorId: req.user.id,
    action: "delete",
    entityType: "achievement",
    entityId: existing.id,
    entityName: existing.title,
    summary: `Menghapus achievement "${existing.title}"`,
  });

  res.json({ ok: true });
});

export default router;
