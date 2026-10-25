import { db } from "./connection.js";
import { uid } from "../utils.js";
import { SESSION_TTL } from "../config.js";
import { getMember, massageMember } from "./members.js";

export function createSession(memberId, impersonatedBy = null) {
  const m = getMember(memberId);
  if (!m) throw new Error("member not found");
  const id = uid();
  const now = Date.now();
  db.prepare("INSERT INTO sessions (id, member_id, created_at, expires_at, impersonated_by) VALUES (?, ?, ?, ?, ?)").run(id, memberId, now, now + SESSION_TTL, impersonatedBy);
  return id;
}

export function getSession(sid) {
  if (!sid) return null;
  const row = db.prepare(`
    SELECT s.*, m.*, d.name division_name, d.color division_color
    FROM sessions s JOIN members m ON m.id = s.member_id
    LEFT JOIN divisions d ON d.id = m.division_id
    WHERE s.id = ? AND s.expires_at > ?`).get(sid, Date.now());
  if (!row) return null;
  const user = massageMember(row);
  // Field pribadi: hanya untuk sesi sendiri, tidak ikut list members
  user.email = row.email ?? null;
  user.notif_deadline_days = row.notif_deadline_days ?? null;
  if (row.impersonated_by) {
    user.impersonated_by = row.impersonated_by;
  }

  // Add user permissions based on role
  // Admin and helpdesk have all permissions
  if (user.is_admin || user.role === 'helpdesk') {
    user.permissions = ['*']; // Wildcard for all permissions
  } else {
    // Get role permissions from database
    const roleRow = db.prepare("SELECT id FROM roles WHERE key = ?").get(user.role);
    if (roleRow) {
      const perms = db.prepare(`
        SELECT p.module, p.action
        FROM role_permissions rp
        JOIN permissions p ON rp.permission_id = p.id
        WHERE rp.role_id = ?
      `).all(roleRow.id);
      user.permissions = perms.map(p => `${p.module}.${p.action}`);
    } else {
      user.permissions = [];
    }
  }

  return user;
}

export function deleteSession(sid) {
  if (!sid) return;
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sid);
}

/**
 * Hapus sesi kedaluwarsa. Tanpa ini tabel sessions menumpuk (ditemukan 73
 * baris mati saat audit) dan setiap GET /api/session tetap harus memindainya.
 */
export function pruneSessions() {
  const info = db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  return info.changes ?? 0;
}
