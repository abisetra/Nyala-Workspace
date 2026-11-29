/**
 * Migrasi 007 — Penyempurnaan Modul Perjalanan Dinas & Status Karyawan Nonaktif
 * (berdasarkan hasil user review):
 *
 * 1. members.is_active (1 = aktif, 0 = nonaktif): karyawan nonaktif tidak bisa
 *    dipilih pada pengajuan baru & tidak bisa login, tetapi data/riwayat lama
 *    tetap tersimpan untuk audit.
 * 2. travel_cost_items: calc_mode ('per_transaction' | 'per_person' | 'meal'),
 *    unit_amount (harga satuan per orang), meal_counts_json (frekuensi makan
 *    per peserta untuk kategori Konsumsi).
 * 3. travel_payments.batch_id: mengelompokkan transaksi pembayaran Finance
 *    ketika beberapa komponen transfer untuk satu penerima dibayar sekaligus.
 * 4. Hak akses perdin.create_on_behalf untuk role staff (agar Staff yang
 *    berwenang seperti Hari/Sharon bisa mengajukan atas nama PIC lain).
 */
export function naik(db) {
  const cekKolom = (tabel) => db.prepare(`PRAGMA table_info(${tabel})`).all().map((c) => c.name);

  // 1. Status aktif karyawan
  const kolomMembers = cekKolom("members");
  if (!kolomMembers.includes("is_active")) {
    db.exec("ALTER TABLE members ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
  }

  // 2. Mode perhitungan rincian biaya perdin
  const kolomBiaya = cekKolom("travel_cost_items");
  if (!kolomBiaya.includes("calc_mode")) {
    db.exec("ALTER TABLE travel_cost_items ADD COLUMN calc_mode TEXT NOT NULL DEFAULT 'per_transaction'");
  }
  if (!kolomBiaya.includes("unit_amount")) {
    db.exec("ALTER TABLE travel_cost_items ADD COLUMN unit_amount INTEGER");
  }
  if (!kolomBiaya.includes("meal_counts_json")) {
    db.exec("ALTER TABLE travel_cost_items ADD COLUMN meal_counts_json TEXT");
  }

  // 3. Pengelompokan transaksi transfer Finance per penerima
  const kolomBayar = cekKolom("travel_payments");
  if (!kolomBayar.includes("batch_id")) {
    db.exec("ALTER TABLE travel_payments ADD COLUMN batch_id TEXT");
  }

  // 4. Beri izin perdin.create_on_behalf untuk role staff
  const roleStaff = db.prepare("SELECT id FROM roles WHERE key = 'staff'").get();
  const izinBehalf = db
    .prepare("SELECT id FROM permissions WHERE module = 'perdin' AND action = 'create_on_behalf'")
    .get();
  if (roleStaff && izinBehalf) {
    db.prepare(
      "INSERT OR IGNORE INTO role_permissions (role_id, permission_id, granted_at) VALUES (?, ?, ?)"
    ).run(roleStaff.id, izinBehalf.id, Date.now());
  }
}
