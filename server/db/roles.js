import { db } from "./connection.js";
import { uid } from "../utils.js";

// Generate slug key dari nama role: "Marketing Team" → "marketing_team"
export function roleKeyFromName(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 40) || "role_" + Date.now();
}

// Migrasi untuk DB lama: tambah kolom key + backfill dari name
function migrateRoleKeys() {
  const cols = new Set(db.prepare("PRAGMA table_info(roles)").all().map((c) => c.name));
  if (!cols.has("key")) {
    db.exec("ALTER TABLE roles ADD COLUMN key TEXT");
  }
  const missing = db.prepare("SELECT id, name FROM roles WHERE key IS NULL OR key = ''").all();
  if (missing.length > 0) {
    const upd = db.prepare("UPDATE roles SET key = ? WHERE id = ?");
    const tx = db.transaction(() => {
      for (const r of missing) {
        upd.run(roleKeyFromName(r.name), r.id);
      }
    });
    tx();
    console.log(`[db] backfilled key untuk ${missing.length} role(s)`);
  }
}

// ========== Roles ==========

export function listRoles() {
  return db.prepare(`
    SELECT r.*,
      (SELECT COUNT(*) FROM role_permissions WHERE role_id = r.id) as permission_count
    FROM roles r
    ORDER BY r.is_system DESC, r.name
  `).all();
}

export function getRole(id) {
  return db.prepare("SELECT * FROM roles WHERE id = ?").get(id);
}

export function createRole({ name, description }) {
  const id = uid();
  const now = Date.now();
  const key = roleKeyFromName(name);
  db.prepare(`
    INSERT INTO roles (id, name, key, description, is_system, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(id, name, key, description || null, now);
  return { id, key };
}

export function updateRole(id, { name, description }) {
  const sets = [];
  const vals = [];

  if (name !== undefined) { sets.push("name=?"); vals.push(name); }
  if (description !== undefined) { sets.push("description=?"); vals.push(description); }

  if (sets.length === 0) return { ok: true };

  sets.push("updated_at=?");
  vals.push(Date.now());
  vals.push(id);

  db.prepare(`UPDATE roles SET ${sets.join(", ")} WHERE id=? AND is_system=0`).run(...vals);
  return { ok: true };
}

export function deleteRole(id) {
  // Only allow deleting non-system roles
  const result = db.prepare("DELETE FROM roles WHERE id=? AND is_system=0").run(id);
  return { deleted: result.changes > 0 };
}

// ========== Permissions ==========

export function listPermissions() {
  return db.prepare("SELECT * FROM permissions ORDER BY module, action").all();
}

export function listPermissionsByModule() {
  const permissions = listPermissions();
  const grouped = {};

  for (const perm of permissions) {
    if (!grouped[perm.module]) {
      grouped[perm.module] = [];
    }
    grouped[perm.module].push(perm);
  }

  return grouped;
}


// ========== Role Permissions ==========

export function getRolePermissions(roleId) {
  return db.prepare(`
    SELECT p.*
    FROM permissions p
    JOIN role_permissions rp ON p.id = rp.permission_id
    WHERE rp.role_id = ?
    ORDER BY p.module, p.action
  `).all(roleId);
}

export function setRolePermissions(roleId, permissionIds) {
  const tx = db.transaction(() => {
    // Clear existing permissions
    db.prepare("DELETE FROM role_permissions WHERE role_id = ?").run(roleId);

    // Insert new permissions
    const now = Date.now();
    const stmt = db.prepare(`
      INSERT INTO role_permissions (role_id, permission_id, granted_at)
      VALUES (?, ?, ?)
    `);

    for (const permId of permissionIds) {
      stmt.run(roleId, permId, now);
    }
  });

  tx();
  return { ok: true };
}


// ========== Initialize Default Roles & Permissions ==========

/** Izin inti per modul (izin modul lain ditambah lewat pastikanIzinPerdin & migrasi). */
const MODUL_INTI = [
  { module: "dashboard", actions: ["view"] },
  { module: "okr_monthly", actions: ["view", "edit"] },
  { module: "okr_yearly", actions: ["view", "edit"] },
  { module: "master_okr", actions: ["view", "edit"] },
  { module: "monitoring", actions: ["view"] },
  { module: "pm_workspace", actions: ["view", "create", "edit", "delete"] },
  { module: "direct_messages", actions: ["view", "send"] },
  { module: "team", actions: ["view", "edit"] },
  { module: "activity_log", actions: ["view"] },
  { module: "settings", actions: ["view", "edit"] },
  { module: "data_privacy", actions: ["view", "export", "backup"] },
  { module: "role_management", actions: ["view", "edit"] },
];

const DASAR = ["dashboard.view", "okr_monthly.view", "monitoring.view", "pm_workspace.view",
  "direct_messages.view", "direct_messages.send", "settings.view"];
const STAFF = [...DASAR, "okr_yearly.view", "master_okr.view", "pm_workspace.create", "team.view", "activity_log.view"];
const MANAGER = [...STAFF, "okr_monthly.edit", "pm_workspace.edit"];

/**
 * Plotting bawaan per key level. activity_log.view sengaja ikut di sini lalu
 * dicabut migrasi 003 (Activity Log khusus admin/helpdesk), sama seperti
 * riwayat database produksi, sehingga install baru berakhir dengan plotting
 * yang sama dengan produksi.
 */
const PLOTTING_BAWAAN = {
  helpdesk: "all",
  bod: [...MANAGER, "okr_yearly.edit", "master_okr.edit", "pm_workspace.delete", "settings.edit"],
  vp: MANAGER,
  manager: MANAGER,
  staff: STAFF,
  intern: DASAR,
};

const NAMA_LEVEL = {
  helpdesk: ["Helpdesk", "Kasta tertinggi — akses penuh"],
  bod: ["Direksi", "Board of Directors"],
  vp: ["Vice President", "Wakil direksi"],
  manager: ["Manager", "Manajer divisi"],
  staff: ["Staff", "Anggota tim"],
  intern: ["Intern", "Magang"],
};

/**
 * Buat izin inti + plotting bawaan bila database belum punya izin inti.
 *
 * Penanda "sudah diinisialisasi" adalah keberadaan izin inti (dashboard.view),
 * BUKAN tabel roles yang terisi: migrateColumns() di connection.js selalu
 * membuat 6 level sistem lebih dulu, sehingga penjaga lama (roles > 0)
 * membuat install baru tidak pernah mendapat izin inti (BUG-01, laporan E2E
 * 24 Nov 2026). Database yang sudah punya izin inti tidak disentuh, jadi
 * plotting yang diatur admin di produksi tetap utuh.
 */
export function initializeRolesAndPermissions() {
  // Migrasi dulu untuk DB lama (tambah kolom key + backfill)
  migrateRoleKeys();

  const sudah = db
    .prepare("SELECT COUNT(*) AS n FROM permissions WHERE module = 'dashboard' AND action = 'view'")
    .get().n;
  if (sudah > 0) return;

  const now = Date.now();
  db.transaction(() => {
    const cariIzin = db.prepare("SELECT id FROM permissions WHERE module = ? AND action = ?");
    const tambahIzin = db.prepare(
      "INSERT INTO permissions (id, module, action, description, created_at) VALUES (?, ?, ?, ?, ?)"
    );
    const idIzin = {};
    for (const { module, actions } of MODUL_INTI) {
      for (const action of actions) {
        let id = cariIzin.get(module, action)?.id;
        if (!id) {
          id = uid();
          tambahIzin.run(id, module, action, `${action} ${module}`, now);
        }
        idIzin[`${module}.${action}`] = id;
      }
    }

    const cariRole = db.prepare("SELECT id FROM roles WHERE key = ?");
    const tambahRole = db.prepare(
      "INSERT INTO roles (id, name, key, description, is_system, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    );
    const beri = db.prepare(
      "INSERT OR IGNORE INTO role_permissions (role_id, permission_id, granted_at) VALUES (?, ?, ?)"
    );

    for (const [key, plotting] of Object.entries(PLOTTING_BAWAAN)) {
      let roleId = cariRole.get(key)?.id;
      if (!roleId) {
        roleId = "role_" + key;
        const [nama, ket] = NAMA_LEVEL[key];
        tambahRole.run(roleId, nama, key, ket, now);
      }
      const daftar = plotting === "all" ? Object.keys(idIzin) : plotting;
      for (const izin of daftar) beri.run(roleId, idIzin[izin], now);
    }
  })();

  console.log("[db] initialized roles and permissions");
}

/**
 * Izin modul Perdin — idempoten.
 *
 * initializeRolesAndPermissions() berhenti lebih awal kalau tabel roles sudah
 * terisi, sehingga izin baru tidak akan pernah masuk ke DB produksi. Fungsi ini
 * hanya menambah izin yang belum ada; plotting yang sudah diubah admin tidak
 * ditimpa.
 */
export function pastikanIzinPerdin() {
  const now = Date.now();
  const aksi = ["view", "create", "create_on_behalf", "export", "config"];
  const bawaan = {
    staff: ["view", "create", "create_on_behalf"],
    intern: ["view"],
    manager: ["view", "create", "create_on_behalf"],
    vp: ["view", "create", "create_on_behalf", "export"],
    bod: ["view", "create", "create_on_behalf", "export"],
  };
  const cari = db.prepare("SELECT id FROM permissions WHERE module = 'perdin' AND action = ?");
  const tambah = db.prepare(
    "INSERT INTO permissions (id, module, action, description, created_at) VALUES (?, 'perdin', ?, ?, ?)"
  );
  const roleByKey = db.prepare("SELECT id FROM roles WHERE key = ?");
  const beri = db.prepare(
    "INSERT OR IGNORE INTO role_permissions (role_id, permission_id, granted_at) VALUES (?, ?, ?)"
  );

  db.transaction(() => {
    for (const a of aksi) {
      if (cari.get(a)) continue;
      const id = uid();
      tambah.run(id, a, `${a} perdin`, now);
      for (const [key, daftar] of Object.entries(bawaan)) {
        const role = roleByKey.get(key);
        if (role && daftar.includes(a)) beri.run(role.id, id, now);
      }
    }
  })();
}
