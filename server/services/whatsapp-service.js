/**
 * WhatsAppService (OOP) — Layanan notifikasi WhatsApp terpusat dengan Adapter Pattern
 * yang mendukung dua provider:
 * - GOWA (go-whatsapp-web-multidevice): POST /send/message
 * - WAHA (WhatsApp HTTP API):           POST /api/sendText
 *
 * Fitur:
 * - Pengaturan provider, kredensial, toggle per kategori, jeda anti-spam, & cooldown DM
 * - Template pesan dinamis ({{variabel}}) yang bisa diubah dan di-reset dari UI
 * - Antrean pengiriman non-blocking (wa_outbox) + scheduler pengingat tenggat harian (WIB)
 */
import { db as defaultDb } from "../db/connection.js";
import { DateTimeWib } from "../lib/waktu-wib.js";
import { MemberService } from "./member-service.js";
import { DEFAULT_WA_TEMPLATES } from "../db/migrations/022-whatsapp-notifications.js";
import { isWhatsAppFeatureEnabled } from "../config.js";
import { uid } from "../utils.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class WhatsAppService {
  constructor(database = defaultDb) {
    this.db = database;
    this.members = new MemberService(database);
    this._draining = false;
    this._timer = null;
    this._lastDeadlineDate = null;
  }

  /** Normalisasi nomor Indonesia (08xxx / +628xxx / 628xxx -> 628xxx). */
  static normalizePhone(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("0")) return "62" + digits.slice(1);
    if (digits.startsWith("8")) return "62" + digits;
    return digits;
  }

  /** Ambil konfigurasi WhatsApp saat ini. */
  getConfig() {
    const row = this.db.prepare("SELECT * FROM wa_config WHERE id = 'default'").get();
    if (!row) {
      return {
        id: "default",
        enabled: 0,
        provider: "gowa",
        base_url: "",
        api_key: "",
        username: "",
        password: "",
        session_name: "default",
        app_url: "https://workspace.nyalanesia.id",
        dm_cooldown_minutes: 5,
        delay_min_ms: 2000,
        delay_max_ms: 4500,
        deadline_hour_wib: 8,
        enabled_dm: 1,
        enabled_agenda: 1,
        enabled_announcement: 1,
        enabled_announcement_question: 1,
        enabled_deadline: 1,
        webhook_enabled: 1,
        webhook_secret: "nyala-webhook-secret-dev",
        webhook_reply_dm: 0,
        webhook_reply_announcement_question: 1,
        webhook_reply_rsvp: 1,
        webhook_bot_commands: 1,
      };
    }
    return row;
  }

  /** Simpan konfigurasi WhatsApp (hanya memperbarui password/api_key/webhook_secret bila dikirim tidak kosong atau eksplisit reset). */
  saveConfig(input = {}) {
    const cur = this.getConfig();
    const provider = input.provider === "waha" ? "waha" : "gowa";
    const baseUrl = String(input.base_url ?? cur.base_url ?? "").trim().replace(/\/+$/, "");
    const appUrl = String(input.app_url ?? cur.app_url ?? "https://workspace.nyalanesia.id").trim().replace(/\/+$/, "");
    const sessionName = String(input.session_name ?? cur.session_name ?? "default").trim() || "default";
    const username = String(input.username ?? cur.username ?? "").trim();
    const password =
      input.password === undefined || input.password === "__UNCHANGED__"
        ? cur.password || ""
        : String(input.password || "");
    const apiKey =
      input.api_key === undefined || input.api_key === "__UNCHANGED__"
        ? cur.api_key || ""
        : String(input.api_key || "").trim();
    const webhookSecret =
      input.webhook_secret === undefined || input.webhook_secret === "__UNCHANGED__"
        ? cur.webhook_secret || ""
        : String(input.webhook_secret || "").trim();

    const dmCooldown = Math.max(0, Math.min(120, parseInt(input.dm_cooldown_minutes ?? cur.dm_cooldown_minutes, 10) || 0));
    const delayMin = Math.max(500, Math.min(30000, parseInt(input.delay_min_ms ?? cur.delay_min_ms, 10) || 2000));
    const delayMax = Math.max(delayMin, Math.min(60000, parseInt(input.delay_max_ms ?? cur.delay_max_ms, 10) || 4500));
    const deadlineHour = Math.max(0, Math.min(23, parseInt(input.deadline_hour_wib ?? cur.deadline_hour_wib, 10) ?? 8));

    const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : cur.enabled;
    const enabledDm = input.enabled_dm !== undefined ? (input.enabled_dm ? 1 : 0) : cur.enabled_dm;
    const enabledAgenda = input.enabled_agenda !== undefined ? (input.enabled_agenda ? 1 : 0) : cur.enabled_agenda;
    const enabledAnnouncement = input.enabled_announcement !== undefined ? (input.enabled_announcement ? 1 : 0) : cur.enabled_announcement;
    const enabledAnnouncementQuestion =
      input.enabled_announcement_question !== undefined
        ? input.enabled_announcement_question
          ? 1
          : 0
        : (cur.enabled_announcement_question ?? 1);
    const enabledDeadline = input.enabled_deadline !== undefined ? (input.enabled_deadline ? 1 : 0) : cur.enabled_deadline;
    const webhookEnabled = input.webhook_enabled !== undefined ? (input.webhook_enabled ? 1 : 0) : (cur.webhook_enabled ?? 1);
    const webhookReplyAnnouncementQuestion =
      input.webhook_reply_announcement_question !== undefined
        ? input.webhook_reply_announcement_question
          ? 1
          : 0
        : (cur.webhook_reply_announcement_question ?? 1);
    const webhookReplyRsvp = input.webhook_reply_rsvp !== undefined ? (input.webhook_reply_rsvp ? 1 : 0) : (cur.webhook_reply_rsvp ?? 1);
    const webhookBotCommands = input.webhook_bot_commands !== undefined ? (input.webhook_bot_commands ? 1 : 0) : (cur.webhook_bot_commands ?? 1);

    this.db
      .prepare(
        `UPDATE wa_config
         SET enabled = ?, provider = ?, base_url = ?, api_key = ?, username = ?, password = ?,
             session_name = ?, app_url = ?, dm_cooldown_minutes = ?, delay_min_ms = ?, delay_max_ms = ?,
             deadline_hour_wib = ?, enabled_dm = ?, enabled_agenda = ?, enabled_announcement = ?,
             enabled_announcement_question = ?, enabled_deadline = ?,
             webhook_enabled = ?, webhook_secret = ?, webhook_reply_dm = 0,
             webhook_reply_announcement_question = ?, webhook_reply_rsvp = ?, webhook_bot_commands = ?,
             updated_at = ?
         WHERE id = 'default'`
      )
      .run(
        enabled, provider, baseUrl, apiKey, username, password,
        sessionName, appUrl, dmCooldown, delayMin, delayMax,
        deadlineHour, enabledDm, enabledAgenda, enabledAnnouncement,
        enabledAnnouncementQuestion, enabledDeadline,
        webhookEnabled, webhookSecret, webhookReplyAnnouncementQuestion, webhookReplyRsvp, webhookBotCommands,
        Date.now()
      );

    return this.getConfig();
  }

  /** Ambil seluruh template pesan. */
  getTemplates() {
    const rows = this.db.prepare("SELECT * FROM wa_templates ORDER BY key ASC").all();
    return rows.map((r) => ({
      ...r,
      placeholders: (() => {
        try {
          return JSON.parse(r.placeholders || "[]");
        } catch {
          return [];
        }
      })(),
    }));
  }

  /** Simpan perubahan pada satu template. */
  saveTemplate(key, { body, is_active }) {
    const existing = this.db.prepare("SELECT * FROM wa_templates WHERE key = ?").get(key);
    if (!existing) throw new Error("Template tidak ditemukan");
    const nextBody = body !== undefined ? String(body) : existing.body;
    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active;
    this.db
      .prepare("UPDATE wa_templates SET body = ?, is_active = ?, updated_at = ? WHERE key = ?")
      .run(nextBody, nextActive, Date.now(), key);
    return this.getTemplates().find((t) => t.key === key);
  }

  /** Kembalikan template ke teks bawaan. */
  resetTemplate(key) {
    const def = DEFAULT_WA_TEMPLATES.find((t) => t.key === key);
    if (!def) throw new Error("Template bawaan tidak ditemukan");
    this.db
      .prepare("UPDATE wa_templates SET body = ?, is_active = 1, updated_at = ? WHERE key = ?")
      .run(def.body, Date.now(), key);
    return this.getTemplates().find((t) => t.key === key);
  }

  /** Render template dengan mengganti {{variabel}} sesuai objek vars. */
  renderTemplate(key, vars = {}) {
    const tpl = this.db.prepare("SELECT * FROM wa_templates WHERE key = ?").get(key);
    if (!tpl || !tpl.is_active) return null;
    return String(tpl.body || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => {
      const v = vars[k];
      return v === undefined || v === null ? "" : String(v);
    });
  }

  /** Adapter pengirim langsung ke GOWA atau WAHA. */
  async sendRaw({ phone, message, config = null }) {
    const cfg = config || this.getConfig();
    const baseUrl = String(cfg.base_url || "").trim().replace(/\/+$/, "");
    if (!baseUrl) throw new Error("Base URL GOWA/WAHA belum diatur");
    const norm = WhatsAppService.normalizePhone(phone);
    if (!norm || norm.length < 9) throw new Error("Nomor WhatsApp tidak valid");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      let url;
      let headers = { "Content-Type": "application/json" };
      let payload;

      if (cfg.provider === "waha") {
        url = `${baseUrl}/api/sendText`;
        if (cfg.api_key) headers["X-Api-Key"] = cfg.api_key;
        payload = {
          session: cfg.session_name || "default",
          chatId: `${norm}@c.us`,
          text: message,
        };
      } else {
        // Default: GOWA (go-whatsapp-web-multidevice)
        url = `${baseUrl}/send/message`;
        if (cfg.username || cfg.password) {
          const basic = Buffer.from(`${cfg.username || ""}:${cfg.password || ""}`).toString("base64");
          headers["Authorization"] = `Basic ${basic}`;
        }
        if (cfg.api_key) headers["X-Api-Key"] = cfg.api_key;
        payload = {
          phone: `${norm}@s.whatsapp.net`,
          message,
        };
      }

      const resp = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const txt = await resp.text().catch(() => "");
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}: ${txt.slice(0, 220) || resp.statusText}`);
      }
      let externalMessageId = null;
      try {
        const parsed = JSON.parse(txt);
        externalMessageId =
          parsed?.results?.message_id ||
          parsed?.results?.id ||
          parsed?.data?.message_id ||
          parsed?.id?._serialized ||
          (typeof parsed?.id === "string" ? parsed.id : null) ||
          null;
      } catch {
        /* non-JSON response */
      }
      return { ok: true, status: resp.status, response: txt.slice(0, 220), externalMessageId };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Kirim Polling native WhatsApp lewat GOWA (`POST /send/poll`). */
  async sendPollRaw({ phone, question, options, maxAnswer = 1, config = null }) {
    const cfg = config || this.getConfig();
    if (cfg.provider === "waha") {
      throw new Error("Polling native hanya didukung pada provider GOWA");
    }
    const baseUrl = String(cfg.base_url || "").trim().replace(/\/+$/, "");
    if (!baseUrl) throw new Error("Base URL GOWA belum diatur");
    const norm = WhatsAppService.normalizePhone(phone);
    if (!norm || norm.length < 9) throw new Error("Nomor WhatsApp tidak valid");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = { "Content-Type": "application/json" };
      if (cfg.username || cfg.password) {
        const basic = Buffer.from(`${cfg.username || ""}:${cfg.password || ""}`).toString("base64");
        headers["Authorization"] = `Basic ${basic}`;
      }
      if (cfg.api_key) headers["X-Api-Key"] = cfg.api_key;

      const resp = await fetch(`${baseUrl}/send/poll`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          phone: `${norm}@s.whatsapp.net`,
          question: String(question || "Konfirmasi Kehadiran").slice(0, 240),
          options: Array.isArray(options) && options.length >= 2 ? options : ["✅ Hadir", "❌ Tidak Hadir"],
          max_answer: Math.max(1, Number(maxAnswer) || 1),
        }),
        signal: controller.signal,
      });

      const txt = await resp.text().catch(() => "");
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}: ${txt.slice(0, 220) || resp.statusText}`);
      }
      let externalMessageId = null;
      try {
        const parsed = JSON.parse(txt);
        externalMessageId =
          parsed?.results?.message_id ||
          parsed?.results?.id ||
          parsed?.data?.message_id ||
          parsed?.id?._serialized ||
          (typeof parsed?.id === "string" ? parsed.id : null) ||
          null;
      } catch {
        /* non-JSON response */
      }
      return { ok: true, status: resp.status, response: txt.slice(0, 220), externalMessageId };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Masukkan pesan ke antrean wa_outbox (non-blocking) & picu worker. */
  enqueue({ memberId = null, memberName = null, phone, category, message, dedupeKey = null, contextType = null, contextId = null }) {
    if (!isWhatsAppFeatureEnabled()) return null;
    const norm = WhatsAppService.normalizePhone(phone);
    if (!norm || !message) return null;

    if (dedupeKey) {
      const exists = this.db
        .prepare("SELECT id FROM wa_outbox WHERE dedupe_key = ? AND status IN ('pending', 'sent') LIMIT 1")
        .get(dedupeKey);
      if (exists) return null;
    }

    const id = `wa_${uid()}_${Date.now().toString(36)}`;
    this.db
      .prepare(
        `INSERT INTO wa_outbox (id, member_id, member_name, phone, category, dedupe_key, message, status, context_type, context_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      )
      .run(id, memberId, memberName, norm, category, dedupeKey, message, contextType, contextId, Date.now());

    setImmediate(() => this.drainQueue().catch(() => {}));
    return id;
  }

  /** Proses antrean pending satu per satu dengan jeda acak anti-spam. */
  async drainQueue() {
    if (this._draining) return;
    const cfg = this.getConfig();
    if (!cfg.enabled || !cfg.base_url) return;

    this._draining = true;
    try {
      while (true) {
        const currentCfg = this.getConfig();
        if (!currentCfg.enabled || !currentCfg.base_url) break;

        const job = this.db
          .prepare("SELECT * FROM wa_outbox WHERE status = 'pending' ORDER BY created_at ASC LIMIT 1")
          .get();
        if (!job) break;

        try {
          let sent;
          if (job.category === "agenda_poll" || job.category === "announcement_poll") {
            let pollPayload = {};
            try {
              pollPayload = JSON.parse(job.message || "{}");
            } catch {
              pollPayload = {};
            }
            sent = await this.sendPollRaw({
              phone: job.phone,
              question: pollPayload.question || "Konfirmasi",
              options: pollPayload.options || ["✅ Hadir", "❌ Tidak Hadir"],
              maxAnswer: pollPayload.max_answer || 1,
              config: currentCfg,
            });
          } else {
            sent = await this.sendRaw({ phone: job.phone, message: job.message, config: currentCfg });
          }
          this.db
            .prepare(
              `UPDATE wa_outbox
               SET status = 'sent', attempts = attempts + 1, sent_at = ?, error_message = NULL,
                   external_message_id = COALESCE(?, external_message_id), delivery_status = 'sent'
               WHERE id = ?`
            )
            .run(Date.now(), sent.externalMessageId || null, job.id);
        } catch (err) {
          const attempts = Number(job.attempts || 0) + 1;
          const nextStatus = attempts >= 2 ? "failed" : "pending";
          this.db
            .prepare("UPDATE wa_outbox SET status = ?, attempts = ?, error_message = ? WHERE id = ?")
            .run(nextStatus, attempts, String(err.message || err).slice(0, 300), job.id);
        }

        // Jeda acak antar pesan untuk melindungi nomor WA dari pembatasan
        const minMs = Math.max(500, Number(currentCfg.delay_min_ms) || 2000);
        const maxMs = Math.max(minMs, Number(currentCfg.delay_max_ms) || 4500);
        const waitMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
        await sleep(waitMs);
      }
    } finally {
      this._draining = false;
    }
  }

  /** Kirim pesan uji langsung (dipanggil dari halaman admin WhatsApp). */
  async sendTest({ phone, templateKey = "dm", customMessage = "" }) {
    const cfg = this.getConfig();
    const norm = WhatsAppService.normalizePhone(phone);
    if (!norm) throw new Error("Nomor WhatsApp tujuan wajib diisi");

    let msg = String(customMessage || "").trim();
    if (!msg) {
      const sampleVars = {
        nama: "Budi Santoso",
        pengirim: "Admin Nyala Workspace",
        pesan: "Halo, ini adalah pesan uji koneksi WhatsApp dari Nyala Workspace.",
        judul: "Rapat Evaluasi OKR Bulanan",
        kategori: "Meeting",
        sifat: "Wajib hadir",
        tanggal: DateTimeWib.todayIso(),
        jam: "09.00–10.00 WIB",
        lokasi: "Ruang Rapat Lt. 1",
        penyelenggara: "Tim Manajemen",
        penanya: "Rina Wulandari",
        pertanyaan: "Apakah kegiatan ini juga wajib diikuti oleh tim cabang?",
        isi: "Ini adalah contoh pengumuman resmi dari Nyala Workspace PT Nyala Masadepan Indonesia.",
        jumlah_terlambat: "1",
        jumlah_hari_ini: "2",
        jumlah_segera: "1",
        daftar_tugas: "1. Follow up sekolah mitra (Lewat)\n2. Rekap laporan mingguan (Hari ini)",
        tautan: cfg.app_url || "https://workspace.nyalanesia.id",
      };
      msg = this.renderTemplate(templateKey, sampleVars) || "Pesan uji koneksi WhatsApp Nyala Workspace berhasil!";
    }

    const id = `wa_test_${uid()}_${Date.now().toString(36)}`;
    try {
      const res = await this.sendRaw({ phone: norm, message: msg, config: cfg });
      this.db
        .prepare(
          `INSERT INTO wa_outbox (id, member_id, member_name, phone, category, message, status, attempts, created_at, sent_at)
           VALUES (?, NULL, 'Uji Kirim', ?, 'test', ?, 'sent', 1, ?, ?)`
        )
        .run(id, norm, msg, Date.now(), Date.now());
      return { ok: true, id, phone: norm, message: msg, provider: cfg.provider, detail: res.response };
    } catch (err) {
      this.db
        .prepare(
          `INSERT INTO wa_outbox (id, member_id, member_name, phone, category, message, status, error_message, attempts, created_at)
           VALUES (?, NULL, 'Uji Kirim', ?, 'test', ?, 'failed', ?, 1, ?)`
        )
        .run(id, norm, msg, String(err.message || err).slice(0, 300), Date.now());
      throw err;
    }
  }

  /** Hook 1: Notifikasi Direct Message (dengan cooldown per pengirim -> penerima; bisa di-bypass untuk relay WA 2 arah). */
  notifyDm(sender, recipientId, text, { bypassCooldown = false } = {}) {
    try {
      if (!isWhatsAppFeatureEnabled()) return;
      const cfg = this.getConfig();
      if (!cfg.enabled || !cfg.enabled_dm || !cfg.base_url) return;

      const rec = this.db
        .prepare("SELECT id, name, short, whatsapp_phone, COALESCE(wa_notif_enabled, 1) AS wa_notif_enabled FROM members WHERE id = ? AND COALESCE(is_active, 1) = 1")
        .get(recipientId);
      if (!rec || !rec.whatsapp_phone || !rec.wa_notif_enabled) return;

      // Cek cooldown DM agar chat beruntun tidak spam WA (kecuali relay aktif 2 arah)
      const cooldownMin = bypassCooldown ? 0 : Math.max(0, Number(cfg.dm_cooldown_minutes) || 0);
      if (cooldownMin > 0) {
        const since = Date.now() - cooldownMin * 60 * 1000;
        const recent = this.db
          .prepare(
            `SELECT 1 FROM wa_outbox
             WHERE member_id = ? AND category = 'dm' AND dedupe_key = ?
               AND status IN ('pending', 'sent') AND created_at >= ?
             LIMIT 1`
          )
          .get(rec.id, `dm:${sender?.id || ""}:${rec.id}`, since);
        if (recent) return;
      }

      const msg = this.renderTemplate("dm", {
        nama: rec.short || rec.name,
        pengirim: sender?.name || "Rekan tim",
        pesan: String(text || "").trim().slice(0, 240),
        tautan: `${cfg.app_url || "https://workspace.nyalanesia.id"}/#dm`,
      });
      if (!msg) return;

      // Masukkan ke outbox tanpa dedupe permanen, gunakan dedupe_key sebagai penanda cooldown
      const id = `wa_${uid()}_${Date.now().toString(36)}`;
      this.db
        .prepare(
          `INSERT INTO wa_outbox (id, member_id, member_name, phone, category, dedupe_key, message, status, context_type, context_id, created_at)
           VALUES (?, ?, ?, ?, 'dm', ?, ?, 'pending', 'dm', ?, ?)`
        )
        .run(
          id,
          rec.id,
          rec.name,
          WhatsAppService.normalizePhone(rec.whatsapp_phone),
          `dm:${sender?.id || ""}:${rec.id}`,
          msg,
          String(sender?.id || ""),
          Date.now()
        );
      setImmediate(() => this.drainQueue().catch(() => {}));
    } catch {
      /* non-blocking */
    }
  }

  /** Hook 2: Notifikasi Undangan Agenda baru. */
  notifyAgendaInvited(creator, participantIds, agenda) {
    try {
      const cfg = this.getConfig();
      if (!cfg.enabled || !cfg.enabled_agenda || !cfg.base_url) return;
      const ids = [...new Set((participantIds || []).map(String))].filter((id) => id !== String(creator?.id || ""));
      if (!ids.length) return;

      const ph = ids.map(() => "?").join(",");
      const recipients = this.db
        .prepare(
          `SELECT id, name, short, whatsapp_phone, COALESCE(wa_notif_enabled, 1) AS wa_notif_enabled
           FROM members
           WHERE id IN (${ph}) AND COALESCE(is_active, 1) = 1 AND whatsapp_phone IS NOT NULL AND whatsapp_phone != ''`
        )
        .all(...ids);

      const jam = agenda.start_time
        ? `${agenda.start_time}${agenda.end_time ? `–${agenda.end_time}` : ""} WIB`
        : "Seharian";
      const lokasi = [agenda.location, agenda.online_link].filter(Boolean).join(" · ") || "—";
      const sifat = agenda.attendance_type === "required" ? "Wajib hadir" : "Opsional";
      const tautan = `${cfg.app_url || "https://workspace.nyalanesia.id"}/#agenda`;

      for (const rec of recipients) {
        if (!rec.wa_notif_enabled) continue;
        const msg = this.renderTemplate("agenda", {
          nama: rec.short || rec.name,
          judul: agenda.title,
          kategori: agenda.category || "Meeting",
          tanggal: agenda.start_date,
          jam,
          lokasi,
          sifat,
          penyelenggara: creator?.name || "Tim Nyalanesia",
          tautan,
        });
        if (!msg) continue;
        this.enqueue({
          memberId: rec.id,
          memberName: rec.name,
          phone: rec.whatsapp_phone,
          category: "agenda",
          dedupeKey: `agenda:${agenda.id}:${rec.id}`,
          contextType: "agenda",
          contextId: String(agenda.id),
          message: msg,
        });

        // Kirim juga Polling native WhatsApp (Hadir / Tidak Hadir) bila menggunakan GOWA
        if (cfg.provider !== "waha") {
          this.enqueue({
            memberId: rec.id,
            memberName: rec.name,
            phone: rec.whatsapp_phone,
            category: "agenda_poll",
            dedupeKey: `agenda_poll:${agenda.id}:${rec.id}`,
            contextType: "agenda",
            contextId: String(agenda.id),
            message: JSON.stringify({
              question: `Konfirmasi Kehadiran: ${agenda.title} (${agenda.start_date})`,
              options: ["✅ Hadir", "❌ Tidak Hadir"],
              max_answer: 1,
            }),
          });
        }
      }
    } catch {
      /* non-blocking */
    }
  }

  /** Hook 3: Notifikasi Pengumuman baru. */
  notifyAnnouncement(creator, recipientIds, announcement) {
    try {
      const cfg = this.getConfig();
      if (!cfg.enabled || !cfg.enabled_announcement || !cfg.base_url) return;
      const ids = [...new Set((recipientIds || []).map(String))].filter((id) => id !== String(creator?.id || ""));
      if (!ids.length) return;

      const ph = ids.map(() => "?").join(",");
      const recipients = this.db
        .prepare(
          `SELECT id, name, short, whatsapp_phone, COALESCE(wa_notif_enabled, 1) AS wa_notif_enabled
           FROM members
           WHERE id IN (${ph}) AND COALESCE(is_active, 1) = 1 AND whatsapp_phone IS NOT NULL AND whatsapp_phone != ''`
        )
        .all(...ids);

      const tautan = `${cfg.app_url || "https://workspace.nyalanesia.id"}/#tugas-saya`;
      const isiRingkas = String(announcement.content || "").trim().slice(0, 420);

      for (const rec of recipients) {
        if (!rec.wa_notif_enabled) continue;
        const msg = this.renderTemplate("announcement", {
          nama: rec.short || rec.name,
          judul: announcement.title,
          isi: isiRingkas,
          pengirim: creator?.name || "Manajemen",
          tautan,
        });
        if (!msg) continue;
        this.enqueue({
          memberId: rec.id,
          memberName: rec.name,
          phone: rec.whatsapp_phone,
          category: "announcement",
          dedupeKey: `ann:${announcement.id}:${rec.id}`,
          contextType: "announcement",
          contextId: String(announcement.id),
          message: msg,
        });

        // Kirim juga Polling native WhatsApp untuk konfirmasi baca bila menggunakan GOWA
        if (cfg.provider !== "waha") {
          this.enqueue({
            memberId: rec.id,
            memberName: rec.name,
            phone: rec.whatsapp_phone,
            category: "announcement_poll",
            dedupeKey: `ann_poll:${announcement.id}:${rec.id}`,
            contextType: "announcement",
            contextId: String(announcement.id),
            message: JSON.stringify({
              question: `Konfirmasi Baca Pengumuman: ${announcement.title}`,
              options: ["✅ Sudah Dibaca", "💬 Sudah Dibaca (Ada Pertanyaan)"],
              max_answer: 1,
            }),
          });
        }
      }
    } catch {
      /* non-blocking */
    }
  }

  /** Hook 3B: Notifikasi Pertanyaan Pengumuman (terpisah dari DM demi privasi). */
  notifyAnnouncementQuestion(asker, creatorId, announcement, questionText) {
    try {
      if (!isWhatsAppFeatureEnabled()) return false;
      const cfg = this.getConfig();
      if (!cfg.enabled || !cfg.enabled_announcement_question || !cfg.base_url) return false;
      if (!creatorId || String(creatorId) === String(asker?.id || "")) return false;

      const creator = this.db
        .prepare(
          `SELECT id, name, short, whatsapp_phone, COALESCE(wa_notif_enabled, 1) AS wa_notif_enabled
           FROM members
           WHERE id = ? AND COALESCE(is_active, 1) = 1`
        )
        .get(creatorId);
      if (!creator || !creator.whatsapp_phone || !creator.wa_notif_enabled) return false;

      const tautan = `${cfg.app_url || "https://workspace.nyalanesia.id"}/#pengumuman`;
      const pertanyaanRingkas = String(questionText || "").trim().slice(0, 500);
      const rendered = this.renderTemplate("announcement_question", {
        nama: creator.short || creator.name,
        penanya: asker?.name || "Rekan tim",
        judul: announcement?.title || "Pengumuman",
        pertanyaan: pertanyaanRingkas,
        tautan,
      });
      const msg =
        rendered ||
        `❓ *Pertanyaan Pengumuman — Nyala Workspace*\n\nHalo ${creator.short || creator.name},\n*${asker?.name || "Rekan tim"}* mengajukan pertanyaan terkait pengumuman *"${announcement?.title || "Pengumuman"}"*:\n\n"${pertanyaanRingkas}"\n\nLihat di Nyala Workspace:\n${tautan}`;

      this.enqueue({
        memberId: creator.id,
        memberName: creator.name,
        phone: creator.whatsapp_phone,
        category: "announcement_question",
        contextType: "announcement",
        contextId: String(announcement?.id || ""),
        message: msg,
      });
      return true;
    } catch {
      return false;
    }
  }

  /** Hook 4: Pengingat Tenggat Harian (1 rangkuman per karyawan per hari). */
  runDailyDeadlineReminder({ force = false } = {}) {
    const cfg = this.getConfig();
    if (!force && (!cfg.enabled || !cfg.enabled_deadline || !cfg.base_url)) {
      return { queued: 0, skipped: "disabled" };
    }

    const today = DateTimeWib.todayIso();
    const membersWithWa = this.db
      .prepare(
        `SELECT id, name, short, whatsapp_phone,
                COALESCE(wa_notif_enabled, 1) AS wa_notif_enabled,
                COALESCE(notif_deadline_days, 1) AS notif_deadline_days
         FROM members
         WHERE ${MemberService.activeInternalClause("")}
           AND whatsapp_phone IS NOT NULL AND whatsapp_phone != ''`
      )
      .all();

    let queued = 0;
    const tautan = `${cfg.app_url || "https://workspace.nyalanesia.id"}/#tugas-saya`;

    for (const m of membersWithWa) {
      if (!m.wa_notif_enabled) continue;
      const daysAhead = Math.max(1, Math.min(7, Number(m.notif_deadline_days) || 1));
      const limitDate = DateTimeWib.addDays(today, daysAhead);

      // Tugas PM aktif yang jatuh tempo <= limitDate
      const pmRows = this.db
        .prepare(
          `SELECT DISTINCT t.id, t.name, t.due_date
           FROM pm_tasks t
           JOIN pm_workspaces w ON t.workspace_id = w.id
           LEFT JOIN task_assignees ta ON ta.task_id = t.id
           WHERE (w.status = 'active' OR w.status IS NULL)
             AND t.status != 'done'
             AND t.due_date IS NOT NULL AND t.due_date != '' AND t.due_date <= ?
             AND (t.leader_id = ? OR t.assignee_id = ? OR ta.member_id = ?)`
        )
        .all(limitDate, m.id, m.id, m.id);

      const syncedPmIds = new Set(pmRows.map((r) => r.id));

      // Initiative KR aktif yang belum tersinkron ke pm_tasks
      const initRows = this.db
        .prepare(
          `SELECT i.id, i.title AS name, i.due_date, i.pm_task_id
           FROM okr_kr_initiatives i
           WHERE i.status != 'done'
             AND i.due_date IS NOT NULL AND i.due_date != '' AND i.due_date <= ?
             AND (i.assignee_id = ? OR EXISTS (SELECT 1 FROM okr_initiative_collaborators ic WHERE ic.initiative_id = i.id AND ic.member_id = ?))`
        )
        .all(limitDate, m.id, m.id)
        .filter((r) => !r.pm_task_id || !syncedPmIds.has(r.pm_task_id));

      const allItems = [...pmRows, ...initRows];
      if (!allItems.length) continue;

      const overdue = allItems.filter((x) => x.due_date < today);
      const dueToday = allItems.filter((x) => x.due_date === today);
      const dueSoon = allItems.filter((x) => x.due_date > today);

      const lines = [
        ...overdue.slice(0, 5).map((x) => `🔴 ${x.name} (Lewat: ${x.due_date})`),
        ...dueToday.slice(0, 5).map((x) => `🟡 ${x.name} (Hari ini)`),
        ...dueSoon.slice(0, 5).map((x) => `🔵 ${x.name} (${x.due_date})`),
      ];
      if (allItems.length > lines.length) {
        lines.push(`...dan ${allItems.length - lines.length} tugas lainnya.`);
      }

      const msg = this.renderTemplate("deadline", {
        nama: m.short || m.name,
        tanggal: today,
        jumlah_terlambat: String(overdue.length),
        jumlah_hari_ini: String(dueToday.length),
        jumlah_segera: String(dueSoon.length),
        daftar_tugas: lines.join("\n"),
        tautan,
      });
      if (!msg) continue;

      const dedupeKey = force ? null : `deadline:${m.id}:${today}`;
      const id = this.enqueue({
        memberId: m.id,
        memberName: m.name,
        phone: m.whatsapp_phone,
        category: "deadline",
        dedupeKey,
        message: msg,
      });
      if (id) queued += 1;
    }

    return { queued, total_members_checked: membersWithWa.length, date: today };
  }

  /** Jalankan scheduler ringan (drain queue & cek jadwal pengingat harian setiap menit). */
  startScheduler() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      try {
        this.drainQueue().catch(() => {});
        const cfg = this.getConfig();
        if (!cfg.enabled || !cfg.enabled_deadline || !cfg.base_url) return;
        const today = DateTimeWib.todayIso();
        const hourWib = parseInt(DateTimeWib.nowTimeHHMM().slice(0, 2), 10);
        const targetHour = Number(cfg.deadline_hour_wib ?? 8);
        if (hourWib === targetHour && this._lastDeadlineDate !== today) {
          this._lastDeadlineDate = today;
          this.runDailyDeadlineReminder();
        }
      } catch {
        /* abaikan error scheduler */
      }
    }, 60 * 1000);
    if (typeof this._timer.unref === "function") this._timer.unref();
  }
}

export const whatsappService = new WhatsAppService();
