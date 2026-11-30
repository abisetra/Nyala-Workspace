/** Format angka ringkas rupiah + persentase, dipakai landing dan dashboard. */

export function rupiahSingkat(nilai) {
  const n = Number(nilai) || 0;
  const tanda = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (!abs) return "Rp 0";
  const jt = abs / 1_000_000;
  if (jt >= 1000) {
    const m = jt / 1000;
    const teks = Number.isInteger(m) ? m.toLocaleString("id-ID") : m.toFixed(1).replace(".", ",");
    return `${tanda}Rp ${teks} M`;
  }
  const teks = Number.isInteger(jt) ? jt.toLocaleString("id-ID") : jt.toFixed(1).replace(".", ",");
  return `${tanda}Rp ${teks} jt`;
}

/** Persentase realisasi terhadap target (0 bila target kosong). */
export function persenCapaian(aktual, target) {
  const t = Number(target) || 0;
  if (!t) return 0;
  return ((Number(aktual) || 0) / t) * 100;
}

/**
 * Angka persen gaya Indonesia: 10,4%.
 * Bila `digit` >= 2, angka di belakang koma selalu ditampilkan penuh
 * (70 menjadi "70,00%") supaya kolom persen rata dan mudah dibandingkan.
 * Untuk digit 0/1 perilaku lama dipertahankan (70 tetap "70%").
 */
export function formatPersen(nilai, digit = 1) {
  const n = Number(nilai) || 0;
  const bulat = Math.round(n * 10 ** digit) / 10 ** digit;
  return `${bulat.toLocaleString("id-ID", {
    minimumFractionDigits: digit >= 2 ? digit : 0,
    maximumFractionDigits: digit,
  })}%`;
}
