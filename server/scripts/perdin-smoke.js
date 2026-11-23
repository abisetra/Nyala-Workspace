/**
 * Smoke test modul Perjalanan Dinas (Fase 1).
 * Jalankan di dalam container:  docker exec nyala-api-local sh -c 'cd /app/server && node scripts/perdin-smoke.js'
 */
import { db } from "../db/connection.js";
import { createSession } from "../db/sessions.js";

const BASE = process.env.SMOKE_BASE || "http://localhost:5170";

let lulus = 0;
let gagal = 0;

function cek(nama, kondisi, info = "") {
  if (kondisi) {
    lulus += 1;
    console.log(`  ✓ ${nama}`);
  } else {
    gagal += 1;
    console.log(`  ✗ ${nama}${info ? ` — ${info}` : ""}`);
  }
}

async function panggil(method, path, sesi, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      ...(sesi ? { Cookie: `nyalaos_session=${sesi}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

const sid = (id) => createSession(id);

async function main() {
  console.log("[perdin-smoke] mulai");

  const cfgLama = db.prepare("SELECT value FROM system_config WHERE category='perdin' AND key='final_approver_ids'").get()?.value;
  db.prepare("UPDATE system_config SET value = ? WHERE category='perdin' AND key='final_approver_ids'").run(
    JSON.stringify(["u17"])
  );

  const PIC = sid("u1");
  const PEMBUAT = sid("u9");
  const HCGA = sid("u25");
  const VP = sid("u26");
  const DIRUT = sid("u17");
  const PESERTA = sid("u2");
  const OUTSIDER = sid("u3");
  const ADMIN = sid("helpdesk_acc");
  const FINANCE = sid("u12");

  const financeLama = db.prepare("SELECT is_finance FROM members WHERE id='u12'").get()?.is_finance;
  db.prepare("UPDATE members SET is_finance = 1 WHERE id='u12'").run();

  try {
    // --- buat draf on-behalf oleh manager untuk PIC lain
    const buat = await panggil("POST", "/api/perdin", PEMBUAT, {
      title: "Uji Modul Perdin",
      program: "Uji Otomatis",
      location: "Samarinda",
      region: "Luar Jawa–Bali",
      start_date: "2026-12-01",
      end_date: "2026-12-03",
      purpose: "Uji alur approval",
      pic_id: "u1",
      vp_project_id: "u26",
      participants: [
        { member_id: "u1", departure_date: "2026-12-01", return_date: "2026-12-03" },
        { member_id: "u2", departure_date: "2026-12-01", return_date: "2026-12-03" },
      ],
      costs: [
        {
          category: "Tiket pergi",
          service_date: "2026-12-01",
          description: "Uji tiket",
          amount_requested: 1500000,
          payment_method: "office",
          participant_ids: ["u1", "u2"],
        },
        {
          category: "Transportasi",
          service_date: "2026-12-01",
          description: "Uji mobil",
          amount_requested: 900000,
          payment_method: "transfer",
          recipient_member_id: "u1",
          participant_ids: ["u1", "u2"],
        },
        {
          category: "Uang saku",
          description: "Dihitung HCGA",
          amount_requested: 0,
          payment_method: "transfer",
          recipient_member_id: "u1",
          participant_ids: ["u1", "u2"],
        },
      ],
    });
    cek("manager membuat draf on-behalf", buat.status === 201, JSON.stringify(buat.data));
    const id = buat.data?.id;
    cek("created_by ≠ pic_id", buat.data?.created_by === "u9" && buat.data?.pic_id === "u1");
    cek("on_behalf = 1", Number(buat.data?.on_behalf) === 1);

    // --- akses
    cek("tanpa sesi GET list → 401", (await panggil("GET", "/api/perdin", null)).status === 401);
    cek("staf tanpa relasi GET detail → 404", (await panggil("GET", `/api/perdin/${id}`, OUTSIDER)).status === 404);

    // --- validasi submit memakai draf kosong terpisah
    const drafKosong = await panggil("POST", "/api/perdin", PEMBUAT, {
      title: "Draf Kosong Uji",
      pic_id: "u1",
      start_date: "2026-12-01",
      end_date: "2026-12-02",
      participants: [],
      costs: [],
    });
    cek("draf tanpa peserta & biaya bisa disimpan", drafKosong.status === 201, JSON.stringify(drafKosong.data));
    const kosong = await panggil("POST", `/api/perdin/${drafKosong.data?.id}/submit`, PIC, {});
    cek("submit tanpa peserta/biaya ditolak 422", kosong.status === 422, JSON.stringify(kosong.data));
    cek(
      "pesan validasi menyebut peserta & biaya",
      Array.isArray(kosong.data?.errors) &&
        kosong.data.errors.some((e) => /peserta/i.test(e)) &&
        kosong.data.errors.some((e) => /biaya/i.test(e)),
      JSON.stringify(kosong.data?.errors)
    );
    await panggil("DELETE", `/api/perdin/${drafKosong.data?.id}`, PEMBUAT);


    // --- PIC submit → pic_confirm
    const submit = await panggil("POST", `/api/perdin/${id}/submit`, PIC, {});
    cek("PIC submit → pic_confirm", submit.status === 200 && submit.data?.status === "pic_confirm", JSON.stringify(submit.data));

    // --- impersonasi dilarang
    const sesiImpersonasi = createSession("u17", "helpdesk_acc");
    const impersonasi = await panggil("POST", `/api/perdin/${id}/decision`, sesiImpersonasi, {
      stage: "pic_confirm",
      decision: "confirm",
    });
    cek("keputusan saat impersonasi → 403", impersonasi.status === 403, JSON.stringify(impersonasi.data));

    // --- PIC yang bukan approver tahap ini
    const salahTahap = await panggil("POST", `/api/perdin/${id}/decision`, PEMBUAT, {
      stage: "pic_confirm",
      decision: "confirm",
    });
    cek("bukan PIC mencoba confirm → 403", salahTahap.status === 403);

    // --- PIC confirm
    const konfirmasi = await panggil("POST", `/api/perdin/${id}/decision`, PIC, {
      stage: "pic_confirm",
      decision: "confirm",
    });
    cek("PIC confirm → hcga_review", konfirmasi.status === 200 && konfirmasi.data?.status === "hcga_review");

    // --- HCGA forward sebelum verifikasi
    const dini = await panggil("POST", `/api/perdin/${id}/decision`, HCGA, {
      stage: "hcga_review",
      decision: "forward",
    });
    cek("forward sebelum verifikasi → 422", dini.status === 422, JSON.stringify(dini.data));

    // --- HCGA verifikasi
    const detail = (await panggil("GET", `/api/perdin/${id}`, HCGA)).data;
    for (const b of detail.biaya) {
      const nominal = b.category === "Uang saku" ? 250000 : b.amount_requested;
      const verif = await panggil("PUT", `/api/perdin/${id}/costs/${b.id}/verify`, HCGA, {
        amount_verified: nominal,
        correction_reason: b.category === "Uang saku" ? "" : b.amount_requested === nominal ? "" : "Koreksi uji",
      });
      cek(`verifikasi ${b.category}`, verif.status === 200, JSON.stringify(verif.data));
    }
    const koreksiTanpaAlasan = await panggil(
      "PUT",
      `/api/perdin/${id}/costs/${detail.biaya[0].id}/verify`,
      HCGA,
      { amount_verified: 1000 }
    );
    cek("koreksi tanpa alasan → 422", koreksiTanpaAlasan.status === 422);
    // kembalikan ke nominal semula
    await panggil("PUT", `/api/perdin/${id}/costs/${detail.biaya[0].id}/verify`, HCGA, {
      amount_verified: detail.biaya[0].amount_requested,
    });

    // --- forward → vp_review
    const maju = await panggil("POST", `/api/perdin/${id}/decision`, HCGA, {
      stage: "hcga_review",
      decision: "forward",
    });
    cek("HCGA forward → vp_review", maju.status === 200 && maju.data?.status === "vp_review", JSON.stringify(maju.data));

    // --- return wajib komentar
    const kembaliTanpa = await panggil("POST", `/api/perdin/${id}/decision`, VP, {
      stage: "vp_review",
      decision: "return",
      comment: "",
    });
    cek("return tanpa komentar → 422", kembaliTanpa.status === 422);

    const kembali = await panggil("POST", `/api/perdin/${id}/decision`, VP, {
      stage: "vp_review",
      decision: "return",
      comment: "Mohon lengkapi rincian transportasi",
    });
    cek("return → draft & versi naik", kembali.status === 200 && kembali.data?.status === "draft" && kembali.data?.version === 2);

    // --- alur ulang sampai approved
    await panggil("POST", `/api/perdin/${id}/submit`, PIC, {});
    await panggil("POST", `/api/perdin/${id}/decision`, PIC, { stage: "pic_confirm", decision: "confirm" });
    await panggil("POST", `/api/perdin/${id}/decision`, HCGA, { stage: "hcga_review", decision: "forward" });
    const vpOke = await panggil("POST", `/api/perdin/${id}/decision`, VP, { stage: "vp_review", decision: "approve" });
    cek("VP approve → director_review", vpOke.status === 200 && vpOke.data?.status === "director_review");
    const dirutOke = await panggil("POST", `/api/perdin/${id}/decision`, DIRUT, {
      stage: "director_review",
      decision: "approve",
    });
    cek("Dirut approve → approved", dirutOke.status === 200 && dirutOke.data?.status === "approved");
    cek("approved_total terisi", Number(dirutOke.data?.approved_total) > 0);

    // --- anti-self-approval
    const picSendiri = await panggil("POST", `/api/perdin/${id}/revise`, PIC, { reason: "Uji revisi alasan" });
    cek("PIC revisi pengajuan disetujui → draft v3", picSendiri.status === 200 && picSendiri.data?.status === "draft" && picSendiri.data?.version === 3);

    // --- privasi nominal
    const sebagaiPeserta = (await panggil("GET", `/api/perdin/${id}`, PESERTA)).data;
    const adaNominal = JSON.stringify(sebagaiPeserta.biaya).match(/amount_(requested|verified|actual)":[0-9]/);
    cek("peserta tidak menerima nominal", !adaNominal, JSON.stringify(sebagaiPeserta.biaya));
    cek(
      "peserta tidak menerima baris uang saku",
      !sebagaiPeserta.biaya.some((b) => b.category === "Uang saku")
    );
    cek("peserta tidak menerima timeline", (sebagaiPeserta.approvals || []).length === 0);

    const sebagaiAdmin = (await panggil("GET", `/api/perdin/${id}`, ADMIN)).data;
    const uangSakuAdmin = sebagaiAdmin.biaya.find((b) => b.category === "Uang saku");
    cek("admin melihat baris uang saku tersensor", uangSakuAdmin && uangSakuAdmin.masked && uangSakuAdmin.amount_verified === null);
    cek(
      "agregat uang saku admin tersensor",
      sebagaiAdmin.totals.perKategori["Uang saku"].masked === true
    );

    const sebagaiHcga = (await panggil("GET", `/api/perdin/${id}`, HCGA)).data;
    const uangSakuHcga = sebagaiHcga.biaya.find((b) => b.category === "Uang saku");
    cek("HCGA melihat nominal uang saku", uangSakuHcga && uangSakuHcga.amount_verified === 250000);

    // --- optimistic lock
    const rev = (await panggil("GET", `/api/perdin/${id}`, PEMBUAT)).data.row_rev;
    const ubah1 = await panggil("PUT", `/api/perdin/${id}`, PEMBUAT, {
      ...payloadUbah(rev),
    });
    const ubah2 = await panggil("PUT", `/api/perdin/${id}`, PEMBUAT, {
      ...payloadUbah(rev),
    });
    cek("PUT pertama dengan row_rev lama → 200", ubah1.status === 200, JSON.stringify(ubah1.data));
    cek("PUT kedua dengan row_rev sama → 409", ubah2.status === 409, JSON.stringify(ubah2.data));

    // ================= Fase 2: verifikasi & pembayaran =================
    // Setelah revisi + uji optimistic lock di atas, status kembali draf:
    // jalankan lagi alur approval sampai approved sebelum memproses.
    await panggil("POST", `/api/perdin/${id}/submit`, PIC, {});
    await panggil("POST", `/api/perdin/${id}/decision`, PIC, { stage: "pic_confirm", decision: "confirm" });
    // Baris biaya diganti saat uji optimistic lock -> verifikasi ulang.
    await panggil("POST", `/api/perdin/${id}/costs/verify-all`, HCGA, {});
    // Uang saku tidak diajukan PIC (amount_requested 0), jadi HCGA yang mengisi.
    const biayaSegar = (await panggil("GET", `/api/perdin/${id}`, HCGA)).data.biaya;
    const barisUangSaku = biayaSegar.find((b) => b.category === "Uang saku");
    if (barisUangSaku) {
      const vUangSaku = await panggil("PUT", `/api/perdin/${id}/costs/${barisUangSaku.id}/verify`, HCGA, {
        amount_verified: 250000,
        correction_reason: "Dihitung HCGA",
      });
      cek("HCGA mengisi nominal uang saku", vUangSaku.status === 200, JSON.stringify(vUangSaku.data?.error));
    }
    const majuUlang = await panggil("POST", `/api/perdin/${id}/decision`, HCGA, { stage: "hcga_review", decision: "forward" });
    cek("HCGA forward setelah verifikasi ulang", majuUlang.data?.status === "vp_review", JSON.stringify(majuUlang.data?.error));
    await panggil("POST", `/api/perdin/${id}/decision`, VP, { stage: "vp_review", decision: "approve" });
    const setujuUlang = await panggil("POST", `/api/perdin/${id}/decision`, DIRUT, {
      stage: "director_review",
      decision: "approve",
    });
    cek("pengajuan disetujui ulang sebelum diproses", setujuUlang.data?.status === "approved", JSON.stringify(setujuUlang.data?.error));
    const mulai = await panggil("POST", `/api/perdin/${id}/start`, HCGA);
    cek("HCGA mulai proses → processing", mulai.status === 200 && mulai.data?.status === "processing", JSON.stringify(mulai.data?.error));

    // realisasi semua baris
    const detailProses = (await panggil("GET", `/api/perdin/${id}`, HCGA)).data;
    for (const b of detailProses.biaya) {
      const real = await panggil("PUT", `/api/perdin/${id}/costs/${b.id}/actual`, HCGA, {
        amount_actual: (b.amount_verified ?? 0) - 25000 >= 0 ? (b.amount_verified ?? 0) - 25000 : 0,
      });
      cek(`realisasi ${b.category}`, real.status === 200, JSON.stringify(real.data?.error));
    }

    // kelayakan uang saku
    const pesertaHcga = (await panggil("GET", `/api/perdin/${id}`, HCGA)).data.peserta[0];
    const allow = await panggil("PUT", `/api/perdin/${id}/participants/${pesertaHcga.id}/allowance`, HCGA, {
      allowance_status: "eligible",
    });
    cek("HCGA ubah kelayakan uang saku", allow.status === 200);

    // Finance: bayar baris kantor harus ditolak
    const semuaBiaya = (await panggil("GET", `/api/perdin/${id}`, FINANCE)).data.biaya;
    const barisKantor = semuaBiaya.find((b) => b.payment_method === "office");
    const bayarKantor = await panggil("POST", `/api/perdin/${id}/payments`, FINANCE, {
      cost_id: barisKantor.id,
      amount: barisKantor.amount_verified,
      paid_at: "2026-12-10",
      reference: "UJI-KANTOR",
    });
    cek("bayar baris kantor → 422", bayarKantor.status === 422, JSON.stringify(bayarKantor.data));

    // HCGA tidak boleh membayar
    const hcgaBayar = await panggil("POST", `/api/perdin/${id}/payments`, HCGA, {
      cost_id: barisKantor.id,
      amount: 1,
      paid_at: "2026-12-10",
      reference: "x",
    });
    cek("HCGA catat pembayaran → 403", hcgaBayar.status === 403);

    // bayar semua baris transfer
    const barisTransfer = semuaBiaya.filter((b) => b.payment_method === "transfer");
    const idBayar = [];
    for (const b of barisTransfer) {
      const bayar = await panggil("POST", `/api/perdin/${id}/payments`, FINANCE, {
        cost_id: b.id,
        amount: b.amount_verified,
        paid_at: "2026-12-10",
        reference: `TRF-${b.id.slice(-4)}`,
      });
      cek(`Finance bayar ${b.category}`, bayar.status === 200, JSON.stringify(bayar.data?.error));
      const pembayaran = (bayar.data?.pembayaran || []).find((x) => x.cost_id === b.id && x.status === "paid");
      if (pembayaran) idBayar.push(pembayaran.id);
    }

    // bayar ganda
    const bayarGanda = await panggil("POST", `/api/perdin/${id}/payments`, FINANCE, {
      cost_id: barisTransfer[0].id,
      amount: barisTransfer[0].amount_verified,
      paid_at: "2026-12-11",
      reference: "DOBEL",
    });
    cek("bayar baris yang sama dua kali → 409", bayarGanda.status === 409, JSON.stringify(bayarGanda.data));

    // status keuangan
    const setelahBayar = (await panggil("GET", `/api/perdin/${id}`, FINANCE)).data;
    cek("finance_status = paid", setelahBayar.finance_status === "paid", setelahBayar.finance_status);

    // void lalu bayar ulang
    const void1 = await panggil("POST", `/api/perdin/${id}/payments/${idBayar[0]}/void`, FINANCE, { reason: "Salah transfer uji" });
    cek("void pembayaran", void1.status === 200 && void1.data?.finance_status !== "paid");
    const bayarUlang = await panggil("POST", `/api/perdin/${id}/payments`, FINANCE, {
      cost_id: barisTransfer[0].id,
      amount: barisTransfer[0].amount_verified,
      paid_at: "2026-12-12",
      reference: "TRF-ULANG",
    });
    cek("bayar ulang setelah void", bayarUlang.status === 200);

    // selesai
    const selesai = await panggil("POST", `/api/perdin/${id}/complete`, HCGA);
    cek("HCGA selesaikan → completed", selesai.status === 200 && selesai.data?.status === "completed", JSON.stringify(selesai.data?.error));

    // CSV
    const csv = await fetch(`${BASE}/api/perdin/${id}/export.csv`, {
      headers: { Cookie: `nyalaos_session=${FINANCE}` },
    });
    const isiCsv = await csv.text();
    cek("CSV pengajuan bisa diunduh", csv.status === 200 && isiCsv.includes("Kode"));
    cek("CSV memuat NIK penerima (Finance)", /NIK Penerima/.test(isiCsv));
    const csvAdmin = await fetch(`${BASE}/api/perdin/${id}/export.csv`, {
      headers: { Cookie: `nyalaos_session=${ADMIN}` },
    });
    const teksAdmin = await csvAdmin.text();
    cek(
      "CSV admin: nominal uang saku disensor",
      csvAdmin.status === 200 && /"Uang saku"[^\r\n]*"••"/.test(teksAdmin),
      teksAdmin.split("\r\n").find((b) => b.includes("Uang saku")) || "baris uang saku tidak ada"
    );
    const rekap = await fetch(`${BASE}/api/perdin/export.csv`, {
      headers: { Cookie: `nyalaos_session=${FINANCE}` },
    });
    const teksRekap = await rekap.text();
    cek(
      "rekap CSV lintas pengajuan",
      rekap.status === 200 && teksRekap.includes("Kode"),
      `status=${rekap.status} isi=${teksRekap.slice(0, 120)}`
    );

    // PDF
    const pdf = await fetch(`${BASE}/api/perdin/${id}/print`, {
      headers: { Cookie: `nyalaos_session=${PIC}` },
    });
    const buf = Buffer.from(await pdf.arrayBuffer());
    cek("PDF pengajuan terbit", pdf.status === 200 && buf.subarray(0, 4).toString() === "%PDF", `status=${pdf.status}`);

    // lampiran
    const fd = new FormData();
    fd.append("kind", "receipt");
    fd.append("file", new Blob([Buffer.from("bukti uji")], { type: "text/plain" }), "bukti.txt");
    const unggahTxt = await fetch(`${BASE}/api/perdin/${id}/attachments`, {
      method: "POST",
      headers: { Cookie: `nyalaos_session=${PIC}` },
      body: fd,
    });
    cek("lampiran .txt ditolak", unggahTxt.status >= 400, `status=${unggahTxt.status}`);

    const fd2 = new FormData();
    fd2.append("kind", "receipt");
    fd2.append("file", new Blob([Buffer.from("%PDF-1.4 uji")], { type: "application/pdf" }), "bukti.pdf");
    const unggahPdf = await fetch(`${BASE}/api/perdin/${id}/attachments`, {
      method: "POST",
      headers: { Cookie: `nyalaos_session=${PIC}` },
      body: fd2,
    });
    cek("lampiran PDF diterima", unggahPdf.status === 201, `status=${unggahPdf.status}`);

    // notifikasi
    const jumlahNotif = db
      .prepare("SELECT COUNT(*) n FROM notifications WHERE type LIKE 'perdin_%'")
      .get().n;
    cek("notifikasi perdin terkirim", jumlahNotif > 0, `n=${jumlahNotif}`);

    // ================= Fase 3: SLA =================
    const { checkPerdinSla } = await import("../jobs/perdin-sla.js");
    const sla = checkPerdinSla({ dry: true });
    cek("job SLA berjalan tanpa error", typeof sla.terlapor === "number");

    // --- tabel audit append-only
    let triggerJalan = false;
    try {
      db.prepare("UPDATE travel_events SET action = 'diubah' WHERE request_id = ?").run(id);
    } catch (err) {
      triggerJalan = /append-only/.test(err.message);
    }
    cek("travel_events menolak UPDATE (trigger)", triggerJalan);

    // --- activity log global mencatat perdin
    const log = db.prepare("SELECT COUNT(*) n FROM activity_log WHERE entity_type = 'perdin'").get().n;
    cek("activity_log mencatat entity perdin", log > 0, `n=${log}`);
  } finally {
    // bersihkan + kembalikan konfigurasi. Tabel audit append-only tidak boleh
    // dihapus, jadi pengajuan uji hanya di-soft-delete.
    const uji = db.prepare("SELECT id FROM travel_requests WHERE title LIKE 'Uji Modul Perdin%'").all();
    for (const r of uji) {
      // Baris yang sudah punya pembayaran tidak boleh dihapus (FK + trigger),
      // jadi pembersihan dibuat best-effort dan pengajuan di-soft-delete.
      for (const sql of [
        "DELETE FROM travel_cost_participants WHERE cost_id IN (SELECT id FROM travel_cost_items WHERE request_id = ?)",
        "DELETE FROM travel_cost_items WHERE request_id = ?",
        "DELETE FROM travel_participants WHERE request_id = ?",
        "DELETE FROM travel_attachments WHERE request_id = ?",
      ]) {
        try {
          db.prepare(sql).run(r.id);
        } catch {
          /* biarkan baris tersisa */
        }
      }
      db.prepare("UPDATE travel_requests SET deleted_at = ? WHERE id = ?").run(Date.now(), r.id);
    }
    if (cfgLama !== undefined) {
      db.prepare("UPDATE system_config SET value = ? WHERE category='perdin' AND key='final_approver_ids'").run(cfgLama);
    }
    if (financeLama !== undefined) {
      db.prepare("UPDATE members SET is_finance = ? WHERE id='u12'").run(financeLama);
    }
  }

  console.log(`[perdin-smoke] selesai: ${lulus} lulus, ${gagal} gagal`);
  if (gagal > 0) process.exitCode = 1;
}

function payloadUbah(row_rev) {
  return {
    row_rev,
    title: "Uji Modul Perdin",
    program: "Uji Otomatis",
    location: "Samarinda",
    region: "Luar Jawa–Bali",
    start_date: "2026-12-01",
    end_date: "2026-12-03",
    purpose: "Uji alur approval",
    pic_id: "u1",
    vp_project_id: "u26",
    participants: [
      { member_id: "u1", departure_date: "2026-12-01", return_date: "2026-12-03" },
      { member_id: "u2", departure_date: "2026-12-01", return_date: "2026-12-03" },
    ],
    costs: [
      {
        category: "Tiket pergi",
        service_date: "2026-12-01",
        description: "Uji tiket",
        amount_requested: 1500000,
        payment_method: "office",
        participant_ids: ["u1", "u2"],
      },
      {
        category: "Transportasi",
        service_date: "2026-12-01",
        description: "Uji mobil",
        amount_requested: 900000,
        payment_method: "transfer",
        recipient_member_id: "u1",
        participant_ids: ["u1", "u2"],
      },
      {
        category: "Uang saku",
        description: "Dihitung HCGA",
        amount_requested: 0,
        payment_method: "transfer",
        recipient_member_id: "u1",
        participant_ids: ["u1", "u2"],
      },
    ],
  };
}

main().catch((err) => {
  console.error("[perdin-smoke] error:", err);
  process.exitCode = 1;
});
