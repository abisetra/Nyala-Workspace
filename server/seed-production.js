/**
 * Production Seeder for NyalaOS v2
 * Creates a fresh database with only essential data:
 * - Roles and permissions
 * - Admin user account
 * - System configuration
 */

import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DB_PATH = join(__dirname, "nyalaos.db");
const SCHEMA_PATH = join(__dirname, "db/schema-v2-full.sql");

console.log("🔥 NyalaOS v2 Production Seeder");
console.log("================================\n");

// Remove existing database
if (fs.existsSync(DB_PATH)) {
  console.log("⚠️  Removing existing database...");
  fs.unlinkSync(DB_PATH);
}

// Create new database
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

console.log("✅ Database created\n");

// Load and execute schema
console.log("📋 Creating tables from schema...");
const schema = fs.readFileSync(SCHEMA_PATH, "utf-8");
db.exec(schema);

// Create roles and permissions tables (not in base schema)
db.exec(`
  CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    key TEXT UNIQUE,
    description TEXT,
    is_system INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS permissions (
    id TEXT PRIMARY KEY,
    module TEXT NOT NULL,
    action TEXT NOT NULL,
    description TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS role_permissions (
    role_id TEXT NOT NULL,
    permission_id TEXT NOT NULL,
    granted_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role_id);
  CREATE INDEX IF NOT EXISTS idx_role_permissions_permission ON role_permissions(permission_id);

  CREATE TABLE IF NOT EXISTS system_config (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    label TEXT,
    description TEXT,
    type TEXT NOT NULL DEFAULT 'text',
    created_at INTEGER NOT NULL,
    updated_at INTEGER,
    UNIQUE(category, key)
  );
`);

console.log("✅ Tables created\n");

// Seed Roles
console.log("👥 Seeding roles...");
const roles = [
  { id: "role_admin", name: "Admin", description: "Full system access" },
  { id: "role_helpdesk", name: "Helpdesk", description: "Support and user management" },
  { id: "role_direksi", name: "Direksi", description: "Board of Directors" },
  { id: "role_manager", name: "Manager", description: "Department Manager" },
  { id: "role_staff", name: "Staff", description: "Regular Employee" },
  { id: "role_intern", name: "Intern", description: "Intern" }
];

const roleStmt = db.prepare(`
  INSERT INTO roles (id, name, description, created_at, updated_at)
  VALUES (?, ?, ?, unixepoch(), unixepoch())
`);

for (const role of roles) {
  roleStmt.run(role.id, role.name, role.description);
  console.log(`  - ${role.name}`);
}
console.log("✅ Roles seeded\n");

// Seed Permissions
console.log("🔐 Seeding permissions...");
const permissions = [
  // OKR Monthly
  { module: "okr_monthly", action: "view", description: "View monthly OKR" },
  { module: "okr_monthly", action: "create", description: "Create monthly OKR" },
  { module: "okr_monthly", action: "edit", description: "Edit monthly OKR" },
  { module: "okr_monthly", action: "delete", description: "Delete monthly OKR" },

  // OKR Yearly
  { module: "okr_yearly", action: "view", description: "View yearly OKR" },
  { module: "okr_yearly", action: "create", description: "Create yearly OKR" },
  { module: "okr_yearly", action: "edit", description: "Edit yearly OKR" },
  { module: "okr_yearly", action: "delete", description: "Delete yearly OKR" },

  // Team Management
  { module: "team", action: "view", description: "View team members" },
  { module: "team", action: "create", description: "Add team members" },
  { module: "team", action: "edit", description: "Edit team members" },
  { module: "team", action: "delete", description: "Remove team members" },

  // PM Workspace
  { module: "pm_workspace", action: "view", description: "View workspaces" },
  { module: "pm_workspace", action: "create", description: "Create workspaces" },
  { module: "pm_workspace", action: "edit", description: "Edit workspaces" },
  { module: "pm_workspace", action: "delete", description: "Delete workspaces" },

  // Direct Messages
  { module: "direct_messages", action: "view", description: "View direct messages" },
  { module: "direct_messages", action: "send", description: "Send direct messages" },

  // Activity Log
  { module: "activity_log", action: "view", description: "View activity log" },

  // Settings
  { module: "settings", action: "view", description: "View settings" },
  { module: "settings", action: "edit", description: "Edit settings" },
  { module: "settings", action: "delete", description: "Delete settings data" }
];

const permStmt = db.prepare(`
  INSERT INTO permissions (id, module, action, description, created_at, updated_at)
  VALUES (lower(hex(randomblob(16))), ?, ?, ?, unixepoch(), unixepoch())
`);

for (const perm of permissions) {
  permStmt.run(perm.module, perm.action, perm.description);
}
console.log(`  - ${permissions.length} permissions created\n`);

// Assign all permissions to Admin and Helpdesk
console.log("🔗 Assigning permissions to roles...");
const allPermIds = db.prepare("SELECT id FROM permissions").all().map(p => p.id);

const rolePermStmt = db.prepare(`
  INSERT INTO role_permissions (role_id, permission_id)
  VALUES (?, ?)
`);

// Admin gets all permissions
for (const permId of allPermIds) {
  rolePermStmt.run("role_admin", permId);
}
console.log(`  - Admin: ${allPermIds.length} permissions`);

// Helpdesk gets all permissions
for (const permId of allPermIds) {
  rolePermStmt.run("role_helpdesk", permId);
}
console.log(`  - Helpdesk: ${allPermIds.length} permissions`);

// Direksi gets all OKR and view permissions
const direksiPerms = db.prepare(`
  SELECT id FROM permissions
  WHERE module LIKE 'okr_%' OR action = 'view'
`).all().map(p => p.id);

for (const permId of direksiPerms) {
  rolePermStmt.run("role_direksi", permId);
}
console.log(`  - Direksi: ${direksiPerms.length} permissions`);

// Manager gets monthly OKR and basic views
const managerPerms = db.prepare(`
  SELECT id FROM permissions
  WHERE module = 'okr_monthly' OR (action = 'view' AND module != 'settings')
`).all().map(p => p.id);

for (const permId of managerPerms) {
  rolePermStmt.run("role_manager", permId);
}
console.log(`  - Manager: ${managerPerms.length} permissions`);

// Staff gets view-only permissions
const staffPerms = db.prepare(`
  SELECT id FROM permissions
  WHERE action = 'view' AND module IN ('okr_monthly', 'pm_workspace', 'direct_messages')
`).all().map(p => p.id);

for (const permId of staffPerms) {
  rolePermStmt.run("role_staff", permId);
}
console.log(`  - Staff: ${staffPerms.length} permissions`);

// Intern gets minimal view permissions
const internPerms = db.prepare(`
  SELECT id FROM permissions
  WHERE action = 'view' AND module IN ('pm_workspace', 'direct_messages')
`).all().map(p => p.id);

for (const permId of internPerms) {
  rolePermStmt.run("role_intern", permId);
}
console.log(`  - Intern: ${internPerms.length} permissions\n`);

// Seed Default Admin User
console.log("👤 Creating default admin user...");
const adminId = "admin001";
// Password TIDAK lagi hardcode: wajib dari environment, minimal 12 karakter.
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
if (!adminPassword || adminPassword.length < 12) {
  console.error(
    "SEED_ADMIN_PASSWORD wajib diisi (minimal 12 karakter). " +
      "Contoh: SEED_ADMIN_PASSWORD='kata-sandi-panjang' node seed-production.js"
  );
  process.exit(1);
}
const passwordHash = bcrypt.hashSync(adminPassword, 10);

db.prepare(`
  INSERT INTO members (id, name, short, init, color, division_id, is_bot, is_admin, role, level, email, password_hash, created_at)
  VALUES (?, ?, ?, ?, ?, NULL, 0, 1, 'helpdesk', 'Direksi', ?, ?, unixepoch())
`).run(adminId, "Admin", "admin", "AD", "#FF5722", "admin@nyalanesia.id", passwordHash);

console.log("  - Email: admin@nyalanesia.id");
console.log("  - Password: (sesuai SEED_ADMIN_PASSWORD)");
console.log("  ⚠️  CHANGE PASSWORD AFTER FIRST LOGIN!\n");

// Seed System Configuration
console.log("⚙️  Seeding system configuration...");
const configs = [
  // OKR Config
  {
    category: "okr",
    key: "types",
    value: JSON.stringify(["1 Atau 0", "Kuantitas", "%check", "%progress", "waktu"]),
    label: "Tipe OKR",
    description: "Daftar tipe OKR yang tersedia",
    type: "json_array"
  },
  {
    category: "okr",
    key: "capping_options",
    value: JSON.stringify(["Cap 100%", "Cap 125%", "Cap 150%", "Cap 200%", "unlimited"]),
    label: "Opsi Capping",
    description: "Daftar opsi capping point untuk OKR",
    type: "json_array"
  },
  {
    category: "okr",
    key: "monitoring_status",
    value: JSON.stringify([
      { value: "for review", label: "For Review", color: "#6B7280" },
      { value: "kick off", label: "Kick Off", color: "#2563EB" },
      { value: "on track", label: "On Track", color: "#16A34A" },
      { value: "problem", label: "Problem", color: "#F59E0B" },
      { value: "restrukturisasi", label: "Restrukturisasi", color: "#7C3AED" },
      { value: "success", label: "Success!", color: "#10B981" },
      { value: "postponed", label: "Postponed", color: "#64748B" },
      { value: "gagal", label: "Gagal", color: "#DC2626" },
      { value: "tertinggal", label: "Tertinggal", color: "#EF4444" }
    ]),
    label: "Status Monitoring",
    description: "Daftar status monitoring OKR",
    type: "json_array"
  },
  {
    category: "okr",
    key: "approval_status",
    value: JSON.stringify([
      { value: "diajukan", label: "Diajukan", color: "#6B7280" },
      { value: "disetujui", label: "Disetujui", color: "#16A34A" },
      { value: "ditolak", label: "Ditolak", color: "#DC2626" },
      { value: "revisi", label: "Revisi", color: "#F59E0B" }
    ]),
    label: "Status Approval",
    description: "Daftar status approval OKR",
    type: "json_array"
  },
  // Performance Thresholds
  {
    category: "performance",
    key: "bad_performer_max",
    value: "59.9",
    label: "Bad Performer Max",
    description: "Nilai maksimal untuk Bad Performer",
    type: "number"
  },
  {
    category: "performance",
    key: "low_performer_max",
    value: "84.9",
    label: "Low Performer Max",
    description: "Nilai maksimal untuk Low Performer",
    type: "number"
  },
  {
    category: "performance",
    key: "middle_performer_max",
    value: "94.9",
    label: "Middle Performer Max",
    description: "Nilai maksimal untuk Middle Performer",
    type: "number"
  },
  {
    category: "performance",
    key: "high_performer_max",
    value: "119.9",
    label: "High Performer Max",
    description: "Nilai maksimal untuk High Performer",
    type: "number"
  }
];

const configStmt = db.prepare(`
  INSERT INTO system_config (id, category, key, value, label, description, type, created_at, updated_at)
  VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, unixepoch(), unixepoch())
`);

for (const config of configs) {
  configStmt.run(config.category, config.key, config.value, config.label, config.description, config.type);
}
console.log(`  - ${configs.length} configuration entries created\n`);

db.close();

console.log("================================");
console.log("✅ Production database ready!");
console.log("================================\n");
console.log("📍 Database location: " + DB_PATH);
console.log("\n🚀 Start the server with: npm start\n");
