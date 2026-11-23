/**
 * Dry-run notifikasi deadline.
 *
 * Menampilkan siapa akan menerima notifikasi apa TANPA menulis ke database.
 *
 *   docker exec nyala-api-local sh -c "cd /app/server && npm run deadline:dry"
 *   node server/scripts/deadline-dryrun.js --tanggal 2026-11-25
 *
 * `--tanggal YYYY-MM-DD` memakai tanggal acuan lain (untuk menguji H-1/H-3/H-7
 * tanpa menunggu harinya tiba).
 */
import { checkDeadlines } from "../jobs/deadline-notifier.js";

const arg = process.argv.indexOf("--tanggal");
const acuan = arg > -1 && process.argv[arg + 1]
  ? new Date(`${process.argv[arg + 1]}T09:00:00`).getTime()
  : Date.now();

const hasil = checkDeadlines({ dryRun: true, now: acuan });

console.log(`\nTanggal acuan : ${hasil.tanggal}`);
console.log(`Task diperiksa: ${hasil.taskDiperiksa}`);
console.log(`Pengingat H-x : ${hasil.pengingat.length} (untuk ${new Set(hasil.pengingat.map((p) => p.userId)).size} anggota)`);
console.log(`Ringkasan telat: ${hasil.ringkasan.length} (untuk ${hasil.ringkasan.length} anggota)\n`);

if (hasil.pengingat.length) {
  console.log("--- PENGINGAT H-x ---");
  for (const p of hasil.pengingat) {
    console.log(`  ${p.assignee.padEnd(22).slice(0, 22)} ${p.judul.padEnd(20)} ${p.pesan.slice(0, 70)}`);
  }
  console.log("");
}

if (hasil.ringkasan.length) {
  console.log("--- RINGKASAN TERLAMBAT (1 per anggota) ---");
  for (const r of hasil.ringkasan.sort((a, b) => b.jumlah - a.jumlah)) {
    console.log(`  ${r.assignee.padEnd(22).slice(0, 22)} ${String(r.jumlah).padStart(3)} task  ${r.pesan.slice(0, 60)}`);
  }
  console.log("");
}

const totalNotif = hasil.pengingat.length + hasil.ringkasan.length;
console.log(`Total notifikasi yang akan dikirim: ${totalNotif}`);
if (totalNotif === 0) console.log("(tidak ada yang perlu dikirim pada tanggal ini)");
