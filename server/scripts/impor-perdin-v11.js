/**
 * Impor pengajuan dari prototipe UAT v11 (localStorage) ke modul Perdin.
 *
 * Data prototipe TIDAK dimigrasi otomatis. Skrip ini alat bantu HCGA: pengajuan
 * yang sudah berjalan dimasukkan kembali, diberi event `import` beralasan
 * "Diimpor dari prototipe UAT v11", dan approval yang sudah diberikan di luar
 * sistem dicatat terpisah lewat Record Approval on Behalf.
 *
 * Pemakaian:
 *   docker exec nyala-api-local sh -c 'cd /app/server && node scripts/impor-perdin-v11.js /path/data.json [--dry]'
 *
 * Bentuk berkas (array, atau { items: [...] }):
 * {
 *   "imported_by": "u25",
 *   "items": [
 *     {
 *       "title": "Puncak Acara Kutai Timur #2",
 *       "program": "FL Kutai Timur",
 *       "location": "Kutai Timur",
 *       "region": "Luar Jawa–Bali",
 *       "start_date": "2026-11-21",
 *       "end_date": "2026-11-26",
 *       "purpose": "…",
 *       "pic_id": "u26",
 *       "vp_project_id": "u32",
 *       "status": "draft",              // draft | pic_confirm | hcga_review | vp_review |
 *                                       // director_review | approved | processing | completed
 *       "participants": [{ "member_id": "u26", "departure_date": "2026-11-21", "return_date": "2026-11-26" }],
 *       "costs": [{ "category": "Tiket pergi", "description": "…", "amount_requested": 2100000,
 *                   "amount_verified": 2100000, "payment_method": "office",
 *                   "recipient_member_id": null, "participant_ids": ["u26"] }]
 *     }
 *   ]
 * }
 */
import { readFileSync } from "node:fs";
import { db } from "../db/connection.js";
import { idBaru, kodeBaru, simpanDraft, catatEvent, hitungStatusKeuangan } from "../db/perdin.js";

const STATUS_DIIZINKAN = new Set([
  "draft",
  "pic_confirm",
  "hcga_review",
  "vp_review",
  "director_review",
  "approved",
  "processing",
  "completed",
]);

const jalur = process.argv.slice(2).find((a) => !a.startsWith("--"));
const kering = process.argv.includes("--dry");

if (!jalur) {
  console.error("Pemakaian: node scripts/impor-perdin-v11.js <berkas.json> [--dry]");
  process.exit(1);
}

const mentah = JSON.parse(readFileSync(jalur, "utf8"));
const daftar = Array.isArray(mentah) ? mentah : mentah.items || [];
const aktorId = (Array.isArray(mentah) ? null : mentah.imported_by) || "helpdesk_acc";

const aktor = db.prepare("SELECT id, name, is_hr, is_finance, is_admin, role FROM members WHERE id = ?").get(aktorId);
if (!aktor) {
  console.error(`[impor-perdin] aktor "${aktorId}" tidak ditemukan di members`);
  process.exit(1);
}

let dibuat = 0;
let dilewati = 0;

for (const item of daftar) {
  const judul = String(item.title || "").trim();
  const mulai = item.start_date || null;
  if (!judul) {
    console.warn("[impor-perdin] item tanpa title dilewati");
    dilewati += 1;
    continue;
  }
  if (item.status && !STATUS_DIIZINKAN.has(item.status)) {
    console.warn(`[impor-perdin] status "${item.status}" tidak dikenal — dilewati (${judul})`);
    dilewati += 1;
    continue;
  }

  // Idempoten: judul + tanggal mulai yang sama dianggap sudah pernah diimpor.
  const sudah = db
    .prepare("SELECT id FROM travel_requests WHERE title = ? AND start_date IS ? AND deleted_at IS NULL")
    .get(judul, mulai);
  if (sudah) {
    console.log(`[impor-perdin] sudah ada: ${judul} (${sudah.id}) — dilewati`);
    dilewati += 1;
    continue;
  }

  const peserta = Array.isArray(item.participants) ? item.participants : [];
  const biaya = Array.isArray(item.costs) ? item.costs : [];
  const anggotaTidakAda = [...peserta.map((p) => p.member_id), item.pic_id, item.vp_project_id]
    .filter(Boolean)
    .filter((id) => !db.prepare("SELECT id FROM members WHERE id = ?").get(id));
  if (anggotaTidakAda.length) {
    console.warn(`[impor-perdin] ${judul}: anggota tidak ditemukan (${anggotaTidakAda.join(", ")}) — dilewati`);
    dilewati += 1;
    continue;
  }

  if (kering) {
    console.log(`[impor-perdin][dry] ${judul} — ${peserta.length} peserta, ${biaya.length} baris biaya, status ${item.status || "draft"}`);
    dibuat += 1;
    continue;
  }

  const id = idBaru("tr");
  const hasil = db.transaction(() => {
    const kode = kodeBaru();
    const sekarang = Date.now();
    db.prepare(
      `INSERT INTO travel_requests
         (id, code, program, title, location, region, start_date, end_date, purpose,
          created_by, pic_id, vp_project_id, on_behalf, status, version, row_rev,
          submitted_at, stage_entered_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)`
    ).run(
      id,
      kode,
      String(item.program || ""),
      judul,
      String(item.location || ""),
      String(item.region || "Luar Jawa–Bali"),
      mulai,
      item.end_date || null,
      String(item.purpose || ""),
      item.created_by || item.pic_id || aktor.id,
      item.pic_id || aktor.id,
      item.vp_project_id || null,
      item.on_behalf ? 1 : 0,
      item.status || "draft",
      item.status && item.status !== "draft" ? sekarang : null,
      sekarang,
      sekarang,
      sekarang
    );

    // Peserta & biaya ditulis lewat fungsi yang sama dengan form agar aturan
    // alokasi dan validasi tetap konsisten.
    const pesertaLengkap = peserta.map((p) => ({
      member_id: p.member_id,
      departure_date: p.departure_date || mulai,
      return_date: p.return_date || item.end_date || null,
      note: p.note || "",
    }));
    const biayaLengkap = biaya.map((b, i) => ({
      id: null,
      category: String(b.category || "Biaya lainnya"),
      service_date: b.service_date || null,
      description: String(b.description || ""),
      amount_requested: Math.max(0, Math.round(Number(b.amount_requested) || 0)),
      payment_method: b.payment_method === "transfer" ? "transfer" : "office",
      recipient_member_id: b.recipient_member_id || null,
      participant_ids: Array.isArray(b.participant_ids) ? b.participant_ids : [],
      sort_order: i,
    }));

    simpanDraft(
      { id },
      {
        program: String(item.program || ""),
        title: judul,
        project_id: null,
        location: String(item.location || ""),
        region: String(item.region || "Luar Jawa–Bali"),
        start_date: mulai,
        end_date: item.end_date || null,
        purpose: String(item.purpose || ""),
        pic_id: item.pic_id || aktor.id,
        vp_project_id: item.vp_project_id || null,
        participants: pesertaLengkap,
        costs: biayaLengkap,
      },
      aktor
    );

    // Status dikembalikan setelah simpanDraft (yang selalu menulis draf).
    if (item.status && item.status !== "draft") {
      db.prepare("UPDATE travel_requests SET status = ?, stage_entered_at = ? WHERE id = ?").run(
        item.status,
        Date.now(),
        id
      );
    }

    // Nominal verifikasi/realiisasi dari prototipe.
    for (let i = 0; i < biayaLengkap.length; i += 1) {
      const sumber = biaya[i];
      const baris = db
        .prepare("SELECT id FROM travel_cost_items WHERE request_id = ? ORDER BY sort_order LIMIT 1 OFFSET ?")
        .get(id, i);
      if (!baris) continue;
      const verified = sumber.amount_verified === undefined ? null : Math.round(Number(sumber.amount_verified));
      const actual = sumber.amount_actual === undefined ? null : Math.round(Number(sumber.amount_actual));
      if (verified !== null || actual !== null) {
        db.prepare(
          "UPDATE travel_cost_items SET amount_verified = COALESCE(?, amount_verified), amount_actual = COALESCE(?, amount_actual) WHERE id = ?"
        ).run(verified, actual, baris.id);
      }
    }

    hitungStatusKeuangan(id);
    catatEvent({
      requestId: id,
      actor: aktor,
      action: "import",
      after: { judul, status: item.status || "draft", jumlah_peserta: peserta.length },
      reason: "Diimpor dari prototipe UAT v11",
      kode,
    });
    return kode;
  })();

  dibuat += 1;
  console.log(`[impor-perdin] dibuat ${hasil} — ${judul}`);
}

console.log(`[impor-perdin] selesai: ${dibuat} dibuat, ${dilewati} dilewati${kering ? " (dry-run)" : ""}`);
