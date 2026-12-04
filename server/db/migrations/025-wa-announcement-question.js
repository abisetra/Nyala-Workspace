/**
 * Migrasi 025 — Pisahkan fitur Pertanyaan Pengumuman via WA dari DM 2 Arah:
 * - Menambah `enabled_announcement_question` & `webhook_reply_announcement_question` pada `wa_config`
 * - Mematikan `webhook_reply_dm` (DM 2 arah dinonaktifkan demi privasi percakapan pribadi)
 * - Menambahkan template bawaan `announcement_question` pada `wa_templates`
 */
export function naik(db) {
  const addColIfMissing = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };

  addColIfMissing("wa_config", "enabled_announcement_question", "INTEGER NOT NULL DEFAULT 1");
  addColIfMissing("wa_config", "webhook_reply_announcement_question", "INTEGER NOT NULL DEFAULT 1");

  // Nonaktifkan DM 2 arah demi privasi
  try {
    db.prepare("UPDATE wa_config SET webhook_reply_dm = 0 WHERE id = 'default'").run();
  } catch {
    /* abaikan jika tabel belum berisi baris */
  }

  // Tambahkan template bawaan untuk kategori notifikasi "Pertanyaan Pengumuman"
  const tplBody =
    "❓ *Pertanyaan Pengumuman — Nyala Workspace*\n\n" +
    "Halo {{nama}},\n" +
    "*{{penanya}}* mengajukan pertanyaan terkait pengumuman *\"{{judul}}\"*:\n\n" +
    "\"{{pertanyaan}}\"\n\n" +
    "Silakan tindak lanjuti di Nyala Workspace:\n{{tautan}}";

  try {
    db.prepare(
      `INSERT OR IGNORE INTO wa_templates (key, label, description, body, placeholders, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(
      "announcement_question",
      "Pertanyaan Pengumuman",
      "Notifikasi ke pembuat pengumuman ketika karyawan mengajukan pertanyaan lewat Polling Pengumuman WA",
      tplBody,
      JSON.stringify(["nama", "penanya", "judul", "pertanyaan", "tautan"]),
      Date.now()
    );
  } catch {
    /* non-blocking */
  }
}
