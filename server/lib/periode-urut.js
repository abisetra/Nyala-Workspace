// Nama bulan di tabel okr_periods disimpan sebagai teks ("Agustus", "Juli"),
// sehingga "ORDER BY year DESC, month DESC" mengurutkan menurut abjad dan
// membuat Juli muncul setelah Agustus. Semua query periode memakai URUT_PERIODE.
export const NOMOR_BULAN = {
  januari: 1,
  februari: 2,
  maret: 3,
  april: 4,
  mei: 5,
  juni: 6,
  juli: 7,
  agustus: 8,
  september: 9,
  oktober: 10,
  november: 11,
  desember: 12,
};

export const URUT_PERIODE =
  "ORDER BY year DESC, CASE lower(trim(month)) " +
  Object.entries(NOMOR_BULAN).map(([nama, nomor]) => `WHEN '${nama}' THEN ${nomor}`).join(" ") +
  " ELSE COALESCE(CAST(month AS INTEGER), 0) END DESC";

export function nomorBulan(nama) {
  const n = Number(nama);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return NOMOR_BULAN[String(nama || "").trim().toLowerCase()] || 0;
}
