# Nyala Workspace — OKR & Project Management

![Version](https://img.shields.io/badge/version-2.1-blue)
![Node](https://img.shields.io/badge/node-18+-green)
![Security](https://img.shields.io/badge/security-8.5%2F10-brightgreen)

Sistem manajemen OKR (Objectives and Key Results) terintegrasi dengan project management workspace, task tracking, notification system, dan performance monitoring.

## ✨ Features

### 🎯 OKR Management
- **Monthly & Yearly OKR** - Tracking objektif bulanan dan tahunan
- **Performance Dashboard** - Leaderboard dengan weighted scoring (bobot 1-5)
- **Multi-level Permissions** - Role-based access (Staff, Manager, VP, BoD)
- **Leader & Assignees** - Multiple assignees per key result
- **Inline Editing** - Update progress langsung dari monitoring page
- **Division Filtering** - Filter monitoring by division

### 📊 Project Management
- **Standalone PM Workspaces** - Project workspace terpisah dari OKR
- **Categories & Lists** - Organisasi task yang fleksibel
- **Task Management** - Leader, assignee, priority, deadline tracking
- **File Attachments** - Upload dokumen ke task (max 10MB)
- **Comments** - Diskusi dan kolaborasi di task level
- **Team Collaboration** - Workspace membership management

### 🔔 Notification System
- **Real-time Updates** - Polling-based notification counter (5s interval)
- **Task Assignments** - Notifikasi saat di-assign task/KR
- **Deadline Reminders** - Customizable H-1, H-3, H-7 reminders
- **In-app Notifications** - Dropdown notification center dengan deep links

### 👥 Team Management
- **User Roles** - Admin, Helpdesk, BoD, VP, Manager, Staff
- **Impersonation** - Admin dapat login sebagai user untuk troubleshooting
- **Division Management** - Group OKR by division
- **Member Search** - Cari member by name, email, initials, level
- **Activity Log** - Track semua perubahan sistem

### 🔒 Security
- **Bcrypt Password Hashing** - 10 salt rounds
- **Session-based Auth** - Secure HttpOnly cookies
- **Role-based Authorization** - Fine-grained permissions
- **SQL Injection Protection** - Parameterized queries
- **File Upload Validation** - Extension whitelist & size limit
- **Security Score**: 8.5/10 (Production-ready)

## 🚀 Quick Start

> **Windows / tanpa Node lokal?** Pakai Docker — lihat **[DOCKER.md](DOCKER.md)**.
> `docker compose up -d --build` → web di http://localhost:5373, API di http://localhost:5370.
> Ini cara yang direkomendasikan, karena `node_modules` yang ada di repo dibuild untuk Linux.

### Prerequisites
- Node.js 18+
- npm 9+

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Development Server

```bash
npm run dev
```

Server akan berjalan di:
- **Frontend**: http://localhost:5173
- **Backend**: http://localhost:5170

### 3. Login

Default admin account:
- Email: `admin@nyala.com`
- Password: `admin123`

## 📦 Tech Stack

**Backend**
- Express.js 4.18
- SQLite3 (better-sqlite3) with WAL mode
- bcryptjs for password hashing
- Multer for file uploads
- cookie-parser for session management

**Frontend**
- React 18 with Hooks
- Vite 4 (fast HMR)
- Tailwind CSS for styling
- Lucide React for icons
- React Router 6 for navigation

**Monorepo**
- concurrently for parallel dev servers
- Single `npm run dev` command

## 📁 Project Structure

```
nyala-workspace-v2/
├── client/              # React frontend (Vite)
│   ├── src/
│   │   ├── pages/       # Page components
│   │   │   ├── LoginPage.jsx
│   │   │   ├── HomePage.jsx
│   │   │   ├── TeamPage.jsx
│   │   │   ├── OKRMonitoringPage.jsx
│   │   │   ├── MasterOKRPage.jsx
│   │   │   ├── PMWorkspacesPage.jsx
│   │   │   └── *.jsx
│   │   ├── components/  # Reusable UI components
│   │   │   ├── Sidebar.jsx
│   │   │   ├── NotificationDropdown.jsx
│   │   │   └── *.jsx
│   │   ├── api.js       # API client functions
│   │   ├── App.jsx      # Root component + routing
│   │   └── main.jsx     # Entry point
│   └── package.json
├── server/              # Express backend
│   ├── routes/          # API routes
│   │   ├── session.js   # Auth endpoints
│   │   ├── members.js   # User management
│   │   ├── okr.js       # Monthly OKR
│   │   ├── okr-yearly.js # Yearly OKR
│   │   ├── pm-workspaces.js # Project management
│   │   ├── notifications.js # Notification system
│   │   └── *.js
│   ├── db/              # Database & migrations
│   │   ├── connection.js # SQLite setup + migrations
│   │   ├── schema.sql    # Database schema
│   │   ├── seed.js       # Initial data
│   │   ├── sessions.js   # Session management
│   │   └── *.js
│   ├── middleware/
│   │   └── auth.js      # Auth & authorization
│   ├── cron.js          # Scheduled jobs
│   ├── server.js        # Express app entry
│   └── package.json
├── DEVELOPMENT.md       # Complete development guide
├── SECURITY-AUDIT.md    # Security audit report
├── README.md            # This file
└── package.json         # Root monorepo config
```

## 🛠️ Available Scripts

```bash
# Development
npm run dev              # Run both frontend and backend (recommended)
npm run dev:server       # Run backend only
npm run dev:client       # Run frontend only

# Production
npm run build            # Build client for production
npm run build:server     # Prepare server for production
npm start                # Run production server

# Maintenance
npm run clean            # Remove node_modules and build artifacts
```

## 🎭 Role System & Permissions

| Role | OKR Monthly | OKR Yearly | Workspace Access | Admin Functions |
|------|-------------|------------|------------------|-----------------|
| **Admin** | ✅ Edit all | ✅ Edit all | ✅ View all | ✅ Full access |
| **BoD (Direksi)** | ✅ Edit all | ✅ Edit all | ✅ View all | ❌ No |
| **VP** | ✅ Edit all | ✅ Edit all | ✅ Team only | ❌ No |
| **Manager** | ✅ Edit all | ❌ Read-only | ✅ Team only | ❌ No |
| **Staff** | ❌ Read-only* | ❌ Read-only* | ✅ Team only | ❌ No |
| **Helpdesk** | ❌ Read-only | ❌ Read-only | ✅ View all | ⚠️ User mgmt |

*Staff dapat edit KR jika menjadi **Leader** atau **Assignee** dari KR tersebut.

### Special Permissions
- **Leader & Assignees**: Dapat edit KR mereka sendiri regardless of role
- **Workspace Team**: Hanya melihat workspace yang linked ke KR mereka
- **Admin Impersonation**: Admin dapat login sebagai user lain untuk troubleshooting

## 📊 Database

- **Engine**: SQLite3 with WAL mode (better concurrency)
- **Location**: `server/nyala.db`
- **Schema**: `server/db/schema.sql`
- **Migrations**: Auto-run on startup via `connection.js`
- **Seed Data**: Auto-seed jika database kosong

### Key Tables
- `members` - Users
- `okr_periods`, `okr_objectives`, `okr_key_results` - Monthly OKR
- `okr_yearly_periods`, `okr_yearly_objectives`, `okr_yearly_key_results` - Yearly OKR
- `okr_kr_assignees`, `okr_yearly_kr_assignees` - Many-to-many assignees
- `pm_workspaces`, `pm_lists`, `pm_tasks` - Project management
- `notifications` - Notification system
- `system_settings` - Global settings
- `activity_log` - Audit trail

## 📚 Documentation

- **[docs/PANDUAN-PENGGUNAAN.md](./docs/PANDUAN-PENGGUNAAN.md)** - Panduan penggunaan web per peran (dengan tangkapan layar)
- **[docs/pengujian/LAPORAN-PENGUJIAN-E2E.md](./docs/pengujian/LAPORAN-PENGUJIAN-E2E.md)** - Laporan pengujian end-to-end & temuan bug
- **[e2e/README.md](./e2e/README.md)** - Cara menjalankan pengujian E2E (`./e2e/jalankan.sh`)

- **[DEVELOPMENT.md](./DEVELOPMENT.md)** - Complete development guide
  - Setup & installation
  - Database schema details
  - API endpoints reference
  - Authentication & authorization
  - Frontend architecture
  - Deployment guide
  - Security guidelines
  - Troubleshooting

- **[SECURITY-AUDIT.md](./SECURITY-AUDIT.md)** - Security audit report
  - OWASP Top 10 coverage
  - Vulnerability assessment
  - Security recommendations
  - Audit score: 8.5/10

## 🔒 Security Features

✅ **Authentication**
- Bcrypt password hashing (10 salt rounds)
- HttpOnly session cookies
- Session-based authentication

✅ **Authorization**
- Role-based access control (RBAC)
- Resource-level ownership checks
- Fine-grained OKR permissions

✅ **Data Protection**
- Parameterized SQL queries (no injection)
- Password never returned in API responses
- File upload validation (extension + size)

✅ **Best Practices**
- Foreign key constraints
- Input validation
- Error handling
- Audit logging

⚠️ **Planned Improvements**
- CSRF protection
- Rate limiting on login
- Session expiry timeout

## 🚀 Deployment

### Production Setup

1. **Build frontend**
   ```bash
   npm run build
   ```

2. **Set environment variables**
   ```bash
   export NODE_ENV=production
   export PORT=5170
   export DB_PATH=/var/db/nyala.db
   ```

3. **Start server**
   ```bash
   npm start
   ```

### With PM2

```bash
npm install -g pm2
cd server
pm2 start server.js --name nyala-backend
pm2 save
pm2 startup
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

## 🧪 Testing Checklist

- [ ] Login/logout flow
- [ ] Role-based permissions
- [ ] OKR create/edit/delete (monthly & yearly)
- [ ] Performance dashboard calculation
- [ ] Workspace task management
- [ ] PM workspace features
- [ ] File upload/download
- [ ] Notification system
- [ ] Deadline reminders
- [ ] Team search functionality

## 🗺️ Roadmap

### ✅ Completed
- [x] OKR Monthly & Yearly system
- [x] Role-based permissions with leader/assignee
- [x] Multiple assignees per KR
- [x] Standalone PM workspaces
- [x] Notification system with polling
- [x] Deadline reminders (H-1, H-3, H-7)
- [x] File attachments
- [x] Team search
- [x] Inline OKR editing
- [x] Activity logging
- [x] Admin impersonation
- [x] System settings management

### 🚧 Planned
- [ ] CSRF protection
- [ ] Rate limiting
- [ ] Session expiry
- [ ] Email notifications
- [ ] Export to Excel/PDF
- [ ] Advanced reporting & analytics
- [ ] Mobile responsive optimization
- [ ] Dark mode
- [ ] API documentation (Swagger)
- [ ] Unit & integration tests
- [ ] WebSocket for real-time notifications

## 🤝 Contributing

See [DEVELOPMENT.md](./DEVELOPMENT.md#contribution-guidelines) for contribution guidelines.

### Commit Message Format
```
<type>: <subject>

feat: Fitur baru
fix: Bug fix
refactor: Code refactoring
docs: Dokumentasi
style: Formatting
test: Testing
chore: Maintenance
```

## 📞 Support

- **Documentation**: [DEVELOPMENT.md](./DEVELOPMENT.md)
- **Security**: [SECURITY-AUDIT.md](./SECURITY-AUDIT.md)
- **Issues**: Create GitHub issue
- **Email**: support@nyala.com

## 📄 License

MIT License

---

**Built with ❤️ using React, Express, and SQLite**  
**Last Updated**: 12 Agustus 2026  
**Version**: 2.0
