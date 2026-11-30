/**
 * Objective diperlakukan seperti key result: punya bobot, target, realisasi,
 * tipe, dan capping, sehingga nilainya bisa terealisasi dan ikut dihitung di
 * raport per orang (bukan hanya turunan rata-rata KR).
 */
export function naik(db) {
  const kolom = db.prepare("PRAGMA table_info(okr_objectives)").all().map((c) => c.name);
  const tambah = (nama, definisi) => {
    if (!kolom.includes(nama)) db.exec(`ALTER TABLE okr_objectives ADD COLUMN ${nama} ${definisi}`);
  };
  tambah("bobot", "INTEGER NOT NULL DEFAULT 1");
  tambah("qty_target", "REAL NOT NULL DEFAULT 0");
  tambah("qty_result", "REAL NOT NULL DEFAULT 0");
  tambah("tipe_okr", "TEXT NOT NULL DEFAULT 'Kuantitas'");
  tambah("capping_point", "TEXT NOT NULL DEFAULT 'unlimited'");
}
