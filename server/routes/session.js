import { Router } from "express";
import bcrypt from "bcryptjs";
import { SESSION_COOKIE, SESSION_TTL, isWhatsAppFeatureEnabled, isLoginRateLimitDisabled } from "../config.js";
import { db } from "../db/connection.js";
import { createSession, getSession, deleteSession, cabutSesiLain } from "../db/sessions.js";
import { requireAuth, requireAdminOrHelpdesk } from "../middleware/auth.js";
import { recordLog } from "../db/activity.js";

const router = Router();

// ---------- Sessions ----------
const withFeatures = (u) => (u ? { ...u, features: { whatsapp: isWhatsAppFeatureEnabled() } } : u);

router.get("/api/session", (req, res) => {
  if (!req.user) return res.status(401).json({ error: "no session" });
  res.json(withFeatures(req.user));
});

// ---------- Rate limit login (anti brute force) ----------
// In-memory, tanpa dependensi. Cukup untuk single instance.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_PER_IP = 15;
const LOGIN_MAX_PER_EMAIL = 6;
const loginHits = new Map();

function hitLimit(key, max) {
  const now = Date.now();
  const rec = loginHits.get(key);
  if (!rec || rec.resetAt < now) {
    loginHits.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return { blocked: false, retryAfter: 0 };
  }
  rec.count += 1;
  if (rec.count > max) {
    return { blocked: true, retryAfter: Math.ceil((rec.resetAt - now) / 1000) };
  }
  return { blocked: false, retryAfter: 0 };
}

const loginCleanup = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of loginHits) if (v.resetAt < now) loginHits.delete(k);
}, 10 * 60 * 1000);
loginCleanup.unref?.();

// Login with email/password
router.post("/api/session/login", async (req, res) => {
  const { email, password } = req.body || {};
  // Tipe wajib string: bcrypt.compare melempar untuk angka/objek.
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return res.status(400).json({ error: "email and password required" });
  }
  if (email.length > 254 || password.length > 200) {
    return res.status(400).json({ error: "invalid credentials" });
  }

  const ipKey = "ip:" + (req.ip || "unknown");
  const mailKey = "email:" + String(email).toLowerCase();
  if (!isLoginRateLimitDisabled()) {
    const ipRes = hitLimit(ipKey, LOGIN_MAX_PER_IP);
    const mailRes = hitLimit(mailKey, LOGIN_MAX_PER_EMAIL);
    if (ipRes.blocked || mailRes.blocked) {
      const retry = Math.max(ipRes.retryAfter, mailRes.retryAfter);
      res.set("Retry-After", String(retry));
      return res.status(429).json({
        error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.max(1, Math.ceil(retry / 60))} menit.`,
      });
    }
  }

  const member = db.prepare("SELECT * FROM members WHERE email = ? AND is_bot = 0").get(email);
  if (!member || !member.password_hash) {
    return res.status(401).json({ error: "invalid credentials" });
  }
  if (Number(member.is_active ?? 1) === 0) {
    return res.status(403).json({ error: "Akun Anda berstatus nonaktif. Hubungi HR atau Admin." });
  }

  const valid = await bcrypt.compare(password, member.password_hash);
  if (!valid) {
    return res.status(401).json({ error: "invalid credentials" });
  }

  loginHits.delete(mailKey);
  const sid = createSession(member.id);
  recordLog({
    actorId: member.id,
    action: "login",
    entityType: "session",
    entityId: sid,
    entityName: member.name,
    summary: `Masuk ke aplikasi sebagai ${member.name}`,
  });
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL,
    path: "/",
  });
  res.json(withFeatures(getSession(sid)));
});

// CATATAN KEAMANAN: endpoint lama `POST /api/session` (login lewat memberId
// tanpa password) sudah DIHAPUS. Siapa pun yang mengenal id member bisa
// membuat sesi sebagai user itu - termasuk admin. Impersonasi sekarang hanya
// lewat `POST /api/session/impersonate` yang mensyaratkan sesi admin.


router.delete("/api/session", (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE];

  // If user is impersonated, return to original admin/helpdesk session
  if (sid && req.user?.impersonated_by) {
    deleteSession(sid);
    const originalSid = createSession(req.user.impersonated_by);
    res.cookie(SESSION_COOKIE, originalSid, {
      httpOnly: true,
      sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_TTL,
      path: "/",
    });
    return res.json(withFeatures(getSession(originalSid)));
  }

  // Normal logout
  if (sid && req.user) {
    recordLog({
      actorId: req.user.id,
      action: "logout",
      entityType: "session",
      entityId: sid,
      entityName: req.user.name,
      summary: `Keluar dari aplikasi (${req.user.name})`,
    });
  }
  if (sid) deleteSession(sid);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

// Impersonate: Admin/Helpdesk can switch to another user's session
router.post("/api/session/impersonate", requireAdminOrHelpdesk, (req, res) => {
  const { memberId } = req.body || {};
  if (!memberId) {
    return res.status(400).json({ error: "memberId required" });
  }

  const target = db.prepare("SELECT id FROM members WHERE id = ? AND is_bot = 0").get(memberId);
  if (!target) {
    return res.status(404).json({ error: "member not found" });
  }

  // If already impersonating, use the original admin/helpdesk ID (not the current impersonated user)
  // This prevents nested impersonation from creating wrong chain
  const originalUserId = req.user.impersonated_by || req.user.id;

  // Create new session for target user, tracking who initiated the impersonation
  const sid = createSession(memberId, originalUserId);
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL,
    path: "/",
  });
  res.json(withFeatures(getSession(sid)));
});

// Change Password: User can change their own password
router.post("/api/session/change-password", requireAuth, async (req, res) => {
  const { old_password, new_password } = req.body || {};

  if (typeof old_password !== "string" || typeof new_password !== "string" || !old_password || !new_password) {
    return res.status(400).json({ error: "old_password and new_password required" });
  }

  if (req.user.impersonated_by) {
    return res.status(403).json({ error: "Tidak bisa mengganti password saat menyamar sebagai pengguna lain" });
  }

  if (new_password.length > 200) {
    return res.status(400).json({ error: "new password too long" });
  }

  if (new_password.length < 6) {
    return res.status(400).json({ error: "new password must be at least 6 characters" });
  }

  // Get current user's password hash
  const member = db.prepare("SELECT password_hash FROM members WHERE id = ?").get(req.user.id);
  if (!member || !member.password_hash) {
    return res.status(400).json({ error: "no password set for this account" });
  }

  // Verify old password
  const valid = await bcrypt.compare(old_password, member.password_hash);
  if (!valid) {
    return res.status(401).json({ error: "old password is incorrect" });
  }

  // Hash new password
  const newHash = await bcrypt.hash(new_password, 10);

  // Update password
  db.prepare("UPDATE members SET password_hash = ? WHERE id = ?").run(newHash, req.user.id);

  // Password baru = sesi di perangkat lain dicabut; sesi ini tetap aktif.
  cabutSesiLain(req.user.id, req.cookies?.[SESSION_COOKIE] || null);

  res.json({ ok: true });
});

// Update notification deadline settings
router.patch("/api/session/notification-settings", requireAuth, (req, res) => {
  const { deadline_days } = req.body || {};

  if (deadline_days === undefined) {
    return res.status(400).json({ error: "deadline_days required" });
  }

  // Validate: should be array of numbers (1,3,7, etc)
  const days = Array.isArray(deadline_days) ? deadline_days : [];
  const validDays = days.filter(d => typeof d === 'number' && d > 0);

  // Store as comma-separated string
  const daysStr = validDays.join(',');

  db.prepare("UPDATE members SET notif_deadline_days = ? WHERE id = ?").run(daysStr, req.user.id);

  res.json({ ok: true, deadline_days: validDays });
});

// Update own profile (self-service: name, short, email)
router.patch("/api/session/profile", requireAuth, (req, res) => {
  const { name, short, email } = req.body || {};

  // Nama & nama singkat wajib; email opsional — form profil hanya mengirim
  // keduanya (email dikelola admin), jadi jangan menolak permintaan yang sah.
  if (!String(name || "").trim() || !String(short || "").trim()) {
    return res.status(400).json({ error: "name dan short wajib diisi" });
  }

  const emailBaru = email === undefined ? req.user.email : String(email).trim();
  if (!emailBaru) {
    return res.status(400).json({ error: "email wajib diisi" });
  }

  // Email harus unik (kecuali milik sendiri)
  const dupe = db.prepare("SELECT id FROM members WHERE email = ? AND id != ?").get(emailBaru, req.user.id);
  if (dupe) {
    return res.status(400).json({ error: "email sudah dipakai user lain" });
  }

  const namaBersih = String(name).trim();
  const shortBersih = String(short).trim();
  // Inisial avatar jangan berubah hanya karena menyimpan ulang profil: pakai
  // nilai lama kalau `short` tidak diubah, baru hitung ulang kalau berubah.
  const shortSama = String(req.user.short || "").trim().toLowerCase() === shortBersih.toLowerCase();
  const init = shortSama && req.user.init ? req.user.init : shortBersih.slice(0, 2).toUpperCase();
  db.prepare("UPDATE members SET name = ?, short = ?, init = ?, email = ? WHERE id = ?")
    .run(namaBersih, shortBersih, init, emailBaru, req.user.id);

  recordLog({
    actorId: req.user.id,
    action: "update",
    entityType: "member",
    entityId: req.user.id,
    entityName: namaBersih,
    summary: `Memperbarui profil sendiri: ${namaBersih}`,
    changes: { name: req.user.name, short: req.user.short, email: req.user.email },
  });

  res.json({ ok: true });
});

export default router;
