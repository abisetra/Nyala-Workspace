/**
 * Endpoint administrasi WhatsApp (/api/whatsapp/*):
 * - Konfigurasi provider (GOWA / WAHA), URL, kredensial, jeda anti-spam, cooldown DM, & toggle kategori
 * - Manajemen template pesan (edit & reset ke bawaan)
 * - Pengisian nomor WhatsApp & toggle opt-in per karyawan aktif
 * - Uji kirim pesan langsung, trigger pengingat tenggat manual, dan log/retry outbox
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { whatsappService, WhatsAppService } from "../services/whatsapp-service.js";
import { whatsappWebhookService } from "../services/whatsapp-webhook-service.js";
import { MemberService } from "../services/member-service.js";
import { isWhatsAppFeatureEnabled } from "../config.js";

const router = Router();

// Nonaktifkan seluruh endpoint WhatsApp di production bila ENABLE_WHATSAPP_FEATURE != 1
router.use("/api/whatsapp", (_req, res, next) => {
  if (!isWhatsAppFeatureEnabled()) {
    return res.status(404).json({ error: "Fitur WhatsApp tidak aktif di environment ini" });
  }
  return next();
});

function requireWaAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Autentikasi diperlukan" });
  const role = String(req.user.role || "").toLowerCase();
  if (req.user.is_admin || role === "helpdesk" || Number(req.user.is_hr) === 1) {
    return next();
  }
  return res.status(403).json({ error: "Hanya Admin, Helpdesk, atau HR yang dapat mengelola pengaturan WhatsApp" });
}

// GET /api/whatsapp/config — Konfigurasi, template, statistik ringkas
router.get("/api/whatsapp/config", requireAuth, requireWaAdmin, (req, res) => {
  const raw = whatsappService.getConfig();
  const config = {
    ...raw,
    has_api_key: Boolean(raw.api_key),
    has_password: Boolean(raw.password),
    has_webhook_secret: Boolean(raw.webhook_secret),
    api_key: raw.api_key ? "__UNCHANGED__" : "",
    password: raw.password ? "__UNCHANGED__" : "",
    webhook_secret: raw.webhook_secret ? "__UNCHANGED__" : "",
  };
  const templates = whatsappService.getTemplates();
  const stats = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent_count,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count
       FROM wa_outbox`
    )
    .get();
  const inboxStats = db.prepare("SELECT COUNT(*) AS total_inbox FROM wa_inbox").get();
  const phoneStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total_members,
         SUM(CASE WHEN whatsapp_phone IS NOT NULL AND whatsapp_phone != '' THEN 1 ELSE 0 END) AS with_phone
       FROM members
       WHERE ${MemberService.activeInternalClause("")}`
    )
    .get();

  res.json({
    config,
    templates,
    stats: {
      sent: Number(stats?.sent_count || 0),
      pending: Number(stats?.pending_count || 0),
      failed: Number(stats?.failed_count || 0),
      inbox: Number(inboxStats?.total_inbox || 0),
      total_members: Number(phoneStats?.total_members || 0),
      with_phone: Number(phoneStats?.with_phone || 0),
    },
  });
});

// PUT /api/whatsapp/config — Simpan konfigurasi GOWA / WAHA
router.put("/api/whatsapp/config", requireAuth, requireWaAdmin, (req, res) => {
  const saved = whatsappService.saveConfig(req.body || {});
  recordLog({
    actorId: req.user.id,
    action: "update",
    entityType: "whatsapp_config",
    entityId: "default",
    entityName: `WhatsApp (${saved.provider.toUpperCase()})`,
    summary: `Memperbarui konfigurasi WhatsApp (${saved.provider.toUpperCase()}, ${saved.enabled ? "Aktif" : "Nonaktif"})`,
  });
  res.json({
    ok: true,
    config: {
      ...saved,
      has_api_key: Boolean(saved.api_key),
      has_password: Boolean(saved.password),
      has_webhook_secret: Boolean(saved.webhook_secret),
      api_key: saved.api_key ? "__UNCHANGED__" : "",
      password: saved.password ? "__UNCHANGED__" : "",
      webhook_secret: saved.webhook_secret ? "__UNCHANGED__" : "",
    },
  });
});

// PUT /api/whatsapp/templates/:key — Ubah template pesan
router.put("/api/whatsapp/templates/:key", requireAuth, requireWaAdmin, (req, res) => {
  try {
    const updated = whatsappService.saveTemplate(req.params.key, req.body || {});
    recordLog({
      actorId: req.user.id,
      action: "update",
      entityType: "whatsapp_template",
      entityId: req.params.key,
      entityName: updated.label,
      summary: `Memperbarui template WhatsApp "${updated.label}"`,
    });
    res.json({ ok: true, template: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/whatsapp/templates/:key/reset — Kembalikan template ke bawaan
router.post("/api/whatsapp/templates/:key/reset", requireAuth, requireWaAdmin, (req, res) => {
  try {
    const updated = whatsappService.resetTemplate(req.params.key);
    res.json({ ok: true, template: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/whatsapp/test — Kirim pesan uji langsung ke nomor WA
router.post("/api/whatsapp/test", requireAuth, requireWaAdmin, async (req, res) => {
  try {
    const { phone, template_key = "dm", custom_message = "" } = req.body || {};
    const result = await whatsappService.sendTest({
      phone,
      templateKey: template_key,
      customMessage: custom_message,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal mengirim pesan uji WhatsApp" });
  }
});

// POST /api/whatsapp/trigger-deadlines — Picu pengingat tenggat manual (untuk uji coba di dev)
router.post("/api/whatsapp/trigger-deadlines", requireAuth, requireWaAdmin, (req, res) => {
  const result = whatsappService.runDailyDeadlineReminder({ force: Boolean(req.body?.force) });
  res.json({ ok: true, ...result });
});

// GET /api/whatsapp/outbox — Riwayat & antrean pengiriman WA
router.get("/api/whatsapp/outbox", requireAuth, requireWaAdmin, (req, res) => {
  const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 60));
  const status = String(req.query.status || "").trim();
  const rows = status && ["pending", "sent", "failed"].includes(status)
    ? db.prepare("SELECT * FROM wa_outbox WHERE status = ? ORDER BY created_at DESC LIMIT ?").all(status, limit)
    : db.prepare("SELECT * FROM wa_outbox ORDER BY created_at DESC LIMIT ?").all(limit);
  res.json({ rows });
});

// POST /api/whatsapp/outbox/:id/retry — Kirim ulang pesan yang gagal
router.post("/api/whatsapp/outbox/:id/retry", requireAuth, requireWaAdmin, (req, res) => {
  const row = db.prepare("SELECT * FROM wa_outbox WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Data outbox tidak ditemukan" });
  db.prepare("UPDATE wa_outbox SET status = 'pending', attempts = 0, error_message = NULL WHERE id = ?").run(row.id);
  setImmediate(() => whatsappService.drainQueue().catch(() => {}));
  res.json({ ok: true });
});

// GET /api/whatsapp/members — Daftar anggota aktif & nomor WA mereka
router.get("/api/whatsapp/members", requireAuth, requireWaAdmin, (req, res) => {
  const rows = db
    .prepare(
      `SELECT m.id, m.name, m.short, m.color, m.jabatan, m.level,
              m.whatsapp_phone, COALESCE(m.wa_notif_enabled, 1) AS wa_notif_enabled,
              COALESCE(m.notif_deadline_days, 1) AS notif_deadline_days,
              d.name AS division_name
       FROM members m
       LEFT JOIN divisions d ON m.division_id = d.id
       WHERE ${MemberService.activeInternalClause("m")}
       ORDER BY m.name ASC`
    )
    .all();
  res.json({ members: rows });
});

// PATCH /api/whatsapp/members/:id/phone — Simpan nomor WA & toggle opt-in per karyawan
router.patch("/api/whatsapp/members/:id/phone", requireAuth, requireWaAdmin, (req, res) => {
  const m = db.prepare("SELECT id, name FROM members WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ error: "Karyawan tidak ditemukan" });

  const body = req.body || {};
  const norm = body.whatsapp_phone !== undefined ? WhatsAppService.normalizePhone(body.whatsapp_phone) : undefined;
  const enabled = body.wa_notif_enabled !== undefined ? (body.wa_notif_enabled ? 1 : 0) : undefined;

  if (norm !== undefined && enabled !== undefined) {
    db.prepare("UPDATE members SET whatsapp_phone = ?, wa_notif_enabled = ? WHERE id = ?").run(norm || null, enabled, m.id);
  } else if (norm !== undefined) {
    db.prepare("UPDATE members SET whatsapp_phone = ? WHERE id = ?").run(norm || null, m.id);
  } else if (enabled !== undefined) {
    db.prepare("UPDATE members SET wa_notif_enabled = ? WHERE id = ?").run(enabled, m.id);
  }

  const updated = db
    .prepare("SELECT id, name, whatsapp_phone, COALESCE(wa_notif_enabled, 1) AS wa_notif_enabled FROM members WHERE id = ?")
    .get(m.id);
  res.json({ ok: true, member: updated });
});

// ============================================================================
// INBOUND WEBHOOK (GOWA / WAHA) & PESAN MASUK (INBOX)
// ============================================================================

// POST /api/whatsapp/webhook — Endpoint penerima event GOWA / WAHA (publik, verifikasi HMAC secret)
router.post("/api/whatsapp/webhook", (req, res) => {
  try {
    const cfg = whatsappService.getConfig();
    if (!cfg.webhook_enabled) {
      return res.status(200).json({ ok: true, ignored: true, reason: "webhook_disabled" });
    }
    const valid = whatsappWebhookService.verifySignature(req.rawBody, req.headers, cfg.webhook_secret);
    if (!valid) {
      return res.status(401).json({ error: "Signature webhook tidak valid" });
    }
    const result = whatsappWebhookService.processWebhook(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Gagal memproses webhook WhatsApp" });
  }
});

// GET /api/whatsapp/inbox — Daftar pesan masuk & aksi otomatis
router.get("/api/whatsapp/inbox", requireAuth, requireWaAdmin, (req, res) => {
  const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 60));
  const action = String(req.query.action || "").trim();
  const search = String(req.query.search || "").trim();
  const rows = whatsappWebhookService.getInbox({ limit, action, search });
  res.json({ rows });
});

// POST /api/whatsapp/inbox/:id/reply — Balas manual pesan masuk dari UI WhatsApp
router.post("/api/whatsapp/inbox/:id/reply", requireAuth, requireWaAdmin, async (req, res) => {
  try {
    const result = await whatsappWebhookService.replyInboxMessage(
      req.params.id,
      req.body?.message,
      req.user
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal mengirim balasan WhatsApp" });
  }
});

// POST /api/whatsapp/webhook/simulate — Uji simulasi pesan masuk dari UI (tanpa perlu HP/webhook asli)
router.post("/api/whatsapp/webhook/simulate", requireAuth, requireWaAdmin, (req, res) => {
  try {
    const { phone, message, quoted_message_id } = req.body || {};
    const norm = WhatsAppService.normalizePhone(phone);
    if (!norm || !String(message || "").trim()) {
      return res.status(400).json({ error: "Nomor pengirim dan isi pesan wajib diisi" });
    }
    const payload = {
      event: "message",
      payload: {
        id: `sim_${Date.now()}`,
        from: `${norm}@s.whatsapp.net`,
        from_name: "Simulasi Dev",
        is_from_me: false,
        body: String(message).trim(),
        replied_to_id: quoted_message_id || undefined,
      },
    };
    const result = whatsappWebhookService.processWebhook(payload, { isSimulation: true });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal menjalankan simulasi webhook" });
  }
});

export default router;
