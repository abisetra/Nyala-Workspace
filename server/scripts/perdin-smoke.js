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
      db.prepare(
        "DELETE FROM travel_cost_participants WHERE cost_id IN (SELECT id FROM travel_cost_items WHERE request_id = ?)"
      ).run(r.id);
      db.prepare("DELETE FROM travel_cost_items WHERE request_id = ?").run(r.id);
      db.prepare("DELETE FROM travel_participants WHERE request_id = ?").run(r.id);
      db.prepare("UPDATE travel_requests SET deleted_at = ? WHERE id = ?").run(Date.now(), r.id);
    }
    if (cfgLama !== undefined) {
      db.prepare("UPDATE system_config SET value = ? WHERE category='perdin' AND key='final_approver_ids'").run(cfgLama);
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
