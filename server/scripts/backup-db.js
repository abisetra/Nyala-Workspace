/**
 * Backup database harian (konsisten, aman untuk mode WAL) + rotasi.
 *
 * Memakai API backup better-sqlite3 lewat koneksi baca-saja terpisah, jadi
 * boleh dijalankan selagi server hidup. Hasil diverifikasi (integrity_check)
 * lalu dikompres gzip. Berkas di folder backups yang lebih tua dari
 * RETENSI_HARI (bawaan 14) dihapus.
 *
 * Pakai (produksi, dari host):
 *   docker exec -w /app/server nyala-api node scripts/backup-db.js
 *   docker exec -w /app/server nyala-api node scripts/backup-db.js --awalan predeploy
 *
 * Opsi: --awalan <nama> (bawaan "harian"), --tanpa-rotasi
 * Env:  DB_PATH, RETENSI_HARI
 */
import Database from "better-sqlite3";
import { createReadStream, createWriteStream, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { DB_PATH } from "../config.js";
import { folderCadangan, capWaktu } from "../db/pemulihan.js";

const arg = (nama) => {
  const i = process.argv.indexOf(nama);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const awalan = (arg("--awalan") || "harian").replace(/[^\w-]/g, "");
const rotasi = !process.argv.includes("--tanpa-rotasi");
const RETENSI_HARI = Number(process.env.RETENSI_HARI || 14);

const folder = folderCadangan(DB_PATH);
mkdirSync(folder, { recursive: true });
const mentah = join(folder, `${awalan}-${capWaktu()}.sqlite`);

const sumber = new Database(DB_PATH, { readonly: true, fileMustExist: true });
sumber.pragma("busy_timeout = 5000");
await sumber.backup(mentah);
sumber.close();

// Salinan berdiri sendiri: tanpa berkas -wal/-shm pendamping.
const salinan = new Database(mentah);
salinan.pragma("journal_mode = DELETE");
const cek = salinan.pragma("integrity_check", { simple: true });
const anggota = salinan.prepare("SELECT COUNT(*) n FROM members").get().n;
salinan.close();
if (cek !== "ok") {
  console.error(`[backup] GAGAL: integrity_check = ${cek}`);
  process.exit(1);
}

await pipeline(createReadStream(mentah), createGzip({ level: 9 }), createWriteStream(mentah + ".gz"));
unlinkSync(mentah);
const ukuran = (statSync(mentah + ".gz").size / 1024 / 1024).toFixed(2);
console.log(`[backup] OK ${mentah}.gz (${ukuran} MB, ${anggota} anggota)`);

if (rotasi) {
  const batas = Date.now() - RETENSI_HARI * 24 * 60 * 60 * 1000;
  let dihapus = 0;
  for (const nama of readdirSync(folder)) {
    if (!/\.sqlite(\.gz)?$/.test(nama)) continue;
    const jalur = join(folder, nama);
    if (statSync(jalur).mtimeMs < batas) {
      unlinkSync(jalur);
      dihapus++;
    }
  }
  if (dihapus) console.log(`[backup] rotasi: ${dihapus} berkas > ${RETENSI_HARI} hari dihapus`);
}
