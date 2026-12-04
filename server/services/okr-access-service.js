/**
 * OkrAccessService (OOP) — Single Source of Truth untuk seluruh aturan izin OKR di backend:
 * - isAssignedToKr(kr, user): apakah user adalah leader atau assignee (utama/tambahan) pada KR
 * - canCheckinKr(kr, user): Check-in HANYA boleh dilakukan pada OKR yang di-assignee/dipimpin oleh user
 * - canManageInitiative(initiative, kr, user): izin mengelola/centang initiative & subtugas
 */
import { db as defaultDb } from "../db/connection.js";
import { adalahDireksi } from "../lib/direksi.js";

export class OkrAccessService {
  constructor(database = defaultDb) {
    this.db = database;
  }

  /** Cek apakah user adalah admin, helpdesk, atau HR. */
  isPrivileged(user) {
    if (!user) return false;
    const role = String(user.role || "").toLowerCase();
    return Boolean(user.is_admin || role === "helpdesk" || Number(user.is_hr) === 1);
  }

  /** Cek apakah user adalah Direksi (final approver / role BoD). */
  isDireksi(user) {
    if (!user) return false;
    const role = String(user.role || "").toLowerCase();
    const level = String(user.level || "").toLowerCase();
    if (Number(user.is_direksi) === 1 || role === "bod" || level === "direksi") return true;
    return Boolean(this.db && user.id && adalahDireksi(this.db, user.id));
  }

  /** Cek apakah user berstatus Vice President (VP). */
  isVp(user) {
    if (!user) return false;
    const role = String(user.role || "").toLowerCase();
    const level = String(user.level || "").toLowerCase();
    return role === "vp" || level === "vice president" || level === "vp";
  }

  /**
   * Cek apakah KR berkaitan dengan VP & tim divisinya:
   * - Objective induk berada pada divisi VP, ATAU
   * - Leader / Assignee (utama atau tambahan) KR berasal dari divisi VP.
   */
  isVpTeamKr(kr, user) {
    if (!kr || !user?.id || !this.isVp(user)) return false;
    if (this.isAssignedToKr(kr, user)) return true;
    const divId = user.division_id ? String(user.division_id) : "";
    if (!divId || !this.db) return false;

    if (kr.division_id && String(kr.division_id) === divId) return true;

    if (kr.objective_id) {
      const obj =
        this.db.prepare("SELECT division_id, leader_id FROM okr_objectives WHERE id = ?").get(kr.objective_id) ||
        this.db.prepare("SELECT division_id, leader_id FROM okr_yearly_objectives WHERE id = ?").get(kr.objective_id);
      if (obj) {
        if (String(obj.division_id || "") === divId) return true;
        if (String(obj.leader_id || "") === String(user.id)) return true;
      }
    }

    const memberIds = new Set();
    if (kr.leader_id) memberIds.add(String(kr.leader_id));
    if (kr.assignee_id) memberIds.add(String(kr.assignee_id));
    const extras = this.db
      .prepare("SELECT member_id FROM okr_kr_assignees WHERE kr_id = ?")
      .all(kr.id);
    for (const r of extras) {
      if (r.member_id) memberIds.add(String(r.member_id));
    }
    if (memberIds.size === 0) return false;

    const ph = [...memberIds].map(() => "?").join(",");
    const inDiv = this.db
      .prepare(`SELECT 1 FROM members WHERE id IN (${ph}) AND division_id = ? LIMIT 1`)
      .get(...memberIds, divId);
    return Boolean(inDiv);
  }

  /** Cek apakah user adalah leader atau assignee (utama/tambahan) pada KR. */
  isAssignedToKr(kr, user) {
    if (!kr || !user?.id) return false;
    const uid = String(user.id);
    if (String(kr.leader_id || "") === uid) return true;
    if (String(kr.assignee_id || "") === uid) return true;
    if (!this.db) return false;
    const extra = this.db
      .prepare("SELECT 1 FROM okr_kr_assignees WHERE kr_id = ? AND member_id = ?")
      .get(kr.id, user.id);
    return Boolean(extra);
  }

  /** Aturan Check-in: boleh untuk OKR yang di-assignee/dipimpin user, atau Direksi & VP. */
  canCheckinKr(kr, user) {
    return this.isAssignedToKr(kr, user) || this.isDireksi(user) || this.isVp(user);
  }

  /** Izin mengelola/centang initiative atau subtugas (admin/HR/Direksi/VP/akses KR/pemilik item). */
  canManageInitiative(initiative, kr, user) {
    if (!user?.id) return false;
    if (this.isPrivileged(user) || this.isDireksi(user) || this.isVp(user)) return true;
    if (kr && this.isAssignedToKr(kr, user)) return true;
    if (!initiative) return false;
    const uid = String(user.id);
    if (String(initiative.leader_id || "") === uid) return true;
    if (String(initiative.assignee_id || "") === uid) return true;
    if (String(initiative.created_by || "") === uid) return true;
    if (this.db) {
      const collab = this.db
        .prepare("SELECT 1 FROM okr_initiative_collaborators WHERE initiative_id = ? AND member_id = ?")
        .get(initiative.id, user.id);
      if (collab) return true;
    }
    return false;
  }
}

export const okrAccessService = new OkrAccessService();
