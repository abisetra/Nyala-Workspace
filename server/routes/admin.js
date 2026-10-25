// Admin Routes - Data & Privacy
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAdmin } from "../middleware/auth.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { promisify } from "util";
import multer from "multer";

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = Router();

// Configure multer for database upload
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const tempDir = path.join(__dirname, "../db/temp");
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      cb(null, tempDir);
    },
    filename: (req, file, cb) => {
      cb(null, `restore-${Date.now()}.sqlite`);
    }
  }),
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB max
});

// Backup Database - Proper SQLite backup with WAL checkpoint
router.get("/api/admin/backup-database", requireAdmin, async (req, res) => {
  try {
    const dbPath = path.join(__dirname, "../db/nyalaos.sqlite");
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    const backupPath = path.join(__dirname, "../db/backups", `nyalaos-backup-${timestamp}.sqlite`);

    // Create backups directory if not exists
    const backupsDir = path.join(__dirname, "../db/backups");
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }

    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({ error: "Database file not found" });
    }

    // Use SQLite .backup command which properly handles WAL mode
    await execAsync(`sqlite3 "${dbPath}" ".backup '${backupPath}'"`);

    // Verify backup was created
    if (!fs.existsSync(backupPath)) {
      return res.status(500).json({ error: "Backup file was not created" });
    }

    // Send the backup file
    res.download(backupPath, `nyalaos-backup-${timestamp}.sqlite`, (err) => {
      if (err) {
        console.error("Error downloading backup:", err);
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to download backup" });
        }
      }
      // Optionally delete the temporary backup file after download
      // fs.unlinkSync(backupPath);
    });
  } catch (e) {
    console.error("Backup database error:", e);
    res.status(500).json({ error: e.message });
  }
});

// Restore Database - Upload and restore from backup
router.post("/api/admin/restore-database", requireAdmin, upload.single("database"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No database file uploaded" });
    }

    const dbPath = path.join(__dirname, "../db/nyalaos.sqlite");
    const uploadedFile = req.file.path;

    // Validate that uploaded file is a valid SQLite database
    try {
      await execAsync(`sqlite3 "${uploadedFile}" "SELECT 1"`);
    } catch (e) {
      fs.unlinkSync(uploadedFile); // Clean up invalid file
      return res.status(400).json({ error: "Invalid SQLite database file" });
    }

    // Create backup of current database before restore
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    const backupPath = path.join(__dirname, "../db/backups", `nyalaos-backup-before-restore-${timestamp}.sqlite`);
    const backupsDir = path.join(__dirname, "../db/backups");

    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }

    // Backup current database
    if (fs.existsSync(dbPath)) {
      await execAsync(`sqlite3 "${dbPath}" ".backup '${backupPath}'"`);
    }

    // Close the database connection
    db.close();

    // Wait a bit for connection to close
    await new Promise(resolve => setTimeout(resolve, 500));

    // Replace database file
    fs.copyFileSync(uploadedFile, dbPath);

    // Clean up uploaded file
    fs.unlinkSync(uploadedFile);

    // Send success response
    res.json({
      success: true,
      message: "Database restored successfully. Server will restart automatically.",
      backup_location: backupPath
    });

    // Exit process after response is sent - pm2/nodemon will restart automatically
    setTimeout(() => {
      console.log("[admin] Database restored, restarting server...");
      process.exit(0);
    }, 500);

  } catch (e) {
    console.error("Restore database error:", e);

    // Clean up uploaded file if exists
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(500).json({ error: e.message });
  }
});

// Export All Data or Per User
router.get("/api/admin/export-data", requireAdmin, (req, res) => {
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
        SELECT * FROM activity_log WHERE member_id = ? ORDER BY created_at DESC LIMIT 1000
      `).all(user_id);

      // Notifications for user
      exportData.notifications = db.prepare(`
        SELECT * FROM notifications WHERE recipient_id = ? ORDER BY created_at DESC LIMIT 1000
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
