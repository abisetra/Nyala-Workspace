import { db } from './connection.js';

/**
 * Get a system setting value by key
 */
export function getSetting(key) {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

/**
 * Get all system settings as object
 */
export function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM system_settings').all();
  const settings = {};
  rows.forEach(row => {
    settings[row.key] = row.value;
  });
  return settings;
}

/**
 * Set a system setting (upsert)
 */
export function setSetting(key, value, updatedBy = null) {
  const existing = db.prepare('SELECT key FROM system_settings WHERE key = ?').get(key);

  if (existing) {
    db.prepare('UPDATE system_settings SET value = ?, updated_at = ?, updated_by = ? WHERE key = ?')
      .run(value, Date.now(), updatedBy, key);
  } else {
    db.prepare('INSERT INTO system_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)')
      .run(key, value, Date.now(), updatedBy);
  }

  return { key, value };
}

/**
 * Get current active OKR period
 * Returns the full period object from okr_periods table
 */
export function getActiveOKRPeriod() {
  const periodId = getSetting('active_okr_period');

  if (periodId) {
    const period = db.prepare('SELECT * FROM okr_periods WHERE id = ?').get(periodId);
    return period || null;
  }

  return null;
}

/**
 * Set active OKR period by period ID
 */
export function setActiveOKRPeriod(periodId, updatedBy = null) {
  const period = db.prepare('SELECT * FROM okr_periods WHERE id = ?').get(periodId);

  if (!period) {
    throw new Error('Period not found');
  }

  setSetting('active_okr_period', periodId, updatedBy);

  return period;
}

/**
 * Initialize default settings if not exist
 */
export function initializeDefaultSettings() {
  // Set active period to the first period with status='active' if not set
  if (!getSetting('active_okr_period')) {
    const activePeriod = db.prepare("SELECT id FROM okr_periods WHERE status = 'active' ORDER BY year DESC, created_at DESC LIMIT 1").get();

    if (activePeriod) {
      setSetting('active_okr_period', activePeriod.id, null);
      console.log('[settings] Initialized active OKR period to:', activePeriod.id);
    }
  }
}
