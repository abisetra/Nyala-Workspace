// Audit konsistensi tipe OKR lintas server (dijalankan di dalam container api).
const Database = require("better-sqlite3");
const db = new Database("/app/server/db/nyalaos.sqlite");

const KANONIK = ["1 Atau 0", "Kuantitas", "%check", "%progress", "waktu"];
const CAPPING = ["Kuantitas", "%progress"];

let masalah = 0;

for (const tabel of ["okr_key_results", "okr_yearly_key_results"]) {
  const baris = db.prepare(`SELECT id, name, tipe_okr, capping_point, qty_target, qty_result, checklist, durasi_hari FROM ${tabel}`).all();
  for (const kr of baris) {
    if (!KANONIK.includes(kr.tipe_okr)) {
      console.log(`[tipe tidak kanonik] ${tabel} ${kr.name}: ${kr.tipe_okr}`);
      masalah += 1;
    }
    if (!CAPPING.includes(kr.tipe_okr) && kr.capping_point !== "unlimited") {
      console.log(`[capping salah] ${tabel} ${kr.name} (${kr.tipe_okr}) capping=${kr.capping_point}`);
      masalah += 1;
    }
    if (kr.tipe_okr === "1 Atau 0" && Number(kr.qty_target) !== 1) {
      console.log(`[target 1/0 salah] ${tabel} ${kr.name} target=${kr.qty_target}`);
      masalah += 1;
    }
    if (kr.tipe_okr === "waktu" && (!kr.durasi_hari || Number(kr.durasi_hari) <= 0)) {
      console.log(`[waktu tanpa durasi] ${tabel} ${kr.name} durasi=${kr.durasi_hari}`);
      masalah += 1;
    }
    if (kr.tipe_okr === "%check") {
      let item = [];
      try { item = kr.checklist ? JSON.parse(kr.checklist) : []; } catch { item = []; }
      if (!Array.isArray(item) || !item.length) {
        console.log(`[check tanpa item] ${tabel} ${kr.name}`);
        masalah += 1;
      }
    }
  }
  console.log(`${tabel}: ${baris.length} KR diperiksa`);
}

console.log(masalah === 0 ? "AUDIT: semua KR konsisten" : `AUDIT: ${masalah} masalah ditemukan`);
