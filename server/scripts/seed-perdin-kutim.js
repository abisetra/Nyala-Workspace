/**
 * Fixture staging: pengajuan "Puncak Acara Kutai Timur #2" (Lampiran B dokumen
 * IMPLEMENTASI-PERDIN). Dipakai untuk UAT angka: total Rp66.136.100,
 * kantor Rp44.583.600, transfer Rp21.552.500.
 *
 * JANGAN dijalankan di produksi. Skrip menolak bila NODE_ENV=production atau
 * DB_PATH menunjuk ke basis data produksi.
 *
 * Pemakaian:
 *   docker exec nyala-api-local sh -c 'cd /app/server && node scripts/seed-perdin-kutim.js'
 *   tambahkan --izinkan-buat untuk membuat anggota yang belum ada (level Staff,
 *   email @staging.test — sesuaikan level/divisi setelahnya).
 */
import { db } from "../db/connection.js";
import { idBaru, kodeBaru, simpanDraft, catatEvent, hitungStatusKeuangan, hitungTotal, ambilPengajuan } from "../db/perdin.js";

const DB_PATH = process.env.DB_PATH || "(default)";
if (process.env.NODE_ENV === "production") {
  console.error("[seed-kutim] ditolak: NODE_ENV=production");
  process.exit(1);
}
if (/prod|production/i.test(DB_PATH)) {
  console.error(`[seed-kutim] ditolak: DB_PATH menunjuk produksi (${DB_PATH})`);
  process.exit(1);
}

const izinkanBuat = process.argv.includes("--izinkan-buat");

const PESERTA = [
  { nama: "Ririn Setyowati", berangkat: "2026-11-21" },
  { nama: "Imam Subchan", berangkat: "2026-11-23" },
  { nama: "Rendy Langgeng Tri Yusniar", berangkat: "2026-11-21" },
  { nama: "Sugih Dibyo Wicaksono", berangkat: "2026-11-21" },
  { nama: "Yolla Panji Pratama", berangkat: "2026-11-21" },
  { nama: "Khabib Bima Setiyawan", berangkat: "2026-11-23" },
];
const PULANG = "2026-11-26";

const TIKET_PERGI = 2100000;
const TIKET_PULANG = 3583600;
const AKOMODASI_GOLDEN = 494000;
const AKOMODASI_ROYAL = 3000000;
const SEWA_SOLO = 1000000;
const SEWA_KUTIM = 9000000;
const KONSUMSI = {
  "Ririn Setyowati": 1200000,
  "Imam Subchan": 840000,
  "Rendy Langgeng Tri Yusniar": 1200000,
  "Sugih Dibyo Wicaksono": 1200000,
  "Yolla Panji Pratama": 800000,
  "Khabib Bima Setiyawan": 840000,
};
const UANG_SAKU = {
  "Ririn Setyowati": 685000,
  "Imam Subchan": 100000,
  "Rendy Langgeng Tri Yusniar": 585000,
  "Sugih Dibyo Wicaksono": 535000,
  "Yolla Panji Pratama": 335000,
  "Khabib Bima Setiyawan": 232500,
};
const KAS_KECIL = 3000000;

function cariAnggota(nama) {
  return db.prepare("SELECT id, name, level, division_id FROM members WHERE name = ? COLLATE NOCASE").get(nama);
}

function slug(nama) {
  return nama.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
}

function pastikanAnggota() {
  const peta = {};
  const hilang = [];
  for (const p of PESERTA) {
    const m = cariAnggota(p.nama);
    if (m) {
      peta[p.nama] = m;
      continue;
    }
    if (!izinkanBuat) {
      hilang.push(p.nama);
      continue;
    }
    const id = `stg_${slug(p.nama)}`;
    db.prepare(
      `INSERT INTO members (id, name, short, init, color, level, role, email, is_bot, is_admin, is_hr, is_finance, created_at)
       VALUES (?, ?, ?, ?, '#94A3B8', 'Staff', 'staff', ?, 0, 0, 0, 0, ?)`
    ).run(
      id,
      p.nama,
      p.nama.split(" ")[0],
      p.nama.slice(0, 2).toUpperCase(),
      `${slug(p.nama)}@staging.test`,
      Date.now()
    );
    console.warn(`[seed-kutim] anggota staging dibuat: ${p.nama} (${id}) — sesuaikan level & divisi`);
    peta[p.nama] = { id, name: p.nama, level: "Staff", division_id: null };
  }
  if (hilang.length) {
    console.error(`[seed-kutim] anggota tidak ditemukan: ${hilang.join(", ")}`);
    console.error("[seed-kutim] jalankan ulang dengan --izinkan-buat bila ini memang DB staging baru.");
    process.exit(1);
  }
  return peta;
}

function main() {
  const anggota = pastikanAnggota();

  const judul = "Puncak Acara Kutai Timur #2";
  const sudah = db
    .prepare("SELECT id, code FROM travel_requests WHERE title = ? AND start_date = '2026-11-21' AND deleted_at IS NULL")
    .get(judul);
  if (sudah) {
    console.log(`[seed-kutim] fixture sudah ada: ${sudah.code} (${sudah.id})`);
    prosesVerifikasi(sudah.id);
    return lapor(sudah.id);
  }

  const pelaku = db
    .prepare("SELECT id, name, is_hr, is_finance, is_admin, role FROM members WHERE name = 'Ririn Setyowati'")
    .get() || db.prepare("SELECT id, name, is_hr, is_finance, is_admin, role FROM members WHERE is_admin = 1 LIMIT 1").get();

  const vp = db
    .prepare("SELECT id FROM members WHERE role = 'vp' AND is_bot = 0 AND id <> ? LIMIT 1")
    .get(anggota["Ririn Setyowati"].id);

  // --- baris biaya sesuai Lampiran B
  const biaya = [];
  for (const p of PESERTA) {
    biaya.push({
      category: "Tiket pergi",
      service_date: p.berangkat,
      description: "Super Air Jet | SUB–AAP | 08:50–11:30",
      amount_requested: TIKET_PERGI,
      payment_method: "office",
      recipient_member_id: null,
      participant_ids: [anggota[p.nama].id],
    });
  }
  for (const p of PESERTA) {
    biaya.push({
      category: "Tiket pulang",
      service_date: PULANG,
      description: "Batik Air | AAP–SOC | 13:00–18:45",
      amount_requested: TIKET_PULANG,
      payment_method: "office",
      recipient_member_id: null,
      participant_ids: [anggota[p.nama].id],
    });
  }
  for (const nama of ["Ririn Setyowati", "Imam Subchan", "Sugih Dibyo Wicaksono"]) {
    biaya.push({
      category: "Akomodasi",
      service_date: "2026-11-21",
      description: "Golden Season Samarinda | 21–22 Nov",
      amount_requested: AKOMODASI_GOLDEN,
      payment_method: "office",
      recipient_member_id: null,
      participant_ids: [anggota[nama].id],
      hcga_note: "Perlu verifikasi: Imam berangkat 23 Nov.",
    });
  }
  for (const nama of ["Ririn Setyowati", "Imam Subchan", "Sugih Dibyo Wicaksono"]) {
    biaya.push({
      category: "Akomodasi",
      service_date: "2026-11-22",
      description: "Royal Victoria Sangatta Utara | 22–26 Nov",
      amount_requested: AKOMODASI_ROYAL,
      payment_method: "office",
      recipient_member_id: null,
      participant_ids: [anggota[nama].id],
      hcga_note: "Perlu verifikasi: Imam berangkat 23 Nov.",
    });
  }
  biaya.push({
    category: "Transportasi",
    service_date: "2026-11-20",
    description: "Sewa mobil Solo–Surabaya",
    amount_requested: SEWA_SOLO,
    payment_method: "transfer",
    recipient_member_id: anggota["Ririn Setyowati"].id,
    participant_ids: [anggota["Ririn Setyowati"].id],
  });
  biaya.push({
    category: "Transportasi",
    service_date: "2026-11-21",
    description: "Sewa mobil Samarinda–Kutim PP",
    amount_requested: SEWA_KUTIM,
    payment_method: "transfer",
    recipient_member_id: anggota["Ririn Setyowati"].id,
    participant_ids: PESERTA.map((p) => anggota[p.nama].id),
  });
  for (const p of PESERTA) {
    biaya.push({
      category: "Konsumsi",
      service_date: p.berangkat,
      description: "Konsumsi penugasan",
      amount_requested: KONSUMSI[p.nama],
      payment_method: "transfer",
      recipient_member_id: anggota[p.nama].id,
      participant_ids: [anggota[p.nama].id],
    });
  }
  for (const p of PESERTA) {
    biaya.push({
      category: "Uang saku",
      service_date: p.berangkat,
      description: "2 hari, perlu verifikasi HCGA",
      amount_requested: 0, // diisi HCGA
      payment_method: "transfer",
      recipient_member_id: anggota[p.nama].id,
      participant_ids: [anggota[p.nama].id],
    });
  }
  biaya.push({
    category: "Biaya lainnya",
    service_date: "2026-11-21",
    description: "Kas kecil karyawan",
    amount_requested: KAS_KECIL,
    payment_method: "transfer",
    recipient_member_id: anggota["Ririn Setyowati"].id,
    participant_ids: [anggota["Ririn Setyowati"].id],
  });
  biaya.push({
    category: "Biaya lainnya",
    service_date: null,
    description: "Oleh-oleh dinas dan mitra",
    amount_requested: 0,
    payment_method: "office",
    recipient_member_id: null,
    participant_ids: [],
  });

  const id = idBaru("tr");
  db.transaction(() => {
    const kode = kodeBaru();
    const sekarang = Date.now();
    db.prepare(
      `INSERT INTO travel_requests
         (id, code, program, title, location, region, start_date, end_date, purpose,
          created_by, pic_id, vp_project_id, on_behalf, status, version, row_rev,
          submitted_at, stage_entered_at, created_at, updated_at)
       VALUES (?, ?, 'FL Kutai Timur', ?, 'Kutai Timur', 'Luar Jawa–Bali', '2026-11-21', ?,
               'Puncak Acara Kutai Timur #2', ?, ?, ?, 0, 'hcga_review', 1, 1, ?, ?, ?, ?)`
    ).run(
      id,
      kode,
      judul,
      PULANG,
      pelaku.id,
      anggota["Ririn Setyowati"].id,
      vp?.id || null,
      sekarang,
      sekarang,
      sekarang,
      sekarang
    );

    simpanDraft(
      { id },
      {
        program: "FL Kutai Timur",
        title: judul,
        project_id: null,
        location: "Kutai Timur",
        region: "Luar Jawa–Bali",
        start_date: "2026-11-21",
        end_date: PULANG,
        purpose: "Puncak Acara Kutai Timur #2",
        pic_id: anggota["Ririn Setyowati"].id,
        vp_project_id: vp?.id || null,
        participants: PESERTA.map((p) => ({
          member_id: anggota[p.nama].id,
          departure_date: p.berangkat,
          return_date: PULANG,
          note: "",
        })),
        costs: biaya.map((b, i) => ({ ...b, sort_order: i })),
      },
      pelaku
    );

    db.prepare("UPDATE travel_requests SET status = 'hcga_review', stage_entered_at = ? WHERE id = ?").run(
      sekarang,
      id
    );
    catatEvent({
      requestId: id,
      actor: pelaku,
      action: "import",
      reason: "Fixture staging Kutai Timur (Lampiran B)",
      kode,
    });
  })();

  prosesVerifikasi(id);
  return lapor(id);
}

/** HCGA mengisi nominal verifikasi: semua sesuai pengajuan, uang saku per orang. */
function prosesVerifikasi(id) {
  const lengkap = ambilPengajuan(id);
  if (!lengkap) return;

  const update = db.prepare(
    "UPDATE travel_cost_items SET amount_verified = ?, correction_reason = ?, hcga_note = ?, updated_at = ? WHERE id = ?"
  );
  db.transaction(() => {
    for (const b of lengkap.biaya) {
      if (b.amount_verified !== null) continue;
      if (b.category === "Uang saku") {
        const nama = lengkap.peserta.find((p) => p.member_id === b.recipient_member_id)?.name;
        const nominal = UANG_SAKU[nama] ?? 0;
        update.run(nominal, "Dihitung HCGA", b.hcga_note || "", Date.now(), b.id);
      } else {
        update.run(b.amount_requested, "", b.hcga_note || "", Date.now(), b.id);
      }
    }
    hitungStatusKeuangan(id);
  })();
}

function lapor(id) {
  const lengkap = ambilPengajuan(id);
  const total = hitungTotal(lengkap.biaya);
  const kantor = total.kantor;
  const transfer = total.transfer;
  const jumlah = total.terverifikasi;

  console.log(`[seed-kutim] ${lengkap.pengajuan.code} — ${lengkap.pengajuan.title}`);
  console.log(`  peserta: ${lengkap.peserta.length} · baris biaya: ${lengkap.biaya.length}`);
  console.log(`  diajukan: Rp${total.diajukan.toLocaleString("id-ID")}`);
  console.log(`  terverifikasi: Rp${jumlah.toLocaleString("id-ID")}`);
  console.log(`  kantor: Rp${kantor.toLocaleString("id-ID")}`);
  console.log(`  transfer: Rp${transfer.toLocaleString("id-ID")}`);

  const harap = { total: 66136100, kantor: 44583600, transfer: 21552500 };
  const beda = [];
  if (jumlah !== harap.total) beda.push(`total ${jumlah} ≠ ${harap.total}`);
  if (kantor !== harap.kantor) beda.push(`kantor ${kantor} ≠ ${harap.kantor}`);
  if (transfer !== harap.transfer) beda.push(`transfer ${transfer} ≠ ${harap.transfer}`);

  if (beda.length) {
    console.error("[seed-kutim] ANGKA TIDAK SESUAI LAMPIRAN B: " + beda.join("; "));
    process.exitCode = 1;
    return;
  }
  console.log("[seed-kutim] angka sesuai Lampiran B (AC-04) ✓");
}

main();
