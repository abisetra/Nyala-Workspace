-- ============================================================
-- NyalaOS SQLite schema
-- ============================================================

PRAGMA foreign_keys = ON;

-- Divisions (Departemen)
CREATE TABLE IF NOT EXISTS divisions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#94A3B8',
  created_at INTEGER NOT NULL
);

-- Team members (assignees) — managed by single admin
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short TEXT NOT NULL,           -- nickname shown in mentions
  init TEXT NOT NULL,            -- 2-letter avatar initials
  color TEXT NOT NULL,
  division_id TEXT,
  is_bot INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'staff',  -- 'admin' | 'helpdesk' | 'direksi' | 'manager' | 'staff' | 'intern'
  level TEXT NOT NULL DEFAULT 'Staff',  -- 'Direksi' | 'Manager' | 'Staff'
  jabatan TEXT,                  -- posisi/jabatan (mis. Web Developer) untuk raport
  email TEXT,                    -- login email (unique, nullable for bot/legacy)
  password_hash TEXT,            -- bcrypt hash
  created_at INTEGER NOT NULL,
  FOREIGN KEY (division_id) REFERENCES divisions(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  created_by TEXT,
  is_okr INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  folder_id TEXT,                -- nullable: list can live directly under space
  name TEXT NOT NULL,
  statuses TEXT NOT NULL,        -- JSON array of {id,name,color,done}
  custom_fields TEXT NOT NULL DEFAULT '[]', -- JSON array
  leader_id TEXT,                -- list leader (FK member) — set NULL on member delete
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE,
  FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL
);

-- Many-to-many: list members (assignee candidates for tasks in this list)
CREATE TABLE IF NOT EXISTS list_members (
  list_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (list_id, member_id),
  FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status_id TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  due_date TEXT,                 -- ISO yyyy-mm-dd
  custom_values TEXT NOT NULL DEFAULT '{}', -- JSON map cf_id -> value
  subtasks TEXT NOT NULL DEFAULT '[]',      -- JSON array
  attachments TEXT NOT NULL DEFAULT '[]',   -- JSON array
  created_at INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_assignees (
  task_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (task_id, member_id),
  -- Dipakai sebagai assignee tugas PM (pm_tasks), bukan model `tasks` lama.
  FOREIGN KEY (task_id) REFERENCES pm_tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT,
  leader_id TEXT,                -- leader (default = creator)
  due TEXT,
  krs TEXT NOT NULL DEFAULT '[]',  -- JSON array
  created_at INTEGER NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL
);

-- Many-to-many: which members are part of an OKR
CREATE TABLE IF NOT EXISTS goal_members (
  goal_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (goal_id, member_id),
  FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

-- Threaded comments per OKR (per-OKR, not per-KR)
CREATE TABLE IF NOT EXISTS goal_comments (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS automations (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  trigger_type TEXT NOT NULL,
  trigger_value TEXT,             -- nullable for "created"
  action_type TEXT NOT NULL,
  action_value TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE
);

-- Sessions for login-as switcher (HTTP-only cookie)
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  impersonated_by TEXT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (impersonated_by) REFERENCES members(id) ON DELETE CASCADE
);

-- Audit trail of all mutations
CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,           -- member who performed the action
  action TEXT NOT NULL,             -- "create" | "update" | "delete"
  entity_type TEXT NOT NULL,        -- "task" | "comment" | "member" | "division" | "goal" | "automation"
  entity_id TEXT,
  entity_name TEXT,                 -- title/name for display
  summary TEXT NOT NULL,            -- human-readable summary
  changes TEXT,                     -- JSON detail of changed fields
  created_at INTEGER NOT NULL,
  FOREIGN KEY (actor_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_activity_log_created ON activity_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_log_actor ON activity_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

-- ============================================================
-- OKR Performance System (v2)
-- ============================================================

-- OKR Periods (monthly tracking for performance dashboard)
CREATE TABLE IF NOT EXISTS okr_periods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,              -- e.g. "Juli 2026"
  month INTEGER NOT NULL,          -- 1-12
  year INTEGER NOT NULL,
  start_date TEXT NOT NULL,        -- ISO date
  due_date TEXT NOT NULL,          -- ISO date
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'closed'
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  yearly_period_id TEXT,           -- induk: okr_yearly_periods.id
  revenue_target REAL NOT NULL DEFAULT 0,
  is_unlocked INTEGER NOT NULL DEFAULT 0, -- buka paksa oleh superadmin
  unlocked_by TEXT,
  unlocked_at INTEGER,
  UNIQUE(month, year)
);

-- Performance thresholds (configurable via settings)
CREATE TABLE IF NOT EXISTS performance_thresholds (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL UNIQUE,     -- 'bad' | 'low' | 'middle' | 'high' | 'super'
  min_percent REAL NOT NULL,
  max_percent REAL NOT NULL,
  label TEXT NOT NULL,
  color TEXT NOT NULL
);

-- Master OKR: Objectives with extended fields
CREATE TABLE IF NOT EXISTS okr_objectives (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  owner_id TEXT,                   -- objective owner
  period_id TEXT,                  -- link to monthly period
  created_at INTEGER NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (period_id) REFERENCES okr_periods(id) ON DELETE CASCADE
);

-- Master OKR: Key Results with full tracking
CREATE TABLE IF NOT EXISTS okr_key_results (
  id TEXT PRIMARY KEY,
  objective_id TEXT NOT NULL,
  name TEXT NOT NULL,
  leader_id TEXT,                  -- Leader KR
  assignee_id TEXT,                -- Assignee
  start_date TEXT,                 -- ISO date
  due_date TEXT,                   -- ISO date
  bobot INTEGER NOT NULL DEFAULT 1,-- 1-5
  tipe_okr TEXT NOT NULL DEFAULT 'Kuantitas',
  -- Types: "1 Atau 0", "Kuantitas", "%check", "%progress", "waktu",
  --        "Cap 100%", "Cap 125%", "Cap 150%", "Cap 200%", "unlimited"
  qty_target REAL NOT NULL DEFAULT 0,
  qty_target_w2 REAL DEFAULT 0,    -- optional week 2 target
  qty_result REAL NOT NULL DEFAULT 0,
  monitoring TEXT NOT NULL DEFAULT 'kick off',
  -- Monitoring: 'for review', 'kick off', 'on track', 'problem',
  --             'restrukturisasi', 'sucsess!', 'postponed', 'gagal', 'tertinggal'
  approval_status TEXT NOT NULL DEFAULT 'diajukan',
  -- Approval: 'diajukan', 'disetujui', 'ditolak', 'revisi'
  restructure_approval TEXT,       -- same values as approval_status
  catatan TEXT,                    -- restructure notes
  note TEXT,                       -- general notes
  created_at INTEGER NOT NULL,
  FOREIGN KEY (objective_id) REFERENCES okr_objectives(id) ON DELETE CASCADE,
  FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (assignee_id) REFERENCES members(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_okr_kr_objective ON okr_key_results(objective_id);
CREATE INDEX IF NOT EXISTS idx_okr_kr_assignee ON okr_key_results(assignee_id);
CREATE INDEX IF NOT EXISTS idx_okr_obj_period ON okr_objectives(period_id);

-- Many-to-many: Key Result assignees
CREATE TABLE IF NOT EXISTS okr_kr_assignees (
  kr_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (kr_id, member_id),
  FOREIGN KEY (kr_id) REFERENCES okr_key_results(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

-- ============================================================
-- OKR Tahunan (Yearly OKR) - Strategic Annual Goals
-- ============================================================

-- Yearly OKR Periods (e.g., "2026", "2027")
CREATE TABLE IF NOT EXISTS okr_yearly_periods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,              -- e.g. "OKR 2026"
  year INTEGER NOT NULL UNIQUE,
  start_date TEXT NOT NULL,        -- ISO date
  due_date TEXT NOT NULL,          -- ISO date
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'closed'
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  revenue_target REAL NOT NULL DEFAULT 0, -- = jumlah revenue bulanan (dihitung)
  is_unlocked INTEGER NOT NULL DEFAULT 0,
  unlocked_by TEXT,
  unlocked_at INTEGER
);

-- Yearly Objectives (strategic annual goals)
CREATE TABLE IF NOT EXISTS okr_yearly_objectives (
  id TEXT PRIMARY KEY,
  period_id TEXT NOT NULL,         -- link to yearly period
  name TEXT NOT NULL,
  description TEXT,
  owner_id TEXT,                   -- objective owner
  created_at INTEGER NOT NULL,
  FOREIGN KEY (period_id) REFERENCES okr_yearly_periods(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES members(id) ON DELETE SET NULL
);

-- Yearly Key Results (strategic KRs for the year)
CREATE TABLE IF NOT EXISTS okr_yearly_key_results (
  id TEXT PRIMARY KEY,
  objective_id TEXT NOT NULL,
  name TEXT NOT NULL,
  leader_id TEXT,                  -- Leader KR
  assignee_id TEXT,                -- Primary assignee
  start_date TEXT,                 -- ISO date
  due_date TEXT,                   -- ISO date
  bobot INTEGER NOT NULL DEFAULT 1,-- 1-5
  tipe_okr TEXT NOT NULL DEFAULT 'Kuantitas',
  qty_target REAL NOT NULL DEFAULT 0,
  qty_result REAL NOT NULL DEFAULT 0,
  monitoring TEXT NOT NULL DEFAULT 'kick off',
  approval_status TEXT NOT NULL DEFAULT 'diajukan',
  note TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (objective_id) REFERENCES okr_yearly_objectives(id) ON DELETE CASCADE,
  FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (assignee_id) REFERENCES members(id) ON DELETE SET NULL
);

-- Many-to-many: Yearly KR assignees (can have multiple)
CREATE TABLE IF NOT EXISTS okr_yearly_kr_assignees (
  kr_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (kr_id, member_id),
  FOREIGN KEY (kr_id) REFERENCES okr_yearly_key_results(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_okr_yearly_kr_objective ON okr_yearly_key_results(objective_id);
CREATE INDEX IF NOT EXISTS idx_okr_yearly_kr_assignee ON okr_yearly_key_results(assignee_id);
CREATE INDEX IF NOT EXISTS idx_okr_yearly_obj_period ON okr_yearly_objectives(period_id);

-- Insert default performance thresholds
INSERT OR IGNORE INTO performance_thresholds (id, status, min_percent, max_percent, label, color) VALUES
  ('perf_bad', 'bad', 0, 59.9, 'Bad Performer', '#DC2626'),
  ('perf_low', 'low', 60, 84.9, 'Low Performer', '#F59E0B'),
  ('perf_mid', 'middle', 85, 94.9, 'Middle Performer', '#3B82F6'),
  ('perf_high', 'high', 95, 119.9, 'High Performer', '#10B981'),
  ('perf_super', 'super', 120, 999, 'Super Performer', '#8B5CF6');

-- ============================================================
-- NOTIFICATIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,  -- 'task_assigned' | 'deadline_changed' | 'deadline_soon' | 'deadline_overdue' | 'task_completed'
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,  -- Deep link to the task/workspace
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(user_id, is_read);

-- ============================================================
-- STANDALONE WORKSPACE SYSTEM (separate from OKR)
-- ClickUp-like project management with categories, lists, tasks
-- ============================================================

-- Project Workspaces (top-level containers)
CREATE TABLE IF NOT EXISTS project_workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#E8590C',
  icon TEXT,                       -- emoji or icon name
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES members(id) ON DELETE CASCADE
);

-- Workspace members (who can access this workspace)
CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member', -- 'owner' | 'admin' | 'member'
  added_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, member_id),
  FOREIGN KEY (workspace_id) REFERENCES project_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

-- Categories/Folders (for grouping lists within a workspace)
CREATE TABLE IF NOT EXISTS workspace_categories (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES project_workspaces(id) ON DELETE CASCADE
);

-- Lists (todo lists within categories)
CREATE TABLE IF NOT EXISTS workspace_lists (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  category_id TEXT,                -- nullable: can be uncategorized
  name TEXT NOT NULL,
  color TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES project_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES workspace_categories(id) ON DELETE SET NULL
);

-- Tasks within lists
CREATE TABLE IF NOT EXISTS workspace_tasks (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  leader_id TEXT,                  -- Task leader
  assignee_id TEXT,                -- Primary assignee
  status TEXT NOT NULL DEFAULT 'todo', -- 'todo' | 'in_progress' | 'review' | 'done'
  priority TEXT DEFAULT 'medium',  -- 'low' | 'medium' | 'high' | 'urgent'
  start_date TEXT,                 -- ISO date
  due_date TEXT,                   -- ISO date
  completed_at INTEGER,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  FOREIGN KEY (list_id) REFERENCES workspace_lists(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES project_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (assignee_id) REFERENCES members(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE SET NULL
);

-- Task comments
CREATE TABLE IF NOT EXISTS workspace_task_comments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  FOREIGN KEY (task_id) REFERENCES workspace_tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES members(id) ON DELETE CASCADE
);

-- Task file attachments
CREATE TABLE IF NOT EXISTS workspace_task_attachments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mimetype TEXT,
  size INTEGER,                    -- bytes
  uploaded_by TEXT NOT NULL,
  uploaded_at INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES workspace_tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES members(id) ON DELETE CASCADE
);

-- Direct messages between members
CREATE TABLE IF NOT EXISTS direct_messages (
  id TEXT PRIMARY KEY,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  message TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (from_user_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (to_user_id) REFERENCES members(id) ON DELETE CASCADE
);

-- Percakapan langsung (dipakai aplikasi; sebelumnya hanya ada via migrasi)
CREATE TABLE IF NOT EXISTS dm_conversations (
  id TEXT PRIMARY KEY,
  user1_id TEXT NOT NULL,
  user2_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dm_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,            -- kapan sampai ke perangkat penerima
  read_at INTEGER,                 -- kapan dibuka/dibaca penerima
  attachment_name TEXT,            -- nama berkas di disk
  attachment_original TEXT,        -- nama asli untuk diunduh
  attachment_mime TEXT,
  attachment_size INTEGER
);

-- System settings (key-value configuration)
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  FOREIGN KEY (updated_by) REFERENCES members(id) ON DELETE SET NULL
);

-- System configuration (dynamic constants)
CREATE TABLE IF NOT EXISTS system_config (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  category TEXT NOT NULL,          -- 'okr', 'performance', etc.
  key TEXT NOT NULL,               -- 'types', 'capping_options', etc.
  value TEXT NOT NULL,             -- JSON or plain text
  label TEXT NOT NULL,             -- Display name
  description TEXT,                -- Help text
  type TEXT NOT NULL DEFAULT 'text', -- 'text', 'number', 'json_array', 'json_object'
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(category, key)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_workspace_members ON workspace_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_categories ON workspace_categories(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_lists ON workspace_lists(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_list_category ON workspace_lists(category_id);
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_list ON workspace_tasks(list_id);
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_workspace ON workspace_tasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_assignee ON workspace_tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_workspace_task_comments ON workspace_task_comments(task_id);
CREATE INDEX IF NOT EXISTS idx_workspace_task_attachments ON workspace_task_attachments(task_id);
CREATE INDEX IF NOT EXISTS idx_dm_from ON direct_messages(from_user_id);
CREATE INDEX IF NOT EXISTS idx_dm_to ON direct_messages(to_user_id);
CREATE INDEX IF NOT EXISTS idx_dm_conversation ON direct_messages(from_user_id, to_user_id);
