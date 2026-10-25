-- Dynamic Role & Permission Management Schema
-- Helpdesk-only access untuk manage roles dan permissions

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  key TEXT UNIQUE, -- slug lowercase, cocok dengan members.role (e.g. 'admin', 'staff')
  description TEXT,
  is_system INTEGER NOT NULL DEFAULT 0, -- 1 = system role (cannot be deleted)
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS permissions (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL, -- e.g., 'okr_monthly', 'okr_yearly', 'master_okr', 'pm_workspace', 'team', 'settings'
  action TEXT NOT NULL, -- e.g., 'view', 'create', 'edit', 'delete'
  description TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL,
  permission_id TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

-- Index untuk faster lookup
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission ON role_permissions(permission_id);
