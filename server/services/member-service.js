/**
 * MemberService (OOP) — Single Source of Truth untuk query & aturan anggota aktif internal.
 * Selalu mengecualikan akun bot, akun eksternal, dan karyawan non-aktif (is_active = 0)
 * agar semua modul (Agenda, Pengumuman, Achievement, Divisi Saya, OKR) konsisten.
 */
import { db as defaultDb } from "../db/connection.js";

export class MemberService {
  constructor(database = defaultDb) {
    this.db = database;
  }

  /** Fragmen SQL standar untuk menyaring anggota aktif internal. */
  static activeInternalClause(alias = "m") {
    const p = alias ? `${alias}.` : "";
    return `${p}is_bot = 0 AND COALESCE(${p}is_external, 0) = 0 AND COALESCE(${p}is_active, 1) = 1`;
  }

  /** Daftar seluruh ID anggota aktif internal. */
  getActiveInternalIds() {
    return this.db
      .prepare(`SELECT id FROM members WHERE ${MemberService.activeInternalClause("")}`)
      .all()
      .map((m) => m.id);
  }

  /** Daftar ID anggota aktif internal pada satu atau lebih divisi. */
  getActiveInternalIdsByDivisions(divisionIds) {
    const ids = [...new Set((Array.isArray(divisionIds) ? divisionIds : []).filter(Boolean).map(String))];
    if (!ids.length) return [];
    const ph = ids.map(() => "?").join(",");
    return this.db
      .prepare(
        `SELECT id FROM members
         WHERE division_id IN (${ph})
           AND ${MemberService.activeInternalClause("")}`
      )
      .all(...ids)
      .map((m) => m.id);
  }

  /** Daftar lengkap anggota aktif internal pada 1 divisi tertentu. */
  getActiveInternalForDivision(divisionId) {
    if (!divisionId) return [];
    return this.db
      .prepare(
        `SELECT m.id, m.name, m.short, m.init, m.color, m.jabatan, m.level, m.role, m.division_id
         FROM members m
         WHERE m.division_id = ?
           AND ${MemberService.activeInternalClause("m")}
         ORDER BY m.name ASC`
      )
      .all(divisionId);
  }

  /** Daftar semua divisi beserta jumlah anggota aktif internal per divisi. */
  getDivisionsWithActiveCounts() {
    return this.db
      .prepare(
        `SELECT d.id, d.name, d.color,
           (SELECT COUNT(*) FROM members m
             WHERE m.division_id = d.id AND ${MemberService.activeInternalClause("m")}) AS member_count
         FROM divisions d
         ORDER BY d.name ASC`
      )
      .all();
  }

  /** Daftar anggota aktif internal dengan nama divisi (opsional filter divisionIds atau memberIds). */
  getActiveInternalWithDivision({ divisionIds = null, memberIds = null } = {}) {
    if (Array.isArray(divisionIds)) {
      const ids = [...new Set(divisionIds.filter(Boolean).map(String))];
      if (!ids.length) return [];
      const ph = ids.map(() => "?").join(",");
      return this.db
        .prepare(
          `SELECT m.id, m.name, m.short, m.init, m.color, m.division_id, d.name AS division_name
           FROM members m
           LEFT JOIN divisions d ON m.division_id = d.id
           WHERE m.division_id IN (${ph}) AND ${MemberService.activeInternalClause("m")}
           ORDER BY m.name ASC`
        )
        .all(...ids);
    }

    if (Array.isArray(memberIds)) {
      const ids = [...new Set(memberIds.filter(Boolean).map(String))];
      if (!ids.length) return [];
      const ph = ids.map(() => "?").join(",");
      return this.db
        .prepare(
          `SELECT m.id, m.name, m.short, m.init, m.color, m.division_id, d.name AS division_name
           FROM members m
           LEFT JOIN divisions d ON m.division_id = d.id
           WHERE m.id IN (${ph}) AND COALESCE(m.is_active, 1) = 1
           ORDER BY m.name ASC`
        )
        .all(...ids);
    }

    return this.db
      .prepare(
        `SELECT m.id, m.name, m.short, m.init, m.color, m.division_id, d.name AS division_name
         FROM members m
         LEFT JOIN divisions d ON m.division_id = d.id
         WHERE ${MemberService.activeInternalClause("m")}
         ORDER BY m.name ASC`
      )
      .all();
  }
}

export const memberService = new MemberService();
