// Admin Routes - Data & Privacy
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAdmin, requirePermission } from "../middleware/auth.js";
import fs from "fs";
import path from "path";
import multer from "multer";
import { DB_PATH } from "../config.js";
import { recordLog } from "../db/activity.js";
import { buatCadangan, jadwalkanPemulihan } from "../services/db-cadangan.js";

const router = Router();

// Unggahan database untuk restore: hanya ke folder sementara di samping DB,
// dibatasi 100 MB. Validasi isi dilakukan services/db-cadangan.js.
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const tempDir = path.join(path.dirname(DB_PATH), "temp");
      fs.mkdirSync(tempDir, { recursive: true });
      cb(null, tempDir);
    },
    filename: (req, file, cb) => cb(null, `restore-${Date.now()}.sqlite`),
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Backup database: salinan online konsisten (aman untuk WAL) lewat API
// better-sqlite3, lalu diunduh. Salinan juga tertinggal di db/backups.
router.get("/api/admin/backup-database", requirePermission("data_privacy", "backup"), async (req, res) => {
  const tanggal = new Date().toISOString().slice(0, 10);
  const jalur = await buatCadangan("unduhan");
  recordLog({
    actorId: req.user.id,
    action: "backup",
    entityType: "database",
    entityId: path.basename(jalur),
    entityName: "database",
    summary: "Mengunduh backup database",
  });
  res.download(jalur, `nyalaos-backup-${tanggal}.sqlite`);
});

// Restore database: validasi -> cadangan DB live -> jadwalkan penggantian ->
// server dimatikan rapi; container (restart: unless-stopped) menyala lagi dan
// db/pemulihan.js menukar berkas sebelum koneksi dibuka.
router.post("/api/admin/restore-database", requireAdmin, upload.single("database"), async (req, res) => {
  if (req.user.impersonated_by) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    return res.status(403).json({ error: "Restore tidak boleh dilakukan saat menyamar" });
  }
  if (!req.file) return res.status(400).json({ error: "Berkas database belum diunggah" });

  let hasil;
  try {
    hasil = await jadwalkanPemulihan(req.file.path);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  recordLog({
    actorId: req.user.id,
    action: "restore",
    entityType: "database",
    entityId: path.basename(hasil.cadangan),
    entityName: "database",
    summary: `Menjadwalkan restore database (${hasil.anggota} anggota); cadangan sebelum restore: ${path.basename(hasil.cadangan)}`,
  });

  res.json({
    success: true,
    message: "Database tervalidasi. Server dimulai ulang untuk menerapkan restore.",
    backup_location: path.basename(hasil.cadangan),
  });

  // Matikan rapi setelah respons terkirim (handler SIGTERM di index.js).
  setTimeout(() => process.kill(process.pid, "SIGTERM"), 500);
});

// Export All Data or Per User
router.get("/api/admin/export-data", requirePermission("data_privacy", "export"), (req, res) => {
  try {
    const { user_id } = req.query;
    const exportData = {};

    if (user_id) {
      // Export per user
      exportData.user = db.prepare("SELECT * FROM members WHERE id = ?").get(user_id);

      // OKR Monthly - Objectives owned by user
      exportData.okr_monthly_objectives = db.prepare(`
        SELECT * FROM okr_objectives WHERE owner_id = ?
      `).all(user_id);

      // OKR Monthly - Key Results assigned to user
      exportData.okr_monthly_key_results = db.prepare(`
        SELECT kr.* FROM okr_key_results kr
        LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
        WHERE kr.leader_id = ? OR a.member_id = ?
      `).all(user_id, user_id);

      // OKR Yearly - Objectives owned by user
      exportData.okr_yearly_objectives = db.prepare(`
        SELECT * FROM okr_yearly_objectives WHERE owner_id = ?
      `).all(user_id);

      // OKR Yearly - Key Results assigned to user
      exportData.okr_yearly_key_results = db.prepare(`
        SELECT kr.* FROM okr_yearly_key_results kr
        LEFT JOIN okr_yearly_kr_assignees a ON kr.id = a.kr_id
        WHERE kr.leader_id = ? OR a.member_id = ?
      `).all(user_id, user_id);

      // PM Workspaces owned by user
      exportData.pm_workspaces = db.prepare(`
        SELECT * FROM pm_workspaces WHERE owner_id = ?
      `).all(user_id);

      // PM Tasks assigned to user
      exportData.pm_tasks = db.prepare(`
        SELECT * FROM pm_tasks WHERE assignee_id = ?
      `).all(user_id);

      // Activity log for user
      exportData.activity_log = db.prepare(`
        SELECT * FROM activity_log WHERE actor_id = ? ORDER BY created_at DESC LIMIT 1000
      `).all(user_id);

      // Notifications for user
      exportData.notifications = db.prepare(`
        SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000
      `).all(user_id);

    } else {
      // Export all data
      exportData.members = db.prepare("SELECT * FROM members").all();
      exportData.divisions = db.prepare("SELECT * FROM divisions").all();

      // OKR Monthly
      exportData.okr_periods = db.prepare("SELECT * FROM okr_periods").all();
      exportData.okr_objectives = db.prepare("SELECT * FROM okr_objectives").all();
      exportData.okr_key_results = db.prepare("SELECT * FROM okr_key_results").all();
      exportData.okr_thresholds = db.prepare("SELECT * FROM okr_thresholds").all();

      // OKR Yearly
      exportData.okr_yearly_periods = db.prepare("SELECT * FROM okr_yearly_periods").all();
      exportData.okr_yearly_objectives = db.prepare("SELECT * FROM okr_yearly_objectives").all();
      exportData.okr_yearly_key_results = db.prepare("SELECT * FROM okr_yearly_key_results").all();

      // PM Workspaces
      exportData.pm_workspaces = db.prepare("SELECT * FROM pm_workspaces").all();
      exportData.pm_categories = db.prepare("SELECT * FROM pm_categories").all();
      exportData.pm_lists = db.prepare("SELECT * FROM pm_lists").all();
      exportData.pm_tasks = db.prepare("SELECT * FROM pm_tasks").all();
      exportData.pm_comments = db.prepare("SELECT * FROM pm_comments").all();
      exportData.pm_attachments = db.prepare("SELECT * FROM pm_attachments").all();

      // Direct Messages
      exportData.dm_conversations = db.prepare("SELECT * FROM dm_conversations").all();
      exportData.dm_messages = db.prepare("SELECT * FROM dm_messages").all();

      // System
      exportData.activity_log = db.prepare("SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 10000").all();
      exportData.notifications = db.prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 10000").all();
      exportData.automations = db.prepare("SELECT * FROM automations").all();
      exportData.system_settings = db.prepare("SELECT * FROM system_settings").all();
    }

    exportData.exported_at = new Date().toISOString();
    exportData.exported_by = req.user.id;

    res.json(exportData);
  } catch (e) {
    console.error("Export data error:", e);
    res.status(500).json({ error: e.message });
  }
});

export default router;
