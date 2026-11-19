const Database = require("better-sqlite3");

const lokal = new Database("/app/server/db/nyalaos.sqlite", { readonly: true });
const prod = new Database("/tmp/prod.sqlite", { readonly: true });

function tabel(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);
}

function kolom(db, t) {
  return db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
}

const tLokal = tabel(lokal);
const tProd = tabel(prod);

console.log("== Tabel hanya di PRODUKSI ==");
console.log(tProd.filter((t) => !tLokal.includes(t)).join(", ") || "(tidak ada)");
console.log("== Tabel hanya di LOKAL ==");
console.log(tLokal.filter((t) => !tProd.includes(t)).join(", ") || "(tidak ada)");

console.log("\n== Kolom yang belum ada di PRODUKSI (perlu migrasi) ==");
for (const t of tLokal.filter((t) => tProd.includes(t))) {
  const kl = kolom(lokal, t);
  const kp = kolom(prod, t);
  const kurang = kl.filter((c) => !kp.includes(c));
  if (kurang.length) console.log(`${t}: ${kurang.join(", ")}`);
}

console.log("\n== Jumlah baris (produksi vs lokal) ==");
const penting = ["members", "okr_periods", "okr_objectives", "okr_key_results", "pm_workspaces", "pm_lists", "pm_tasks", "dm_messages", "system_settings", "system_config", "performance_thresholds"];
for (const t of penting) {
  if (!tProd.includes(t) || !tLokal.includes(t)) continue;
  const a = prod.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
  const b = lokal.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
  console.log(`${t.padEnd(24)} prod=${String(a).padStart(6)}   lokal=${String(b).padStart(6)}`);
}
