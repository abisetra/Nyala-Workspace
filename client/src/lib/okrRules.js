/**
 * okrRules.js — Single Source of Truth untuk aturan izin OKR & format tampilan Leader/Assignee:
 * - Check-in hanya diperbolehkan untuk OKR yang di-assignee (atau dipimpin) oleh user login.
 * - Urutan tampilan selalu konsisten: Leader di kiri, lalu Assignee di kanan.
 */

/** Ambil daftar ID assignee pada KR (mendukung format array maupun string comma-separated). */
export function extractKrAssigneeIds(kr) {
  if (!kr) return [];
  const ids = new Set();
  if (kr.assignee_id) ids.add(String(kr.assignee_id));
  if (Array.isArray(kr.assignees)) {
    kr.assignees.forEach((a) => {
      const id = typeof a === "object" ? a?.id : a;
      if (id) ids.add(String(id));
    });
  }
  if (typeof kr.assignee_ids === "string" && kr.assignee_ids) {
    kr.assignee_ids.split(",").filter(Boolean).forEach((id) => ids.add(String(id).trim()));
  }
  return [...ids];
}

/** Cek apakah user login adalah assignee atau leader pada Key Result ini (syarat wajib Check-in). */
export function isAssignedKr(kr, user) {
  if (!kr || !user?.id) return false;
  const uid = String(user.id);
  if (kr.leader_id && String(kr.leader_id) === uid) return true;
  return extractKrAssigneeIds(kr).includes(uid);
}

/** Cek apakah user boleh mengelola initiative/subtugas di dalam KR (assignee/leader atau admin/HR/helpdesk). */
export function canInteractKr(kr, user) {
  if (!kr || !user?.id) return false;
  if (isAssignedKr(kr, user)) return true;
  const role = String(user.role || "").toLowerCase();
  return Boolean(user.is_admin || role === "helpdesk" || Number(user.is_hr) === 1);
}

/** Cek apakah user boleh mencentang/mengedit 1 item Initiative/Subtugas (punya akses KR atau pemilik item). */
export function canManageInitiativeItem(item, user, hasKrAccess = false) {
  if (hasKrAccess) return true;
  const uid = String(user?.id || "");
  if (!uid || !item) return false;
  if (String(item.leader_id || "") === uid) return true;
  if (String(item.assignee_id || "") === uid) return true;
  if (String(item.created_by || "") === uid) return true;
  if (Array.isArray(item.assignee_ids) && item.assignee_ids.map(String).includes(uid)) return true;
  return false;
}

/** Format string "Leader <Nama> · <Assignees>" dengan urutan konsisten Leader selalu di kiri. */
export function formatLeaderAssignee(kr) {
  if (!kr) return "";
  const leader = kr.leader_short || kr.leader_name || "";
  const assignees = Array.isArray(kr.assignees)
    ? kr.assignees.map((a) => (typeof a === "object" ? a.short || a.name : a)).filter(Boolean).join(", ")
    : (kr.assignee_names || kr.assignee_shorts || "");

  const parts = [];
  if (leader) parts.push(`Leader ${leader}`);
  if (assignees) parts.push(assignees);
  return parts.join(" · ");
}
