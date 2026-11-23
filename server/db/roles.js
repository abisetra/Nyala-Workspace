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

export function createPermission({ module, action, description }) {
  const id = uid();
  const now = Date.now();
  db.prepare(`
    INSERT INTO permissions (id, module, action, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, module, action, description || null, now);
  return { id };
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

export function hasPermission(roleId, module, action) {
  const result = db.prepare(`
    SELECT COUNT(*) as count
    FROM role_permissions rp
    JOIN permissions p ON rp.permission_id = p.id
    WHERE rp.role_id = ? AND p.module = ? AND p.action = ?
  `).get(roleId, module, action);

  return result.count > 0;
}

// ========== Initialize Default Roles & Permissions ==========

export function initializeRolesAndPermissions() {
  // Migrasi dulu untuk DB lama (tambah kolom key + backfill)
  migrateRoleKeys();

  // Check if already initialized
  const existingRoles = db.prepare("SELECT COUNT(*) as count FROM roles").get();
  if (existingRoles.count > 0) return;

  const now = Date.now();

  // Define default permissions
  const modules = [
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
    { module: "role_management", actions: ["view", "edit"] }
  ];

  // Create permissions
  const permissionIds = {};
  for (const { module, actions } of modules) {
    for (const action of actions) {
      const id = uid();
      db.prepare(`
        INSERT INTO permissions (id, module, action, description, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, module, action, `${action} ${module}`, now);

      if (!permissionIds[module]) permissionIds[module] = {};
      permissionIds[module][action] = id;
    }
  }

  // Define default roles with permissions
  const roles = [
    {
      name: "Admin",
      description: "Full system access",
      is_system: 1,
      permissions: "all" // Grant all permissions
    },
    {
      name: "Helpdesk",
      description: "Support role with role management access",
      is_system: 1,
      permissions: "all" // Grant all permissions
    },
    {
      name: "Direksi",
      description: "Board of Directors - full OKR access",
      is_system: 1,
      permissions: [
        { module: "dashboard", action: "view" },
        { module: "okr_monthly", action: "view" },
        { module: "okr_monthly", action: "edit" },
        { module: "okr_yearly", action: "view" },
        { module: "okr_yearly", action: "edit" },
        { module: "master_okr", action: "view" },
        { module: "master_okr", action: "edit" },
        { module: "monitoring", action: "view" },
        { module: "pm_workspace", action: "view" },
        { module: "pm_workspace", action: "create" },
        { module: "pm_workspace", action: "edit" },
        { module: "pm_workspace", action: "delete" },
        { module: "direct_messages", action: "view" },
        { module: "direct_messages", action: "send" },
        { module: "team", action: "view" },
        { module: "activity_log", action: "view" },
        { module: "settings", action: "view" },
        { module: "settings", action: "edit" }
      ]
    },
    {
      name: "Manager",
      description: "Manager - monthly OKR edit access",
      is_system: 1,
      permissions: [
        { module: "dashboard", action: "view" },
        { module: "okr_monthly", action: "view" },
        { module: "okr_monthly", action: "edit" },
        { module: "okr_yearly", action: "view" },
        { module: "master_okr", action: "view" },
        { module: "monitoring", action: "view" },
        { module: "pm_workspace", action: "view" },
        { module: "pm_workspace", action: "create" },
        { module: "pm_workspace", action: "edit" },
        { module: "direct_messages", action: "view" },
        { module: "direct_messages", action: "send" },
        { module: "team", action: "view" },
        { module: "activity_log", action: "view" },
        { module: "settings", action: "view" }
      ]
    },
    {
      name: "Staff",
      description: "Staff - read-only OKR access",
      is_system: 1,
      permissions: [
        { module: "dashboard", action: "view" },
        { module: "okr_monthly", action: "view" },
        { module: "okr_yearly", action: "view" },
        { module: "master_okr", action: "view" },
        { module: "monitoring", action: "view" },
        { module: "pm_workspace", action: "view" },
        { module: "pm_workspace", action: "create" },
        { module: "direct_messages", action: "view" },
        { module: "direct_messages", action: "send" },
        { module: "team", action: "view" },
        { module: "activity_log", action: "view" },
        { module: "settings", action: "view" }
      ]
    },
    {
      name: "Intern",
      description: "Intern - limited access",
      is_system: 1,
      permissions: [
        { module: "dashboard", action: "view" },
        { module: "okr_monthly", action: "view" },
        { module: "monitoring", action: "view" },
        { module: "pm_workspace", action: "view" },
        { module: "direct_messages", action: "view" },
        { module: "direct_messages", action: "send" },
        { module: "settings", action: "view" }
      ]
    }
  ];

  // Create roles and assign permissions
  for (const role of roles) {
    const roleId = uid();
    db.prepare(`
      INSERT INTO roles (id, name, key, description, is_system, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(roleId, role.name, roleKeyFromName(role.name), role.description, role.is_system, now);

    // Assign permissions
    if (role.permissions === "all") {
      // Grant all permissions
      const allPerms = db.prepare("SELECT id FROM permissions").all();
      for (const perm of allPerms) {
        db.prepare(`
          INSERT INTO role_permissions (role_id, permission_id, granted_at)
          VALUES (?, ?, ?)
        `).run(roleId, perm.id, now);
      }
    } else {
      // Grant specific permissions
      for (const { module, action } of role.permissions) {
        const permId = permissionIds[module]?.[action];
        if (permId) {
          db.prepare(`
            INSERT INTO role_permissions (role_id, permission_id, granted_at)
            VALUES (?, ?, ?)
          `).run(roleId, permId, now);
        }
      }
    }
  }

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
    staff: ["view", "create"],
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
