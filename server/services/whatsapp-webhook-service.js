/**
 * WhatsAppWebhookService (OOP) — Pengelola Webhook Inbound & Komunikasi 2 Arah (GOWA / WAHA):
 * 1. Verifikasi HMAC-SHA256 (`X-Hub-Signature-256` dari GOWA atau `X-Webhook-Secret` dari WAHA)
 * 2. Normalisasi payload webhook GOWA & WAHA (pesan masuk + status ACK delivered/read)
 * 3. Aksi otomatis khusus karyawan aktif internal terdaftar:
 *    - Perintah bot: /tugas, /agenda, /bantuan
 *    - Konfirmasi RSVP Agenda via reply ("HADIR" / "TIDAK [alasan]") — menghormati AgendaService.isLocked()
 *    - Balas Direct Message 2 arah via reply pesan notifikasi DM
 * 4. Log pesan masuk (wa_inbox) & balasan manual admin dari halaman WhatsApp
 */
import crypto from "node:crypto";
import { db as defaultDb } from "../db/connection.js";
import { DateTimeWib } from "../lib/waktu-wib.js";
import { MemberService } from "./member-service.js";
import { AgendaService } from "./agenda-service.js";
import { whatsappService as defaultWaService, WhatsAppService } from "./whatsapp-service.js";
import { uid } from "../utils.js";

export class WhatsAppWebhookService {
  constructor(database = defaultDb, waService = defaultWaService) {
    this.db = database;
    this.wa = waService;
    this.members = new MemberService(database);
    this.agenda = new AgendaService(database);
  }

  /** Verifikasi signature webhook (GOWA X-Hub-Signature-256 atau WAHA X-Webhook-Secret). */
  verifySignature(rawBody, headers = {}, secret = "") {
    const cleanSecret = String(secret || "").trim();
    if (!cleanSecret) return true; // Tidak ada secret yang diatur -> izinkan (dev)

    const hubSig = String(headers["x-hub-signature-256"] || headers["X-Hub-Signature-256"] || "").trim();
    if (hubSig) {
      const payloadBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8");
      const expected = "sha256=" + crypto.createHmac("sha256", cleanSecret).update(payloadBuf).digest("hex");
      const a = Buffer.from(hubSig, "utf8");
      const b = Buffer.from(expected, "utf8");
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
      return false;
    }

    const headerSecret = String(
      headers["x-webhook-secret"] || headers["X-Webhook-Secret"] || headers["x-api-key"] || ""
    ).trim();
    if (headerSecret && headerSecret === cleanSecret) return true;

    return false;
  }

  /** Bersihkan JID WA ("628123@s.whatsapp.net" / "628123:12@s.whatsapp.net" / "628123@c.us") -> "628123". */
  static phoneFromJid(jid) {
    const s = String(jid || "").trim();
    if (!s || s.includes("@g.us") || s.includes("status@broadcast") || s.includes("@newsletter")) {
      return "";
    }
    const bare = s.split("@")[0].split(":")[0];
    return WhatsAppService.normalizePhone(bare);
  }

  /** Normalisasi payload webhook GOWA (v3+/legacy) dan WAHA. */
  parseEvent(body = {}) {
    if (!body || typeof body !== "object") return { type: "ignore" };
    const eventName = String(body.event || body.type || "").toLowerCase();
    const p = body.payload && typeof body.payload === "object" ? body.payload : body;

    // 1. Event ACK (delivered / read)
    if (eventName === "message.ack" || eventName === "ack" || eventName === "receipt") {
      const ids = [];
      if (Array.isArray(p.ids)) ids.push(...p.ids.map(String));
      if (p.id && typeof p.id === "string") ids.push(p.id);
      if (p.id?._serialized) ids.push(String(p.id._serialized));
      if (p.message_id) ids.push(String(p.message_id));

      let deliveryStatus = null;
      const rt = String(p.receipt_type || p.status || p.ackName || "").toLowerCase();
      const ackNum = Number(p.ack);
      if (rt === "read" || rt === "played" || ackNum >= 3) deliveryStatus = "read";
      else if (rt === "delivered" || rt === "delivery" || ackNum === 2) deliveryStatus = "delivered";

      if (ids.length && deliveryStatus) {
        return { type: "ack", ids, deliveryStatus };
      }
      return { type: "ignore" };
    }

    // 2. Event Pesan Masuk (GOWA v3+, GOWA legacy, WAHA)
    const isMessageEvent =
      eventName === "message" ||
      eventName === "message.any" ||
      (!eventName && (p.body || p.message?.text || p.text));

    if (!isMessageEvent) return { type: "ignore" };

    // Abaikan pesan dari diri sendiri (bot)
    if (p.is_from_me === true || p.fromMe === true || body.is_from_me === true) {
      return { type: "ignore" };
    }

    // Abaikan grup & status broadcast
    const rawChat = String(p.chat_id || p.from || body.from || "");
    if (rawChat.includes("@g.us") || rawChat.includes("status@broadcast") || rawChat.includes("@newsletter")) {
      return { type: "ignore" };
    }

    const senderPhone = WhatsAppWebhookService.phoneFromJid(p.from || p.sender || p.chat_id || body.from);
    if (!senderPhone) return { type: "ignore" };

    const senderName = String(p.from_name || p.pushname || p.sender_name || p._data?.notifyName || body.pushname || "").trim();

    const externalMessageId =
      p.id?._serialized ||
      (typeof p.id === "string" ? p.id : null) ||
      p.message?.id ||
      null;

    // 2A. Interaksi Vote Polling GOWA (event: "message" dengan payload.poll.type === "vote")
    if (p.poll && String(p.poll.type || "").toLowerCase() === "vote") {
      const selectedOptions = Array.isArray(p.poll.selected_options)
        ? p.poll.selected_options.map((o) => String(o || "").trim()).filter(Boolean)
        : [];
      if (selectedOptions.length === 0) return { type: "ignore" };

      const choice = selectedOptions[0];
      let normalizedChoice = choice;
      if (/tidak|berhalangan|absen|batal/i.test(choice)) {
        normalizedChoice = "tidak";
      } else if (/hadir|ikut|ya|setuju/i.test(choice)) {
        normalizedChoice = "hadir";
      } else if (/dibaca|baca/i.test(choice)) {
        normalizedChoice = "dibaca";
      }
      const pollId = p.poll.poll_id || p.poll.id || null;
      return {
        type: "message",
        isPollVote: true,
        externalMessageId: externalMessageId ? String(externalMessageId) : null,
        senderPhone,
        senderName,
        messageText: normalizedChoice,
        rawChoice: choice,
        displayText: `Poll vote: ${selectedOptions.join(", ")}`,
        quotedMessageId: pollId ? String(pollId) : null,
      };
    }

    const messageText = String(
      p.body ??
        p.text ??
        (typeof p.message === "string" ? p.message : p.message?.text || p.message?.conversation) ??
        ""
    ).trim();

    if (!messageText) return { type: "ignore" };

    const quotedMessageId =
      p.replied_to_id ||
      p.replied_id ||
      p.quoted_message_id ||
      p.message?.replied_id ||
      p.context?.stanza_id ||
      p._data?.quotedStanzaID ||
      p.replyTo?.id ||
      null;

    return {
      type: "message",
      isPollVote: false,
      externalMessageId: externalMessageId ? String(externalMessageId) : null,
      senderPhone,
      senderName,
      messageText,
      displayText: messageText,
      quotedMessageId: quotedMessageId ? String(quotedMessageId) : null,
    };
  }

  /** Cari anggota aktif internal berdasarkan nomor WA. */
  findActiveMemberByPhone(normalizedPhone) {
    if (!normalizedPhone) return null;
    const rows = this.db
      .prepare(
        `SELECT id, name, short, role, is_admin, is_hr, whatsapp_phone
         FROM members
         WHERE ${MemberService.activeInternalClause("")}
           AND whatsapp_phone IS NOT NULL AND whatsapp_phone != ''`
      )
      .all();
    return rows.find((m) => WhatsAppService.normalizePhone(m.whatsapp_phone) === normalizedPhone) || null;
  }

  /** Proses event webhook masuk (dari GOWA/WAHA atau simulasi UI). */
  processWebhook(body, { isSimulation = false } = {}) {
    const cfg = this.wa.getConfig();
    if (!isSimulation && !cfg.webhook_enabled) {
      return { ok: true, ignored: true, reason: "webhook_disabled" };
    }

    const parsed = this.parseEvent(body);
    if (parsed.type === "ignore") {
      return { ok: true, ignored: true };
    }

    if (parsed.type === "ack") {
      const updated = this._handleAck(parsed.ids, parsed.deliveryStatus);
      return { ok: true, type: "ack", updated };
    }

    return this._handleMessage(parsed, cfg, body, isSimulation);
  }

  _handleAck(ids, deliveryStatus) {
    let count = 0;
    const stmt = this.db.prepare(
      `UPDATE wa_outbox
       SET delivery_status = CASE
         WHEN delivery_status = 'read' THEN 'read'
         ELSE ?
       END
       WHERE external_message_id = ?`
    );
    for (const extId of ids) {
      const info = stmt.run(deliveryStatus, extId);
      count += info.changes;
    }
    return count;
  }

  _handleMessage(parsed, cfg, rawBody, isSimulation) {
    // Hindari duplikasi pesan yang sama persis dari retry webhook
    if (parsed.externalMessageId && !isSimulation) {
      const dup = this.db
        .prepare("SELECT id FROM wa_inbox WHERE external_message_id = ? LIMIT 1")
        .get(parsed.externalMessageId);
      if (dup) return { ok: true, duplicate: true, id: dup.id };
    }

    const member = this.findActiveMemberByPhone(parsed.senderPhone);
    let actionTaken = "recorded";
    let actionDetail = "Tercatat di kotak masuk";
    let replyText = null;
    let replyContextType = "bot";
    let replyContextId = null;
    let replyCategory = "bot";

    if (!member) {
      actionTaken = "ignored_unregistered";
      actionDetail = "Nomor pengirim belum terdaftar pada karyawan aktif";
    } else {
      const text = parsed.messageText.trim();
      const lower = text.toLowerCase();

      // A. Perintah Bot (/tugas, /agenda, /bantuan)
      if (cfg.webhook_bot_commands && /^(\/?(tugas|agenda|bantuan|help)|menu)\b/i.test(lower)) {
        const res = this._handleBotCommand(member, lower, cfg);
        actionTaken = res.actionTaken;
        actionDetail = res.actionDetail;
        replyText = res.replyText;
      } else {
        // B. Cocokkan konteks pesan yang di-reply / poll vote (atau fallback pesan terakhir)
        const ctx = this._resolveContext(member, parsed.quotedMessageId, lower, Boolean(parsed.isPollVote));
        if (ctx?.context_type === "agenda" && cfg.webhook_reply_rsvp) {
          const rsvpRes = this._handleAgendaRsvp(member, ctx.context_id, text);
          if (rsvpRes) {
            actionTaken = rsvpRes.actionTaken;
            actionDetail = rsvpRes.actionDetail;
            replyText = rsvpRes.replyText;
          }
        } else if (ctx?.context_type === "announcement") {
          const readRes = this._handleAnnouncementRead(member, ctx.context_id, parsed.rawChoice || text, cfg);
          if (readRes) {
            actionTaken = readRes.actionTaken;
            actionDetail = readRes.actionDetail;
            replyText = readRes.replyText;
            if (readRes.replyContextType) replyContextType = readRes.replyContextType;
            if (readRes.replyContextId) replyContextId = readRes.replyContextId;
            if (readRes.replyCategory) replyCategory = readRes.replyCategory;
          }
        } else if (
          ctx?.context_type === "announcement_question" &&
          (cfg.webhook_reply_announcement_question ?? 1) &&
          !parsed.isPollVote
        ) {
          const qRes = this._handleAnnouncementQuestion(member, ctx.context_id, text, { isSimulation });
          if (qRes) {
            actionTaken = qRes.actionTaken;
            actionDetail = qRes.actionDetail;
            replyText = qRes.replyText;
          }
        }
      }
    }

    // Simpan ke wa_inbox
    const id = `wain_${uid()}_${Date.now().toString(36)}`;
    this.db
      .prepare(
        `INSERT INTO wa_inbox
           (id, external_message_id, sender_phone, sender_name, member_id, member_name,
            message_text, quoted_message_id, action_taken, action_detail, reply_sent, raw_event, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        parsed.externalMessageId,
        parsed.senderPhone,
        parsed.senderName || null,
        member?.id || null,
        member?.name || null,
        parsed.displayText || parsed.messageText,
        parsed.quotedMessageId,
        actionTaken,
        actionDetail,
        replyText,
        JSON.stringify(rawBody).slice(0, 1500),
        Date.now()
      );

    // Kirim balasan otomatis bila ada (dan bukan simulasi kering, atau jika WA aktif kirim lewat antrean)
    if (replyText && member && !isSimulation && cfg.enabled && cfg.base_url) {
      this.wa.enqueue({
        memberId: member.id,
        memberName: member.name,
        phone: parsed.senderPhone,
        category: replyCategory,
        contextType: replyContextType,
        contextId: replyContextId || id,
        message: replyText,
      });
    }

    return {
      ok: true,
      id,
      member_id: member?.id || null,
      member_name: member?.name || null,
      action_taken: actionTaken,
      action_detail: actionDetail,
      reply_sent: replyText,
    };
  }

  /** Cari pesan outbox asal berdasarkan quotedMessageId/pollId atau fallback terakhir. */
  _resolveContext(member, quotedMessageId, lowerText, isPollVote = false) {
    if (quotedMessageId) {
      const byQuote = this.db
        .prepare(
          `SELECT context_type, context_id, category, dedupe_key
           FROM wa_outbox
           WHERE external_message_id = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(quotedMessageId);
      if (byQuote) {
        return this._normalizeContextRow(byQuote);
      }
    }

    // Fallback tanpa quote: jika pesan berupa vote poll atau jawaban RSVP/Baca, cari undangan/pengumuman terakhir 24 jam
    if (isPollVote || /^(hadir|ikut|ya|iya|ok|siap|tidak|absen|batal|izin|berhalangan|dibaca|sudah\s+dibaca)\b/i.test(lowerText)) {
      const since = Date.now() - 24 * 60 * 60 * 1000;
      const cats = /^dibaca|sudah\s+dibaca/i.test(lowerText)
        ? "('announcement_poll', 'announcement')"
        : isPollVote
        ? "('agenda_poll', 'announcement_poll', 'agenda', 'announcement')"
        : "('agenda_poll', 'agenda')";
      const recentCtx = this.db
        .prepare(
          `SELECT context_type, context_id, category, dedupe_key
           FROM wa_outbox
           WHERE member_id = ? AND category IN ${cats} AND status = 'sent' AND created_at >= ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(member.id, since);
      if (recentCtx) return this._normalizeContextRow(recentCtx);
    }

    // Fallback Pertanyaan Pengumuman tanpa quote: jika dalam 30 menit terakhir user baru saja memilih "Ada Pertanyaan" pada Polling Pengumuman
    if (!isPollVote) {
      const sincePrompt = Date.now() - 30 * 60 * 1000;
      const recentPrompt = this.db
        .prepare(
          `SELECT context_type, context_id, category, dedupe_key
           FROM wa_outbox
           WHERE member_id = ? AND category = 'announcement_question_prompt' AND status = 'sent' AND created_at >= ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(member.id, sincePrompt);
      if (recentPrompt) return this._normalizeContextRow(recentPrompt);
    }

    return null;
  }

  _normalizeContextRow(row) {
    if (row.context_type && row.context_id) {
      return { context_type: row.context_type, context_id: row.context_id };
    }
    // Kompatibilitas dengan log outbox lama sebelum migrasi 023
    const dk = String(row.dedupe_key || "");
    if (dk.startsWith("agenda:")) {
      const parts = dk.split(":");
      if (parts[1]) return { context_type: "agenda", context_id: parts[1] };
    }
    if (dk.startsWith("dm:")) {
      const parts = dk.split(":");
      if (parts[1]) return { context_type: "dm", context_id: parts[1] };
    }
    if (dk.startsWith("ann:") || dk.startsWith("ann_poll:")) {
      const parts = dk.split(":");
      if (parts[1]) return { context_type: "announcement", context_id: parts[1] };
    }
    return null;
  }

  /** Perintah Bot: /tugas, /agenda, /bantuan */
  _handleBotCommand(member, lower, cfg) {
    const nama = member.short || member.name;
    const appUrl = cfg.app_url || "https://workspace.nyalanesia.id";

    if (/^\/?tugas\b/i.test(lower)) {
      const today = DateTimeWib.todayIso();
      const tasks = this.db
        .prepare(
          `SELECT t.title, t.due_date, t.status
           FROM pm_tasks t
           WHERE (t.assignee_id = ? OR EXISTS (SELECT 1 FROM pm_task_assignees a WHERE a.task_id = t.id AND a.member_id = ?))
             AND LOWER(COALESCE(t.status, '')) NOT IN ('done', 'selesai', 'completed')
           ORDER BY CASE WHEN t.due_date IS NULL OR t.due_date = '' THEN 1 ELSE 0 END, t.due_date ASC
           LIMIT 8`
        )
        .all(member.id, member.id);

      if (!tasks.length) {
        return {
          actionTaken: "bot_tugas",
          actionDetail: "Bot membalas daftar tugas (0 tugas aktif)",
          replyText: `Halo ${nama} 👋\n\nSaat ini tidak ada tugas aktif yang tertunda di Nyala Workspace. Mantap! ✨\n\n${appUrl}/#tugas-saya`,
        };
      }

      const lines = tasks.map((t, i) => {
        const icon = t.due_date && t.due_date < today ? "🔴" : t.due_date === today ? "🟡" : "🔵";
        const due = t.due_date ? ` (${t.due_date})` : "";
        return `${i + 1}. ${icon} ${t.title}${due}`;
      });
      return {
        actionTaken: "bot_tugas",
        actionDetail: `Bot membalas ${tasks.length} tugas aktif`,
        replyText: `📋 *Tugas Aktif — ${nama}*\n\n${lines.join("\n")}\n\nLihat detail: ${appUrl}/#tugas-saya`,
      };
    }

    if (/^\/?agenda\b/i.test(lower)) {
      const upcoming = this.agenda.getUpcomingForUser(member, 14) || [];
      if (!upcoming.length) {
        return {
          actionTaken: "bot_agenda",
          actionDetail: "Bot membalas daftar agenda (0 agenda mendatang)",
          replyText: `Halo ${nama} 👋\n\nBelum ada agenda mendatang dalam 14 hari ke depan.\n\n${appUrl}/#agenda`,
        };
      }

      const lines = upcoming.slice(0, 6).map((a, i) => {
        const jam = a.start_time ? ` ${a.start_time} WIB` : "";
        const st =
          a.my_rsvp?.status === "attending"
            ? "✅ Hadir"
            : a.my_rsvp?.status === "declined"
              ? "❌ Berhalangan"
              : "⏳ Belum RSVP";
        return `${i + 1}. *${a.title}*\n   📅 ${a.start_date}${jam} · ${st}`;
      });
      return {
        actionTaken: "bot_agenda",
        actionDetail: `Bot membalas ${Math.min(upcoming.length, 6)} agenda mendatang`,
        replyText: `📅 *Agenda Mendatang — ${nama}*\n\n${lines.join("\n")}\n\nLihat lengkap: ${appUrl}/#agenda`,
      };
    }

    // /bantuan, /help, menu
    return {
      actionTaken: "bot_help",
      actionDetail: "Bot membalas daftar perintah bantuan",
      replyText:
        `👋 *Asisten Nyala Workspace*\n\nPerintah yang tersedia:\n` +
        `• */tugas* — Cek daftar tugas aktif Anda\n` +
        `• */agenda* — Cek jadwal agenda mendatang\n` +
        `• *Reply undangan agenda* dengan *"HADIR"* atau *"TIDAK [alasan]"* untuk konfirmasi RSVP\n` +
        `• *Reply notifikasi DM* untuk membalas pesan langsung ke rekan tim\n\n` +
        `Portal: ${appUrl}`,
    };
  }

  /** Konfirmasi RSVP Agenda via balasan WA. */
  _handleAgendaRsvp(member, agendaId, text) {
    const agenda = this.db.prepare("SELECT * FROM calendar_agendas WHERE id = ?").get(agendaId);
    if (!agenda) return null;

    const clean = text.trim();
    let status = null;
    let reason = "";

    const attendMatch = clean.match(/^(hadir|ikut|ya|iya|ok|oke|siap)\b[:\s-]*(.*)$/i);
    const declineMatch = clean.match(/^(tidak|tdk|ga|gak|absen|batal|izin|berhalangan)\b[:\s-]*(.*)$/i);

    if (attendMatch) {
      status = "attending";
      reason = String(attendMatch[2] || "").trim().slice(0, 200);
    } else if (declineMatch) {
      status = "declined";
      reason = String(declineMatch[2] || "").trim().slice(0, 200);
    } else {
      return null;
    }

    if (this.agenda.isLocked(agenda)) {
      return {
        actionTaken: "rsvp_locked",
        actionDetail: `Agenda "${agenda.title}" sudah terkunci`,
        replyText: `🔒 Maaf ${member.short || member.name}, agenda *"${agenda.title}"* sudah berakhir dan terkunci sehingga RSVP tidak dapat diubah.`,
      };
    }

    const now = Date.now();
    const existing = this.db
      .prepare("SELECT rsvp_status FROM calendar_agenda_participants WHERE agenda_id = ? AND member_id = ?")
      .get(agenda.id, member.id);

    if (existing && (existing.rsvp_status === "attending" || existing.rsvp_status === "declined")) {
      const prevLabel = existing.rsvp_status === "attending" ? "Hadir" : "Berhalangan";
      return {
        actionTaken: "rsvp_locked",
        actionDetail: `RSVP "${agenda.title}" sudah tercatat (${prevLabel}) dan terkunci`,
        replyText: `🔒 Konfirmasi kehadiran Anda untuk agenda *"${agenda.title}"* sudah tercatat sebagai *${prevLabel}* dan terkunci.`,
      };
    }

    if (existing) {
      this.db
        .prepare(
          `UPDATE calendar_agenda_participants
           SET rsvp_status = ?, rsvp_reason = ?, rsvp_at = ?
           WHERE agenda_id = ? AND member_id = ?`
        )
        .run(status, reason, now, agenda.id, member.id);
    } else if (agenda.scope === "all") {
      this.db
        .prepare(
          `INSERT INTO calendar_agenda_participants (agenda_id, member_id, rsvp_status, rsvp_reason, rsvp_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(agenda.id, member.id, status, reason, now);
    } else {
      return null;
    }

    const label = status === "attending" ? "✅ Hadir" : "❌ Berhalangan";
    return {
      actionTaken: status === "attending" ? "rsvp_attending" : "rsvp_declined",
      actionDetail: `RSVP "${agenda.title}" diperbarui menjadi ${label}${reason ? ` (${reason})` : ""}`,
      replyText: `${label} tercatat untuk agenda *"${agenda.title}"* (${agenda.start_date}). Terima kasih, ${member.short || member.name}!`,
    };
  }

  /** Catat konfirmasi baca pengumuman via Polling/balasan WA. */
  _handleAnnouncementRead(member, announcementId, choiceText = "", cfg = {}) {
    const ann = this.db
      .prepare(
        `SELECT a.id, a.title, a.created_by, m.name AS creator_name
         FROM announcements a
         LEFT JOIN members m ON m.id = a.created_by
         WHERE a.id = ?`
      )
      .get(announcementId);
    if (!ann) return null;

    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO announcement_reads (announcement_id, member_id, read_at)
         VALUES (?, ?, ?)
         ON CONFLICT(announcement_id, member_id) DO NOTHING`
      )
      .run(ann.id, member.id, now);

    const hasQuestion = /pertanyaan|diskusi|tanya/i.test(String(choiceText || ""));
    const nama = member.short || member.name;
    if (hasQuestion) {
      const allowQuestionReply = Boolean(cfg.webhook_reply_announcement_question ?? 1);
      if (allowQuestionReply) {
        return {
          actionTaken: "announcement_read",
          actionDetail: `Pengumuman "${ann.title}" ditandai sudah dibaca (menunggu pertanyaan)`,
          replyCategory: "announcement_question_prompt",
          replyContextType: "announcement_question",
          replyContextId: String(ann.id),
          replyText: `✅ Terima kasih ${nama}, pengumuman *"${ann.title}"* sudah ditandai *Dibaca*.\n\nSilakan balas pesan ini dengan pertanyaan Anda — pertanyaan akan langsung diteruskan ke *${ann.creator_name || "pembuat pengumuman"}* melalui notifikasi Nyala Workspace & WhatsApp.`,
        };
      }
      return {
        actionTaken: "announcement_read",
        actionDetail: `Pengumuman "${ann.title}" ditandai sudah dibaca (ada pertanyaan)`,
        replyText: `✅ Terima kasih ${nama}, pengumuman *"${ann.title}"* sudah ditandai *Dibaca*.\n\nSilakan hubungi *${ann.creator_name || "pembuat pengumuman"}* melalui Nyala Workspace untuk berdiskusi lebih lanjut.`,
      };
    }
    return {
      actionTaken: "announcement_read",
      actionDetail: `Pengumuman "${ann.title}" ditandai sudah dibaca`,
      replyText: `✅ Terima kasih ${nama}, pengumuman *"${ann.title}"* sudah ditandai *Dibaca* di Nyala Workspace.`,
    };
  }

  /** Teruskan pertanyaan pengumuman ke pembuat pengumuman (notifikasi in-app + WA kategori announcement_question). */
  _handleAnnouncementQuestion(member, announcementId, text, { isSimulation = false } = {}) {
    const ann = this.db
      .prepare(
        `SELECT a.id, a.title, a.created_by, m.name AS creator_name
         FROM announcements a
         LEFT JOIN members m ON m.id = a.created_by
         WHERE a.id = ?`
      )
      .get(announcementId);
    if (!ann || !ann.created_by) return null;

    const now = Date.now();
    // 1. Notifikasi in-app untuk pembuat pengumuman
    try {
      const notifId = `notif_${now}_${Math.random().toString(36).slice(2, 6)}`;
      this.db
        .prepare(
          `INSERT INTO notifications (id, user_id, title, body, link, is_read, created_at)
           VALUES (?, ?, ?, ?, '#pengumuman', 0, ?)`
        )
        .run(
          notifId,
          ann.created_by,
          `Pertanyaan Pengumuman dari ${member.name}`,
          `[${ann.title}] ${text.slice(0, 140)}`,
          now
        );
    } catch {
      /* non-blocking */
    }

    // 2. Notifikasi WA kategori khusus "announcement_question" (terpisah dari DM)
    const sentWa = !isSimulation
      ? this.wa.notifyAnnouncementQuestion(member, ann.created_by, ann, text)
      : false;

    const creatorLabel = ann.creator_name || "pembuat pengumuman";
    return {
      actionTaken: "announcement_question",
      actionDetail: sentWa
        ? `Pertanyaan pengumuman "${ann.title}" diteruskan ke ${creatorLabel} (Workspace & WA)`
        : `Pertanyaan pengumuman "${ann.title}" diteruskan ke ${creatorLabel} (Workspace)`,
      replyText: sentWa
        ? `✅ Pertanyaan Anda mengenai *"${ann.title}"* sudah diteruskan ke *${creatorLabel}* melalui Nyala Workspace & WhatsApp.`
        : `✅ Pertanyaan Anda mengenai *"${ann.title}"* sudah diteruskan ke *${creatorLabel}* di Nyala Workspace.`,
    };
  }

  /** Daftar pesan masuk untuk tab Inbox di UI WhatsApp. */
  getInbox({ limit = 60, action = "", search = "" } = {}) {
    const conds = [];
    const params = [];
    if (action) {
      conds.push("action_taken = ?");
      params.push(action);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      conds.push("(LOWER(COALESCE(member_name, sender_name, '')) LIKE ? OR sender_phone LIKE ? OR LOWER(message_text) LIKE ?)");
      params.push(like, like, like);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    return this.db
      .prepare(`SELECT * FROM wa_inbox ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, Math.min(200, Math.max(1, Number(limit) || 60)));
  }

  /** Kirim balasan manual dari tab Pesan Masuk (admin/HR). */
  async replyInboxMessage(inboxId, replyMessage, actor) {
    const row = this.db.prepare("SELECT * FROM wa_inbox WHERE id = ?").get(inboxId);
    if (!row) throw new Error("Pesan masuk tidak ditemukan");
    const clean = String(replyMessage || "").trim();
    if (!clean) throw new Error("Isi balasan wajib diisi");

    const res = await this.wa.sendRaw({ phone: row.sender_phone, message: clean });
    const now = Date.now();
    const outId = `wa_reply_${uid()}_${now.toString(36)}`;
    this.db
      .prepare(
        `INSERT INTO wa_outbox
           (id, member_id, member_name, phone, category, message, status, attempts, external_message_id, delivery_status, context_type, context_id, created_at, sent_at)
         VALUES (?, ?, ?, ?, 'reply', ?, 'sent', 1, ?, 'sent', 'inbox', ?, ?, ?)`
      )
      .run(
        outId,
        row.member_id || null,
        row.member_name || row.sender_name || row.sender_phone,
        row.sender_phone,
        clean,
        res.externalMessageId || null,
        row.id,
        now,
        now
      );

    this.db
      .prepare("UPDATE wa_inbox SET reply_sent = ?, action_detail = ? WHERE id = ?")
      .run(clean, `Dibalas manual oleh ${actor?.name || "Admin"}`, row.id);

    return { ok: true, outbox_id: outId, phone: row.sender_phone, reply_sent: clean };
  }
}

export const whatsappWebhookService = new WhatsAppWebhookService();
