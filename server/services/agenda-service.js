/**
 * AgendaService (OOP) — Single Source of Truth untuk seluruh logika Agenda & RSVP:
 * - Deteksi agenda sudah terlewat & terkunci (tanggal & jam WIB)
 * - Format agenda beserta peserta, ringkasan RSVP, my_rsvp, can_rsvp, can_edit, is_locked
 * - Query agenda bulanan (Kalender), daftar agenda (#agenda), dan agenda mendatang (#tugas-saya)
 */
import { db as defaultDb } from "../db/connection.js";
import { DateTimeWib } from "../lib/waktu-wib.js";
import { MemberService } from "./member-service.js";

export const AGENDA_CATEGORIES = ["Meeting", "Kegiatan kantor", "Event", "Pelatihan", "Lainnya"];

export class AgendaService {
  constructor(database = defaultDb) {
    this.db = database;
    this.members = new MemberService(database);
  }

  /** Cek apakah agenda sudah melewati batas tanggal/jam berakhirnya (WIB). */
  isLocked(agenda, today = DateTimeWib.todayIso(), nowTime = DateTimeWib.nowTimeHHMM()) {
    if (!agenda?.start_date) return false;
    const end = agenda.end_date && agenda.end_date >= agenda.start_date ? agenda.end_date : agenda.start_date;
    if (end < today) return true;
    if (end === today) {
      const batasJam = agenda.end_time || agenda.start_time;
      if (batasJam && batasJam < nowTime) return true;
    }
    return false;
  }

  /** Daftar ID anggota aktif internal (non-bot, non-eksternal). */
  getActiveInternalMemberIds() {
    return this.members.getActiveInternalIds();
  }

  /** Lengkapi array agenda dengan peserta, ringkasan RSVP, status kunci, dan izin user. */
  formatWithParticipants(agendaRows, currentUser) {
    if (!Array.isArray(agendaRows) || !agendaRows.length) return [];

    const ids = agendaRows.map((a) => a.id);
    const ph = ids.map(() => "?").join(",");
    const parts = this.db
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
      (map[r.agenda_id] ||= []).push({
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
    const today = DateTimeWib.todayIso();
    const nowTime = DateTimeWib.nowTimeHHMM();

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

      const locked = this.isLocked(a, today, nowTime);
      const alreadyResponded = Boolean(
        myPart && (myPart.rsvp_status === "attending" || myPart.rsvp_status === "declined")
      );
      const canRsvp = !locked && !alreadyResponded && Boolean(myPart || a.scope === "all");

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
        is_locked: locked,
        can_rsvp: canRsvp,
        can_edit: !locked && (isAdmin || String(a.created_by) === myId),
        can_delete: isAdmin || (!locked && String(a.created_by) === myId),
      };
    });
  }

  /** Ambil 1 agenda terformat berdasarkan ID. */
  getByIdFormatted(agendaId, currentUser) {
    const row = this.db
      .prepare(
        `SELECT a.*, m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM calendar_agendas a
         LEFT JOIN members m ON a.created_by = m.id
         WHERE a.id = ?`
      )
      .get(agendaId);
    if (!row) return null;
    return this.formatWithParticipants([row], currentUser)[0];
  }

  /** Ambil agenda dalam rentang bulan tertentu (untuk halaman Kalender). */
  getForMonth(monthStart, monthEnd, currentUser) {
    const userId = currentUser.id;
    const rows = this.db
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
    return this.formatWithParticipants(rows, currentUser);
  }

  /** Ambil daftar agenda untuk halaman #agenda (scope: 'mine' | 'all'). */
  getListForUser(scope, currentUser) {
    const userId = currentUser.id;
    const rows = this.db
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

    const formatted = this.formatWithParticipants(rows, currentUser);
    if (scope !== "mine") return formatted;

    return formatted.filter(
      (ag) =>
        String(ag.created_by) === String(userId) ||
        ag.participants.some((p) => String(p.id) === String(userId)) ||
        ag.scope === "all"
    );
  }

  /** Ambil agenda mendatang (default 14 hari ke depan) untuk halaman Tugas Saya, mengecualikan yang sudah lewat. */
  getUpcomingForUser(currentUser, daysAhead = 14) {
    const userId = currentUser.id;
    const today = DateTimeWib.todayIso();
    const limitDate = DateTimeWib.addDays(today, daysAhead);

    const rows = this.db
      .prepare(
        `SELECT DISTINCT a.*,
           m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
         FROM calendar_agendas a
         LEFT JOIN members m ON a.created_by = m.id
         LEFT JOIN calendar_agenda_participants p ON p.agenda_id = a.id
         WHERE COALESCE(a.end_date, a.start_date) >= ?
           AND a.start_date <= ?
           AND (a.created_by = ? OR a.scope = 'all' OR p.member_id = ?)
         ORDER BY a.start_date ASC, COALESCE(a.start_time, '99:99') ASC, a.created_at ASC`
      )
      .all(today, limitDate, userId, userId);

    return this.formatWithParticipants(rows, currentUser).filter(
      (ag) => !ag.is_locked && ag.my_rsvp?.status !== "declined"
    );
  }
}

export const agendaService = new AgendaService();
