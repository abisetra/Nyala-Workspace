import { db } from "./connection.js";

export function getMember(id) {
  return db.prepare(`SELECT m.*, d.name division_name, d.color division_color
    FROM members m LEFT JOIN divisions d ON d.id = m.division_id
    WHERE m.id = ?`).get(id) || null;
}

export function listMembers({ includeBot = true } = {}) {
  // Jangan pernah ikutkan password_hash: fungsi ini dipakai endpoint publik
  // GET /api/members (dibutuhkan render dashboard sebelum login).
  const rows = db.prepare(`SELECT m.*, d.name division_name, d.color division_color
    FROM members m LEFT JOIN divisions d ON d.id = m.division_id
    ORDER BY m.is_bot DESC, m.name`).all();
  return rows
    .filter((m) => includeBot || m.is_bot !== 1)
    .map(({ password_hash, ...m }) => m);
}

export function listDivisions() {
  return db.prepare("SELECT d.*, (SELECT COUNT(*) FROM members m WHERE m.division_id = d.id) member_count FROM divisions d ORDER BY d.name").all();
}


// Shape any member-like row into the canonical client-facing object. Accepts
// either flat columns or a prefixed set (e.g. "author_name" when joined from
// a comments row) via the optional `prefix` argument.
export function massageMember(m, prefix = "") {
  const role = m[prefix + "role"] || m.role || "staff";
  const rawIsAdmin = m.is_admin ?? (m[prefix + "is_admin"] ?? 0);
  return {
    id: m[prefix + "id"],
    name: m[prefix + "name"],
    short: m[prefix + "short"],
    init: m[prefix + "init"],
    color: m[prefix + "color"],
    level: m[prefix + "level"] || m.level || "Staff",
    division_id: m.division_id ?? m[prefix + "division_id"] ?? null,
    division_name: m[prefix + "division_name"] ?? m.division_name ?? null,
    division_color: m[prefix + "division_color"] ?? m.division_color ?? null,
    is_bot: m.is_bot ?? (m[prefix + "is_bot"] ?? 0),
    // HR: boleh mengelola periode & master OKR serta mengedit semua KR.
    is_hr: Number(m.is_hr ?? m[prefix + "is_hr"] ?? 0),
    // Perdin: NIK untuk rekap Finance & penanda fungsi Finance.
    employee_id: m.employee_id ?? m[prefix + "employee_id"] ?? null,
    is_finance: Number(m.is_finance ?? m[prefix + "is_finance"] ?? 0),
    // Akun eksternal (mitra/vendor): hanya modul Workspace. Tidak berlaku untuk
    // admin/helpdesk (lihat aksesEksternal di middleware/auth.js).
    is_external: Number(m.is_external ?? m[prefix + "is_external"] ?? 0),
    // Helpdesk adalah kasta tertinggi -> selalu dianggap admin, supaya
    // pengecekan lama yang hanya membaca is_admin tidak salah menolak akses.
    is_admin: rawIsAdmin || role === "helpdesk" ? 1 : 0,
    // Level = satu-satunya konsep akses+jabatan. `role` adalah key level.
    level_key: role,
    role,
  };
}
