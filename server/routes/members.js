import { Router } from "express";
import { uid } from "../utils.js";
import { db } from "../db/connection.js";
import { listMembers, listDivisions } from "../db/members.js";
import { listActivityLog, recordLog } from "../db/activity.js";
import { requireAuth, requireAdmin, requirePermission, requireAdminOrHr, requireAdminOrHrOrPermission } from "../middleware/auth.js";
import bcrypt from "bcryptjs";

const router = Router();

// ---------- Activity log ----------
router.get("/api/activity-log", requireAuth, requirePermission("activity_log", "view"), (req, res) => {
  const { limit = 50, offset = 0, actorId, entityType } = req.query;
  res.json(listActivityLog({
    limit: Math.min(200, Number(limit) || 50),
    offset: Number(offset) || 0,
    actorId: actorId || null,
    entityType: entityType || null,
  }));
});

// ---------- Members & Divisions (admin-managed) ----------
// NOTE: GET /api/members sengaja publik karena dashboard dirender sebelum user
// login (butuh grid member & leaderboard). Tapi endpoint publik TIDAK boleh
// membocorkan kredensial: password_hash sudah dibuang di listMembers(), dan
// email hanya dikirim kalau sesinya valid.
// Mutations stay admin-guarded below.
router.get("/api/members", (req, res) => {
  const includeBot = req.query.include_bot !== "false";
  const rows = listMembers({ includeBot });
  if (req.user) return res.json(rows);
  res.json(rows.map((m) => ({ ...m, email: null })));
});

router.post("/api/members", requireAdminOrHrOrPermission("team", "edit"), async (req, res) => {
  const { name, short, init, color, division_id, level, email, password, role, jabatan } = req.body || {};
  if (!name || !short) return res.status(400).json({ error: "name & short required" });
  const id = uid();
  // Level tunggal: `role` (key) & `level` (nama) selalu ditulis bersamaan.
  const levelRow =
    db.prepare("SELECT key, name FROM roles WHERE key = ? OR name = ?").get(role || "", level || "") ||
    db.prepare("SELECT key, name FROM roles WHERE key = 'staff'").get();
  const safeRole = levelRow.key;
  const safeLevel = levelRow.name;

  let passwordHash = null;
  if (password) {
    passwordHash = await bcrypt.hash(password, 10);
  }

  db.prepare(`INSERT INTO members (id, name, short, init, color, division_id, is_bot, level, email, password_hash, role, created_at, jabatan)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`)
    .run(id, name, short, init || short.slice(0, 2).toUpperCase(), color || "#94A3B8", division_id || null, safeLevel, email || null, passwordHash, safeRole, Date.now(), jabatan || null);

  recordLog({
    actorId: req.user.id,
    action: "create",
    entityType: "member",
    entityId: id,
    entityName: name,
    summary: `Membuat member baru: ${name} (${short})`
  });

  res.status(201).json({ id });
});

router.patch("/api/members/:id", requireAdminOrHrOrPermission("team", "edit"), async (req, res) => {
  const allowed = ["name", "short", "init", "color", "division_id", "level", "email", "password", "role", "is_hr", "jabatan"];
  const sets = [];
  const vals = [];

  for (const k of allowed) {
    if (req.body[k] === undefined) continue;

    if (k === "password") {
      // Hash password if provided
      if (req.body[k]) {
        const passwordHash = await bcrypt.hash(req.body[k], 10);
        sets.push("password_hash=?");
        vals.push(passwordHash);
      }
    } else if (k === "is_hr") {
      sets.push("is_hr=?");
      vals.push(req.body[k] ? 1 : 0);
    } else if (k === "level" || k === "role") {
      // Terima key ("bod") maupun nama ("Direksi"); simpan keduanya sekaligus.
      const baris =
        db.prepare("SELECT key, name FROM roles WHERE key = ? OR name = ?").get(req.body[k], req.body[k]) ||
        db.prepare("SELECT key, name FROM roles WHERE key = 'staff'").get();
      sets.push("role=?", "level=?");
      vals.push(baris.key, baris.name);
    } else if (k === "division_id") {
      // Handle division_id - convert empty string to null
      const v = req.body[k] || null;
      // Validate division exists if not null
      if (v !== null) {
        const divExists = db.prepare("SELECT id FROM divisions WHERE id = ?").get(v);
        if (!divExists) {
          return res.status(400).json({ error: "Division not found" });
        }
      }
      sets.push(`${k}=?`);
      vals.push(v);
    } else {
      sets.push(`${k}=?`);
      vals.push(req.body[k]);
    }
  }

  // Super Admin (is_admin) melewati seluruh plotting izin. Hanya helpdesk
  // atau super admin yang boleh mengubahnya, dan minimal satu harus tersisa.
  if (req.body.is_admin !== undefined) {
    if (!(req.user.role === "helpdesk" || req.user.is_admin)) {
      return res.status(403).json({ error: "Hanya helpdesk yang boleh mengatur super admin" });
    }
    const mau = req.body.is_admin ? 1 : 0;
    const target = db.prepare("SELECT is_admin FROM members WHERE id = ?").get(req.params.id);
    if (mau === 0 && target && Number(target.is_admin) === 1) {
      const sisa = db
        .prepare("SELECT COUNT(*) c FROM members WHERE is_admin = 1 AND is_bot = 0 AND id <> ?")
        .get(req.params.id).c;
      if (sisa === 0) {
        return res.status(400).json({ error: "Minimal harus ada satu super admin." });
      }
    }
    sets.push("is_admin=?");
    vals.push(mau);
  }

  if (!sets.length) return res.json({ ok: true });
  vals.push(req.params.id);

  const member = db.prepare("SELECT name FROM members WHERE id = ?").get(req.params.id);

  try {
    db.prepare(`UPDATE members SET ${sets.join(", ")} WHERE id=?`).run(...vals);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return res.status(400).json({ error: "Foreign key constraint failed. Please check division_id or role values." });
    }
    throw err;
  }

  recordLog({
    actorId: req.user.id,
    action: "update",
    entityType: "member",
    entityId: req.params.id,
    entityName: member?.name,
    summary: `Mengupdate member: ${member?.name || req.params.id}`
  });

  res.json({ ok: true });
});

router.delete("/api/members/:id", requireAdminOrHrOrPermission("team", "edit"), (req, res) => {
  if (req.params.id === "bot") return res.status(400).json({ error: "cannot delete bot" });

  const member = db
    .prepare("SELECT name, role, is_admin FROM members WHERE id = ?")
    .get(req.params.id);

  // HR boleh menambah & menghapus anggota, tetapi bukan akun admin/helpdesk
  // dan bukan akunnya sendiri.
  const aktorAdmin = !!req.user.is_admin || req.user.role === "helpdesk";
  if (!aktorAdmin && member) {
    if (req.params.id === req.user.id) {
      return res.status(403).json({ error: "Tidak bisa menghapus akun sendiri" });
    }
    if (member.is_admin || member.role === "helpdesk") {
      return res.status(403).json({ error: "Hanya admin yang dapat menghapus admin/helpdesk" });
    }
  }
  db.prepare("DELETE FROM members WHERE id=?").run(req.params.id);

  if (member) {
    recordLog({
      actorId: req.user.id,
      action: "delete",
      entityType: "member",
      entityId: req.params.id,
      entityName: member.name,
      summary: `Menghapus member: ${member.name}`
    });
  }

  res.json({ ok: true });
});

router.get("/api/divisions", (req, res) => res.json(listDivisions()));

router.post("/api/divisions", requireAdminOrHrOrPermission("team", "edit"), (req, res) => {
  const { name, color } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });
  const id = uid();
  db.prepare("INSERT INTO divisions (id, name, color, created_at) VALUES (?, ?, ?, ?)")
    .run(id, name, color || "#94A3B8", Date.now());
  res.status(201).json({ id });
});

router.patch("/api/divisions/:id", requireAdminOrHrOrPermission("team", "edit"), (req, res) => {
  const allowed = ["name", "color"];
  const sets = [], vals = [];
  for (const k of allowed) if (req.body[k] !== undefined) { sets.push(`${k}=?`); vals.push(req.body[k]); }
  // Super Admin (is_admin) melewati seluruh plotting izin. Hanya helpdesk
  // atau super admin yang boleh mengubahnya, dan minimal satu harus tersisa.
  if (req.body.is_admin !== undefined) {
    if (!(req.user.role === "helpdesk" || req.user.is_admin)) {
      return res.status(403).json({ error: "Hanya helpdesk yang boleh mengatur super admin" });
    }
    const mau = req.body.is_admin ? 1 : 0;
    const target = db.prepare("SELECT is_admin FROM members WHERE id = ?").get(req.params.id);
    if (mau === 0 && target && Number(target.is_admin) === 1) {
      const sisa = db
        .prepare("SELECT COUNT(*) c FROM members WHERE is_admin = 1 AND is_bot = 0 AND id <> ?")
        .get(req.params.id).c;
      if (sisa === 0) {
        return res.status(400).json({ error: "Minimal harus ada satu super admin." });
      }
    }
    sets.push("is_admin=?");
    vals.push(mau);
  }

  if (!sets.length) return res.json({ ok: true });
  vals.push(req.params.id);
  db.prepare(`UPDATE divisions SET ${sets.join(", ")} WHERE id=?`).run(...vals);
  res.json({ ok: true });
});

router.delete("/api/divisions/:id", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM divisions WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

export default router;
