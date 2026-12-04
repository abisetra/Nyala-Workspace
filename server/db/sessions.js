import { randomBytes } from "node:crypto";
import { db } from "./connection.js";
import { SESSION_TTL } from "../config.js";
import { getMember, massageMember } from "./members.js";
import { adalahDireksi } from "../lib/direksi.js";

const PANJANG_ID_SESI = 43; // 32 byte base64url

function buatIdSesi() {
  return randomBytes(32).toString("base64url");
}

export function createSession(memberId, impersonatedBy = null) {
  const m = getMember(memberId);
  if (!m) throw new Error("member not found");
  // 256 bit dari CSPRNG. Sebelumnya uid() = 7 karakter Math.random (±36 bit)
  // yang bisa ditebak.
  const id = buatIdSesi();
  const now = Date.now();
  db.prepare("INSERT INTO sessions (id, member_id, created_at, expires_at, impersonated_by) VALUES (?, ?, ?, ?, ?)").run(id, memberId, now, now + SESSION_TTL, impersonatedBy);
  return id;
}

// Statement disiapkan sekali, bukan tiap panggilan (getSession dipanggil di
// setiap request dan setiap putaran polling) — tetapi baru saat PERTAMA dipakai.
// Menyiapkannya saat modul dimuat membuat server gagal start di database yang
// masih kosong (BUG-06: "no such table: sessions"), karena modul ini di-import
// sebelum initDb() di app.js sempat membuat tabelnya.
let stmtSesi = null;
function ambilStmtSesi() {
  stmtSesi ??= db.prepare(`
    SELECT s.*, m.*, d.name division_name, d.color division_color
    FROM sessions s JOIN members m ON m.id = s.member_id
    LEFT JOIN divisions d ON d.id = m.division_id
    WHERE s.id = ? AND s.expires_at > ?`);
  return stmtSesi;
}

export function getSession(sid) {
  if (!sid) return null;
  const row = ambilStmtSesi().get(sid, Date.now());
  if (!row) return null;
  const user = massageMember(row);
  // Field pribadi: hanya untuk sesi sendiri, tidak ikut list members
  user.email = row.email ?? null;
  user.notif_deadline_days = row.notif_deadline_days ?? null;
  user.is_direksi = adalahDireksi(db, user.id) || String(user.role || "").toLowerCase() === "bod" ? 1 : 0;
  if (row.impersonated_by) {
    user.impersonated_by = row.impersonated_by;
  }

  // Add user permissions based on role
  // Admin and helpdesk have all permissions
  if (user.is_admin || user.role === 'helpdesk') {
    user.permissions = ['*']; // Wildcard for all permissions
    user.is_external = 0; // penanda eksternal tidak berlaku untuk admin/helpdesk
  } else if (user.is_external) {
    // Akun eksternal: hanya workspace, apa pun plotting level-nya.
    user.permissions = ['pm_workspace.view'];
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

/**
 * Cabut sesi berformat lama (ID pendek dari Math.random). Idempoten: setelah
 * dijalankan sekali saat rilis 2.2.1, tidak ada lagi baris yang cocok.
 * Akibatnya semua pengguna perlu login ulang satu kali.
 */
export function cabutSesiLama() {
  const info = db.prepare("DELETE FROM sessions WHERE length(id) < ?").run(PANJANG_ID_SESI);
  return info.changes ?? 0;
}

/** Hapus semua sesi milik anggota, kecuali satu sesi yang sedang dipakai. */
export function cabutSesiLain(memberId, kecualiSid = null) {
  const info = db
    .prepare("DELETE FROM sessions WHERE member_id = ? AND id IS NOT ?")
    .run(memberId, kecualiSid);
  return info.changes ?? 0;
}
