import { db } from "./connection.js";

export function getMember(id) {
  return db.prepare(`SELECT m.*, d.name division_name, d.color division_color
    FROM members m LEFT JOIN divisions d ON d.id = m.division_id
    WHERE m.id = ?`).get(id) || null;
}

export function listMembers({ includeBot = true, includeInactive = false } = {}) {
  // Jangan pernah ikutkan password_hash: fungsi ini dipakai endpoint publik
  // GET /api/members (dibutuhkan render dashboard sebelum login).
  const rows = db.prepare(`SELECT m.*, d.name division_name, d.color division_color
    FROM members m LEFT JOIN divisions d ON d.id = m.division_id
    ORDER BY m.is_bot DESC, m.name`).all();
  return rows
    .filter((m) => (includeBot || m.is_bot !== 1) && (includeInactive || Number(m.is_active ?? 1) === 1))
    .map(({ password_hash, ...m }) => m);
}

export function listDivisions() {
  return db.prepare("SELECT d.*, (SELECT COUNT(*) FROM members m WHERE m.division_id = d.id AND m.is_bot = 0 AND COALESCE(m.is_active, 1) = 1) member_count FROM divisions d ORDER BY d.name").all();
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
    // Status aktif karyawan: 1 = aktif, 0 = nonaktif (riwayat tetap tersimpan,
    // tidak dapat dipilih untuk pengajuan baru dan tidak bisa login).
    is_active: Number(m.is_active ?? m[prefix + "is_active"] ?? 1),
    // Helpdesk adalah kasta tertinggi -> selalu dianggap admin, supaya
    // pengecekan lama yang hanya membaca is_admin tidak salah menolak akses.
    is_admin: rawIsAdmin || role === "helpdesk" ? 1 : 0,
    // Level = satu-satunya konsep akses+jabatan. `role` adalah key level.
    level_key: role,
    role,
  };
}

/**
 * Nama anggota EKSTERNAL di antara `ids` (kosong bila tidak ada). Dipakai
 * untuk menolak akun eksternal menjadi pihak di OKR, perjalanan dinas, dan DM:
 * akun eksternal hanya bagian dari modul Workspace.
 */
export function namaEksternal(ids) {
  const unik = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!unik.length) return [];
  return db
    .prepare(
      `SELECT name FROM members
        WHERE id IN (${unik.map(() => "?").join(",")})
          AND COALESCE(is_external, 0) = 1 AND is_admin = 0 AND role <> 'helpdesk'`
    )
    .all(...unik)
    .map((r) => r.name);
}

/**
 * Nama anggota NONAKTIF di antara `ids` (kosong bila semua aktif). Dipakai
 * untuk mencegah karyawan nonaktif dipilih dalam pengajuan perjalanan dinas
 * baru sambil tetap menjaga riwayat penugasan lama.
 */
export function namaNonaktif(ids) {
  const unik = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!unik.length) return [];
  return db
    .prepare(
      `SELECT name FROM members
        WHERE id IN (${unik.map(() => "?").join(",")})
          AND COALESCE(is_active, 1) = 0`
    )
    .all(...unik)
    .map((r) => r.name);
}

/**
 * Keterlibatan anggota yang masih berjalan di OKR dan perjalanan dinas.
 * Dipakai sebelum menandai anggota sebagai eksternal: tugasnya harus dialihkan
 * dulu, karena akun eksternal tidak boleh tampil di modul tersebut.
 * Mengembalikan daftar kalimat (kosong bila bebas).
 */
export function keterlibatanAktif(memberId) {
  const hasil = [];
  const hitung = (sql, ...p) => db.prepare(sql).get(...p).n;
  const krBulanan = hitung(
    `SELECT COUNT(DISTINCT kr.id) n FROM okr_key_results kr
       JOIN okr_objectives o ON o.id = kr.objective_id
       JOIN okr_periods p ON p.id = o.period_id
       LEFT JOIN okr_kr_assignees a ON a.kr_id = kr.id AND a.member_id = ?
      WHERE p.status = 'active' AND (kr.leader_id = ? OR a.member_id IS NOT NULL)`,
    memberId, memberId
  );
  const krTahunan = hitung(
    `SELECT COUNT(DISTINCT kr.id) n FROM okr_yearly_key_results kr
       JOIN okr_yearly_objectives o ON o.id = kr.objective_id
       JOIN okr_yearly_periods p ON p.id = o.period_id
       LEFT JOIN okr_yearly_kr_assignees a ON a.kr_id = kr.id AND a.member_id = ?
      WHERE p.status = 'active' AND (kr.leader_id = ? OR a.member_id IS NOT NULL)`,
    memberId, memberId
  );
  const perdin = hitung(
    `SELECT COUNT(*) n FROM travel_requests r
      WHERE r.deleted_at IS NULL AND r.status NOT IN ('completed', 'rejected', 'cancelled')
        AND (r.pic_id = ? OR r.vp_project_id = ?
             OR EXISTS (SELECT 1 FROM travel_participants tp WHERE tp.request_id = r.id AND tp.member_id = ?))`,
    memberId, memberId, memberId
  );
  if (krBulanan) hasil.push(`${krBulanan} Key Result bulanan pada periode aktif`);
  if (krTahunan) hasil.push(`${krTahunan} Key Result tahunan pada periode aktif`);
  if (perdin) hasil.push(`${perdin} pengajuan perjalanan dinas yang masih berjalan`);
  return hasil;
}
