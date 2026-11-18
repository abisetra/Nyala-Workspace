import express from 'express';
import multer from 'multer';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getAllSettings, setSetting, getActiveOKRPeriod, setActiveOKRPeriod } from '../db/settings.js';
import { db } from '../db/connection.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';

const router = express.Router();

// Multer config for database upload
const upload = multer({
  dest: '/tmp/',
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB max
  fileFilter: (req, file, cb) => {
    if (file.originalname.endsWith('.sqlite') || file.originalname.endsWith('.db')) {
      cb(null, true);
    } else {
      cb(new Error('Only .sqlite or .db files allowed'));
    }
  }
});

/**
 * GET /api/settings
 * Get all system settings
 */
router.get('/', requireAuth, requirePermission("settings", "view"), (req, res) => {
  try {
    const settings = getAllSettings();
    res.json(settings);
  } catch (error) {
    console.error('Error getting settings:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/settings/okr-period
 * Get active OKR period - returns full period object or null
 */
router.get('/okr-period', (req, res) => {
  try {
    const period = getActiveOKRPeriod();
    res.json(period);
  } catch (error) {
    console.error('Error getting OKR period:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/settings/okr-period
 * Set active OKR period
 * Body: { periodId: string }
 */
router.post('/okr-period', requireAuth, requirePermission("settings", "edit"), (req, res) => {
  try {
    const { periodId } = req.body;

    if (!periodId) {
      return res.status(400).json({ error: 'periodId is required' });
    }

    const userId = req.user?.id || null;
    const period = setActiveOKRPeriod(periodId, userId);

    res.json(period);
  } catch (error) {
    console.error('Error setting OKR period:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/settings/:key
 * Set a system setting
 * Body: { value: string }
 */
router.post('/:key', requireAuth, requirePermission("settings", "edit"), (req, res) => {
  try {
    const { key } = req.params;
    const { value } = req.body;

    if (value === undefined) {
      return res.status(400).json({ error: 'Value is required' });
    }

    const userId = req.session?.userId || null;
    const setting = setSetting(key, value.toString(), userId);

    res.json(setting);
  } catch (error) {
    console.error('Error setting value:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/settings/database/import
 * Import database backup (Admin only)
 *
 * Safe approach: Uses separate sqlite3 process to avoid corrupting active connections
 */
router.post('/database/import', requireAuth, requirePermission("data_privacy", "backup"), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const uploadedPath = req.file.path;
    const dbPath = path.resolve('./db/nyalaos.sqlite');
    const tempRestorePath = path.resolve('./db/nyalaos-restore.sqlite');

    // 1. Verify uploaded file is valid SQLite database FIRST
    console.log('Verifying uploaded file...');
    await new Promise((resolve, reject) => {
      const verify = spawn('sqlite3', [uploadedPath, 'PRAGMA integrity_check;']);
      let output = '';
      let errorOutput = '';
      verify.stdout.on('data', (data) => { output += data.toString(); });
      verify.stderr.on('data', (data) => { errorOutput += data.toString(); });
      verify.on('close', (code) => {
        if (code === 0 && output.trim() === 'ok') {
          console.log('Uploaded file is valid');
          resolve();
        } else {
          console.error('Verification failed:', errorOutput, output);
          reject(new Error('Uploaded file is not a valid SQLite database'));
        }
      });
    });

    // 2. Create backup of current database using WAL checkpoint
    console.log('Creating backup...');
    const backupPath = path.resolve(`./db/backups/pre-import-${Date.now()}.sqlite`);
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });

    await new Promise((resolve, reject) => {
      // Use echo to pass commands to sqlite3
      const backupCmd = `echo ".backup '${backupPath}'" | sqlite3 "${dbPath}"`;
      const backup = spawn('bash', ['-c', backupCmd]);
      let errorOutput = '';
      backup.stderr.on('data', (data) => { errorOutput += data.toString(); });
      backup.on('close', (code) => {
        if (code === 0) {
          console.log('Backup created:', backupPath);
          resolve();
        } else {
          console.error('Backup failed:', errorOutput);
          reject(new Error(`Backup failed: ${errorOutput}`));
        }
      });
    });

    // 3. Copy uploaded file to temp location and checkpoint it
    console.log('Preparing restore file...');
    fs.copyFileSync(uploadedPath, tempRestorePath);

    // Checkpoint the uploaded file to merge WAL into main db
    await new Promise((resolve, reject) => {
      const checkpointCmd = `echo "PRAGMA wal_checkpoint(TRUNCATE);" | sqlite3 "${tempRestorePath}"`;
      const checkpoint = spawn('bash', ['-c', checkpointCmd]);
      checkpoint.on('close', () => resolve()); // Ignore errors, just try
    });

    // 4. Send response immediately BEFORE replacing database
    res.json({
      ok: true,
      message: 'Database will be imported. Server will restart automatically.',
      backup: backupPath
    });

    // 5. Wait a bit for response to be sent
    await new Promise(resolve => setTimeout(resolve, 500));

    // 6. Replace database file (server will be stopped soon anyway)
    console.log('Replacing database...');
    fs.copyFileSync(tempRestorePath, dbPath);

    // Remove WAL and SHM files to force clean state
    try {
      fs.unlinkSync(dbPath + '-wal');
      fs.unlinkSync(dbPath + '-shm');
    } catch (e) {
      // Ignore if files don't exist
    }

    // 7. Cleanup temp files
    fs.unlinkSync(uploadedPath);
    fs.unlinkSync(tempRestorePath);

    console.log('Import complete, restarting server...');

    // 8. Exit process - supervisor/npm will restart
    setTimeout(() => {
      process.exit(0);
    }, 500);

  } catch (error) {
    console.error('Error importing database:', error);
    // Cleanup temp files
    try {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      const tempRestorePath = path.resolve('./db/nyalaos-restore.sqlite');
      if (fs.existsSync(tempRestorePath)) {
        fs.unlinkSync(tempRestorePath);
      }
    } catch (cleanupError) {
      console.error('Cleanup error:', cleanupError);
    }
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/settings/ui-design
 * Tema & desain global (dibaca semua pengguna yang login, diubah admin).
 */
router.get('/ui-design', requireAuth, (req, res) => {
  try {
    const s = getAllSettings();
    const row = db
      .prepare(
        `SELECT ss.updated_at, m.name AS updated_by_name
           FROM system_settings ss
           LEFT JOIN members m ON m.id = ss.updated_by
          WHERE ss.key = 'ui_design'`
      )
      .get();

    res.json({
      design: s.ui_design || 'classic',
      variant: s.ui_variant || 'nyala',
      updated_at: row?.updated_at || null,
      updated_by_name: row?.updated_by_name || null,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * PATCH /api/settings/ui-design
 * Hanya admin / helpdesk. Berlaku untuk seluruh pengguna.
 */
router.patch('/ui-design', requireAuth, (req, res) => {
  const user = req.user || {};
  const boleh =
    user.is_admin === 1 ||
    user.is_admin === true ||
    user.role === 'helpdesk' ||
    (Array.isArray(user.permissions) && user.permissions.includes('*'));

  if (!boleh) {
    return res.status(403).json({ error: 'Hanya admin/helpdesk yang boleh mengubah tema' });
  }

  const { design, variant } = req.body || {};
  if (design !== undefined && !['classic', 'fresh'].includes(design)) {
    return res.status(400).json({ error: 'design harus classic atau fresh' });
  }
  if (variant !== undefined && !['nyala', 'tka'].includes(variant)) {
    return res.status(400).json({ error: 'variant harus nyala atau tka' });
  }

  try {
    if (design !== undefined) setSetting('ui_design', design, user.id);
    if (variant !== undefined) setSetting('ui_variant', variant, user.id);
    const s = getAllSettings();
    res.json({ ok: true, design: s.ui_design || 'classic', variant: s.ui_variant || 'nyala' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
