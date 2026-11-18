/**
 * Aturan status & progres OKR — mengikuti sistem asli:
 * - Status kualitatif KR berasal dari kolom `monitoring` yang diisi leader
 *   (kick off / on track / problem / tertinggal), BUKAN hasil hitungan.
 * - Angka persen tetap dihitung dari qty_result / qty_target dengan aturan
 *   capping (capping_point) dan tipe "1 Atau 0".
 */

export const MONITORING = {
  "kick off": { label: "Kick off", warna: "#3E5BD6" },
  "on track": { label: "On track", warna: "#2B8A57" },
  problem: { label: "Problem", warna: "#E9943C" },
  tertinggal: { label: "Tertinggal", warna: "#B04557" },
};

export const URUTAN_MONITORING = ["kick off", "on track", "problem", "tertinggal"];

/** Label + warna untuk nilai monitoring (default: kick off). */
export function monitoringMeta(nilai) {
  const kunci = String(nilai || "kick off").toLowerCase().trim();
  return MONITORING[kunci] || { label: nilai || "Kick off", warna: "#7F8A9E" };
}

/** Persen capaian KR dengan capping & tipe khusus (sesuai sistem asli). */
export function persenKr(kr) {
  const target = Number(kr?.qty_target) || 0;
  const hasil = Number(kr?.qty_result) || 0;
  if (!target) return 0;

  let persen = (hasil / target) * 100;

  const cap = String(kr?.capping_point || "").toLowerCase();
  if (cap.includes("cap 100")) persen = Math.min(persen, 100);
  else if (cap.includes("cap 125")) persen = Math.min(persen, 125);
  else if (cap.includes("cap 150")) persen = Math.min(persen, 150);
  else if (cap.includes("cap 200")) persen = Math.min(persen, 200);

  if (String(kr?.tipe_okr || "") === "1 Atau 0") persen = hasil >= target ? 100 : 0;

  return Math.max(0, Math.round(persen));
}
