# NyalaOS v2 - Development Guide

**Versi**: 2.0  
**Terakhir Update**: 12 Agustus 2026

---

## 📋 Daftar Isi

1. [Arsitektur Sistem](#arsitektur-sistem)
2. [Setup Development](#setup-development)
3. [Struktur Proyek](#struktur-proyek)
4. [Database Schema](#database-schema)
5. [Authentication & Authorization](#authentication--authorization)
6. [API Endpoints](#api-endpoints)
7. [Frontend Architecture](#frontend-architecture)
8. [Deployment](#deployment)
9. [Testing](#testing)
10. [Security Guidelines](#security-guidelines)
11. [Troubleshooting](#troubleshooting)

---

## Arsitektur Sistem

### Stack Teknologi

**Backend**
- **Runtime**: Node.js 18+
- **Framework**: Express.js 4.18
- **Database**: SQLite3 (better-sqlite3)
- **Authentication**: bcrypt + cookie-based sessions
- **File Upload**: Multer

**Frontend**
- **Framework**: React 18
- **Build Tool**: Vite 4
- **Styling**: Tailwind CSS
- **Icons**: Lucide React
- **State Management**: React Hooks (useState, useEffect)

**Monorepo Structure**
```
nyala-workspace-v2/
├── client/          # React frontend (Vite)
├── server/          # Express backend
└── package.json     # Root monorepo config
```

---

## Setup Development

### Prerequisites

- Node.js 18+ dan npm
- Git

### Instalasi

```bash
# Clone repository
git clone <repo-url>
cd nyala-workspace-v2

# Install dependencies (root + client + server)
npm install

# Start development servers
npm run dev
```

`npm run dev` akan menjalankan:
- Frontend: http://localhost:5173
- Backend: http://localhost:5170

### Scripts Tersedia

```bash
# Development (concurrently client + server)
npm run dev

# Production build
npm run build            # Build client
npm run build:server     # Prepare server for production

# Cleanup
npm run clean           # Hapus node_modules dan build artifacts
```

### Perjalanan Dinas (Perdin)

Spesifikasi lengkap: `docs/perdin/IMPLEMENTASI-PERDIN.md` (Fase 0–3).

```bash
# Uji modul (dijalankan di dalam container agar DB tidak bentrok)
docker exec nyala-api-local sh -c 'cd /app/server && node scripts/perdin-smoke.js'

# Pengingat SLA tanpa mengirim notifikasi
docker exec nyala-api-local sh -c 'cd /app/server && node jobs/perdin-sla.js --dry'

# Terbitkan halaman panduan di Page Control (idempoten)
docker exec nyala-api-local sh -c 'cd /app/server && node scripts/seed-panduan-perdin.js'

# Impor pengajuan dari prototipe UAT v11 (lihat komentar skrip untuk format)
docker exec nyala-api-local sh -c 'cd /app/server && node scripts/impor-perdin-v11.js data-v11.json --dry'
```

Konfigurasi modul ada di **Pengaturan → Konfigurasi Sistem → Perjalanan Dinas**
(tarif uang makan, hari libur, SLA, kebijakan approval). Peran HR, Finance, dan
Approver final diatur per anggota di **Pengaturan → Anggota & Tim**.
Jangan menulis SQLite langsung dari host saat container hidup — pakai API atau
`docker exec`, karena WAL bisa terbaca setengah jadi.

---

## Struktur Proyek

### Server Structure

```
server/
├── config.js                 # Configuration constants
├── server.js                 # Express app entry point
├── db/
│   ├── connection.js         # SQLite connection + migrations
│   ├── schema.sql            # Database schema
│   ├── seed.js               # Initial data seeding
│   ├── sessions.js           # Session management
│   ├── settings.js           # System settings
│   └── *.js                  # Domain-specific DB functions
├── middleware/
│   └── auth.js               # Authentication & authorization
├── routes/
│   ├── session.js            # Login, logout, impersonate
│   ├── members.js            # User management
│   ├── okr.js                # Monthly OKR endpoints
│   ├── okr-yearly.js         # Yearly OKR endpoints
│   ├── workspaces.js         # Workspace management
│   ├── pm-workspaces.js      # Project management workspaces
│   ├── notifications.js      # Notification system
│   ├── attachments.js        # File upload/download
│   └── *.js                  # Other domain routes
└── cron.js                   # Scheduled jobs (notifications)
```

### Client Structure

```
client/src/
├── main.jsx                  # React entry point
├── App.jsx                   # Root component + routing
├── api.js                    # API client functions
├── pages/
│   ├── LoginPage.jsx         # Login page
│   ├── HomePage.jsx          # Dashboard
│   ├── TeamPage.jsx          # Team management
│   ├── OKRMonitoringPage.jsx # OKR monthly monitoring
│   ├── MasterOKRPage.jsx     # OKR yearly management
│   ├── WorkspacesPage.jsx    # Workspace list
│   ├── PMWorkspacesPage.jsx  # Project management
│   └── *.jsx                 # Other pages
├── components/
│   ├── Sidebar.jsx           # Main navigation sidebar
│   ├── NotificationDropdown.jsx # Notification bell
│   └── *.jsx                 # Reusable components
└── index.css                 # Tailwind CSS + custom styles
```

---

## Database Schema

### Perubahan skema (wajib dibaca, berlaku sejak 2.3.0)

Skema produksi pernah menyimpang dari kode karena diubah langsung di database
(FK `task_assignees`). Mulai 2.3.0:

1. **Setiap** perubahan skema baru = satu berkas
   `server/db/migrations/NNN-nama-singkat.js` yang mengekspor `naik(db)`, lalu
   didaftarkan di `server/db/migrations/index.js` (nomor berikutnya, urut).
2. Runner `server/db/migrasi.js` menjalankan migrasi yang nomornya lebih besar
   dari `PRAGMA user_version`, masing-masing dalam satu transaksi. Gagal = server
   tidak start (lebih baik daripada skema setengah jadi).
3. Migrasi harus aman untuk **dua** kondisi: database produksi yang sudah ada dan
   database kosong (CI menjalankan semuanya di DB kosong setiap push).
4. **Jangan pernah** mengubah skema langsung di database produksi, dan jangan
   mengubah/menghapus migrasi yang sudah masuk `main`.
5. Blok cek-kolom lama di `db/connection.js` (`migrateColumns`) adalah baseline
   sebelum 2.3.0 — jangan ditambah lagi.

Uji lokal di database kosong, sama seperti CI:

```bash
export DB_PATH=/tmp/ci.sqlite PORT=5196 SMOKE_BASE=http://localhost:5196
rm -f $DB_PATH*; IZINKAN_FIXTURE=1 node server/scripts/fixture-uji.js
(cd server && node index.js &) ; sleep 3
(cd server && node scripts/smoke-test.js && node scripts/perdin-smoke.js && node scripts/keamanan-smoke.js)
```

### Core Tables

**members** - User accounts
```sql
id TEXT PRIMARY KEY           -- Unique user ID
name TEXT NOT NULL            -- Full name
short TEXT                    -- Initials/short name
email TEXT UNIQUE             -- Login email
password_hash TEXT            -- Bcrypt hashed password
level TEXT                    -- staff/manager/vp/direksi
role TEXT                     -- staff/manager/vp/bod
is_admin INTEGER              -- 1 = admin, 0 = regular
notif_deadline_days TEXT      -- '1,3,7' deadline notifications
```

**sessions** - Active sessions
```sql
id TEXT PRIMARY KEY           -- Session ID (cookie value)
member_id TEXT                -- FK to members.id
created_at INTEGER            -- Unix timestamp
```

### OKR Tables

**okr_periods** - Monthly OKR periods
```sql
id TEXT PRIMARY KEY
name TEXT                     -- "Juli 2026"
start_date TEXT               -- "2026-07-01"
end_date TEXT                 -- "2026-07-31"
status TEXT                   -- active/archived
```

**okr_objectives** - Monthly objectives
```sql
id TEXT PRIMARY KEY
period_id TEXT                -- FK to okr_periods.id
division_id TEXT              -- FK to divisions.id
name TEXT                     -- Objective description
position INTEGER              -- Display order
created_at INTEGER
```

**okr_key_results** - Monthly key results
```sql
id TEXT PRIMARY KEY
objective_id TEXT             -- FK to okr_objectives.id
name TEXT                     -- KR description
target REAL                   -- Target value (100%)
current REAL                  -- Current progress (0-100)
bobot INTEGER                 -- Weight (1-5)
leader_id TEXT                -- FK to members.id
created_at INTEGER
```

**okr_kr_assignees** - Many-to-many KR assignees
```sql
kr_id TEXT                    -- FK to okr_key_results.id
assignee_id TEXT              -- FK to members.id
PRIMARY KEY (kr_id, assignee_id)
```

**okr_yearly_*** - Parallel structure for yearly OKR

### Workspace Tables

**workspaces** - Task workspaces linked to OKRs
```sql
id TEXT PRIMARY KEY
name TEXT
key_result_id TEXT            -- FK to okr_key_results.id (1:1)
my_tasks_label TEXT           -- Custom label for task section
created_at INTEGER
```

**workspace_tasks** - Tasks in workspaces
```sql
id TEXT PRIMARY KEY
workspace_id TEXT             -- FK to workspaces.id
name TEXT
description TEXT
assignee_id TEXT              -- FK to members.id
status TEXT                   -- todo/in_progress/done
priority TEXT                 -- low/medium/high
due_date TEXT
position INTEGER
created_at INTEGER
```

### PM Workspace Tables (Standalone Project Management)

**pm_workspaces** - Project workspaces
```sql
id TEXT PRIMARY KEY
name TEXT
description TEXT
owner_id TEXT                 -- FK to members.id
status TEXT                   -- active/archived
is_private INTEGER            -- 0 = public, 1 = private
created_at INTEGER
```

**pm_workspace_members** - Workspace team
```sql
workspace_id TEXT             -- FK to pm_workspaces.id
member_id TEXT                -- FK to members.id
role TEXT                     -- owner/member
PRIMARY KEY (workspace_id, member_id)
```

**pm_categories** - Category grouping for lists
```sql
id TEXT PRIMARY KEY
workspace_id TEXT
name TEXT
position INTEGER
collapsed INTEGER             -- 0 = expanded, 1 = collapsed
```

**pm_lists** - Task lists in categories
```sql
id TEXT PRIMARY KEY
workspace_id TEXT
category_id TEXT              -- FK to pm_categories.id (nullable)
name TEXT
position INTEGER
```

**pm_tasks** - Tasks in PM workspaces
```sql
id TEXT PRIMARY KEY
list_id TEXT                  -- FK to pm_lists.id
workspace_id TEXT
name TEXT
description TEXT
leader_id TEXT                -- FK to members.id
assignee_id TEXT              -- FK to members.id
status TEXT                   -- todo/in_progress/done
priority TEXT
start_date TEXT
due_date TEXT
position INTEGER
created_at INTEGER
```

**pm_task_comments** - Task comments
```sql
id TEXT PRIMARY KEY
task_id TEXT                  -- FK to pm_tasks.id
author_id TEXT                -- FK to members.id
content TEXT
created_at INTEGER
```

**pm_task_attachments** - Task file attachments
```sql
id TEXT PRIMARY KEY
task_id TEXT                  -- FK to pm_tasks.id
filename TEXT                 -- Random filename in uploads/
original_name TEXT            -- User's original filename
file_size INTEGER
uploaded_by TEXT              -- FK to members.id
uploaded_at INTEGER
```

### Notification Tables

**notifications** - User notifications
```sql
id TEXT PRIMARY KEY
user_id TEXT                  -- FK to members.id
type TEXT                     -- task_assigned/kr_assigned/deadline_reminder
title TEXT
message TEXT
link TEXT                     -- Deep link to related entity
is_read INTEGER               -- 0 = unread, 1 = read
created_at INTEGER
```

**system_settings** - Global settings
```sql
key TEXT PRIMARY KEY          -- Setting name
value TEXT                    -- JSON value
updated_at INTEGER
```

---

## Authentication & Authorization

### Authentication Flow

1. **Login**: POST `/api/session/login`
   - Validasi email/password dengan bcrypt
   - Buat session ID random
   - Set cookie `nyala_session` (HttpOnly)

2. **Session Check**: GET `/api/session`
   - Read cookie `nyala_session`
   - Lookup session di database
   - Return user object atau 401

3. **Logout**: DELETE `/api/session`
   - Delete session dari database
   - Clear cookie

### Authorization Middleware

**requireAuth** - Memastikan user sudah login
```javascript
export function requireAuth(req, res, next) {
  const sid = req.cookies?.[SESSION_COOKIE];
  const user = sid && getSession(sid);
  if (!user) return res.status(401).json({ error: "unauthorized" });
  req.user = user;
  next();
}
```

**requireAdmin** - Hanya admin atau helpdesk
```javascript
export function requireAdmin(req, res, next) {
  if (!req.user.is_admin && req.user.role !== 'helpdesk') {
    return res.status(403).json({ error: "admin only" });
  }
  next();
}
```

**requireRoleAbove** - Level-based access
```javascript
// Staff < Manager < VP < Direksi
export const requireRoleAbove = (min) => (req, res, next) => {
  if ((LEVEL_RANK[req.user.level] ?? 0) < LEVEL_RANK[min]) {
    return res.status(403).json({ error: "insufficient role" });
  }
  next();
};
```

**requireOKRMonthlyEdit** - OKR monthly edit permission
- Admin, BoD, VP, Manager: ✅ Edit semua
- Staff: ❌ Read-only
- Leader/Assignee: ✅ Edit KR sendiri

**requireOKRYearlyEdit** - OKR yearly edit permission
- Admin, BoD, VP: ✅ Edit semua
- Manager: ❌ Tidak bisa edit yearly
- Leader/Assignee: ✅ Edit KR sendiri

### Impersonation (Admin Only)

Admin dapat login sebagai user lain untuk troubleshooting:
```javascript
POST /api/session/impersonate
{ "memberId": "user_123" }
```

Session akan berisi `original_user_id` untuk audit trail.

---

## API Endpoints

### Authentication

```
POST   /api/session/login              # Login
GET    /api/session                    # Get current session
DELETE /api/session                    # Logout
POST   /api/session/impersonate        # Admin: impersonate user
POST   /api/session/change-password    # Change own password
PATCH  /api/session/notification-settings  # Update notif preferences
```

### Members (Admin Only)

```
GET    /api/members                    # List all members
POST   /api/members                    # Create member
PATCH  /api/members/:id                # Update member
DELETE /api/members/:id                # Delete member
```

### OKR Monthly

```
# Periods (Admin Only)
GET    /api/okr/periods                # List periods
GET    /api/okr/periods/active         # Get active period
POST   /api/okr/periods                # Create period
PATCH  /api/okr/periods/:id            # Update period

# Objectives
GET    /api/okr/objectives?period_id=X # List objectives
POST   /api/okr/objectives             # Create objective
PATCH  /api/okr/objectives/:id         # Update objective
DELETE /api/okr/objectives/:id         # Delete objective

# Key Results
GET    /api/okr/key-results?objective_id=X  # List KRs
POST   /api/okr/key-results            # Create KR
PATCH  /api/okr/key-results/:id        # Update KR (permission check)
DELETE /api/okr/key-results/:id        # Delete KR

# Dashboard
GET    /api/okr/dashboard/performance?period_id=X  # Performance report
GET    /api/okr/dashboard/history      # Historical performance
```

### OKR Yearly

```
# Parallel structure dengan prefix /api/okr-yearly/
GET    /api/okr-yearly/periods
POST   /api/okr-yearly/objectives
PATCH  /api/okr-yearly/key-results/:id  # VP+ atau leader/assignee
```

### Workspaces (OKR-linked)

```
GET    /api/workspaces                 # List workspaces (filtered by team)
POST   /api/workspaces                 # Create workspace
PATCH  /api/workspaces/:id             # Update workspace
DELETE /api/workspaces/:id             # Delete workspace

GET    /api/workspaces/:id/tasks       # List tasks
POST   /api/workspaces/:id/tasks       # Create task
PATCH  /api/workspaces/:id/tasks/:taskId  # Update task
DELETE /api/workspaces/:id/tasks/:taskId  # Delete task

GET    /api/workspaces/:id/key-results # Get linked KR data
```

### PM Workspaces (Standalone)

```
GET    /api/pm/workspaces?status=active  # List PM workspaces
POST   /api/pm/workspaces              # Create workspace
PATCH  /api/pm/workspaces/:id          # Update workspace
DELETE /api/pm/workspaces/:id          # Delete workspace

# Members
GET    /api/pm/workspaces/:id/members  # List members
POST   /api/pm/workspaces/:id/members  # Add member
DELETE /api/pm/workspaces/:id/members/:memberId  # Remove member

# Categories
GET    /api/pm/workspaces/:id/categories
POST   /api/pm/workspaces/:id/categories
PATCH  /api/pm/categories/:id
DELETE /api/pm/categories/:id

# Lists
GET    /api/pm/workspaces/:id/lists
POST   /api/pm/workspaces/:id/lists
PATCH  /api/pm/lists/:id
DELETE /api/pm/lists/:id

# Tasks
GET    /api/pm/workspaces/:id/tasks    # List all tasks in workspace
GET    /api/pm/tasks/my-assigned       # My assigned tasks across all workspaces
POST   /api/pm/lists/:listId/tasks     # Create task in list
PATCH  /api/pm/tasks/:id               # Update task
DELETE /api/pm/tasks/:id               # Delete task

# Comments
GET    /api/pm/tasks/:taskId/comments
POST   /api/pm/tasks/:taskId/comments
DELETE /api/pm/comments/:id

# Attachments
GET    /api/pm/tasks/:taskId/attachments
POST   /api/pm/tasks/:taskId/attachments  # multipart/form-data
GET    /api/pm/attachments/:id/download
DELETE /api/pm/attachments/:id
```

### Notifications

```
GET    /api/notifications?limit=50&unread_only=true  # List notifications
GET    /api/notifications/unread-count  # Get unread count
PATCH  /api/notifications/:id/read     # Mark as read
POST   /api/notifications/mark-all-read  # Mark all as read
DELETE /api/notifications/:id          # Delete notification
```

### File Attachments

```
POST   /api/attachments/upload         # Upload file (multipart/form-data)
GET    /api/attachments/:filename      # Download file
DELETE /api/attachments/:filename      # Delete file
```

### System Settings (Admin Only)

```
GET    /api/settings                   # Get all settings
GET    /api/settings/okr-period        # Get active OKR period
POST   /api/settings/okr-period        # Set active OKR period
```

---

## Frontend Architecture

### Routing (React Router)

```jsx
// App.jsx
<BrowserRouter>
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/" element={<ProtectedLayout />}>
      <Route index element={<HomePage />} />
      <Route path="team" element={<TeamPage />} />
      <Route path="okr-monitoring" element={<OKRMonitoringPage />} />
      <Route path="master-okr" element={<MasterOKRPage />} />
      <Route path="workspaces" element={<WorkspacesPage />} />
      <Route path="pm-workspaces" element={<PMWorkspacesPage />} />
      <Route path="settings" element={<SettingsPage />} />
    </Route>
  </Routes>
</BrowserRouter>
```

### API Client Pattern

```javascript
// api.js
export const api = {
  login: (email, password) =>
    fetchJson("/api/session/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  
  getObjectives: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr/objectives${query ? "?" + query : ""}`);
  },
};

// Usage in components
const objectives = await api.getObjectives({ period_id: activePeriod.id });
```

### State Management

**No Redux/Zustand** - Menggunakan React Hooks:
```jsx
const [data, setData] = useState([]);
const [loading, setLoading] = useState(true);

useEffect(() => {
  async function loadData() {
    setLoading(true);
    try {
      const result = await api.getObjectives();
      setData(result);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }
  loadData();
}, [dependencies]);
```

### Notification Polling

```jsx
// App.jsx
useEffect(() => {
  const interval = setInterval(async () => {
    const { count } = await api.getUnreadCount();
    setUnreadCount(count);
  }, 5000); // Poll every 5 seconds

  return () => clearInterval(interval);
}, []);
```

### Inline Editing Pattern

```jsx
// OKRMonitoringPage.jsx
const [editingKR, setEditingKR] = useState(null);
const [editForm, setEditForm] = useState({});

const startEditKR = (kr) => {
  setEditingKR(kr.id);
  setEditForm({ current: kr.current, bobot: kr.bobot });
};

const saveKR = async (krId) => {
  await api.updateKeyResult(krId, editForm);
  setEditingKR(null);
  reloadData();
};

// Render
{editingKR === kr.id ? (
  <input
    value={editForm.current}
    onChange={(e) => setEditForm({ ...editForm, current: e.target.value })}
  />
) : (
  <span>{kr.current}%</span>
)}
```

---

## Deployment

### Rilis, tag, dan rollback (GitHub Actions)

Produksi dideploy dari GitHub. Tag adalah titik rollback.

| Aksi | Cara |
|---|---|
| Rilis baru | `./deploy/release.sh 2.1.0 "catatan singkat"` |
| Deploy biasa | `git push origin main` |
| Rollback | `./deploy/rollback.sh v2.0.0` (atau Actions → Run workflow → isi `ref`) |
| Maju lagi | `./deploy/rollback.sh main` |

Alur: tag `v*` di-push → workflow `.github/workflows/deploy.yml` menjalankan
SSH ke VPS → `git fetch --tags` + `git checkout --detach <ref>` di
`/opt/nyala-workspace` → `deploy/deploy-vps.sh` (backup DB, build, restart,
tunggu `healthy`, cek `UI=200` & `API=401`).

Model branch:

- `main` = produksi. Setiap push ke `main` langsung deploy.
- `feat/*`, `fix/*` = kerja harian; merge ke `main` kalau sudah siap.
- `vX.Y.Z` = rilis. Jangan hapus tag; itu satu-satunya jalan pulang.

Yang TIDAK pernah tersentuh checkout/rollback: `server/db/` dan `uploads/`
(gitignored + bind-mount di `docker-compose.prod.yml`).

### Production Build

```bash
# 1. Install dependencies
npm install

# 2. Build frontend
cd client
npm run build
# Output: client/dist/

# 3. Serve static files from Express
# server/server.js already configured to serve client/dist/
```

### Environment Variables

Create `.env` file di root:
```env
NODE_ENV=production
PORT=5170
DB_PATH=/var/db/nyala.db
SESSION_SECRET=your-secret-key-here
```

Update `server/config.js` to read from env:
```javascript
export const DB_PATH = process.env.DB_PATH || "./nyala.db";
export const PORT = process.env.PORT || 5170;
```

### Reverse Proxy (Nginx)

```nginx
server {
  listen 80;
  server_name nyala.example.com;

  location / {
    proxy_pass http://localhost:5170;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

### Process Management (PM2)

```bash
# Install PM2
npm install -g pm2

# Start server
cd /path/to/nyala-workspace-v2/server
pm2 start server.js --name nyala-backend

# Save PM2 config
pm2 save
pm2 startup
```

### Database Backup

```bash
# Backup SQLite database
cp ./nyala.db ./backups/nyala-$(date +%Y%m%d).db

# Cron job untuk backup harian
0 2 * * * cp /var/db/nyala.db /var/backups/nyala-$(date +\%Y\%m\%d).db
```

---

## Testing

### Manual Testing Checklist

**Authentication**
- [ ] Login dengan email/password valid
- [ ] Login dengan password salah (harus gagal)
- [ ] Logout menghapus session
- [ ] Akses halaman tanpa login redirect ke /login

**Authorization**
- [ ] Staff tidak bisa edit monthly OKR (kecuali sebagai leader/assignee)
- [ ] Manager bisa edit monthly OKR
- [ ] VP bisa edit monthly dan yearly OKR
- [ ] Admin bisa impersonate user lain

**OKR Monthly**
- [ ] Buat objective baru
- [ ] Tambah key result dengan leader dan assignees
- [ ] Update progress KR (inline edit di Monitoring)
- [ ] Filter Monitoring by division
- [ ] Hitung performance score (bobot 1-5)

**OKR Yearly**
- [ ] Buat objective tahunan
- [ ] Tambah KR dengan multiple assignees
- [ ] VP dapat edit, Manager tidak bisa

**Workspaces**
- [ ] Buat workspace linked to KR
- [ ] Task assignment trigger notifikasi
- [ ] Workspace hanya tampil untuk team yang relevan
- [ ] Admin/Direksi lihat semua workspace

**PM Workspaces**
- [ ] Buat workspace standalone
- [ ] Tambah member ke workspace
- [ ] Buat category dan list
- [ ] Buat task dengan leader/assignee
- [ ] Upload attachment (max 10MB)
- [ ] Download attachment
- [ ] Comment di task

**Notifications**
- [ ] Notifikasi saat di-assign task
- [ ] Notifikasi saat di-assign KR
- [ ] Deadline reminder H-1, H-3, H-7
- [ ] Mark as read
- [ ] Unread counter update otomatis

**File Upload**
- [ ] Upload file < 10MB berhasil
- [ ] Upload file > 10MB ditolak
- [ ] Extension tidak diizinkan ditolak (.exe, .sh)
- [ ] Download file berhasil

### Unit Testing (Future)

Gunakan **Vitest** untuk frontend dan **Jest** untuk backend:

```bash
# Install testing libraries
npm install -D vitest @testing-library/react jest supertest

# Add scripts to package.json
"test": "vitest",
"test:server": "jest server/"
```

---

## Security Guidelines

### Input Validation

**DO**: Validasi di backend
```javascript
if (!email || !password) {
  return res.status(400).json({ error: "Email and password required" });
}
if (password.length < 8) {
  return res.status(400).json({ error: "Password must be at least 8 characters" });
}
```

**DON'T**: Trust client-side validation saja

### SQL Injection Prevention

**DO**: Gunakan parameterized queries
```javascript
db.prepare("SELECT * FROM members WHERE id = ?").get(userId);
```

**DON'T**: String concatenation
```javascript
db.exec(`SELECT * FROM members WHERE id = '${userId}'`); // ❌ BAHAYA
```

### Password Handling

**DO**: Hash dengan bcrypt
```javascript
import bcrypt from "bcryptjs";
const hash = bcrypt.hashSync(password, 10);
```

**DON'T**: Simpan plaintext atau custom hash

### Authorization Checks

**DO**: Cek ownership di setiap endpoint
```javascript
const task = db.prepare("SELECT * FROM workspace_tasks WHERE id = ? AND assignee_id = ?")
  .get(taskId, req.user.id);
```

**DON'T**: Hanya cek di frontend

### File Upload Security

**DO**: Whitelist extension dan limit size
```javascript
const ALLOWED_EXT = ['.pdf', '.doc', '.jpg', '.png'];
const MAX_SIZE = 10 * 1024 * 1024; // 10MB
```

**DON'T**: Allow semua file type

### Session Management

**DO**: HttpOnly cookies
```javascript
res.cookie('nyala_session', sessionId, { httpOnly: true, secure: true });
```

**DON'T**: Store session di localStorage

---

## Troubleshooting

### Server Tidak Start

**Error**: `EADDRINUSE: address already in use :::5170`

**Fix**: Kill proses yang menggunakan port 5170
```bash
lsof -ti:5170 | xargs kill -9
```

### Database Locked

**Error**: `SQLITE_BUSY: database is locked`

**Fix**: Pastikan tidak ada multiple connection
```javascript
// Gunakan single shared instance
import { db } from "./db/connection.js";
```

### Session Hilang Setelah Refresh

**Penyebab**: Cookie tidak ter-set

**Fix**: Pastikan `credentials: "include"` di fetch
```javascript
fetch("/api/session", { credentials: "include" })
```

### Notifikasi Tidak Muncul

**Debug**:
1. Cek cron job jalan: `ps aux | grep node.*cron`
2. Cek notifikasi di database: `SELECT * FROM notifications WHERE user_id = 'user_xxx'`
3. Cek polling interval di browser console

### File Upload Gagal

**Error**: `LIMIT_FILE_SIZE`

**Fix**: File terlalu besar, max 10MB

**Error**: `Invalid file type`

**Fix**: Extension tidak diizinkan, cek `ALLOWED_EXTENSIONS`

### Permission Denied di OKR

**Debug**:
1. Cek role user: `req.user.role`
2. Cek apakah user adalah leader/assignee KR tersebut
3. Cek middleware yang digunakan di route

### Migration Gagal

**Error**: `table already exists`

**Fix**: Migration sudah dijalankan sebelumnya (idempotent)

**Error**: `no such column`

**Fix**: Hapus database dan seed ulang (development only)
```bash
rm nyala.db nyala.db-shm nyala.db-wal
node -e "import('./server/db/connection.js').then(m => m.initDb())"
```

---

## Contribution Guidelines

### Commit Message Format

```
<type>: <subject>

<body>

<footer>
```

**Types**:
- `feat`: Fitur baru
- `fix`: Bug fix
- `refactor`: Refactoring code
- `docs`: Dokumentasi
- `style`: Formatting, whitespace
- `test`: Menambah test
- `chore`: Maintenance

**Contoh**:
```
feat: tambah inline edit di OKR Monitoring

- Tambah state editingKR dan editForm
- Tambah button Edit/Save/Cancel
- Update API call ke updateKeyResult

Closes #123
```

### Code Style

- **Indentation**: 2 spaces
- **Quotes**: Double quotes untuk string
- **Semicolons**: Yes (Express convention)
- **Trailing comma**: Yes di object/array

### Pull Request Checklist

- [ ] Code tested manually
- [ ] No console.log in production code
- [ ] Update DEVELOPMENT.md jika ada perubahan arsitektur
- [ ] Security implications reviewed
- [ ] Database migration idempotent

---

## Kontak & Support

**Developer**: Abisetra  
**Email**: support@nyala.com  
**Dokumentasi**: `/DEVELOPMENT.md` (file ini)  
**Security Audit**: `/SECURITY-AUDIT.md`

---

**Last Updated**: 12 Agustus 2026 oleh OpenClaude AI
