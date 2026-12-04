import app from "./app.js";

import { PORT } from "./config.js";
import { checkDeadlines } from "./jobs/deadline-notifier.js";
import { checkPerdinSla } from "./jobs/perdin-sla.js";
import { jalankanRetensi, jalankanPemeriksaan } from "./jobs/pemeliharaan.js";
import { pruneSessions, cabutSesiLama } from "./db/sessions.js";
import { bersihkanNotifikasiYatim } from "./routes/notifications.js";
import { db } from "./db/connection.js";
import { tutupPeramban } from "./lib/cetak-html.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";

// Promise yang gagal tanpa penanganan tidak boleh mematikan server (bawaan
// Node >= 15). Catat saja; request yang bersangkutan sudah dibalas oleh error
// handler Express (lihat lib/async-errors.js).
process.on("unhandledRejection", (alasan) => {
  console.error("[nyalaos] unhandledRejection:", alasan);
});

// Ensure upload directories exist. Dihitung dari lokasi file ini supaya tetap
// benar baik dijalankan dari /app/server (dev) maupun /app (produksi).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.join(__dirname, "..", "uploads");
const uploadDirs = [
  uploadsRoot,
  path.join(uploadsRoot, "pm-attachments"),
  path.join(uploadsRoot, "perdin")
];

uploadDirs.forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`[nyalaos] Created upload directory: ${dir}`);
  }
});

// Bersihkan sesi kedaluwarsa saat start, lalu tiap 6 jam.
console.log("[nyalaos] sesi kedaluwarsa dibersihkan:", pruneSessions());
// Rilis 2.2.1: ID sesi kini 256 bit; sesi format lama dicabut (login ulang).
const sesiLama = cabutSesiLama();
if (sesiLama) console.log("[nyalaos] sesi format lama dicabut:", sesiLama);
const notifYatim = bersihkanNotifikasiYatim();
if (notifYatim) console.log("[nyalaos] notifikasi agenda/pengumuman terhapus dibersihkan:", notifYatim);
setInterval(() => pruneSessions(), 6 * 60 * 60 * 1000).unref?.();

const server = app.listen(PORT, () => console.log(`[nyalaos] API running on http://localhost:${PORT}`));

/** Job latar tidak boleh mematikan server bila gagal (mis. skema berubah). */
function jalankanJob(nama, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[nyalaos] job ${nama} gagal:`, err);
  }
}

// Pengingat tenggat tugas PM: tiap jam + sekali saat start.
setInterval(() => jalankanJob("deadline", checkDeadlines), 60 * 60 * 1000).unref?.();
jalankanJob("deadline", checkDeadlines);

// Pengingat SLA perjalanan dinas: sekali sehari pukul 07:00 waktu server
// (container produksi memakai TZ=Asia/Jakarta).
function jadwalkanSlaPerdin() {
  const sekarang = new Date();
  const berikutnya = new Date(sekarang);
  berikutnya.setHours(7, 0, 0, 0);
  if (berikutnya <= sekarang) berikutnya.setDate(berikutnya.getDate() + 1);

  const jeda = berikutnya.getTime() - sekarang.getTime();
  setTimeout(() => {
    jalankanJob("perdin-sla", checkPerdinSla);
    setInterval(() => jalankanJob("perdin-sla", checkPerdinSla), 24 * 60 * 60 * 1000).unref?.();
  }, jeda).unref?.();
  console.log(`[nyalaos] pengingat SLA perdin dijadwalkan ${berikutnya.toISOString()}`);
}
jadwalkanSlaPerdin();

// Pemeliharaan database: retensi tiap hari pukul 03:30, pemeriksaan integritas
// + optimasi tiap tanggal 1 pukul 04:00 (waktu server).
function jadwalkanPemeliharaan() {
  const sekarang = new Date();

  const retensi = new Date(sekarang);
  retensi.setHours(3, 30, 0, 0);
  if (retensi <= sekarang) retensi.setDate(retensi.getDate() + 1);
  setTimeout(() => {
    jalankanJob("retensi", () => jalankanRetensi());
    setInterval(() => jalankanJob("retensi", () => jalankanRetensi()), 24 * 60 * 60 * 1000).unref?.();
  }, retensi.getTime() - sekarang.getTime()).unref?.();

  // Integritas tiap 3 jam (permintaan pemilik: cukup sering, tapi hasilnya
  // dicatat di Activity Log supaya `docker logs` tidak penuh).
  const periksa = new Date(sekarang);
  periksa.setMinutes(0, 0, 0);
  const jamBerikut = Math.ceil((sekarang.getHours() + 1) / 3) * 3;
  periksa.setHours(jamBerikut);
  if (periksa <= sekarang) periksa.setHours(periksa.getHours() + 3);
  setTimeout(() => {
    jalankanJob("integritas", () => jalankanPemeriksaan());
    setInterval(() => jalankanJob("integritas", () => jalankanPemeriksaan()), 3 * 60 * 60 * 1000).unref?.();
  }, periksa.getTime() - sekarang.getTime()).unref?.();

  console.log(`[nyalaos] pemeliharaan dijadwalkan: retensi ${retensi.toISOString()}, integritas ${periksa.toISOString()}`);
}
jadwalkanPemeliharaan();

// Shutdown rapi (docker stop / deploy): berhenti menerima request, tutup
// Chromium, lalu tutup database supaya WAL ter-checkpoint dengan bersih.
let sedangBerhenti = false;
async function berhenti(sinyal) {
  if (sedangBerhenti) return;
  sedangBerhenti = true;
  console.log(`[nyalaos] ${sinyal} diterima, menutup server...`);
  const paksa = setTimeout(() => process.exit(1), 10_000);
  paksa.unref?.();
  await new Promise((selesai) => server.close(() => selesai()));
  try {
    await tutupPeramban();
  } catch (err) {
    console.error("[nyalaos] gagal menutup Chromium:", err);
  }
  try {
    db.close();
  } catch (err) {
    console.error("[nyalaos] gagal menutup database:", err);
  }
  process.exit(0);
}
process.on("SIGTERM", () => berhenti("SIGTERM"));
process.on("SIGINT", () => berhenti("SIGINT"));
