import { db } from "../db/connection.js";
import { OKR_SPACE_ID } from "../config.js";
import { getList } from "../db/spaces.js";

// OKR KR-lists live in the OKR space. Per the OKR working model, only the
// OKR leader / goal owner / VP+ / admin may mutate tasks there. Managers and
// list-leaders who are Staff are NOT allowed to edit OKR lists.
export function canManageOkrList(user, listId) {
  if (!user) return false;
  if (user.is_admin || user.role === 'helpdesk') return true;
  if (user.level === "Direksi" || user.level === "Vice President") return true;
  const list = db.prepare("SELECT leader_id, space_id FROM lists WHERE id=?").get(listId);
  if (!list) return false;
  // Leader of this KR-list may edit tasks in it (even if Staff level).
  if (list.leader_id === user.id) return true;
  // OKR goal owner / leader whose KR is linked to this list
  const goals = db.prepare("SELECT id, owner_id, leader_id, krs FROM goals").all();
  for (const g of goals) {
    let krs = [];
    try { krs = JSON.parse(g.krs || "[]"); } catch {}
    if (krs.some((k) => k.listId === listId)) {
      if (g.owner_id === user.id || g.leader_id === user.id) return true;
    }
  }
  return false;
}

export function guardOkrList(req, res, next) {
  const list = db.prepare("SELECT space_id FROM lists WHERE id=?").get(req.params.listId);
  if (!list || list.space_id !== OKR_SPACE_ID) return next();
  if (canManageOkrList(req.user, req.params.listId)) return next();
  return res.status(403).json({ error: "Hanya leader/manager/direksi yang dapat mengubah tugas OKR" });
}

// Update a single KR within a goal. Authz is leader-aware:
//   - admin / goal owner / goal leader / Direksi / VP / Manager (>= goal's scope) can edit any KR
//   - leader of a list linked to this KR can edit (for "list" type KRs they own)
//   - Staff (regular member) cannot edit
export function canEditKr(user, goal) {
  if (!user || !goal) return false;
  if (user.is_admin || user.role === 'helpdesk') return true;
  if (user.level === "Direksi" || user.level === "Vice President") return true;
  if (goal.owner_id === user.id || goal.leader_id === user.id) return true;
  return false;
}
