/**
 * Migrasi 020: Integrasi 1 Workspace bulanan per Periode OKR (`[{Bulan Periode} Workspace]`).
 * - Menambah `okr_period_id` di `pm_workspaces`
 * - Menambah `okr_objective_id` di `pm_lists`
 * - Otomatis membuat & menyinkronkan Workspace OKR untuk periode aktif saat ini
 *   dengan 5 kategori standar (Penjualan dan Pemasaran, Keuangan dan SDM, Program,
 *   Digital, Back End Program) serta List per Objective.
 */
import { sinkronkanPeriodeAktif } from "../../services/okr-workspace.js";

export function naik(db) {
  const tambahKolom = (tabel, nama, definisi) => {
    const cols = db.prepare(`PRAGMA table_info(${tabel})`).all().map((c) => c.name);
    if (!cols.includes(nama)) {
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN ${nama} ${definisi}`);
    }
  };

  tambahKolom("pm_workspaces", "okr_period_id", "TEXT");
  tambahKolom("pm_lists", "okr_objective_id", "TEXT");

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_pm_workspaces_okr_period ON pm_workspaces(okr_period_id);
    CREATE INDEX IF NOT EXISTS idx_pm_lists_okr_objective ON pm_lists(okr_objective_id);
  `);

  sinkronkanPeriodeAktif(db);
}
