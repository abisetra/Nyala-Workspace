// Hapus lampiran DM yang dibuat skenario 05 (server uji menyimpan lampiran DM
// relatif ke cwd = server/, yaitu server/uploads/dm-attachments). Hanya berkas
// bernama persis seperti lampiran uji yang dihapus. Lampiran task (skenario 04)
// sudah dihapus lewat UI oleh skenario itu sendiri.
import { readdirSync, rmSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LAMPIRAN_UJI = /^\d+-[a-z0-9]+-laporan-mingguan\.pdf$/;

export default async function globalTeardown() {
  if (process.env.E2E_BASE_URL) return; // server orang lain: jangan sentuh disk
  const folder = fileURLToPath(new URL("../server/uploads/dm-attachments/", import.meta.url));
  if (!existsSync(folder)) return;
  for (const nama of readdirSync(folder)) {
    if (LAMPIRAN_UJI.test(nama)) rmSync(folder + nama);
  }
}
