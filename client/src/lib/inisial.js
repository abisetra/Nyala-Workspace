/** Inisial untuk avatar: huruf pertama dari maksimal dua kata pertama. */
export function inisialNama(nama, maks = 2) {
  const bagian = String(nama || "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!bagian.length) return "?";
  // Satu kata: ambil dua huruf pertama agar tidak terlihat kosong.
  if (bagian.length === 1) return bagian[0].slice(0, 2).toUpperCase();
  return bagian
    .slice(0, maks)
    .map((kata) => kata[0])
    .join("")
    .toUpperCase();
}

/** Ukuran font inisial agar pas di dalam lingkaran avatar. */
export function ukuranInisial(size) {
  const px = Number(size) || 32;
  if (px >= 64) return Math.round(px * 0.34);
  if (px >= 40) return Math.round(px * 0.38);
  return Math.max(8, Math.round(px * 0.42));
}
