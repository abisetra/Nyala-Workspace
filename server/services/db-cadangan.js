/**
 * Cadangan & pemulihan database memakai API backup better-sqlite3 (online,
 * aman untuk mode WAL). Tidak bergantung pada CLI `sqlite3` — image produksi
 * (node:20-bookworm-slim) tidak memasangnya, sehingga implementasi lama gagal.
 */
import Database from "better-sqlite3";
import { existsSync, mkdirSync, renameSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { DB_PATH } from "../config.js";
import { db } from "../db/connection.js";
import { jalurPending, folderCadangan, capWaktu } from "../db/pemulihan.js";

const TABEL_WAJIB = ["members", "roles", "sessions", "system_config"];

/** Salinan konsisten DB live ke folder backups. Mengembalikan path berkas. */
export async function buatCadangan(awalan = "manual") {
  const folder = folderCadangan(DB_PATH);
  mkdirSync(folder, { recursive: true });
  const tujuan = join(folder, `${awalan}-${capWaktu()}.sqlite`);
  await db.backup(tujuan);
  // Satu berkas utuh tanpa -wal/-shm, siap diunduh atau dipulihkan.
  const salinan = new Database(tujuan);
  salinan.pragma("journal_mode = DELETE");
  salinan.close();
  return tujuan;
}

/** Lempar Error berpesan jelas bila berkas bukan DB Nyala Workspace yang utuh. */
export function validasiBerkasDb(jalur) {
  let calon;
  try {
    calon = new Database(jalur, { readonly: true, fileMustExist: true });
    const cek = calon.pragma("integrity_check", { simple: true });
    if (cek !== "ok") throw new Error("integrity_check: " + cek);
    const ada = new Set(
      calon.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name)
    );
    const kurang = TABEL_WAJIB.filter((t) => !ada.has(t));
    if (kurang.length) throw new Error("tabel tidak ada: " + kurang.join(", "));
    const anggota = calon.prepare("SELECT COUNT(*) n FROM members").get().n;
    if (!anggota) throw new Error("tidak ada anggota");
    return { anggota };
  } catch (err) {
    throw new Error("Berkas bukan database Nyala Workspace yang valid (" + err.message + ")");
  } finally {
    calon?.close();
  }
}

/**
 * Validasi berkas unggahan, cadangkan DB live, lalu taruh berkas sebagai
 * pending. Penggantian sebenarnya terjadi saat start berikutnya
 * (db/pemulihan.js). Pemanggil wajib mematikan server setelah merespons.
 */
export async function jadwalkanPemulihan(jalurUnggahan) {
  try {
    const info = validasiBerkasDb(jalurUnggahan);
    const cadangan = await buatCadangan("pre-restore");
    renameSync(jalurUnggahan, jalurPending(DB_PATH));
    return { ...info, cadangan };
  } catch (err) {
    if (existsSync(jalurUnggahan)) unlinkSync(jalurUnggahan);
    throw err;
  }
}
