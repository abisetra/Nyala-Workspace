/**
 * Antrean pembuatan raport PDF semua anggota.
 *
 * Kenapa perlu antrean: setiap raport dicetak Chromium (±2 detik) dan batas
 * cetak bersamaan hanya 1 supaya RAM server tidak jebol. Kalau permintaan
 * dijalankan langsung di dalam request HTTP, pengguna menunggu 1–2 menit dan
 * koneksi bisa putus. Jadi: request hanya membuat pekerjaan, klien memantau
 * progres, lalu mengunduh hasilnya.
 *
 * Antrean disimpan di memori proses (satu instance = satu antrean). Hasil
 * disimpan maksimal 30 menit agar tidak menumpuk di RAM.
 */
import { susunSemuaRaportZip } from "../services/okr-raport.js";

const pekerjaan = new Map();
const UMUR_HASIL_MS = 30 * 60 * 1000;
let sedangJalan = false;

function bersihkanLama() {
  const batas = Date.now() - UMUR_HASIL_MS;
  for (const [id, j] of pekerjaan) {
    if (j.selesaiPada && j.selesaiPada < batas) pekerjaan.delete(id);
  }
}

async function jalankanBerikutnya() {
  if (sedangJalan) return;
  const job = [...pekerjaan.values()].find((j) => j.status === "menunggu");
  if (!job) return;

  sedangJalan = true;
  job.status = "berjalan";
  job.mulaiPada = Date.now();
  try {
    const hasil = await susunSemuaRaportZip({
      periodeId: job.periodeId,
      pengirimNama: job.pengirimNama,
      cookieHeader: job.cookieHeader,
      onProgres: (selesai, total) => {
        job.selesai = selesai;
        job.total = total;
      },
    });
    job.zip = hasil.zip;
    job.nama = hasil.nama;
    job.jumlah = hasil.jumlah;
    job.status = "selesai";
    job.selesaiPada = Date.now();
  } catch (err) {
    job.status = "gagal";
    job.error = err?.message || "Gagal menyusun raport";
    job.selesaiPada = Date.now();
    console.error("[antrean-cetak] gagal:", job.error);
  } finally {
    sedangJalan = false;
    bersihkanLama();
    // Lanjut ke pekerjaan berikutnya tanpa menahan event loop.
    setTimeout(jalankanBerikutnya, 10).unref?.();
  }
}

/** Buat pekerjaan baru; mengembalikan id untuk dipantau. */
export function mulaiUnduhSemua({ periodeId, pengirimNama = "", cookieHeader = "" }) {
  bersihkanLama();
  const id = `job_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const posisi = [...pekerjaan.values()].filter((j) => j.status === "menunggu").length + 1;
  pekerjaan.set(id, {
    id,
    periodeId,
    pengirimNama,
    cookieHeader,
    status: "menunggu",
    posisi,
    selesai: 0,
    total: 0,
    dibuatPada: Date.now(),
  });
  setTimeout(jalankanBerikutnya, 10).unref?.();
  return id;
}

/** Ringkasan status untuk klien (tanpa buffer ZIP). */
export function statusUnduhSemua(id) {
  const j = pekerjaan.get(id);
  if (!j) return null;
  return {
    id: j.id,
    status: j.status,
    posisi: j.posisi,
    selesai: j.selesai,
    total: j.total,
    siap: j.status === "selesai",
    nama: j.nama || null,
    error: j.error || null,
  };
}

/** Ambil hasil ZIP (null bila belum selesai / tidak ada). */
export function hasilUnduhSemua(id) {
  const j = pekerjaan.get(id);
  if (!j || j.status !== "selesai") return null;
  return { zip: j.zip, nama: j.nama, jumlah: j.jumlah };
}
