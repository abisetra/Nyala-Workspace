/**
 * GoogleCalendarService (OOP) — Sinkronisasi Google Calendar 2 Arah (1 Akun Terpusat via Service Account):
 * - Tanpa dependensi npm tambahan (RS256 JWT pakai `node:crypto` + `fetch` bawaan Node 20)
 * - Arah 1 (Workspace -> Google Calendar): buat/ubah/hapus agenda di kalender `nyalanesia@gmail.com`
 *   dengan `sendUpdates=none` (tidak mengirim email invite ke peserta)
 * - Arah 2 (Google Calendar -> Workspace): incremental sync berbasis `syncToken` otomatis tiap 2 menit
 *   + tombol sinkronisasi manual, melacak `google_event_id` & `google_etag` agar bebas duplikasi/loop
 */
import crypto from "node:crypto";
import { db as defaultDb } from "../db/connection.js";
import { DateTimeWib } from "../lib/waktu-wib.js";
import { uid } from "../utils.js";
import { hapusNotifikasiAgenda } from "../routes/notifications.js";

const GCAL_SCOPE = "https://www.googleapis.com/auth/calendar";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const GCAL_API = "https://www.googleapis.com/calendar/v3";

function base64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function normalizePrivateKey(raw) {
  return String(raw || "")
    .trim()
    .replace(/\\n/g, "\n");
}

/** Konversi ISO dateTime dari Google ke { date: 'YYYY-MM-DD', time: 'HH:MM' } dalam WIB (UTC+7). */
function isoToWibParts(isoStr) {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return null;
  const wib = new Date(ms + DateTimeWib.OFFSET_MS);
  const date = wib.toISOString().slice(0, 10);
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  return { date, time: `${hh}:${mm}` };
}

/** Ekstrak tautan rapat online dari event Google Calendar (Google Meet / Zoom / URL di description). */
function extractOnlineLink(ev) {
  if (ev?.hangoutLink && /^https?:\/\//i.test(ev.hangoutLink)) return ev.hangoutLink;
  const eps = ev?.conferenceData?.entryPoints;
  if (Array.isArray(eps)) {
    const vid = eps.find((e) => e.entryPointType === "video" && e.uri) || eps.find((e) => e.uri);
    if (vid?.uri && /^https?:\/\//i.test(vid.uri)) return vid.uri;
  }
  return "";
}

export class GoogleCalendarService {
  constructor(database = defaultDb) {
    this.db = database;
    this._tokenCache = { accessToken: null, expiresAt: 0, keyHash: "" };
    this._syncing = false;
    this._timer = null;
  }

  /** Ambil konfigurasi Google Calendar saat ini. */
  getConfig() {
    const row = this.db.prepare("SELECT * FROM gcal_config WHERE id = 'default'").get();
    if (!row) {
      return {
        id: "default",
        enabled: 0,
        calendar_id: "nyalanesia@gmail.com",
        service_account_email: "",
        private_key: "",
        sync_token: null,
        sync_interval_minutes: 2,
        default_scope: "all",
        last_sync_at: null,
        last_sync_status: null,
        last_sync_error: null,
      };
    }
    return row;
  }

  /** Simpan konfigurasi (mendukung tempel langsung JSON Service Account atau field terpisah). */
  saveConfig(input = {}) {
    const cur = this.getConfig();
    let email = String(input.service_account_email ?? cur.service_account_email ?? "").trim();
    let privateKey =
      input.private_key === undefined || input.private_key === "__UNCHANGED__"
        ? cur.private_key || ""
        : normalizePrivateKey(input.private_key);

    if (typeof input.service_account_json === "string" && input.service_account_json.trim()) {
      let parsed;
      try {
        parsed = JSON.parse(input.service_account_json.trim());
      } catch {
        throw new Error("Format JSON Service Account tidak valid");
      }
      if (!parsed.client_email || !parsed.private_key) {
        throw new Error("JSON Service Account harus memiliki field client_email dan private_key");
      }
      email = String(parsed.client_email).trim();
      privateKey = normalizePrivateKey(parsed.private_key);
    }

    const calendarId = String(input.calendar_id ?? cur.calendar_id ?? "nyalanesia@gmail.com").trim() || "nyalanesia@gmail.com";
    const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : cur.enabled;
    const intervalMin = Math.max(1, Math.min(60, parseInt(input.sync_interval_minutes ?? cur.sync_interval_minutes, 10) || 2));
    const defaultScope = input.default_scope === "personal" ? "personal" : "all";

    // Jika calendar_id berubah, reset sync_token agar sync berikutnya bersih
    const nextSyncToken = calendarId !== cur.calendar_id ? null : cur.sync_token;

    this.db
      .prepare(
        `UPDATE gcal_config
         SET enabled = ?, calendar_id = ?, service_account_email = ?, private_key = ?,
             sync_token = ?, sync_interval_minutes = ?, default_scope = ?, updated_at = ?
         WHERE id = 'default'`
      )
      .run(enabled, calendarId, email, privateKey, nextSyncToken, intervalMin, defaultScope, Date.now());

    // Reset cache token bila kredensial berubah
    this._tokenCache = { accessToken: null, expiresAt: 0, keyHash: "" };
    return this.getConfig();
  }

  /** Buat & tukar JWT RS256 Service Account menjadi Bearer Access Token Google (di-cache 55 menit). */
  async getAccessToken(cfg = null) {
    const c = cfg || this.getConfig();
    if (!c.service_account_email || !c.private_key) {
      throw new Error("Service Account Google belum dikonfigurasi");
    }
    const keyHash = crypto
      .createHash("sha256")
      .update(`${c.service_account_email}:${c.private_key.slice(0, 64)}`)
      .digest("hex");

    if (
      this._tokenCache.accessToken &&
      this._tokenCache.keyHash === keyHash &&
      Date.now() < this._tokenCache.expiresAt - 60_000
    ) {
      return this._tokenCache.accessToken;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = base64Url(
      JSON.stringify({
        iss: c.service_account_email,
        scope: GCAL_SCOPE,
        aud: TOKEN_URL,
        iat: nowSec,
        exp: nowSec + 3600,
      })
    );
    const unsigned = `${header}.${claim}`;
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(unsigned);
    const signature = signer
      .sign(normalizePrivateKey(c.private_key), "base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

    const assertion = `${unsigned}.${signature}`;
    const resp = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || `Gagal autentikasi Google (HTTP ${resp.status})`);
    }

    this._tokenCache = {
      accessToken: data.access_token,
      expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      keyHash,
    };
    return data.access_token;
  }

  /** Helper HTTP ke Google Calendar REST API v3. */
  async gcalFetch(path, { method = "GET", body = null, cfg = null } = {}) {
    const c = cfg || this.getConfig();
    const token = await this.getAccessToken(c);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      if (body !== null) headers["Content-Type"] = "application/json";
      const resp = await fetch(`${GCAL_API}${path}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (resp.status === 204) return { ok: true, status: 204, data: null };
      const data = await resp.json().catch(() => ({}));
      return { ok: resp.ok, status: resp.status, data };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Uji koneksi ke kalender target (memastikan kalender sudah di-share ke Service Account). */
  async testConnection() {
    const cfg = this.getConfig();
    if (!cfg.calendar_id) throw new Error("Calendar ID wajib diisi");
    const calEnc = encodeURIComponent(cfg.calendar_id);
    const res = await this.gcalFetch(`/calendars/${calEnc}`, { cfg });
    if (!res.ok) {
      const msg = res.data?.error?.message || `HTTP ${res.status}`;
      if (res.status === 404) {
        throw new Error(
          `Kalender "${cfg.calendar_id}" belum ditemukan / belum dibagikan ke ${cfg.service_account_email}. Pastikan sudah di-share dengan izin "Make changes to events".`
        );
      }
      throw new Error(msg);
    }
    return {
      ok: true,
      calendar_id: res.data.id,
      summary: res.data.summary,
      time_zone: res.data.timeZone,
    };
  }

  /** Ubah objek agenda Nyala Workspace menjadi payload event Google Calendar (tanpa email invite). */
  _agendaToGoogleEvent(ag) {
    const startDate = ag.start_date;
    const endDate = ag.end_date && ag.end_date >= startDate ? ag.end_date : startDate;
    const isAllDay = !ag.start_time;

    let start;
    let end;
    if (isAllDay) {
      // Google all-day end.date bersifat eksklusif (+1 hari)
      start = { date: startDate };
      end = { date: DateTimeWib.addDays(endDate, 1) };
    } else {
      const st = ag.start_time.length === 5 ? `${ag.start_time}:00` : ag.start_time;
      let et = ag.end_time ? (ag.end_time.length === 5 ? `${ag.end_time}:00` : ag.end_time) : null;
      if (!et) {
        // Default durasi 1 jam bila end_time kosong
        const [h, m] = ag.start_time.split(":").map(Number);
        const nextH = Math.min(23, (h || 0) + 1);
        et = `${String(nextH).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}:00`;
      }
      start = { dateTime: `${startDate}T${st}+07:00`, timeZone: "Asia/Jakarta" };
      end = { dateTime: `${endDate}T${et}+07:00`, timeZone: "Asia/Jakarta" };
    }

    const descLines = [];
    if (ag.description) descLines.push(ag.description);
    if (ag.online_link) descLines.push(`Tautan rapat: ${ag.online_link}`);
    if (ag.preparation) descLines.push(`Yang disiapkan: ${ag.preparation}`);

    return {
      summary: ag.title || "Agenda Nyala Workspace",
      description: descLines.join("\n\n").trim() || undefined,
      location: ag.location || undefined,
      start,
      end,
      extendedProperties: {
        private: {
          nyala_agenda_id: String(ag.id),
          nyala_category: String(ag.category || "Meeting"),
        },
      },
    };
  }

  /** Sinkronisasi 1 arah (Google -> Workspace): tidak mendorong agenda Workspace ke Google Calendar. */
  async pushAgendaCreated() {
    return null;
  }

  /** Sinkronisasi 1 arah (Google -> Workspace): tidak mendorong perubahan Workspace ke Google Calendar. */
  async pushAgendaUpdated() {
    return null;
  }

  /** Sinkronisasi 1 arah (Google -> Workspace): tidak menghapus event di Google Calendar. */
  async pushAgendaDeleted() {
    return null;
  }

  /** Cari default creator (prioritas akun Helpdesk aktif) untuk agenda yang ditarik dari Google Calendar. */
  _getDefaultCreatorId() {
    const helpdesk = this.db
      .prepare(
        `SELECT id FROM members
         WHERE (LOWER(COALESCE(role, '')) = 'helpdesk' OR is_admin = 1)
           AND COALESCE(is_active, 1) = 1 AND COALESCE(is_bot, 0) = 0
         ORDER BY CASE WHEN LOWER(COALESCE(role, '')) = 'helpdesk' THEN 0 ELSE 1 END, created_at ASC
         LIMIT 1`
      )
      .get();
    if (helpdesk?.id) return helpdesk.id;
    const any = this.db
      .prepare("SELECT id FROM members WHERE COALESCE(is_active, 1) = 1 AND COALESCE(is_bot, 0) = 0 LIMIT 1")
      .get();
    return any?.id || "u1";
  }

  /** Cocokkan daftar attendees Google Calendar ke member internal (berdasarkan email). */
  _syncAttendeesFromGoogle(agendaId, attendees) {
    if (!Array.isArray(attendees) || attendees.length === 0) return;
    const emails = [
      ...new Set(
        attendees
          .map((a) => String(a?.email || "").trim().toLowerCase())
          .filter(Boolean)
      ),
    ];
    if (emails.length === 0) return;
    const ph = emails.map(() => "?").join(",");
    const matched = this.db
      .prepare(
        `SELECT id, LOWER(TRIM(COALESCE(email, ''))) AS em
         FROM members
         WHERE COALESCE(is_active, 1) = 1
           AND COALESCE(is_bot, 0) = 0
           AND LOWER(TRIM(COALESCE(email, ''))) IN (${ph})`
      )
      .all(...emails);
    if (matched.length === 0) return;
    const ins = this.db.prepare(
      "INSERT OR IGNORE INTO calendar_agenda_participants (agenda_id, member_id, rsvp_status) VALUES (?, ?, 'pending')"
    );
    for (const m of matched) {
      ins.run(agendaId, m.id);
    }
  }

  /**
   * Arah 2: Tarik event dari Google Calendar -> Nyala Workspace.
   * Menggunakan window sync berbasis `singleEvents=true` + `timeMin` (-90 hari) + `timeMax` (+365 hari)
   * agar event tunggal maupun berulang (recurring) tertarik lengkap tanpa bentrok `syncToken`
   * dan tanpa infinite expansion.
   */
  async syncFromGoogle({ full = false } = {}) {
    if (this._syncing) return { ok: true, skipped: true, reason: "already_syncing" };
    const cfg = this.getConfig();
    if (!cfg.service_account_email || !cfg.private_key) {
      throw new Error("Service Account Google belum dikonfigurasi");
    }

    this._syncing = true;
    const stats = { created: 0, updated: 0, deleted: 0, skipped: 0, fetched: 0 };
    try {
      const calEnc = encodeURIComponent(cfg.calendar_id);
      const todayIso = DateTimeWib.todayIso();
      const minDate = DateTimeWib.addDays(todayIso, -90);
      const maxDate = DateTimeWib.addDays(todayIso, 365);

      let nextPageToken = null;
      const allItems = [];
      let pageGuard = 0;

      do {
        pageGuard += 1;
        if (pageGuard > 40) break; // pengaman maks 10.000 event
        const qs = new URLSearchParams({
          singleEvents: "true",
          showDeleted: "true",
          maxResults: "250",
          timeMin: `${minDate}T00:00:00+07:00`,
          timeMax: `${maxDate}T23:59:59+07:00`,
        });
        if (nextPageToken) qs.set("pageToken", nextPageToken);

        const res = await this.gcalFetch(`/calendars/${calEnc}/events?${qs.toString()}`, { cfg });
        if (!res.ok) {
          throw new Error(res.data?.error?.message || `Google Calendar HTTP ${res.status}`);
        }
        if (Array.isArray(res.data?.items)) allItems.push(...res.data.items);
        nextPageToken = res.data?.nextPageToken || null;
      } while (nextPageToken);

      stats.fetched = allItems.length;
      const defaultCreator = this._getDefaultCreatorId();
      // Selalu masuk sebagai agenda pribadi Helpdesk (scope = 'personal', tanpa broadcast ke semua orang)
      // agar Helpdesk dapat mengorganisir peserta & cakupan secara manual.
      const defaultScope = "personal";
      const now = Date.now();

      for (const ev of allItems) {
        if (!ev?.id) continue;
        const existing = this.db
          .prepare("SELECT * FROM calendar_agendas WHERE google_event_id = ?")
          .get(ev.id);

        // Event dihapus / dibatalkan di Google Calendar
        if (ev.status === "cancelled") {
          if (existing) {
            this.db.prepare("DELETE FROM calendar_agendas WHERE id = ?").run(existing.id);
            hapusNotifikasiAgenda(existing, this.db);
            stats.deleted += 1;
          }
          continue;
        }

        // Etag sama & bukan full sync -> tidak ada perubahan, hindari overwrite
        if (!full && existing && ev.etag && existing.google_etag === ev.etag) {
          stats.skipped += 1;
          continue;
        }

        // Parse waktu mulai & selesai (WIB)
        let startDate = null;
        let endDate = null;
        let startTime = null;
        let endTime = null;

        if (ev.start?.date) {
          // All-day event (Google end.date eksklusif -> kurangi 1 hari)
          startDate = ev.start.date;
          const rawEnd = ev.end?.date ? DateTimeWib.addDays(ev.end.date, -1) : startDate;
          endDate = rawEnd >= startDate ? rawEnd : startDate;
        } else if (ev.start?.dateTime) {
          const st = isoToWibParts(ev.start.dateTime);
          const et = ev.end?.dateTime ? isoToWibParts(ev.end.dateTime) : null;
          if (!st) continue;
          startDate = st.date;
          startTime = st.time;
          endDate = et && et.date >= startDate ? et.date : startDate;
          endTime = et ? et.time : null;
        } else {
          continue;
        }

        const title = String(ev.summary || "(Tanpa judul)").trim().slice(0, 200);
        const description = String(ev.description || "").trim();
        const location = String(ev.location || "").trim();
        const onlineLink = extractOnlineLink(ev);

        if (existing) {
          // Pertahankan scope & peserta yang sudah diorganisir manual oleh Helpdesk
          this.db
            .prepare(
              `UPDATE calendar_agendas
               SET title = ?, description = ?, start_date = ?, end_date = ?,
                   start_time = ?, end_time = ?, location = ?,
                   online_link = COALESCE(NULLIF(?, ''), online_link),
                   google_etag = ?, google_synced_at = ?, updated_at = ?
               WHERE id = ?`
            )
            .run(
              title,
              description,
              startDate,
              endDate,
              startTime,
              endTime,
              location,
              onlineLink,
              ev.etag || null,
              now,
              now,
              existing.id
            );
          stats.updated += 1;
        } else {
          // Cek apakah ini event yang sebenarnya dibuat oleh Nyala Workspace (via extendedProperties)
          const nyalaId = ev.extendedProperties?.private?.nyala_agenda_id;
          if (nyalaId) {
            const byId = this.db.prepare("SELECT id FROM calendar_agendas WHERE id = ?").get(nyalaId);
            if (byId) {
              this.db
                .prepare("UPDATE calendar_agendas SET google_event_id = ?, google_etag = ?, google_synced_at = ? WHERE id = ?")
                .run(ev.id, ev.etag || null, now, byId.id);
              stats.skipped += 1;
              continue;
            }
          }

          const newId = `ag_${uid()}_${now.toString(36)}`;
          this.db
            .prepare(
              `INSERT INTO calendar_agendas
                 (id, title, description, start_date, end_date, start_time, end_time,
                  location, color, scope, created_by, created_at, updated_at,
                  category, online_link, attendance_type, rsvp_deadline, preparation,
                  google_event_id, google_etag, google_synced_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, '#2F5BEA', ?, ?, ?, ?, 'Meeting', ?, 'optional', NULL, '', ?, ?, ?)`
            )
            .run(
              newId,
              title,
              description,
              startDate,
              endDate,
              startTime,
              endTime,
              location,
              defaultScope,
              defaultCreator,
              now,
              now,
              onlineLink,
              ev.id,
              ev.etag || null,
              now
            );
          stats.created += 1;
        }
      }

      this.db
        .prepare(
          `UPDATE gcal_config
           SET sync_token = NULL,
               last_sync_at = ?, last_sync_status = 'ok', last_sync_error = NULL
           WHERE id = 'default'`
        )
        .run(now);

      console.log(
        `[gcal] syncFromGoogle selesai (${cfg.calendar_id}): fetched=${stats.fetched}, created=${stats.created}, updated=${stats.updated}, deleted=${stats.deleted}, skipped=${stats.skipped}`
      );
      return { ok: true, ...stats };
    } catch (err) {
      const msg = String(err.message || err).slice(0, 300);
      this.db
        .prepare("UPDATE gcal_config SET last_sync_at = ?, last_sync_status = 'error', last_sync_error = ? WHERE id = 'default'")
        .run(Date.now(), msg);
      throw err;
    } finally {
      this._syncing = false;
    }
  }

  /** Sinkronisasi 1 arah: hanya tarik dari Google Calendar -> Nyala Workspace (tidak push balik ke Google). */
  async syncBidirectional({ full = false } = {}) {
    const pullRes = await this.syncFromGoogle({ full });
    return { ...pullRes, pushed: 0 };
  }

  /** Jalankan scheduler polling incremental Google Calendar (cek setiap menit, jalan sesuai interval). */
  startScheduler() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      try {
        const cfg = this.getConfig();
        if (!cfg.enabled || !cfg.service_account_email || !cfg.private_key) return;
        const intervalMs = Math.max(1, Number(cfg.sync_interval_minutes) || 2) * 60 * 1000;
        const last = Number(cfg.last_sync_at || 0);
        if (Date.now() - last >= intervalMs) {
          this.syncFromGoogle().catch((err) => {
            console.error("[gcal] scheduled sync gagal:", err.message || err);
          });
        }
      } catch {
        /* non-blocking */
      }
    }, 60 * 1000);
    this._timer.unref?.();
  }
}

export const googleCalendarService = new GoogleCalendarService();
