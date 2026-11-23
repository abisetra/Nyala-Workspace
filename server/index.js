import app from "./app.js";

import { PORT } from "./config.js";
import { checkDeadlines } from "./jobs/deadline-notifier.js";
import { checkPerdinSla } from "./jobs/perdin-sla.js";
import { pruneSessions, cabutSesiLama } from "./db/sessions.js";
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
