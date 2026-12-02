/**
 * Migrasi 023 — WhatsApp Inbound Webhook & Pesan Masuk (2 Arah):
 * - Tambah kolom webhook pada `wa_config` (aktif, secret HMAC, toggle reply DM / RSVP / bot)
 * - Tambah kolom tracking pada `wa_outbox` (`external_message_id`, `delivery_status`, `context_type`, `context_id`)
 * - Buat tabel `wa_inbox` untuk log pesan masuk & status aksi otomatis
 */
export function naik(db) {
  const addColIfMissing = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };

  // 1. Konfigurasi webhook pada wa_config
  addColIfMissing("wa_config", "webhook_enabled", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("wa_config", "webhook_secret", "TEXT DEFAULT 'nyala-webhook-secret-dev'");
  addColIfMissing("wa_config", "webhook_reply_dm", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("wa_config", "webhook_reply_rsvp", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("wa_config", "webhook_bot_commands", "INTEGER NOT NULL DEFAULT 1");

  // 2. Tracking pesan keluar pada wa_outbox (untuk matching reply & ACK delivery/read)
  addColIfMissing("wa_outbox", "external_message_id", "TEXT");
  addColIfMissing("wa_outbox", "delivery_status", "TEXT DEFAULT 'sent'");
  addColIfMissing("wa_outbox", "context_type", "TEXT");
  addColIfMissing("wa_outbox", "context_id", "TEXT");

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_wa_outbox_ext_id
      ON wa_outbox (external_message_id);
  `);

  // 3. Tabel pesan masuk (wa_inbox)
  db.exec(`
    CREATE TABLE IF NOT EXISTS wa_inbox (
      id TEXT PRIMARY KEY,
      external_message_id TEXT,
      sender_phone TEXT NOT NULL,
      sender_name TEXT,
      member_id TEXT,
      member_name TEXT,
      message_text TEXT NOT NULL,
      quoted_message_id TEXT,
      action_taken TEXT NOT NULL DEFAULT 'recorded',
      action_detail TEXT,
      reply_sent TEXT,
      raw_event TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wa_inbox_created
      ON wa_inbox (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_wa_inbox_member
      ON wa_inbox (member_id, created_at DESC);
  `);
}
