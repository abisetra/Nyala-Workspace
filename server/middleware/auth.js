import { SESSION_COOKIE, LEVEL_RANK } from "../config.js";
import { getSession } from "../db/sessions.js";
import { db } from "../db/connection.js";
import { okrAccessService } from "../services/okr-access-service.js";
import { getSetting } from "../db/settings.js";
import { namaEksternal } from "../db/members.js";
import { URUT_PERIODE } from "../lib/periode-urut.js";

// Best-effort session resolution: attaches `req.user` if a valid session
// cookie is present, otherwise leaves it null. Routes decide their own
// auth requirements via `requireAuth` / `requireAdmin` / `requireRoleAbove`.
export function attachSession(req, _res, next) {
  const sid = req.cookies?.[SESSION_COOKIE];
  req.user = sid ? getSession(sid) : null;
  next();
}

export function requireAuth(req, res, next) {
  // attachSession sudah mengisi req.user. Membaca sesi lagi di sini berarti
  // dua query per request (jalur polling) — cukup pakai hasil yang ada.
  if (req.user) return next();
  const sid = req.cookies?.[SESSION_COOKIE];
  const user = sid && getSession(sid);
  if (!user) return res.status(401).json({ error: "unauthorized" });
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (!req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "admin only" });
  }
  next();
}

export function requireAdminOrHelpdesk(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (!req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "admin or helpdesk only" });
  }
  next();
}

// Require the caller's level to be at least `min` (Staff < Manager < VP < Direksi).
export const requireRoleAbove = (min) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if ((LEVEL_RANK[req.user.level] ?? 0) < LEVEL_RANK[min]) return res.status(403).json({ error: "insufficient role" });
  next();
};

// ============================================================================
// PERIZINAN OKR
//
// Aturan (hasil diskusi dengan user):
//  - Periode restrukturisasi HANYA membatasi PENAMBAHAN / PENGHAPUSAN OBJECTIVE.
//  - Mengisi atau mengubah Qty Result / monitoring Key Result SELALU boleh,
//    tidak terpengaruh tanggal restrukturisasi.
//  - Tanggal restrukturisasi bersifat GLOBAL (system_settings), sama untuk
//    semua periode. Kolom okr_periods hanya dipakai sebagai fallback data lama.
// ============================================================================

const MANAGER_ROLES = ["helpdesk", "bod", "vp", "manager"];

/** Modul yang boleh diakses penuh oleh anggota bertanda HR. */
const HR_MODULES = ["okr_monthly", "okr_yearly", "master_okr", "monitoring"];

export function isHr(user) {
  return !!(user && (user.is_hr === 1 || user.is_hr === true || Number(user.is_hr) === 1));
}

/** Khusus HR atau helpdesk/admin — dipakai fitur raport OKR. */
export function requireHrOrHelpdesk(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (req.user.is_admin || req.user.role === "helpdesk" || isHr(req.user)) return next();
  return res.status(403).json({ error: "Khusus HR atau helpdesk" });
}

/** Admin/helpdesk atau anggota bertanda HR. */
export function requireAdminOrHr(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (req.user.is_admin || req.user.role === "helpdesk" || isHr(req.user)) return next();
  return res.status(403).json({ error: "khusus HR atau admin" });
}

function todayStr() {
  return new Date().toISOString().split("T")[0]; // YYYY-MM-DD
}

/** Jendela restrukturisasi aktif: global dulu, fallback ke kolom periode. */
export function getRestructureWindow() {
  const start = getSetting("okr_restructure_start");
  const end = getSetting("okr_restructure_end");
  if (start && end) return { start, end, source: "global" };

  const period = db
    .prepare(
      `SELECT restructure_start_date, restructure_end_date FROM okr_periods
       WHERE status = 'active' ${URUT_PERIODE} LIMIT 1`
    )
    .get();
  if (period?.restructure_start_date && period?.restructure_end_date) {
    return {
      start: period.restructure_start_date,
      end: period.restructure_end_date,
      source: "period",
    };
  }
  return null;
}

/** Status restrukturisasi untuk ditampilkan di UI. */
export function restructureStatus() {
  const win = getRestructureWindow();
  const today = todayStr();
  return {
    isRestructurePeriod: !!(win && today >= win.start && today <= win.end),
    restructure_start_date: win?.start ?? null,
    restructure_end_date: win?.end ?? null,
    source: win?.source ?? null,
    today,
  };
}

function isManager(req) {
  return !!(req.user?.is_admin || MANAGER_ROLES.includes(req.user?.role || "staff"));
}

/** Apakah user adalah LEADER dari KR (bukan sekadar assignee). */
function isKRLeader(userId, krId) {
  if (!krId) return false;
  const monthly = db
    .prepare("SELECT leader_id FROM okr_key_results WHERE id = ?")
    .get(krId);
  if (monthly) return String(monthly.leader_id || "") === String(userId);
  const yearly = db
    .prepare("SELECT leader_id FROM okr_yearly_key_results WHERE id = ?")
    .get(krId);
  return String(yearly?.leader_id || "") === String(userId);
}

/** Apakah user adalah leader/assignee dari KR pada req.params.id. */
function isKROwner(userId, krId) {
  if (!krId) return false;
  const monthly = db
    .prepare("SELECT leader_id FROM okr_key_results WHERE id = ?")
    .get(krId);
  const yearly = monthly
    ? null
    : db.prepare("SELECT leader_id FROM okr_yearly_key_results WHERE id = ?").get(krId);
  if ((monthly?.leader_id || yearly?.leader_id) === userId) return true;

  const inMonthly = db
    .prepare("SELECT COUNT(*) c FROM okr_kr_assignees WHERE kr_id = ? AND member_id = ?")
    .get(krId, userId);
  if (inMonthly && inMonthly.c > 0) return true;

  const inYearly = db
    .prepare("SELECT COUNT(*) c FROM okr_yearly_kr_assignees WHERE kr_id = ? AND member_id = ?")
    .get(krId, userId);
  return !!(inYearly && inYearly.c > 0);
}

function denyRestructure(res, win) {
  const range = win ? `${win.start} s/d ${win.end}` : "belum diatur admin";
  return res.status(403).json({
    error: `Menambah atau menghapus Objective hanya bisa dilakukan pada periode restrukturisasi (${range}).`,
    restructure_start_date: win?.start ?? null,
    restructure_end_date: win?.end ?? null,
    scope: "objective_only",
  });
}

/** Gate untuk MENAMBAH / MENGHAPUS objective bulanan. */
export async function requireOKRMonthlyEdit(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });

  const role = req.user.role || "staff";
  // Administrator & BoD tidak dibatasi jendela restrukturisasi.
  if (req.user.is_admin || role === "bod") return next();

  const win = getRestructureWindow();
  const today = todayStr();
  if (!win || today < win.start || today > win.end) return denyRestructure(res, win);

  if (role === "vp" || role === "manager") return next();
  // Plotting Level & Hak Akses: izin okr_monthly.edit juga membuka gate ini.
  if (punyaIzin(req.user, "okr_monthly", "edit")) return next();
  return res.status(403).json({ error: "insufficient permissions for monthly OKR restructure" });
}

/** Gate untuk MENAMBAH / MENGHAPUS objective tahunan. */
export async function requireOKRYearlyEdit(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });

  const role = req.user.role || "staff";
  if (req.user.is_admin || role === "bod") return next();

  const win = getRestructureWindow();
  const today = todayStr();
  if (!win || today < win.start || today > win.end) return denyRestructure(res, win);

  if (role === "vp") return next();
  // Plotting Level & Hak Akses: izin okr_yearly.edit juga membuka gate ini.
  if (punyaIzin(req.user, "okr_yearly", "edit")) return next();
  return res.status(403).json({ error: "insufficient permissions for yearly OKR restructure" });
}

/** Kelola struktur OKR (edit objective, tambah/hapus KR) — tanpa batas tanggal. */
export function requireOKRManage(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (isManager(req) || isHr(req.user)) return next();
  // Plotting Level & Hak Akses menentukan, bukan hanya nama role.
  if (punyaIzin(req.user, "master_okr", "edit") || punyaIzin(req.user, "okr_monthly", "edit")) return next();
  return res.status(403).json({ error: "insufficient permissions to manage OKR structure" });
}

/**
 * Mengubah Key Result.
 *
 * Dua jalur berbeda:
 * 1. Hanya mengisi nilai/catatan (dipakai halaman OKR Monitoring):
 *    pemegang izin edit tidak otomatis boleh — harus LEADER KR tersebut,
 *    atau HR / helpdesk / admin.
 * 2. Mengubah struktur (nama, tipe, bobot, target, tanggal, leader,
 *    assignee, monitoring, capping; dipakai Master OKR): leader KR atau
 *    pemegang izin edit OKR.
 */
const FIELD_NILAI_KR = ["qty_result", "checklist", "catatan"];

export function requireOKRResultEdit(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });

  const admin = req.user.is_admin || req.user.role === "helpdesk";
  const leader = isKRLeader(req.user.id, req.params.id);
  if (admin || isHr(req.user) || leader) return next();

  // VP boleh mengedit semua KR yang berkaitan dengan dirinya dan tim divisinya
  if (okrAccessService.isVp(req.user)) {
    const krRow =
      db.prepare("SELECT * FROM okr_key_results WHERE id = ?").get(req.params.id) ||
      db.prepare("SELECT * FROM okr_yearly_key_results WHERE id = ?").get(req.params.id);
    if (krRow && okrAccessService.isVpTeamKr(krRow, req.user)) return next();
  }

  const field = Object.keys(req.body || {});
  const hanyaNilai = field.length > 0 && field.every((f) => FIELD_NILAI_KR.includes(f));
  if (hanyaNilai) {
    return res.status(403).json({
      error: "Hanya leader key result ini (atau HR/helpdesk) yang boleh mengisi hasil.",
    });
  }

  if (punyaIzin(req.user, "okr_monthly", "edit") || punyaIzin(req.user, "master_okr", "edit")) return next();
  return res.status(403).json({
    error: "Hanya leader key result (atau HR/helpdesk) yang boleh mengubah data ini.",
  });
}

// Check if user has specific permission based on role_permissions table
// Admin and Helpdesk bypass all permission checks
export function punyaIzin(user, module, action) {
  if (!user) return false;
  if (user.is_admin || user.role === "helpdesk") return true;
  if (isHr(user) && HR_MODULES.includes(module)) return true;
  const baris = db
    .prepare(
      `SELECT 1 FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
         JOIN roles r ON r.id = rp.role_id
        WHERE r.key = ? AND p.module = ? AND p.action = ?
        LIMIT 1`
    )
    .get(user.role, module, action);
  return !!baris;
}

export const requirePermission = (module, action) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  // punyaIzin() sudah menangani bypass admin/helpdesk dan modul OKR untuk HR.
  if (punyaIzin(req.user, module, action)) return next();
  return res.status(403).json({ error: `Tidak punya izin ${module}.${action}` });
};

/** Admin/helpdesk/HR ATAU pemegang izin tertentu (hasil plotting Level & Hak Akses). */
export const requireAdminOrHrOrPermission = (module, action) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (req.user.is_admin || req.user.role === "helpdesk" || isHr(req.user)) return next();
  if (punyaIzin(req.user, module, action)) return next();
  return res.status(403).json({ error: `Butuh izin ${module}.${action}` });
};

// ============================================================================
// AKUN EKSTERNAL
//
// Akun bertanda is_external (mitra/vendor/freelancer) hanya boleh memakai
// modul Workspace dan pengaturan pribadinya. Daftar putih di bawah diperiksa
// untuk SETIAP request /api sebelum router mana pun, jadi endpoint baru
// otomatis tertutup bagi akun eksternal sampai sengaja dibuka di sini.
// ============================================================================

/** true bila pengguna ini dibatasi sebagai akun eksternal. */
export function aksesEksternal(user) {
  return !!user && Number(user.is_external) === 1 && !user.is_admin && user.role !== "helpdesk";
}

const JALUR_EKSTERNAL = [
  // sesi, profil, ganti password, preferensi notifikasi, logout
  { metode: ["GET", "PATCH", "POST", "DELETE"], pola: /^\/api\/session(\/(login|profile|notification-settings|change-password))?$/ },
  // modul workspace (akses per workspace tetap dijaga pm-access.js)
  { metode: ["GET", "POST", "PATCH", "PUT", "DELETE"], pola: /^\/api\/pm\// },
  { metode: ["GET", "PATCH", "POST", "DELETE"], pola: /^\/api\/notifications(\/|$)/ },
  { metode: ["GET"], pola: /^\/api\/search$/ },
  // daftar anggota (dibatasi ke rekan satu workspace di routes/members.js)
  { metode: ["GET"], pola: /^\/api\/members$/ },
  // konfigurasi tampilan (kategori sensitif sudah disaring untuk non-admin)
  { metode: ["GET"], pola: /^\/api\/system-config(\/grouped)?$/ },
  // data publik tanpa login
  { metode: ["GET"], pola: /^\/api\/public\// },
];

export function batasiAkunEksternal(req, res, next) {
  if (!req.path.startsWith("/api") || !aksesEksternal(req.user)) return next();
  const boleh = JALUR_EKSTERNAL.some((j) => j.metode.includes(req.method) && j.pola.test(req.path));
  // Akun eksternal tidak boleh membuat workspace baru; ia hanya diundang.
  const buatWorkspace = req.method === "POST" && req.path === "/api/pm/workspaces";
  if (boleh && !buatWorkspace) return next();
  return res.status(403).json({ error: "Akun eksternal hanya dapat mengakses Workspace yang diikutinya." });
}

/**
 * Akun eksternal tidak boleh menjadi leader/assignee Key Result (bulanan
 * maupun tahunan). Dipasang global agar semua rute KR — sekarang dan nanti —
 * ikut terjaga tanpa mengubah tiap handler.
 */
const JALUR_KR = /^\/api\/okr(-yearly)?\/key-results(\/[^/]+)?$/;
export function tolakPihakEksternalOKR(req, res, next) {
  if (!["POST", "PATCH", "PUT"].includes(req.method) || !JALUR_KR.test(req.path)) return next();
  const b = req.body || {};
  const ids = [b.leader_id, b.assignee_id, ...(Array.isArray(b.assignee_ids) ? b.assignee_ids : [])];
  const nama = namaEksternal(ids);
  if (nama.length) {
    return res.status(422).json({ error: `Akun eksternal tidak bisa menjadi leader atau assignee OKR: ${nama.join(", ")}` });
  }
  next();
}
