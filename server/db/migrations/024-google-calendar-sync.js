/**
 * Migrasi 024 — Integrasi Google Calendar 2 Arah (1 Akun Terpusat via Service Account):
 * - Tabel `gcal_config`: pengaturan Calendar ID (default nyalanesia@gmail.com), Service Account, syncToken, status
 * - Kolom pelacakan pada `calendar_agendas`: `google_event_id`, `google_etag`, `google_synced_at`
 */
export function naik(db) {
  const addColIfMissing = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };

  db.exec(`
    CREATE TABLE IF NOT EXISTS gcal_config (
      id TEXT PRIMARY KEY DEFAULT 'default',
      enabled INTEGER NOT NULL DEFAULT 0,
      calendar_id TEXT NOT NULL DEFAULT 'nyalanesia@gmail.com',
      service_account_email TEXT DEFAULT '',
      private_key TEXT DEFAULT '',
      sync_token TEXT,
      sync_interval_minutes INTEGER NOT NULL DEFAULT 2,
      default_scope TEXT NOT NULL DEFAULT 'all',
      last_sync_at INTEGER,
      last_sync_status TEXT,
      last_sync_error TEXT,
      updated_at INTEGER
    );
  `);

  db.prepare(
    `INSERT OR IGNORE INTO gcal_config (id, enabled, calendar_id, sync_interval_minutes, default_scope, updated_at)
     VALUES ('default', 0, 'nyalanesia@gmail.com', 2, 'all', ?)`
  ).run(Date.now());

  addColIfMissing("calendar_agendas", "google_event_id", "TEXT");
  addColIfMissing("calendar_agendas", "google_etag", "TEXT");
  addColIfMissing("calendar_agendas", "google_synced_at", "INTEGER");

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cal_agendas_google_event
      ON calendar_agendas (google_event_id)
      WHERE google_event_id IS NOT NULL;
  `);
}
