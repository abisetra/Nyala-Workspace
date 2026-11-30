/**
 * Tabel agenda kalender (`calendar_agendas` & `calendar_agenda_participants`).
 * Dipakai oleh halaman Kalender dan tampil otomatis di halaman Tugas Saya
 * sebagai jadwal/agenda pribadi maupun tim.
 */
export function naik(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_agendas (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      start_date TEXT NOT NULL,           -- YYYY-MM-DD
      end_date TEXT,                      -- YYYY-MM-DD (opsional, default = start_date)
      start_time TEXT,                    -- HH:MM (opsional)
      end_time TEXT,                      -- HH:MM (opsional)
      location TEXT,                      -- ruang rapat / link meeting
      color TEXT NOT NULL DEFAULT '#2F5BEA',
      scope TEXT NOT NULL DEFAULT 'personal', -- 'personal' | 'all'
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calendar_agenda_participants (
      agenda_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      PRIMARY KEY (agenda_id, member_id),
      FOREIGN KEY (agenda_id) REFERENCES calendar_agendas(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_cal_agendas_dates ON calendar_agendas(start_date, end_date);
    CREATE INDEX IF NOT EXISTS idx_cal_agendas_creator ON calendar_agendas(created_by);
    CREATE INDEX IF NOT EXISTS idx_cal_agenda_part_member ON calendar_agenda_participants(member_id);
  `);
}
