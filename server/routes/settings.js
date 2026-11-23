import express from 'express';
import { getAllSettings, setSetting, getActiveOKRPeriod, setActiveOKRPeriod } from '../db/settings.js';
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

// GET/PATCH /api/settings/ui-design dihapus di 2.5.0: hanya ada satu tampilan
// (Modern) dan satu palet (navy, dari client/src/ui/tokens.js). Baris
// ui_design/ui_variant lama di system_settings dibiarkan; tidak dibaca lagi.

export default router;
