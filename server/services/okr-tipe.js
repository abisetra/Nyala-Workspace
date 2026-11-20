/**
 * Aturan tipe key result — satu sumber untuk server.
 *
 * 1. "1 Atau 0"  : tanpa capping. Target hanya 1/0 (sudah/belum).
 * 2. "Kuantitas" : progres = hasil / target, dibatasi capping point.
 * 3. "%check"    : progres = item tercentang / total item, dibatasi capping point.
 * 4. "%progress" : progres = hasil / target, dibatasi capping point.
 * 5. "waktu"     : tanpa capping. Deadline dalam hari; progres = hari berjalan / durasi.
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

/** Persen capaian KR sesuai tipe & aturan capping. */
export function persenKR(kr) {
  const tipe = tipeNormal(kr?.tipe_okr);
  const batas = batasCapping(kr?.capping_point);
  const batasAtas = (n) => (batas === null ? n : Math.min(n, batas));

  if (tipe === "1 Atau 0") {
    return Number(kr?.qty_result) >= 1 ? Math.min(100, batas === null ? 100 : batas) : 0;
  }

  const target = Number(kr?.qty_target) || 0;
  const hasil = Number(kr?.qty_result) || 0;
  if (!target) return 0;

  // Semua tipe memakai rasio capaian/target; nilai negatif dibiarkan minus
  // supaya koreksi penurunan terlihat apa adanya.
  const nilai = Math.round(batasAtas((hasil / target) * 100));
  // -0 tidak boleh muncul di tampilan
  return nilai === 0 ? 0 : nilai;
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
    const durasi = Number(masukan.durasi_hari) || 0;
    keluaran.qty_target = durasi;
    // Capaian manual dipertahankan; bila kosong, progres dihitung dari tanggal.
    keluaran.qty_result = adaHasil ? Number(hasilMentah) : Math.min(hariBerjalan(masukan), durasi);
  } else {
    keluaran.qty_target = Number(masukan.qty_target) || 0;
    keluaran.qty_result = Number(masukan.qty_result) || 0;
  }

  return keluaran;
}
