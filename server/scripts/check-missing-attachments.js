/**
 * Memeriksa lampiran yang catatannya ada di database tetapi berkas fisiknya
 * hilang di folder uploads (mis. database disalin tanpa folder uploads).
 *
 * Pakai:
 *   docker compose exec -T api node scripts/check-missing-attachments.js
 *   docker compose exec -T api node scripts/check-missing-attachments.js --json
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dbPath = process.env.DB_PATH || "/app/server/db/nyalaos.sqlite";
// Skrip ini ada di <root>/server/scripts -> folder uploads ada di <root>/uploads.
// (process.cwd() bisa berbeda tergantung cara menjalankan, mis. -w /app/server.)
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.UPLOAD_ROOT || path.resolve(here, "..", "..");

const folder = {
  pm: path.join(root, "uploads", "pm-attachments"),
  dm: path.join(root, "uploads", "dm-attachments"),
};

const db = new Database(dbPath, { readonly: true });

const pm = db
  .prepare("SELECT id, filename, original_name, file_size FROM pm_task_attachments")
  .all();
const dm = db
  .prepare(
    "SELECT id, attachment_name AS filename, attachment_original AS original_name, attachment_size AS file_size FROM dm_messages WHERE attachment_name IS NOT NULL"
  )
  .all();

function periksa(rows, dir, label) {
  const hilang = [];
  for (const r of rows) {
    if (!dir || !fs.existsSync(path.join(dir, r.filename))) hilang.push(r);
  }
  console.log(
    `[${label}] total ${rows.length} lampiran, ${rows.length - hilang.length} ada, ${hilang.length} hilang`
  );
  return hilang;
}

const hilangPM = periksa(pm, folder.pm, "workspace");
const hilangDM = periksa(dm, folder.dm, "direct message");
const semua = [...hilangPM, ...hilangDM];

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(semua, null, 2));
} else {
  for (const r of semua) {
    console.log(
      `  - ${r.id}  ${r.original_name || r.filename}  (${r.file_size || "?"} B)`
    );
  }
}

db.close();
process.exit(semua.length ? 1 : 0);
