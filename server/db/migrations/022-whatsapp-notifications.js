/**
 * Migrasi 022: Notifikasi WhatsApp (GOWA / WAHA)
 * - Tambah kolom whatsapp_phone & wa_notif_enabled di tabel members
 * - Tabel wa_config: konfigurasi provider (gowa | waha), URL, auth, jeda anti-spam, & toggle per kategori
 * - Tabel wa_templates: template pesan yang dapat diedit admin/helpdesk
 * - Tabel wa_outbox: antrean pengiriman & log status (pending | sent | failed | skipped)
 */
export const DEFAULT_WA_TEMPLATES = [
  {
    key: "dm",
    label: "Direct Message (DM)",
    description: "Dikirim ke penerima saat menerima pesan langsung baru (dengan cooldown anti-spam).",
    placeholders: ["nama", "pengirim", "pesan", "tautan"],
    body: [
      "Halo *{{nama}}*,",
      "",
      "Anda mendapat pesan baru dari *{{pengirim}}* di Nyala Workspace:",
      "\"{{pesan}}\"",
      "",
      "Balas langsung di: {{tautan}}",
    ].join("\n"),
  },
  {
    key: "agenda",
    label: "Undangan Agenda",
    description: "Dikirim otomatis kepada peserta saat agenda baru dibuat.",
    placeholders: ["nama", "judul", "kategori", "tanggal", "jam", "lokasi", "sifat", "penyelenggara", "tautan"],
    body: [
      "Halo *{{nama}}*,",
      "",
      "Anda diundang ke agenda *{{judul}}* ({{kategori}} · {{sifat}}):",
      "📅 Tanggal: {{tanggal}}",
      "🕒 Waktu: {{jam}}",
      "📍 Lokasi: {{lokasi}}",
      "👤 Penyelenggara: {{penyelenggara}}",
      "",
      "Silakan konfirmasi *Hadir / Tidak hadir* di: {{tautan}}",
    ].join("\n"),
  },
  {
    key: "announcement",
    label: "Pengumuman Penting",
    description: "Dikirim otomatis ke penerima target saat pengumuman baru dipublikasikan.",
    placeholders: ["nama", "judul", "isi", "pengirim", "tautan"],
    body: [
      "📢 *PENGUMUMAN — Nyala Workspace*",
      "",
      "*{{judul}}*",
      "{{isi}}",
      "",
      "— {{pengirim}}",
      "Baca & tandai dibaca di: {{tautan}}",
    ].join("\n"),
  },
  {
    key: "deadline",
    label: "Pengingat Tenggat Harian",
    description: "Rangkuman harian tugas/initiative yang terlambat, jatuh tempo hari ini, atau H-1.",
    placeholders: ["nama", "tanggal", "jumlah_terlambat", "jumlah_hari_ini", "jumlah_segera", "daftar_tugas", "tautan"],
    body: [
      "Halo *{{nama}}*,",
      "",
      "⏰ *Pengingat Tenggat Tugas ({{tanggal}})*",
      "• Terlambat: {{jumlah_terlambat}} tugas",
      "• Jatuh tempo hari ini: {{jumlah_hari_ini}} tugas",
      "• Segera jatuh tempo: {{jumlah_segera}} tugas",
      "",
      "{{daftar_tugas}}",
      "",
      "Cek selengkapnya di: {{tautan}}",
    ].join("\n"),
  },
];

export function naik(db) {
  const cols = db.prepare("PRAGMA table_info(members)").all().map((c) => c.name);
  if (!cols.includes("whatsapp_phone")) {
    db.exec("ALTER TABLE members ADD COLUMN whatsapp_phone TEXT DEFAULT NULL");
  }
  if (!cols.includes("wa_notif_enabled")) {
    db.exec("ALTER TABLE members ADD COLUMN wa_notif_enabled INTEGER DEFAULT 1");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS wa_config (
      id TEXT PRIMARY KEY,
      enabled INTEGER DEFAULT 0,
      provider TEXT DEFAULT 'gowa',
      base_url TEXT DEFAULT '',
      api_key TEXT DEFAULT '',
      username TEXT DEFAULT '',
      password TEXT DEFAULT '',
      session_name TEXT DEFAULT 'default',
      app_url TEXT DEFAULT 'https://workspace.nyalanesia.id',
      dm_cooldown_minutes INTEGER DEFAULT 5,
      delay_min_ms INTEGER DEFAULT 2000,
      delay_max_ms INTEGER DEFAULT 4500,
      deadline_hour_wib INTEGER DEFAULT 8,
      enabled_dm INTEGER DEFAULT 1,
      enabled_agenda INTEGER DEFAULT 1,
      enabled_announcement INTEGER DEFAULT 1,
      enabled_deadline INTEGER DEFAULT 1,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS wa_templates (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      description TEXT DEFAULT '',
      body TEXT NOT NULL,
      placeholders TEXT DEFAULT '[]',
      is_active INTEGER DEFAULT 1,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS wa_outbox (
      id TEXT PRIMARY KEY,
      member_id TEXT,
      member_name TEXT,
      phone TEXT NOT NULL,
      category TEXT NOT NULL,
      dedupe_key TEXT,
      message TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      error_message TEXT,
      attempts INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      sent_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_wa_outbox_status ON wa_outbox(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_wa_outbox_dedupe ON wa_outbox(dedupe_key);
    CREATE INDEX IF NOT EXISTS idx_wa_outbox_member_cat ON wa_outbox(member_id, category, created_at);
  `);

  const now = Date.now();
  db.prepare(
    `INSERT OR IGNORE INTO wa_config (id, enabled, provider, base_url, session_name, app_url, updated_at)
     VALUES ('default', 0, 'gowa', '', 'default', 'https://workspace.nyalanesia.id', ?)`
  ).run(now);

  const insTpl = db.prepare(
    `INSERT OR IGNORE INTO wa_templates (key, label, description, body, placeholders, is_active, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  );
  for (const t of DEFAULT_WA_TEMPLATES) {
    insTpl.run(t.key, t.label, t.description, t.body, JSON.stringify(t.placeholders), now);
  }
}
