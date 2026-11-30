/**
 * Aturan tipe OKR, capping, dan status - sumber tunggal untuk tampilan baru.
 *
 * 1. "1 Atau 0"  : tanpa capping. Target hanya 1 atau 0 (sudah / belum).
 *                  Progres 100% bila sudah tercapai, 0% bila belum.
 * 2. "Kuantitas" : progres = hasil / target, dibatasi capping point.
 *                  Capping "unlimited" = tanpa batas.
 * 3. "Check"     : tanpa capping. Berisi daftar item yang dicentang;
 *                  progres = item selesai / total item.
 * 4. "%progress" : progres = hasil / target, dibatasi capping point.
 * 5. "Waktu"     : tanpa capping. Diisi deadline dalam hari (durasi).
 *                  Progres = hari berjalan / durasi.
 *
 * Status kualitatif KR tetap berasal dari kolom `monitoring` (diisi leader),
 * bukan hasil hitungan.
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

/* -------------------------------- tipe OKR -------------------------------- */

export const TIPE_OKR = [
  { id: "Kuantitas", label: "Kuantitas", capping: true, ket: "Progres = hasil / target" },
  { id: "%progress", label: "% progress", capping: true, ket: "Progres = hasil / target (%)" },
  { id: "1 Atau 0", label: "1 Atau 0 (sudah/belum)", capping: false, ket: "Target hanya 1 atau 0" },
  { id: "%check", label: "Check (checklist)", capping: false, ket: "Progres dari item tercentang" },
  { id: "waktu", label: "Waktu (deadline hari)", capping: false, ket: "Progres berjalan sesuai hari" },
];

/** Tipe lama "Cap 100%" diperlakukan seperti Kuantitas. */
export function tipeNormal(tipe) {
  const t = String(tipe || "Kuantitas").trim();
  // tipe lama / penulisan lain -> id kanonik
  if (t === "Cap 100%" || t === "Kualitas" || t === "Biner") return "Kuantitas";
  if (t.toLowerCase() === "check") return "%check";
  if (t.toLowerCase() === "waktu") return "waktu";
  return TIPE_OKR.some((x) => x.id === t) ? t : "Kuantitas";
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

/* ------------------------------- checklist -------------------------------- */

/** Daftar item checklist KR (aman untuk data lama / string JSON). */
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

export function ringkasChecklist(kr) {
  const item = daftarChecklist(kr);
  return { total: item.length, selesai: item.filter((x) => x && x.done).length };
}

/* --------------------------------- waktu ---------------------------------- */

/** Hari berjalan sejak start_date hingga hari ini (inklusif, minimal 0). */
export function hariBerjalan(kr, hariIni = new Date()) {
  const mulai = kr?.start_date ? new Date(kr.start_date) : null;
  if (!mulai || Number.isNaN(mulai.getTime())) return 0;
  const selisih = Math.floor((hariIni.getTime() - mulai.getTime()) / 86400000) + 1;
  return Math.max(0, selisih);
}

/** Tanggal selesai menurut durasi hari (dihitung dari start_date). */
export function tanggalSelesai(kr) {
  const durasi = Number(kr?.durasi_hari) || 0;
  const mulai = kr?.start_date ? new Date(kr.start_date) : null;
  if (!durasi || !mulai || Number.isNaN(mulai.getTime())) return null;
  return new Date(mulai.getTime() + (durasi - 1) * 86400000);
}

/* -------------------------------- progres --------------------------------- */

/**
 * Persen capaian KR sesuai tipe & aturan capping.
 * `digit` = jumlah angka di belakang koma. Tanpa argumen, perilaku lama
 * dipertahankan (bulat untuk tipe biasa, 1 desimal untuk tipe waktu) supaya
 * halaman OKR Monitoring & raport tidak ikut berubah.
 */
export function persenKr(kr, digit = null) {
  const bulat = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
  const tipe = tipeNormal(kr?.tipe_okr);
  const batas = batasCapping(kr?.capping_point);
  const batasAtas = (n) => (batas === null ? n : Math.min(n, batas));

  if (tipe === "1 Atau 0") {
    return Number(kr?.qty_result) >= 1 ? Math.min(100, batas === null ? 100 : batas) : 0;
  }

  const target = Number(kr?.qty_target) || 0;
  const hasil = Number(kr?.qty_result) || 0;

  // Tipe waktu: target & realisasi dalam hari, makin cepat makin tinggi.
  if (tipe === "waktu") {
    if (target <= 0 || hasil <= 0) return 0;
    return bulat(batasAtas((target / hasil) * 100), digit ?? 1);
  }

  if (!target) return 0;

  // Tipe lain memakai rasio hasil/target; nilai negatif dibiarkan minus.
  return bulat(batasAtas((hasil / target) * 100), digit ?? 0);
}


/** Ringkasan target/hasil untuk ditampilkan pada baris KR. */
export function ringkasNilai(kr) {
  const tipe = tipeNormal(kr?.tipe_okr);
  if (tipe === "%check") {
    const { total, selesai } = ringkasChecklist(kr);
    if (total) return { target: total, hasil: selesai, satuan: "item" };
    return {
      target: Number(kr?.qty_target) || 0,
      hasil: Number(kr?.qty_result) || 0,
      satuan: "",
    };
  }
  if (tipe === "waktu") {
    // Target & realisasi sama-sama durasi hari yang diisi pengguna.
    const target = Number(kr?.durasi_hari) || Number(kr?.qty_target) || 0;
    return { target, hasil: Number(kr?.qty_result) || 0, satuan: "hari" };
  }
  if (tipe === "1 Atau 0") {
    return { target: 1, hasil: Number(kr?.qty_result) >= 1 ? 1 : 0, satuan: "" };
  }
  return { target: Number(kr?.qty_target) || 0, hasil: Number(kr?.qty_result) || 0, satuan: "" };
}

/** Label ramah untuk sebuah tipe (mis. "%check" -> "Check (checklist)"). */
export function labelTipe(tipe) {
  const t = tipeNormal(tipe);
  return (TIPE_OKR.find((x) => x.id === t) || {}).label || t;
}

/**
 * Menormalkan field KR sebelum dikirim ke server:
 * tipe kanonik, capping hanya untuk Kuantitas/%progress, target & hasil
 * mengikuti tipe (1/0, jumlah item checklist, atau durasi hari).
 */
export function normalisasiKr(masukan = {}) {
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
    const item = Array.isArray(masukan.checklist) ? masukan.checklist : daftarChecklist(masukan);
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
