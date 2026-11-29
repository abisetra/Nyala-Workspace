import crypto from "node:crypto";
import { db } from "./connection.js";
import { recordLog } from "./activity.js";

/**
 * Akses data modul Perjalanan Dinas.
 * Semua fungsi sinkron (better-sqlite3); penulisan lintas tabel dibungkus
 * db.transaction() oleh pemanggilnya.
 */

/** ID transaksi: jangan pakai uid() 7 karakter — terlalu mudah bentrok. */
export function idBaru(prefix) {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
}

/** Kode berurutan per tahun (PD-2026-0001). Dipanggil di dalam transaksi. */
export function kodeBaru(tahun = new Date().getFullYear()) {
  const last = db
    .prepare("SELECT code FROM travel_requests WHERE code LIKE ? ORDER BY code DESC LIMIT 1")
    .get(`PD-${tahun}-%`);
  const urut = last ? Number(String(last.code).split("-").pop()) + 1 : 1;
  return `PD-${tahun}-${String(urut).padStart(4, "0")}`;
}

/** Pengajuan lengkap (header, peserta, biaya + alokasi, approval, pembayaran). */
export function ambilPengajuan(id) {
  const pengajuan = db.prepare("SELECT * FROM travel_requests WHERE id = ? AND deleted_at IS NULL").get(id);
  if (!pengajuan) return null;

  const peserta = db
    .prepare(
      `SELECT p.*, m.name, m.short, m.init, m.level, m.division_id, m.employee_id, m.is_bot,
              d.name AS division_name, d.vp_member_id AS division_vp_id
         FROM travel_participants p
         LEFT JOIN members m ON m.id = p.member_id
         LEFT JOIN divisions d ON d.id = m.division_id
        WHERE p.request_id = ?
        ORDER BY m.name`
    )
    .all(id);

  const biaya = db
    .prepare("SELECT * FROM travel_cost_items WHERE request_id = ? ORDER BY sort_order, created_at")
    .all(id);

  const alokasi = db
    .prepare(
      `SELECT cp.cost_id, cp.member_id
         FROM travel_cost_participants cp
         JOIN travel_cost_items ci ON ci.id = cp.cost_id
        WHERE ci.request_id = ?`
    )
    .all(id);

  const petaAlokasi = new Map();
  for (const a of alokasi) {
    if (!petaAlokasi.has(a.cost_id)) petaAlokasi.set(a.cost_id, []);
    petaAlokasi.get(a.cost_id).push(a.member_id);
  }
  for (const b of biaya) b.participant_ids = petaAlokasi.get(b.id) || [];

  const approvals = db
    .prepare("SELECT * FROM travel_approvals WHERE request_id = ? ORDER BY decided_at")
    .all(id);

  const pembayaran = db
    .prepare("SELECT * FROM travel_payments WHERE request_id = ? ORDER BY recorded_at")
    .all(id);

  const lampiran = db
    .prepare("SELECT * FROM travel_attachments WHERE request_id = ? ORDER BY created_at")
    .all(id);

  return { pengajuan, peserta, biaya, approvals, pembayaran, lampiran };
}

/** Daftar pengajuan sesuai filter + hak lihat pemanggil. */
export function daftarPengajuan(filter, user, cfg) {
  const syarat = ["r.deleted_at IS NULL"];
  const nilai = [];

  if (!filter.semua) {
    // Pengguna tanpa peran luas hanya melihat pengajuan yang terkait dirinya.
    syarat.push(`(
      r.created_by = ? OR r.pic_id = ? OR r.vp_project_id = ?
      OR EXISTS (SELECT 1 FROM travel_participants tp WHERE tp.request_id = r.id AND tp.member_id = ?)
      OR EXISTS (
        SELECT 1 FROM travel_participants tp2
          JOIN members m2 ON m2.id = tp2.member_id
          JOIN divisions d2 ON d2.id = m2.division_id
         WHERE tp2.request_id = r.id AND d2.vp_member_id = ?
      )
    )`);
    nilai.push(user.id, user.id, user.id, user.id, user.id);
  }

  if (filter.status) {
    syarat.push("r.status = ?");
    nilai.push(filter.status);
  }
  if (filter.finance_status) {
    syarat.push("r.finance_status = ?");
    nilai.push(filter.finance_status);
  }
  if (filter.pic) {
    syarat.push("r.pic_id = ?");
    nilai.push(filter.pic);
  }
  if (filter.project) {
    syarat.push("r.project_id = ?");
    nilai.push(filter.project);
  }
  if (filter.member) {
    syarat.push("EXISTS (SELECT 1 FROM travel_participants tp3 WHERE tp3.request_id = r.id AND tp3.member_id = ?)");
    nilai.push(filter.member);
  }
  if (filter.division) {
    syarat.push(
      `EXISTS (SELECT 1 FROM travel_participants tp4 JOIN members m4 ON m4.id = tp4.member_id
               WHERE tp4.request_id = r.id AND m4.division_id = ?)`
    );
    nilai.push(filter.division);
  }
  if (filter.from) {
    syarat.push("(r.end_date IS NULL OR r.end_date >= ?)");
    nilai.push(filter.from);
  }
  if (filter.to) {
    syarat.push("(r.start_date IS NULL OR r.start_date <= ?)");
    nilai.push(filter.to);
  }
  if (filter.q) {
    syarat.push(
      `(r.code LIKE ? OR r.title LIKE ? OR r.program LIKE ? OR r.location LIKE ?
        OR EXISTS (SELECT 1 FROM members mp WHERE mp.id = r.pic_id AND mp.name LIKE ?)
        OR EXISTS (SELECT 1 FROM travel_participants tp5 JOIN members m5 ON m5.id = tp5.member_id
                   WHERE tp5.request_id = r.id AND m5.name LIKE ?))`
    );
    const q = `%${filter.q}%`;
    nilai.push(q, q, q, q, q, q);
  }
  // Kondisi baku "benar-benar siap / menunggu transfer Finance":
  // sudah Disetujui/Diproses, punya komponen transfer terverifikasi > 0 yang belum dibayar.
  const syaratMenungguTransfer = `(
    r.status IN ('approved', 'processing')
    AND r.finance_status IN ('unpaid', 'partial')
    AND EXISTS (
      SELECT 1 FROM travel_cost_items ci
       WHERE ci.request_id = r.id
         AND ci.payment_method = 'transfer'
         AND COALESCE(ci.amount_verified, 0) > 0
         AND NOT EXISTS (
           SELECT 1 FROM travel_payments tp
            WHERE tp.cost_id = ci.id AND tp.status = 'paid'
         )
    )
  )`;

  if (filter.awaiting_transfer) {
    syarat.push(syaratMenungguTransfer);
  }
  if (filter.inbox) {
    // Kotak masuk: pengajuan yang menunggu tindakan pemanggil.
    const tahap = [];
    tahap.push("(r.status = 'pic_confirm' AND r.pic_id = ?)");
    nilai.push(user.id);
    if (user.is_hr) tahap.push("(r.status IN ('hcga_review','approved','processing'))");
    if (user.is_finance) tahap.push(syaratMenungguTransfer);
    if (user.id) {
      tahap.push("(r.status = 'vp_review' AND r.vp_project_id = ?)");
      nilai.push(user.id);
    }
    if (Array.isArray(cfg?.final_approver_ids) && cfg.final_approver_ids.includes(user.id)) {
      tahap.push("(r.status = 'director_review')");
    }
    syarat.push(`(${tahap.join(" OR ")})`);
  }

  const where = syarat.length ? `WHERE ${syarat.join(" AND ")}` : "";
  const limit = Math.min(Number(filter.limit) || 50, 200);
  const offset = Number(filter.offset) || 0;

  const agg = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN r.status NOT IN ('completed','rejected','cancelled','draft') THEN 1 ELSE 0 END) AS dalam_proses,
              SUM(CASE WHEN r.status = 'completed' THEN 1 ELSE 0 END) AS selesai,
              SUM(CASE WHEN ${syaratMenungguTransfer} THEN 1 ELSE 0 END) AS menunggu_transfer
         FROM travel_requests r ${where}`
    )
    .get(...nilai);
  const total = Number(agg?.total || 0);
  const ringkasan = {
    total,
    dalamProses: Number(agg?.dalam_proses || 0),
    selesai: Number(agg?.selesai || 0),
    menungguTransfer: Number(agg?.menunggu_transfer || 0),
  };

  const items = db
    .prepare(
      `SELECT r.*,
              (SELECT COUNT(*) FROM travel_participants tp WHERE tp.request_id = r.id) peserta_count,
              (SELECT m.name FROM members m WHERE m.id = r.pic_id) pic_name,
              (SELECT m.name FROM members m WHERE m.id = r.created_by) creator_name
         FROM travel_requests r
         ${where}
        ORDER BY COALESCE(r.start_date, '') DESC, r.created_at DESC
        LIMIT ? OFFSET ?`
    )
    .all(...nilai, limit, offset);

  return { items, total, ringkasan };
}

/** Total biaya: diajukan, terverifikasi, kantor, transfer, realisasi, per kategori. */
export function hitungTotal(biaya) {
  let diajukan = 0;
  let terverifikasi = 0;
  let kantor = 0;
  let transfer = 0;
  let realisasi = 0;
  const perKategori = {};

  for (const b of biaya) {
    const verif = b.amount_verified ?? b.amount_requested ?? 0;
    diajukan += b.amount_requested || 0;
    terverifikasi += verif;
    if (b.payment_method === "transfer") transfer += verif;
    else kantor += verif;
    realisasi += b.amount_actual ?? 0;

    if (!perKategori[b.category]) perKategori[b.category] = { diajukan: 0, terverifikasi: 0, realisasi: 0 };
    perKategori[b.category].diajukan += b.amount_requested || 0;
    perKategori[b.category].terverifikasi += verif;
    perKategori[b.category].realisasi += b.amount_actual ?? 0;
  }

  return { diajukan, terverifikasi, kantor, transfer, realisasi, perKategori };
}

/**
 * Status keuangan dihitung ulang dari baris biaya + pembayaran aktif:
 * tidak ada baris transfer -> not_applicable; sebagian dibayar -> partial.
 */
export function hitungStatusKeuangan(requestId) {
  const baris = db
    .prepare("SELECT id FROM travel_cost_items WHERE request_id = ? AND payment_method = 'transfer'")
    .all(requestId);
  let status = "not_applicable";
  if (baris.length) {
    const dibayar = db
      .prepare(
        `SELECT COUNT(DISTINCT p.cost_id) n
           FROM travel_payments p
           JOIN travel_cost_items ci ON ci.id = p.cost_id
          WHERE ci.request_id = ? AND p.status = 'paid'`
      )
      .get(requestId).n;
    status = dibayar === 0 ? "unpaid" : dibayar >= baris.length ? "paid" : "partial";
  }
  db.prepare("UPDATE travel_requests SET finance_status = ? WHERE id = ?").run(status, requestId);
  return status;
}

/** Catat event audit + log global (ringkasan tanpa nominal uang saku). */
export function catatEvent({ requestId, actor, action, before, after, reason = "", sensitive = 0, kode }) {
  db.prepare(
    `INSERT INTO travel_events (id, request_id, actor_id, actor_name, action, before_json, after_json, reason, sensitive, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    idBaru("te"),
    requestId,
    actor.id,
    actor.name || actor.id,
    action,
    before ? JSON.stringify(before) : null,
    after ? JSON.stringify(after) : null,
    reason,
    sensitive ? 1 : 0,
    Date.now()
  );

  recordLog({
    actorId: actor.id,
    action,
    entityType: "perdin",
    entityId: requestId,
    entityName: kode || requestId,
    summary: `${aksiManusia(action)}${kode ? ` pengajuan ${kode}` : ""}`,
  });
}

function aksiManusia(action) {
  const peta = {
    create: "Membuat draf perjalanan dinas",
    update_draft: "Mengubah draf perjalanan dinas",
    delete_draft: "Menghapus draf perjalanan dinas",
    submit: "Mengajukan perjalanan dinas",
    pic_confirm: "Konfirmasi PIC atas",
    forward: "Meneruskan ke tahap berikutnya",
    approve: "Menyetujui",
    reject: "Menolak",
    return: "Mengembalikan",
    cancel: "Membatalkan",
    revise: "Meminta revisi",
    verify_cost: "Memverifikasi biaya",
    allowance_status: "Mengubah status uang saku",
    booking_update: "Memperbarui rincian pemesanan",
    start_processing: "Mulai memproses",
    actual_cost: "Mencatat realisasi biaya",
    payment_recorded: "Mencatat pembayaran",
    payment_void: "Membatalkan pembayaran",
    attachment_added: "Menambah lampiran",
    complete: "Menyelesaikan",
    import: "Mengimpor",
  };
  return peta[action] || `Aksi ${action}`;
}

/** Approval append-only; version = versi sebelum dinaikkan. */
export function catatApproval({
  requestId,
  requestVersion,
  stage,
  decision,
  decisionMaker,
  recorder,
  decidedAt,
  evidenceAttachmentId = null,
  comment = "",
}) {
  db.prepare(
    `INSERT INTO travel_approvals
       (id, request_id, request_version, stage, decision, decision_maker_id, decision_maker_name,
        recorder_id, recorder_name, decided_at, recorded_at, evidence_attachment_id, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    idBaru("ta"),
    requestId,
    requestVersion,
    stage,
    decision,
    decisionMaker.id,
    decisionMaker.name || decisionMaker.id,
    recorder.id,
    recorder.name || recorder.id,
    decidedAt || Date.now(),
    Date.now(),
    evidenceAttachmentId,
    comment
  );
}


/**
 * Simpan draft (header + peserta + biaya) dalam satu transaksi.
 * Biaya: upsert per id; baris yang punya riwayat pembayaran tidak boleh dihapus.
 */
export function simpanDraft(pengajuan, payload, actor) {
  const sekarang = Date.now();
  // Terima baris pengajuan langsung maupun objek lengkap dari ambilPengajuan().
  const requestId = (pengajuan.pengajuan || pengajuan).id;

  const jalankan = db.transaction(() => {
    db.prepare(
      `UPDATE travel_requests
          SET program = ?, title = ?, project_id = ?, location = ?, region = ?,
              start_date = ?, end_date = ?, purpose = ?, pic_id = ?, vp_project_id = ?,
              on_behalf = ?, row_rev = row_rev + 1, updated_at = ?
        WHERE id = ?`
    ).run(
      payload.program || "",
      payload.title,
      payload.project_id || null,
      payload.location || "",
      payload.region || "Luar Jawa–Bali",
      payload.start_date || null,
      payload.end_date || null,
      payload.purpose || "",
      payload.pic_id,
      payload.vp_project_id || null,
      payload.pic_id === actor.id ? 0 : 1,
      sekarang,
      requestId
    );

    // Peserta: simpan status allowance lama dulu sebelum delete-insert.
    const pesertaLama = new Map(
      db.prepare("SELECT member_id, allowance_status FROM travel_participants WHERE request_id = ?")
        .all(requestId)
        .map((r) => [r.member_id, r.allowance_status])
    );
    db.prepare("DELETE FROM travel_participants WHERE request_id = ?").run(requestId);
    const anggota = db.prepare("SELECT id, level, division_id FROM members WHERE id = ?");
    const tambahPeserta = db.prepare(
      `INSERT INTO travel_participants
         (id, request_id, member_id, departure_date, return_date, division_snapshot, level_snapshot, allowance_status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of payload.participants) {
      const m = anggota.get(p.member_id);
      tambahPeserta.run(
        idBaru("tp"),
        requestId,
        p.member_id,
        p.departure_date || payload.start_date || null,
        p.return_date || payload.end_date || null,
        m?.division_id || null,
        m?.level || null,
        pesertaLama.get(p.member_id) || "pending",
        p.note || ""
      );
    }

    // Biaya: upsert per id, baris baru pakai client_key.
    const biayaLama = db
      .prepare("SELECT * FROM travel_cost_items WHERE request_id = ?")
      .all(requestId);
    const petaLama = new Map(biayaLama.map((b) => [b.id, b]));
    const dikirim = new Set();

    for (let i = 0; i < payload.costs.length; i += 1) {
      const c = payload.costs[i];
      const id = c.id && petaLama.has(c.id) ? c.id : idBaru("tci");
      dikirim.add(id);
      if (petaLama.has(id)) {
        db.prepare(
          `UPDATE travel_cost_items
              SET category = ?, service_date = ?, description = ?, amount_requested = ?,
                  calc_mode = ?, unit_amount = ?, meal_counts_json = ?,
                  payment_method = ?, recipient_member_id = ?, sort_order = ?, updated_at = ?
            WHERE id = ?`
        ).run(
          c.category,
          c.service_date || null,
          c.description || "",
          c.amount_requested,
          c.calc_mode || "per_transaction",
          c.unit_amount ?? null,
          c.meal_counts_json ?? null,
          c.payment_method === "transfer" ? "transfer" : "office",
          c.recipient_member_id || null,
          i,
          sekarang,
          id
        );
      } else {
        db.prepare(
          `INSERT INTO travel_cost_items
             (id, request_id, category, service_date, description, amount_requested,
              calc_mode, unit_amount, meal_counts_json,
              payment_method, recipient_member_id, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          requestId,
          c.category,
          c.service_date || null,
          c.description || "",
          c.amount_requested,
          c.calc_mode || "per_transaction",
          c.unit_amount ?? null,
          c.meal_counts_json ?? null,
          c.payment_method === "transfer" ? "transfer" : "office",
          c.recipient_member_id || null,
          i,
          sekarang,
          sekarang
        );
      }

      db.prepare("DELETE FROM travel_cost_participants WHERE cost_id = ?").run(id);
      const alokasi = db.prepare("INSERT OR IGNORE INTO travel_cost_participants (cost_id, member_id) VALUES (?, ?)");
      for (const mid of c.participant_ids || []) {
        if (payload.participants.some((p) => p.member_id === mid)) alokasi.run(id, mid);
      }
    }

    for (const b of biayaLama) {
      if (dikirim.has(b.id)) continue;
      const sudahDibayar = db
        .prepare("SELECT COUNT(*) n FROM travel_payments WHERE cost_id = ?")
        .get(b.id).n;
      if (sudahDibayar > 0) {
        const err = new Error("Baris biaya sudah punya riwayat pembayaran");
        err.status = 422;
        throw err;
      }
      db.prepare("DELETE FROM travel_cost_items WHERE id = ?").run(b.id);
    }

    hitungStatusKeuangan(requestId);
  });

  jalankan();
}
