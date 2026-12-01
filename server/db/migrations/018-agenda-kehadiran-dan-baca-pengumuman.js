/**
 * Migrasi 018:
 * 1. Kolom detail & kehadiran (RSVP) pada `calendar_agendas` dan `calendar_agenda_participants`:
 *    - `calendar_agendas`: category, online_link, attendance_type ('required'|'optional'), rsvp_deadline, preparation
 *    - `calendar_agenda_participants`: rsvp_status ('pending'|'attending'|'declined'), rsvp_reason, rsvp_at
 * 2. Tabel `announcement_reads` untuk mencatat tanda sudah dibaca per anggota pada setiap pengumuman.
 */
export function naik(db) {
  const tambahKolom = (tabel, nama, definisi) => {
    const cols = db.prepare(`PRAGMA table_info(${tabel})`).all().map((c) => c.name);
    if (!cols.includes(nama)) {
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN ${nama} ${definisi}`);
    }
  };

  tambahKolom("calendar_agendas", "category", "TEXT NOT NULL DEFAULT 'Meeting'");
  tambahKolom("calendar_agendas", "online_link", "TEXT");
  tambahKolom("calendar_agendas", "attendance_type", "TEXT NOT NULL DEFAULT 'optional'");
  tambahKolom("calendar_agendas", "rsvp_deadline", "TEXT");
  tambahKolom("calendar_agendas", "preparation", "TEXT");

  tambahKolom("calendar_agenda_participants", "rsvp_status", "TEXT NOT NULL DEFAULT 'pending'");
  tambahKolom("calendar_agenda_participants", "rsvp_reason", "TEXT");
  tambahKolom("calendar_agenda_participants", "rsvp_at", "INTEGER");

  db.exec(`
    CREATE TABLE IF NOT EXISTS announcement_reads (
      announcement_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      read_at INTEGER NOT NULL,
      PRIMARY KEY (announcement_id, member_id),
      FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_announcement_reads_member ON announcement_reads(member_id);
  `);
}
