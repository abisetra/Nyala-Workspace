/**
 * Pemulihan database bertahap (restore) — sisi start-up.
 *
 * Endpoint restore TIDAK menimpa database yang sedang dipakai. Ia hanya
 * menaruh berkas tervalidasi di `<DB_PATH>.restore-pending`, lalu server
 * dimatikan rapi (koneksi ditutup, WAL ter-checkpoint). Saat start berikutnya,
 * SEBELUM koneksi dibuka, fungsi ini menukar berkasnya:
 *   - DB lama + -wal/-shm dipindah ke backups/replaced-<waktu>.sqlite*
 *   - berkas pending menjadi DB_PATH
 * Dengan begitu tidak ada WAL lama yang ikut "diputar ulang" ke DB baru.
 */
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

export const jalurPending = (dbPath) => dbPath + ".restore-pending";
export const folderCadangan = (dbPath) => join(dirname(dbPath), "backups");
export const capWaktu = () => new Date().toISOString().replace(/[:.]/g, "-");

export function terapkanPemulihanTertunda(dbPath) {
  const pending = jalurPending(dbPath);
  if (!existsSync(pending)) return false;

  const folder = folderCadangan(dbPath);
  mkdirSync(folder, { recursive: true });
  const cap = capWaktu();
  for (const akhiran of ["", "-wal", "-shm"]) {
    if (existsSync(dbPath + akhiran)) {
      renameSync(dbPath + akhiran, join(folder, `replaced-${cap}.sqlite${akhiran}`));
    }
  }
  renameSync(pending, dbPath);
  console.log(`[db] pemulihan diterapkan; DB lama disimpan di ${folder}/replaced-${cap}.sqlite`);
  return true;
}
