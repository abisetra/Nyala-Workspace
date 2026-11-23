import express from 'express';
import { getAllSettings, setSetting, getActiveOKRPeriod, setActiveOKRPeriod } from '../db/settings.js';
import { db } from '../db/connection.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';

const router = express.Router();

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

// Impor database lama (POST /database/import) dihapus di 2.3.0: duplikat
// /api/admin/restore-database, menimpa file DB yang sedang dipakai, path-nya
// salah di produksi, dan hanya dijaga izin yang bisa diberikan ke level mana
// pun. Gunakan /api/admin/restore-database.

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
      design: s.ui_design || 'fresh',
      variant: s.ui_variant || 'navy',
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
  if (variant !== undefined && !['nyala', 'navy'].includes(variant)) {
    return res.status(400).json({ error: 'variant harus nyala atau navy' });
  }

  try {
    if (design !== undefined) setSetting('ui_design', design, user.id);
    if (variant !== undefined) setSetting('ui_variant', variant, user.id);
    const s = getAllSettings();
    res.json({ ok: true, design: s.ui_design || 'fresh', variant: s.ui_variant || 'navy' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
