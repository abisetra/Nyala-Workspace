/**
 * Aturan tipe key result — satu sumber untuk server.
 *
 * 1. "1 Atau 0"  : tanpa capping. Target hanya 1/0 (sudah/belum).
 * 2. "Kuantitas" : progres = hasil / target, dibatasi capping point.
 * 3. "%check"    : progres = item tercentang / total item, dibatasi capping point.
 * 4. "%progress" : progres = hasil / target, dibatasi capping point.
 * 5. "waktu"     : target & realisasi dalam HARI. Semakin cepat selesai semakin
 *                  tinggi capaian: progres = target hari / realisasi hari.
 *                  (lihat PRD Perhitungan OKR Tipe Waktu, 23 Nov 2026)
 */

export const TIPE_DIDUKUNG = ["1 Atau 0", "Kuantitas", "%check", "%progress", "waktu"];

/** Nilai tipe lama atau penulisan lain -> id kanonik. */
export function tipeNormal(tipe) {
  const t = String(tipe || "Kuantitas").trim();
  const kecil = t.toLowerCase();

  if (kecil === "cap 100%" || kecil === "kualitas" || kecil === "biner") {
    // "Biner" sesungguhnya 1/0; "Cap 100%" sesungguhnya Kuantitas dengan cap.
    return kecil === "biner" ? "1 Atau 0" : "Kuantitas";
  }
  if (kecil === "check" || t === "%check") return "%check";
  if (kecil === "waktu") return "waktu";
  if (t === "1 atou 0") return "1 Atau 0";

  return TIPE_DIDUKUNG.includes(t) ? t : "Kuantitas";
}

/** Semua tipe boleh memakai capping point (batas maksimum capaian). */
export function tipeAdaCapping() {
  return true;
}

/** Batas maksimum persen sesuai capping_point (null = tanpa batas). */
export function batasCapping(cappingPoint) {
  const cap = String(cappingPoint || "").toLowerCase();
  const angka = ["200", "150", "125", "100"].find((n) => cap.includes("cap") && cap.includes(n));
  return angka ? Number(angka) : null;
}

/** Daftar item checklist (aman untuk string JSON maupun array). */
export function daftarChecklist(kr) {
  const mentah = kr?.checklist;
  if (!mentah) return [];
  if (Array.isArray(mentah)) return mentah;
  try {
    const hasil = JSON.parse(mentah);
    return Array.isArray(hasil) ? hasil : [];
  } catch {
    return [];
  }
}

/** Hari berjalan sejak start_date (tanggal mulai = hari ke-1). */
export function hariBerjalan(kr, hariIni = new Date()) {
  if (!kr?.start_date) return 0;
  const mulai = new Date(kr.start_date);
  if (Number.isNaN(mulai.getTime())) return 0;
  return Math.max(0, Math.floor((hariIni.getTime() - mulai.getTime()) / 86400000) + 1);
}

/**
 * KR "tidak berlaku" (N/A): target 0 berarti KR tidak berlaku pada periode itu
 * (mis. pelunasan dividen yang tidak ada kewajiban bulan ini). KR seperti ini
 * TIDAK ikut rata-rata objective, bobot, maupun skor raport, dan tampil "—".
 * Tipe "1 Atau 0" selalu bertarget 1 sehingga tidak pernah N/A.
 */
export function krTidakBerlaku(kr) {
  if (!kr) return false;
  const tipe = tipeNormal(kr.tipe_okr);
  if (tipe === "1 Atau 0") return false;
  const target = tipe === "waktu" ? Number(kr.durasi_hari) || Number(kr.qty_target) || 0 : Number(kr.qty_target) || 0;
  return target === 0;
}

/** Hanya KR yang berlaku (target ≠ 0). */
export function krBerlaku(daftar = []) {
  return daftar.filter((kr) => !krTidakBerlaku(kr));
}

/** Persen capaian sebelum dibatasi capping point. */
export function persenKRmentah(kr) {
  const tipe = tipeNormal(kr?.tipe_okr);

  if (tipe === "1 Atau 0") {
    return Number(kr?.qty_result) >= 1 ? 100 : 0;
  }

  const target = Number(kr?.qty_target) || 0;
  const hasil = Number(kr?.qty_result) || 0;

  // Tipe waktu: target = durasi rencana, hasil = durasi realisasi.
  // Lebih cepat selesai (realisasi < target) → capaian di atas 100%.
  if (tipe === "waktu") {
    if (target <= 0 || hasil <= 0) return 0;
    return (target / hasil) * 100;
  }

  if (!target) return 0;

  // Tipe lain memakai rasio hasil/target; nilai negatif dibiarkan minus
  // supaya koreksi penurunan terlihat apa adanya.
  return (hasil / target) * 100;
}

/** Persen capaian KR sesuai tipe & aturan capping. */
export function persenKR(kr) {
  const batas = batasCapping(kr?.capping_point);
  const mentah = persenKRmentah(kr);
  // Dua desimal agar tampilan (dashboard, monitoring, raport) bisa
  // menunjukkan angka yang sama persis tanpa pembulatan ganda.
  if (batas !== null) return Math.round(Math.min(mentah, batas) * 100) / 100;
  return Math.round(mentah * 100) / 100;
}

/**
 * Menormalkan field KR sebelum disimpan:
 * - tipe_okr selalu id kanonik,
 * - capping hanya disimpan untuk Kuantitas / %progress,
 * - target & hasil mengikuti tipe (1/0, jumlah item, atau durasi hari).
 */
export function normalisasiKR(masukan = {}) {
  const tipeAsli = String(masukan.tipe_okr || "").trim().toLowerCase();
  const tipe = tipeNormal(masukan.tipe_okr);
  const keluaran = { ...masukan, tipe_okr: tipe };
  // Capaian yang diisi manual (termasuk minus) dipertahankan apa adanya.
  const hasilMentah = masukan.qty_result;
  const adaHasil =
    hasilMentah !== undefined &&
    hasilMentah !== null &&
    hasilMentah !== "" &&
    Number.isFinite(Number(hasilMentah));

  if (tipeAdaCapping(tipe)) {
    // Tipe lama "Cap NN%" membawa arti batasnya sendiri.
    const capLama = tipeAsli.match(/cap\s*(\d{2,3})/);
    const capping = masukan.capping_point || "unlimited";
    keluaran.capping_point = capping === "unlimited" && capLama ? `Cap ${capLama[1]}%` : capping;
  } else {
    keluaran.capping_point = "unlimited";
  }

  if (tipe === "1 Atau 0") {
    keluaran.qty_target = 1;
    keluaran.qty_result = adaHasil
      ? Math.min(1, Math.max(0, Number(hasilMentah)))
      : Number(masukan.qty_result) >= 1
        ? 1
        : 0;
  } else if (tipe === "%check") {
    const item = daftarChecklist(masukan);
    if (adaHasil) {
      // Capaian diisi manual; target tetap mengikuti jumlah item (bila ada).
      keluaran.qty_target = item.length ? item.length : Number(masukan.qty_target) || 0;
      keluaran.qty_result = Number(hasilMentah);
    } else if (item.length) {
      keluaran.qty_target = item.length;
      keluaran.qty_result = item.filter((x) => x && x.done).length;
    } else {
      // Data lama/import: pertahankan nilai yang ada.
      keluaran.qty_target = Number(masukan.qty_target) || 0;
      keluaran.qty_result = Number(masukan.qty_result) || 0;
    }
  } else if (tipe === "waktu") {
    // Target & realisasi sama-sama dalam hari (PRD: "Deadline (Hari)" digabung
    // ke Target Penyelesaian). Nilai realisasi diisi manual oleh pengguna;
    // sistem tidak lagi menebak dari tanggal berjalan.
    const targetHari = Number(masukan.durasi_hari) || Number(masukan.qty_target) || 0;
    keluaran.qty_target = targetHari;
    keluaran.durasi_hari = targetHari;
    const realisasi = adaHasil ? Number(hasilMentah) : 0;
    // Realisasi nol/negatif tidak dihitung (PRD FR-05).
    keluaran.qty_result = realisasi > 0 ? realisasi : 0;
  } else {
    keluaran.qty_target = Number(masukan.qty_target) || 0;
    keluaran.qty_result = Number(masukan.qty_result) || 0;
  }

  return keluaran;
}
