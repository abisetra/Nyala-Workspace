import express from "express";
import { db } from "../db/connection.js";
import { requireAuth, punyaIzin } from "../middleware/auth.js";
import {
  idBaru,
  kodeBaru,
  ambilPengajuan,
  daftarPengajuan,
  simpanDraft,
  catatEvent,
  catatApproval,
  hitungTotal,
  hitungStatusKeuangan,
} from "../db/perdin.js";
import {
  STATUS,
  LABEL_STATUS,
  httpError,
  configPerdin,
  tolakImpersonasi,
  validasiSubmit,
  putuskan,
} from "../services/perdin-workflow.js";
import { relasi, bolehLihat, serialisasi } from "../services/perdin-akses.js";

const router = express.Router();

const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Bungkus handler async: error dilempar jadi respons JSON berbahasa Indonesia. */
const tangani = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, errors: err.errors });
    console.error("[perdin]", err);
    res.status(500).json({ error: "Terjadi kesalahan pada modul perjalanan dinas" });
  }
};

/** Muat pengajuan + nama PIC/pembuat, lalu serialisasi untuk pemanggil. */
function muat(id, user, cfg) {
  const lengkap = ambilPengajuan(id);
  if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");

  const pic = db.prepare("SELECT name FROM members WHERE id = ?").get(lengkap.pengajuan.pic_id);
  const pembuat = db.prepare("SELECT name FROM members WHERE id = ?").get(lengkap.pengajuan.created_by);
  lengkap.pengajuan.pic_name = pic?.name || null;
  lengkap.pengajuan.creator_name = pembuat?.name || null;

  const data = serialisasi(lengkap, user, cfg);
  // Tanpa relasi -> 404 (bukan 403), supaya keberadaan pengajuan tidak bocor.
  if (!data) throw httpError(404, "Pengajuan tidak ditemukan");
  return { lengkap, data };
}

/** Pastikan aktor berhak menulis draf. */
function pastikanBolehTulis(lengkap, user) {
  tolakImpersonasi(user);
  const p = lengkap.pengajuan;
  if (p.status !== STATUS.DRAFT) throw httpError(409, "Hanya draf yang bisa diubah");
  if (p.created_by !== user.id && p.pic_id !== user.id) {
    throw httpError(403, "Hanya pembuat atau PIC yang boleh mengubah draf ini");
  }
}

/** Normalisasi payload draf + validasi dasar. */
function normalisasiDraf(body, user) {
  const b = body || {};
  const errors = [];

  if (!String(b.title || "").trim()) errors.push("Nama kegiatan wajib diisi");
  if (!b.pic_id) errors.push("PIC wajib dipilih");
  for (const kunci of ["start_date", "end_date"]) {
    const v = b[kunci];
    if (v && !TANGGAL.test(v)) errors.push(`Format tanggal ${kunci} harus YYYY-MM-DD`);
  }

  const peserta = (Array.isArray(b.participants) ? b.participants : []).map((p) => ({
    member_id: p.member_id,
    departure_date: p.departure_date || b.start_date || null,
    return_date: p.return_date || b.end_date || null,
    note: String(p.note || ""),
  }));
  if (new Set(peserta.map((p) => p.member_id)).size !== peserta.length) {
    errors.push("Peserta tidak boleh duplikat");
  }
  for (const p of peserta) {
    if (!db.prepare("SELECT id FROM members WHERE id = ? AND is_bot = 0").get(p.member_id)) {
      errors.push(`Peserta ${p.member_id} tidak ditemukan`);
    }
  }

  const biaya = (Array.isArray(b.costs) ? b.costs : []).map((c, i) => {
    const nominal = Math.round(Number(c.amount_requested ?? 0));
    if (!Number.isFinite(nominal) || nominal < 0) errors.push(`Nominal baris ke-${i + 1} tidak valid`);
    const metode = c.payment_method === "transfer" ? "transfer" : "office";
    const alokasi = Array.isArray(c.participant_ids) ? c.participant_ids : [];
    const subset = alokasi.filter((id) => peserta.some((p) => p.member_id === id));
    const penerima = metode === "transfer" ? c.recipient_member_id || null : null;
    if (metode === "transfer" && !penerima) {
      errors.push(`Baris ke-${i + 1}: penerima transfer wajib dipilih`);
    }
    return {
      id: c.id || null,
      category: String(c.category || "").trim(),
      service_date: c.service_date && TANGGAL.test(c.service_date) ? c.service_date : null,
      description: String(c.description || ""),
      amount_requested: Number.isFinite(nominal) ? Math.max(0, nominal) : 0,
      payment_method: metode,
      recipient_member_id: penerima,
      participant_ids: subset,
      sort_order: i,
    };
  });

  const pic = b.pic_id;
  if (pic && !db.prepare("SELECT id FROM members WHERE id = ? AND is_bot = 0").get(pic)) {
    errors.push("PIC tidak ditemukan");
  }
  if (b.vp_project_id && !db.prepare("SELECT id FROM members WHERE id = ? AND is_bot = 0").get(b.vp_project_id)) {
    errors.push("VP project tidak ditemukan");
  }

  if (errors.length) throw httpError(422, "Data pengajuan belum lengkap", { errors });

  return {
    program: String(b.program || "").trim(),
    title: String(b.title).trim(),
    project_id: b.project_id || null,
    location: String(b.location || "").trim(),
    region: String(b.region || "Luar Jawa–Bali").trim(),
    start_date: b.start_date || null,
    end_date: b.end_date || null,
    purpose: String(b.purpose || "").trim(),
    pic_id: pic,
    vp_project_id: b.vp_project_id || null,
    participants: peserta,
    costs: biaya,
  };
}

/** Izin luas: melihat seluruh pengajuan (HCGA, Finance, approver final, admin). */
function lihatSemua(user, cfg) {
  return (
    Number(user.is_hr) === 1 ||
    Number(user.is_finance) === 1 ||
    !!user.is_admin ||
    user.role === "helpdesk" ||
    (cfg.final_approver_ids || []).includes(user.id)
  );
}

// ---------------------------------------------------------------- meta
router.get(
  "/api/perdin/meta",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    res.json({
      kategori: cfg.cost_categories,
      region: ["Luar Solo Raya", "Jawa–Bali", "Luar Jawa–Bali"],
      statusLabels: LABEL_STATUS,
      config: {
        vp_project_required: cfg.vp_project_required,
        material_change_pct: cfg.material_change_pct,
      },
    });
  })
);

// ---------------------------------------------------------------- daftar
router.get(
  "/api/perdin",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const user = req.user;
    const hasil = daftarPengajuan(
      {
        semua: lihatSemua(user, cfg),
        q: req.query.q,
        status: req.query.status,
        finance_status: req.query.finance_status,
        pic: req.query.pic,
        member: req.query.member,
        division: req.query.division,
        project: req.query.project,
        from: req.query.from,
        to: req.query.to,
        inbox: req.query.inbox === "1",
        limit: req.query.limit,
        offset: req.query.offset,
      },
      user,
      cfg
    );

    const items = hasil.items.map((r) => {
      const lengkap = ambilPengajuan(r.id);
      const data = serialisasi(lengkap, user, cfg);
      if (!data) return null;
      return {
        id: data.id,
        code: data.code,
        title: data.title,
        program: data.program,
        location: data.location,
        start_date: data.start_date,
        end_date: data.end_date,
        pic_name: r.pic_name,
        creator_name: r.creator_name,
        peserta_count: r.peserta_count,
        total_terverifikasi: data.totals ? data.totals.terverifikasi : null,
        status: data.status,
        finance_status: data.finance_status,
        version: data.version,
      };
    });

    res.json({ items: items.filter(Boolean), total: hasil.total });
  })
);

// ---------------------------------------------------------------- buat draf
router.post(
  "/api/perdin",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    if (!punyaIzin(user, "perdin", "create")) {
      throw httpError(403, "Tidak punya izin membuat pengajuan perjalanan dinas");
    }

    const payload = normalisasiDraf(req.body, user);
    if (payload.pic_id !== user.id && !punyaIzin(user, "perdin", "create_on_behalf")) {
      throw httpError(403, "Tidak punya izin membuat pengajuan untuk orang lain");
    }

    const cfg = configPerdin();
    const id = idBaru("tr");
    const sekarang = Date.now();
    const kode = db.transaction(() => {
      const kodeBaruInit = kodeBaru();
      db.prepare(
        `INSERT INTO travel_requests
           (id, code, project_id, program, title, location, region, start_date, end_date, purpose,
            created_by, pic_id, vp_project_id, on_behalf, status, version, row_rev, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, 1, ?, ?)`
      ).run(
        id,
        kodeBaruInit,
        payload.project_id,
        payload.program,
        payload.title,
        payload.location,
        payload.region,
        payload.start_date,
        payload.end_date,
        payload.purpose,
        user.id,
        payload.pic_id,
        payload.vp_project_id,
        payload.pic_id === user.id ? 0 : 1,
        sekarang,
        sekarang
      );
      return kodeBaruInit;
    })();

    const lengkapBaru = ambilPengajuan(id);
    simpanDraft(lengkapBaru, payload, user);
    catatEvent({ requestId: id, actor: user, action: "create", after: { title: payload.title }, kode });
    hitungStatusKeuangan(id);

    const { data } = muat(id, user, cfg);
    res.status(201).json(data);
  })
);

// ---------------------------------------------------------------- detail
router.get(
  "/api/perdin/:id",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const { data } = muat(req.params.id, req.user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- ubah draf
router.put(
  "/api/perdin/:id",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    pastikanBolehTulis(lengkap, user);

    if (req.body?.row_rev !== undefined && Number(req.body.row_rev) !== Number(lengkap.pengajuan.row_rev)) {
      throw httpError(409, "Pengajuan diubah orang lain. Muat ulang halaman.");
    }

    const payload = normalisasiDraf(req.body, user);
    if (payload.pic_id !== user.id && !punyaIzin(user, "perdin", "create_on_behalf") && lengkap.pengajuan.created_by !== user.id) {
      throw httpError(403, "Tidak punya izin mengubah PIC pengajuan ini");
    }

    simpanDraft(lengkap, payload, user);
    catatEvent({
      requestId: lengkap.pengajuan.id,
      actor: user,
      action: "update_draft",
      after: { title: payload.title },
      kode: lengkap.pengajuan.code,
    });

    const { data } = muat(req.params.id, user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- hapus draf
router.delete(
  "/api/perdin/:id",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    const p = lengkap.pengajuan;

    if (p.created_by !== user.id) throw httpError(403, "Hanya pembuat yang boleh menghapus draf");
    if (p.status !== STATUS.DRAFT || p.version !== 1 || p.submitted_at) {
      throw httpError(409, "Hanya draf yang belum pernah diajukan yang bisa dihapus");
    }

    db.prepare("UPDATE travel_requests SET deleted_at = ? WHERE id = ?").run(Date.now(), p.id);
    catatEvent({ requestId: p.id, actor: user, action: "delete_draft", kode: p.code });
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------- submit
router.post(
  "/api/perdin/:id/submit",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    pastikanBolehTulis(lengkap, user);

    if (req.body?.row_rev !== undefined && Number(req.body.row_rev) !== Number(lengkap.pengajuan.row_rev)) {
      throw httpError(409, "Pengajuan diubah orang lain. Muat ulang halaman.");
    }

    const errors = validasiSubmit(lengkap, cfg);
    if (errors.length) throw httpError(422, "Pengajuan belum lengkap", { errors });

    const p = lengkap.pengajuan;
    // On-behalf: pembuat mengajukan untuk PIC -> PIC konfirmasi dulu.
    const statusBaru = p.on_behalf ? STATUS.PIC : STATUS.HCGA;

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_requests SET status = ?, submitted_at = COALESCE(submitted_at, ?), stage_entered_at = ?, row_rev = row_rev + 1, updated_at = ? WHERE id = ?"
      ).run(statusBaru, Date.now(), Date.now(), Date.now(), p.id);
      catatEvent({ requestId: p.id, actor: user, action: "submit", after: { status: statusBaru }, kode: p.code });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- verifikasi biaya (HCGA)
router.put(
  "/api/perdin/:id/costs/:costId/verify",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_hr)) throw httpError(403, "Hanya HCGA yang boleh memverifikasi biaya");

    const p = lengkap.pengajuan;
    if (p.status !== STATUS.HCGA) throw httpError(409, "Verifikasi biaya hanya bisa saat tahap HCGA");

    const baris = lengkap.biaya.find((b) => b.id === req.params.costId);
    if (!baris) throw httpError(404, "Baris biaya tidak ditemukan");

    const nominal = Math.round(Number(req.body?.amount_verified));
    if (!Number.isFinite(nominal) || nominal < 0) {
      throw httpError(422, "Nominal verifikasi tidak valid");
    }

    const uangSaku = baris.category === "Uang saku";
    let alasan = String(req.body?.correction_reason || "").trim();
    const beda = nominal !== baris.amount_requested;
    if (beda && uangSaku && !alasan) alasan = "Dihitung HCGA";
    if (beda && !alasan) {
      throw httpError(422, "Alasan koreksi wajib diisi minimal 5 karakter");
    }
    if (beda && !uangSaku && alasan.length < 5) {
      throw httpError(422, "Alasan koreksi wajib diisi minimal 5 karakter");
    }

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_cost_items SET amount_verified = ?, correction_reason = ?, hcga_note = COALESCE(?, hcga_note), updated_at = ? WHERE id = ?"
      ).run(nominal, alasan, req.body?.hcga_note ?? null, Date.now(), baris.id);
      catatEvent({
        requestId: p.id,
        actor: user,
        action: "verify_cost",
        before: { amount_requested: baris.amount_requested, amount_verified: baris.amount_verified },
        after: { amount_verified: nominal },
        reason: alasan,
        sensitive: uangSaku ? 1 : 0,
        kode: p.code,
      });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- keputusan
router.post(
  "/api/perdin/:id/decision",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");

    const { stage, decision, comment = "" } = req.body || {};
    if (!stage || !decision) throw httpError(422, "Tahap dan keputusan wajib dikirim");

    const hasil = putuskan({ user, pengajuan: lengkap.pengajuan, stage, decision, comment, cfg, lengkap });

    const p = lengkap.pengajuan;
    const sekarang = Date.now();

    db.transaction(() => {
      // Approval dicatat dengan versi SEBELUM dinaikkan (return) — jejaknya jelas.
      catatApproval({
        requestId: p.id,
        requestVersion: p.version,
        stage,
        decision,
        decisionMaker: user,
        recorder: user,
        decidedAt: sekarang,
        comment,
      });

      const kolom = ["status = ?", "stage_entered_at = ?", "row_rev = row_rev + 1", "updated_at = ?"];
      const nilai = [hasil.statusBaru, sekarang, sekarang];
      for (const [k, v] of Object.entries(hasil.tambahan)) {
        kolom.push(`${k} = ?`);
        nilai.push(v);
      }
      nilai.push(p.id);
      db.prepare(`UPDATE travel_requests SET ${kolom.join(", ")} WHERE id = ?`).run(...nilai);

      catatEvent({
        requestId: p.id,
        actor: user,
        action: decision === "confirm" ? "pic_confirm" : decision,
        before: { status: p.status },
        after: { status: hasil.statusBaru },
        reason: comment,
        kode: p.code,
      });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- batal
router.post(
  "/api/perdin/:id/cancel",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    tolakImpersonasi(user);

    const p = lengkap.pengajuan;
    if (p.pic_id !== user.id && p.created_by !== user.id) {
      throw httpError(403, "Hanya PIC atau pembuat yang boleh membatalkan");
    }
    if ([STATUS.SELESAI, STATUS.DITOLAK, STATUS.DIBATALKAN, STATUS.DISETUJUI].includes(p.status)) {
      throw httpError(409, "Pengajuan pada status ini tidak bisa dibatalkan");
    }

    const alasan = String(req.body?.reason || "").trim();
    if (alasan.length < 5) throw httpError(422, "Alasan pembatalan wajib diisi minimal 5 karakter");

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_requests SET status = 'cancelled', stage_entered_at = ?, row_rev = row_rev + 1, updated_at = ? WHERE id = ?"
      ).run(Date.now(), Date.now(), p.id);
      catatEvent({ requestId: p.id, actor: user, action: "cancel", reason: alasan, kode: p.code });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- revisi
router.post(
  "/api/perdin/:id/revise",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    tolakImpersonasi(user);

    const p = lengkap.pengajuan;
    if (p.pic_id !== user.id) throw httpError(403, "Hanya PIC yang boleh mengajukan revisi");
    if (![STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status)) {
      throw httpError(409, "Revisi hanya untuk pengajuan yang sudah disetujui");
    }
    const dibayar = db.prepare("SELECT COUNT(*) n FROM travel_payments WHERE request_id = ? AND status = 'paid'").get(p.id).n;
    if (dibayar > 0) throw httpError(409, "Sudah ada pembayaran — hubungi Finance sebelum revisi");

    const alasan = String(req.body?.reason || "").trim();
    if (alasan.length < 5) throw httpError(422, "Alasan revisi wajib diisi minimal 5 karakter");

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_requests SET status = 'draft', version = version + 1, approved_total = NULL, stage_entered_at = ?, row_rev = row_rev + 1, updated_at = ? WHERE id = ?"
      ).run(Date.now(), Date.now(), p.id);
      catatEvent({ requestId: p.id, actor: user, action: "revise", reason: alasan, kode: p.code });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// ---------------------------------------------------------------- riwayat
router.get(
  "/api/perdin/:id/events",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");

    const r = relasi(req.user, lengkap);
    r.approverFinal = (cfg.final_approver_ids || []).includes(req.user.id);
    if (!bolehLihat(r)) throw httpError(404, "Pengajuan tidak ditemukan");

    // Peserta-saja & VP divisi tidak menerima timeline.
    const boleh = r.hcga || r.finance || r.approverFinal || r.admin || r.pic || r.pembuat || r.vpProject;
    if (!boleh) return res.json([]);

    const lihatSensitif = r.hcga || r.finance || r.approverFinal;
    const rows = db
      .prepare("SELECT * FROM travel_events WHERE request_id = ? ORDER BY created_at, id")
      .all(req.params.id);

    res.json(
      rows.map((e) => ({
        id: e.id,
        action: e.action,
        actor_id: e.actor_id,
        actor_name: e.actor_name,
        reason: e.reason,
        created_at: e.created_at,
        before: lihatSensitif || !e.sensitive ? safeJson(e.before_json) : null,
        after: lihatSensitif || !e.sensitive ? safeJson(e.after_json) : null,
      }))
    );
  })
);

function safeJson(v) {
  if (!v) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

export default router;
