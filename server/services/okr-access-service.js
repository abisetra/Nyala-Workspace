/**
 * OkrAccessService (OOP) — Single Source of Truth untuk seluruh aturan izin OKR di backend:
 * - isAssignedToKr(kr, user): apakah user adalah leader atau assignee (utama/tambahan) pada KR
 * - canCheckinKr(kr, user): Check-in HANYA boleh dilakukan pada OKR yang di-assignee/dipimpin oleh user
 * - canManageInitiative(initiative, kr, user): izin mengelola/centang initiative & subtugas
 */
import { db as defaultDb } from "../db/connection.js";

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

  /** Aturan ketat: Check-in HANYA boleh dilakukan pada OKR yang di-assignee/dipimpin oleh user. */
  canCheckinKr(kr, user) {
    return this.isAssignedToKr(kr, user);
  }

  /** Izin mengelola/centang initiative atau subtugas (admin/HR/akses KR/pemilik item). */
  canManageInitiative(initiative, kr, user) {
    if (!user?.id) return false;
    if (this.isPrivileged(user)) return true;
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
