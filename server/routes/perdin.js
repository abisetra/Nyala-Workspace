import express from "express";
import multer from "multer";
import path, { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { db } from "../db/connection.js";
import { namaEksternal, namaNonaktif } from "../db/members.js";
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
import { kabariPerdin } from "../services/perdin-notifikasi.js";
import { pdfDariHalaman } from "../lib/cetak-html.js";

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
function normalisasiDraf(body, user, cfg = {}, { existingMemberIds = new Set() } = {}) {
  const b = body || {};
  const errors = [];

  if (!String(b.title || "").trim()) errors.push("Nama kegiatan wajib diisi");
  if (!b.pic_id) errors.push("PIC wajib dipilih");
  for (const kunci of ["start_date", "end_date"]) {
    const v = b[kunci];
    if (v && !TANGGAL.test(v)) errors.push(`Format tanggal ${kunci} harus YYYY-MM-DD`);
  }

  const region = String(b.region || "Luar Jawa–Bali").trim();
  const peserta = (Array.isArray(b.participants) ? b.participants : []).map((p) => ({
    member_id: p.member_id,
    departure_date: p.departure_date || b.start_date || null,
    return_date: p.return_date || b.end_date || null,
    note: String(p.note || ""),
  }));
  if (new Set(peserta.map((p) => p.member_id)).size !== peserta.length) {
    errors.push("Peserta tidak boleh duplikat");
  }
  const petaLevelPeserta = new Map();
  for (const p of peserta) {
    const m = db.prepare("SELECT id, level FROM members WHERE id = ? AND is_bot = 0").get(p.member_id);
    if (!m) {
      errors.push(`Peserta ${p.member_id} tidak ditemukan`);
    } else {
      petaLevelPeserta.set(p.member_id, m.level || "Staff");
    }
  }

  // Akun eksternal hanya bagian dari modul Workspace.
  const semuaPihak = [b.pic_id, b.vp_project_id, ...peserta.map((p) => p.member_id)].filter(Boolean);
  const eksternal = namaEksternal(semuaPihak);
  if (eksternal.length) {
    errors.push(`Akun eksternal tidak bisa menjadi PIC, VP project, atau peserta perjalanan dinas: ${eksternal.join(", ")}`);
  }

  // Karyawan nonaktif tidak dapat dipilih untuk pengajuan baru (hanya boleh
  // dipertahankan bila sudah ada di draf lama yang sedang disunting).
  const pihakBaru = semuaPihak.filter((id) => !existingMemberIds.has(id));
  const nonaktif = namaNonaktif(pihakBaru);
  if (nonaktif.length) {
    errors.push(`Karyawan nonaktif tidak dapat dipilih untuk pengajuan baru: ${nonaktif.join(", ")}`);
  }

  const tarifArea =
    cfg?.meal_rates?.[region] || cfg?.meal_rates?.["Luar Jawa–Bali"] || {};

  const biaya = (Array.isArray(b.costs) ? b.costs : []).map((c, i) => {
    const kategori = String(c.category || "").trim();
    const metode = c.payment_method === "transfer" ? "transfer" : "office";
    const alokasi = Array.isArray(c.participant_ids) ? c.participant_ids : [];
    let subset = alokasi.filter((id) => peserta.some((p) => p.member_id === id));
    const penerima = metode === "transfer" ? c.recipient_member_id || null : null;
    if (metode === "transfer" && !penerima) {
      errors.push(`Baris ke-${i + 1}: penerima transfer wajib dipilih`);
    }

    let calcMode = ["per_person", "per_transaction", "meal"].includes(c.calc_mode)
      ? c.calc_mode
      : "per_transaction";
    let unitAmount = null;
    let mealCountsJson = null;
    let nominal = Math.round(Number(c.amount_requested ?? 0));

    if (kategori === "Uang saku") {
      // Uang saku ditentukan & diverifikasi HCGA — pengaju non-HCGA tidak mengisi nominal.
      calcMode = "per_transaction";
      if (!Number(user.is_hr)) {
        nominal = 0;
      }
    } else if (kategori === "Konsumsi" && c.meal_counts && typeof c.meal_counts === "object" && Object.keys(c.meal_counts).length > 0) {
      calcMode = "meal";
      const bersih = {};
      let totalMakan = 0;
      const pesertaAktifMakan = [];
      for (const p of peserta) {
        const frek = Math.max(0, Math.round(Number(c.meal_counts[p.member_id] ?? 0)));
        if (frek > 0) {
          bersih[p.member_id] = frek;
          pesertaAktifMakan.push(p.member_id);
          const level = petaLevelPeserta.get(p.member_id) || "Staff";
          const tarif = Number(tarifArea[level] ?? tarifArea.Staff ?? 0);
          totalMakan += frek * tarif;
        }
      }
      mealCountsJson = JSON.stringify(bersih);
      subset = pesertaAktifMakan;
      nominal = totalMakan;
    } else if (calcMode === "per_person") {
      const satuan = Math.round(Number(c.unit_amount ?? 0));
      if (!Number.isFinite(satuan) || satuan < 0) {
        errors.push(`Harga satuan baris ke-${i + 1} tidak valid`);
      }
      unitAmount = Number.isFinite(satuan) ? Math.max(0, satuan) : 0;
      nominal = unitAmount * subset.length;
    } else {
      calcMode = "per_transaction";
    }

    if (!Number.isFinite(nominal) || nominal < 0) errors.push(`Nominal baris ke-${i + 1} tidak valid`);

    return {
      id: c.id || null,
      category: kategori,
      service_date: c.service_date && TANGGAL.test(c.service_date) ? c.service_date : null,
      description: String(c.description || ""),
      amount_requested: Number.isFinite(nominal) ? Math.max(0, nominal) : 0,
      calc_mode: calcMode,
      unit_amount: unitAmount,
      meal_counts_json: mealCountsJson,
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
    region,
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

// ---------------------------------------------------------------- lampiran
const __dirname = dirname(fileURLToPath(import.meta.url));
const folderLampiran = join(__dirname, "..", "..", "uploads", "perdin");
if (!existsSync(folderLampiran)) mkdirSync(folderLampiran, { recursive: true });

const EKSTENSI = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic"]);
const unggah = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, folderLampiran),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      cb(null, `${idBaru("pl")}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!EKSTENSI.has(ext)) return cb(new Error("Tipe file tidak diizinkan: " + (ext || "tanpa ekstensi")));
    cb(null, true);
  },
});

/** Perubahan material setelah disetujui harus lewat revisi, bukan edit langsung. */
function pastikanBukanMaterial(p, cfg, { totalBaru }) {
  if (!["approved", "processing"].includes(p.status)) return;
  const dasar = Number(p.approved_total || 0);
  if (!dasar) return;
  const batas = dasar * (1 + Number(cfg.material_change_pct || 0) / 100);
  if (totalBaru > batas) {
    throw httpError(
      422,
      `Perubahan material — PIC perlu mengajukan revisi (total terverifikasi naik melebihi ${cfg.material_change_pct}%)`
    );
  }
}

/** Baris CSV dengan escape tanda kutip ala spreadsheet. */
function sel(nilai) {
  let teks = nilai === null || nilai === undefined ? "" : String(nilai);
  // Cegah formula injection saat CSV dibuka di Excel/Sheets: teks yang diawali
  // = + - @ (atau tab/CR) diberi awalan kutip tunggal. Angka murni dibiarkan.
  if (typeof nilai !== "number" && /^[=+\-@\t\r]/.test(teks)) teks = "'" + teks;
  return `"${teks.replace(/"/g, '""')}"`;
}

function csvPerdin(lengkap, { denganNik, lihatUangSaku = true }) {
  const kepala = [
    "Kode",
    "Tanggal Kebutuhan",
    "Kategori",
    "Penerima",
    denganNik ? "NIK Penerima" : null,
    "Keterangan",
    "Nominal Verifikasi",
    "Status",
    "Tanggal Transfer",
    "Referensi",
  ].filter(Boolean);

  const petaPeserta = new Map(lengkap.peserta.map((x) => [x.member_id, x]));
  const bayar = new Map(
    lengkap.pembayaran.filter((x) => x.status === "paid").map((x) => [x.cost_id, x])
  );
  const baris = lengkap.biaya
    .filter((b) => b.payment_method === "transfer")
    .map((b) => {
      const penerima = petaPeserta.get(b.recipient_member_id);
      const bayarBaris = bayar.get(b.id);
      return [
        lengkap.pengajuan.code,
        b.service_date || "",
        b.category,
        penerima?.name || b.recipient_member_id || "",
        denganNik ? penerima?.employee_id || "" : null,
        b.description || "",
        b.category === "Uang saku" && !lihatUangSaku ? "••" : b.amount_verified ?? b.amount_requested ?? "",
        bayarBaris ? "Dibayar" : "Belum dibayar",
        bayarBaris?.paid_at || "",
        bayarBaris?.reference || "",
      ]
        .filter((x) => x !== null)
        .map(sel)
        .join(";");
    });

  return "\uFEFF" + [kepala.map(sel).join(";"), ...baris].join("\r\n");
}

/** CSV Rekap Transfer per Karyawan (1 baris = 1 penerima dalam 1 pengajuan) untuk Finance. */
function csvPerdinRekap(lengkap, { denganNik, lihatUangSaku = true }) {
  const kepala = [
    "Kode",
    "Kegiatan",
    "Penerima",
    denganNik ? "NIK Penerima" : null,
    "Jumlah Komponen",
    "Komponen Biaya",
    "Total Transfer",
    "Status Pembayaran",
    "Tanggal Transfer",
    "Referensi",
  ].filter(Boolean);

  const petaPeserta = new Map(lengkap.peserta.map((x) => [x.member_id, x]));
  const bayarMap = new Map(
    lengkap.pembayaran.filter((x) => x.status === "paid").map((x) => [x.cost_id, x])
  );
  const grup = new Map();
  for (const b of lengkap.biaya.filter((x) => x.payment_method === "transfer")) {
    const key = b.recipient_member_id || "__tanpa_penerima__";
    if (!grup.has(key)) grup.set(key, []);
    grup.get(key).push(b);
  }

  const baris = [...grup.entries()].map(([recipientId, items]) => {
    const penerima = petaPeserta.get(recipientId);
    const adaSensitifTersensor = !lihatUangSaku && items.some((x) => x.category === "Uang saku");
    const total = adaSensitifTersensor
      ? "••"
      : items.reduce((s, x) => s + Number(x.amount_verified ?? x.amount_requested ?? 0), 0);
    const bayarList = items.map((x) => bayarMap.get(x.id)).filter(Boolean);
    const status =
      bayarList.length === 0
        ? "Belum dibayar"
        : bayarList.length >= items.length
        ? "Lunas"
        : `Sebagian (${bayarList.length}/${items.length})`;
    const tglUnik = [...new Set(bayarList.map((x) => x.paid_at).filter(Boolean))].join(", ");
    const refUnik = [...new Set(bayarList.map((x) => x.reference).filter(Boolean))].join(", ");
    return [
      lengkap.pengajuan.code,
      lengkap.pengajuan.title,
      penerima?.name || recipientId || "",
      denganNik ? penerima?.employee_id || "" : null,
      items.length,
      items.map((x) => x.category).join(", "),
      total,
      status,
      tglUnik,
      refUnik,
    ]
      .filter((x) => x !== null)
      .map(sel)
      .join(";");
  });

  return "\uFEFF" + [kepala.map(sel).join(";"), ...baris].join("\r\n");
}

function bolehUangSaku(user, cfg) {
  return Number(user.is_hr) === 1 || Number(user.is_finance) === 1 || (cfg.final_approver_ids || []).includes(user.id);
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
      // Tarif & hari libur dipakai UI untuk bantuan hitung konsumsi dan
      // peringatan tanggal. Daftar approver final tidak pernah dikirim.
      meal_rates: cfg.meal_rates,
      holidays: cfg.holidays,
      config: {
        vp_project_required: cfg.vp_project_required,
        material_change_pct: cfg.material_change_pct,
        vp_divisi_fyi: true,
      },
    });
  })
);

// ---------------------------------------------------------------- konfigurasi
/** Konfigurasi modul: HR, helpdesk, admin, atau pemegang izin perdin.config. */
function bolehKonfigPerdin(user) {
  return Number(user?.is_hr) === 1 || user?.role === "helpdesk" || !!user?.is_admin || punyaIzin(user, "perdin", "config");
}

// Subset publik untuk layar form; nilai lengkap hanya untuk pemegang perdin.config.
router.get(
  "/api/perdin/config",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const bolehSemua = bolehKonfigPerdin(req.user);
    res.json({
      vp_project_required: cfg.vp_project_required,
      skip_vp_if_pic_is_vp: cfg.skip_vp_if_pic_is_vp,
      material_change_pct: cfg.material_change_pct,
      cost_categories: cfg.cost_categories,
      meal_rates: cfg.meal_rates,
      holidays: cfg.holidays,
      ...(bolehSemua
        ? {
            allow_record_on_behalf: cfg.allow_record_on_behalf,
            sla_days: cfg.sla_days,
            final_approver_ids: cfg.final_approver_ids,
          }
        : {}),
    });
  })
);

router.put(
  "/api/perdin/config",
  requireAuth,
  tangani(async (req, res) => {
    tolakImpersonasi(req.user);
    if (!bolehKonfigPerdin(req.user)) {
      throw httpError(403, "Butuh izin perdin.config (atau HR/helpdesk/admin) untuk mengubah konfigurasi perjalanan dinas");
    }
    const body = req.body || {};
    const diizinkan = [
      "vp_project_required",
      "skip_vp_if_pic_is_vp",
      "allow_record_on_behalf",
      "material_change_pct",
      "sla_days",
      "meal_rates",
      "cost_categories",
      "holidays",
      "final_approver_ids",
    ];
    const dikirim = Object.keys(body).filter((k) => diizinkan.includes(k));
    if (!dikirim.length) throw httpError(422, "Tidak ada kunci konfigurasi yang dikenali");
    if (dikirim.includes("final_approver_ids") && body.final_approver_ids !== undefined) {
      if (!Array.isArray(body.final_approver_ids)) throw httpError(422, "final_approver_ids harus berupa daftar");
      for (const idAnggota of body.final_approver_ids) {
        if (!db.prepare("SELECT id FROM members WHERE id = ?").get(idAnggota)) {
          throw httpError(422, `Approver final ${idAnggota} tidak ditemukan`);
        }
      }
      const eksternal = namaEksternal(body.final_approver_ids);
      if (eksternal.length) throw httpError(422, `Akun eksternal tidak bisa menjadi approver final: ${eksternal.join(", ")}`);
    }

    const simpan = db.prepare("UPDATE system_config SET value = ? WHERE category = 'perdin' AND key = ?");
    db.transaction(() => {
      for (const k of dikirim) {
        const nilai = typeof body[k] === "object" ? JSON.stringify(body[k]) : String(body[k]);
        simpan.run(nilai, k);
      }
    })();

    res.json({ ok: true, diubah: dikirim });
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
        awaiting_transfer: req.query.awaiting_transfer === "1",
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

    res.json({ items: items.filter(Boolean), total: hasil.total, ringkasan: hasil.ringkasan });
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

    const cfg = configPerdin();
    const payload = normalisasiDraf(req.body, user, cfg);
    if (payload.pic_id !== user.id && !punyaIzin(user, "perdin", "create_on_behalf")) {
      throw httpError(403, "Tidak punya izin membuat pengajuan untuk orang lain");
    }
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

// ---------------------------------------------------------------- salin / duplikasi pengajuan
router.post(
  "/api/perdin/:id/duplicate",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    if (!punyaIzin(user, "perdin", "create")) {
      throw httpError(403, "Tidak punya izin membuat pengajuan perjalanan dinas");
    }

    const cfg = configPerdin();
    const sumber = ambilPengajuan(req.params.id);
    if (!sumber) throw httpError(404, "Pengajuan sumber tidak ditemukan");
    const r = relasi(user, sumber);
    r.approverFinal = (cfg.final_approver_ids || []).includes(user.id);
    if (!bolehLihat(r)) throw httpError(404, "Pengajuan sumber tidak ditemukan");

    const p = sumber.pengajuan;
    const bolehBehalf = punyaIzin(user, "perdin", "create_on_behalf");
    // Hanya salin karyawan yang masih aktif & internal
    const aktifSet = new Set(
      db
        .prepare("SELECT id FROM members WHERE is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
        .all()
        .map((m) => m.id)
    );

    const picBaru = bolehBehalf && aktifSet.has(p.pic_id) ? p.pic_id : user.id;
    const vpBaru = p.vp_project_id && aktifSet.has(p.vp_project_id) ? p.vp_project_id : null;
    const pesertaBaru = (sumber.peserta || [])
      .filter((x) => aktifSet.has(x.member_id))
      .map((x) => ({
        member_id: x.member_id,
        departure_date: x.departure_date || p.start_date || null,
        return_date: x.return_date || p.end_date || null,
        note: x.note || "",
      }));
    const pesertaIdSet = new Set(pesertaBaru.map((x) => x.member_id));

    const biayaBaru = (sumber.biaya || []).map((b, i) => {
      const metode = b.payment_method === "transfer" ? "transfer" : "office";
      const penerima = metode === "transfer" && pesertaIdSet.has(b.recipient_member_id) ? b.recipient_member_id : null;
      const subset = (b.participant_ids || []).filter((mid) => pesertaIdSet.has(mid));
      let mealCountsJson = b.meal_counts_json || null;
      if (mealCountsJson) {
        try {
          const parsed = JSON.parse(mealCountsJson);
          const filtered = Object.fromEntries(Object.entries(parsed).filter(([mid]) => pesertaIdSet.has(mid)));
          mealCountsJson = Object.keys(filtered).length ? JSON.stringify(filtered) : null;
        } catch {
          mealCountsJson = null;
        }
      }
      const nominal = b.category === "Uang saku" && !Number(user.is_hr) ? 0 : Math.max(0, Math.round(Number(b.amount_requested || 0)));
      return {
        id: null,
        category: b.category,
        service_date: b.service_date || null,
        description: b.description || "",
        amount_requested: nominal,
        calc_mode: b.calc_mode || "per_transaction",
        unit_amount: b.unit_amount ?? null,
        meal_counts_json: mealCountsJson,
        payment_method: metode,
        recipient_member_id: penerima,
        participant_ids: subset,
        sort_order: i,
      };
    });

    const id = idBaru("tr");
    const sekarang = Date.now();
    const judulBaru = `${p.title} (Salinan)`;
    const kode = db.transaction(() => {
      const kodeInit = kodeBaru();
      db.prepare(
        `INSERT INTO travel_requests
           (id, code, project_id, program, title, location, region, start_date, end_date, purpose,
            created_by, pic_id, vp_project_id, on_behalf, status, version, row_rev, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, 1, ?, ?)`
      ).run(
        id,
        kodeInit,
        p.project_id || null,
        p.program || "",
        judulBaru,
        p.location || "",
        p.region || "Luar Jawa–Bali",
        p.start_date || null,
        p.end_date || null,
        p.purpose || "",
        user.id,
        picBaru,
        vpBaru,
        picBaru === user.id ? 0 : 1,
        sekarang,
        sekarang
      );
      return kodeInit;
    })();

    const lengkapBaru = ambilPengajuan(id);
    simpanDraft(
      lengkapBaru,
      {
        program: p.program || "",
        title: judulBaru,
        project_id: p.project_id || null,
        location: p.location || "",
        region: p.region || "Luar Jawa–Bali",
        start_date: p.start_date || null,
        end_date: p.end_date || null,
        purpose: p.purpose || "",
        pic_id: picBaru,
        vp_project_id: vpBaru,
        participants: pesertaBaru,
        costs: biayaBaru,
      },
      user
    );
    catatEvent({
      requestId: id,
      actor: user,
      action: "create",
      after: { title: judulBaru, disalin_dari: p.code },
      kode,
    });
    hitungStatusKeuangan(id);

    const { data } = muat(id, user, cfg);
    res.status(201).json(data);
  })
);

// Rekap transfer lintas pengajuan (Finance/HCGA).
router.get(
  "/api/perdin/export.csv",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    if (!(Number(user.is_finance) === 1 || Number(user.is_hr) === 1)) {
      throw httpError(403, "Rekap ekspor hanya untuk Finance dan HCGA");
    }

    const modeRekap = req.query.mode === "rekap";
    const { items } = daftarPengajuan(
      { ...req.query, awaiting_transfer: req.query.awaiting_transfer === "1", semua: true, limit: 200 },
      user,
      configPerdin()
    );
    const bagian = [];
    let kepalaDipakai = false;
    for (const it of items) {
      const lengkap = ambilPengajuan(it.id);
      if (!lengkap) continue;
      const fnCsv = modeRekap ? csvPerdinRekap : csvPerdin;
      const csv = fnCsv(lengkap, { denganNik: true }).replace("\uFEFF", "");
      const baris = csv.split("\r\n");
      if (!kepalaDipakai) {
        bagian.push(baris[0]);
        kepalaDipakai = true;
      }
      bagian.push(...baris.slice(1).filter(Boolean));
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    const namaFile = modeRekap ? "rekap-transfer-per-karyawan.csv" : "rekap-perdin.csv";
    res.setHeader("Content-Disposition", `attachment; filename="${namaFile}"`);
    res.send("\uFEFF" + bagian.join("\r\n"));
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

    const existingMemberIds = new Set(
      [
        lengkap.pengajuan.pic_id,
        lengkap.pengajuan.vp_project_id,
        ...(lengkap.peserta || []).map((p) => p.member_id),
      ].filter(Boolean)
    );
    const payload = normalisasiDraf(req.body, user, cfg, { existingMemberIds });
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

    kabariPerdin("submit", { ...lengkap, pengajuan: { ...p, status: statusBaru } });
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

    const { stage, decision, comment = "", on_behalf_of, evidence_attachment_id, decided_at } = req.body || {};
    if (!stage || !decision) throw httpError(422, "Tahap dan keputusan wajib dikirim");

    // Record Approval on Behalf: HCGA mencatat keputusan pihak lain secara
    // tertulis. Kewenangan dinilai terhadap pengambil keputusan, bukan perekam.
    let pengambilKeputusan = user;
    let buktiId = null;
    if (on_behalf_of) {
      if (!cfg.allow_record_on_behalf) {
        throw httpError(403, "Record approval on behalf belum diaktifkan admin");
      }
      if (!(Number(user.is_hr) === 1 || user.is_admin || user.role === "helpdesk")) {
        throw httpError(403, "Hanya HCGA/admin yang boleh mencatat keputusan atas nama pihak lain");
      }
      const anggota = db.prepare("SELECT id, name, is_hr, is_finance, is_admin, role FROM members WHERE id = ?").get(on_behalf_of);
      if (!anggota) throw httpError(422, "Pengambil keputusan tidak ditemukan");
      pengambilKeputusan = {
        id: anggota.id,
        name: anggota.name,
        is_hr: Number(anggota.is_hr),
        is_finance: Number(anggota.is_finance),
        is_admin: Number(anggota.is_admin),
        role: anggota.role,
      };

      if (!evidence_attachment_id) {
        throw httpError(422, "Bukti tertulis wajib dilampirkan untuk record on behalf");
      }
      const bukti = db
        .prepare("SELECT id FROM travel_attachments WHERE id = ? AND request_id = ?")
        .get(evidence_attachment_id, lengkap.pengajuan.id);
      if (!bukti) throw httpError(422, "Lampiran bukti tidak ditemukan pada pengajuan ini");
      buktiId = evidence_attachment_id;
    }

    const hasil = putuskan({
      user: pengambilKeputusan,
      pengajuan: lengkap.pengajuan,
      stage,
      decision,
      comment,
      cfg,
      lengkap,
    });

    const p = lengkap.pengajuan;
    const sekarang = decided_at ? Number(decided_at) : Date.now();

    db.transaction(() => {
      // Approval dicatat dengan versi SEBELUM dinaikkan (return) — jejaknya jelas.
      catatApproval({
        requestId: p.id,
        requestVersion: p.version,
        stage,
        decision,
        decisionMaker: pengambilKeputusan,
        recorder: user,
        decidedAt: sekarang,
        evidenceAttachmentId: buktiId,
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
        after: { status: hasil.statusBaru, atas_nama: on_behalf_of || undefined },
        reason: comment,
        kode: p.code,
      });
    })();

    const lengkapBaru = { ...lengkap, pengajuan: { ...p, status: hasil.statusBaru } };
    if (hasil.statusBaru === STATUS.HCGA) {
      kabariPerdin("hcga_needed", lengkapBaru);
    } else if (hasil.statusBaru === STATUS.VP) {
      kabariPerdin("vp_needed", lengkapBaru);
    } else if (hasil.statusBaru === STATUS.DIRUT) {
      kabariPerdin("director_needed", lengkapBaru, { approverIds: cfg.final_approver_ids || [] });
    } else if (hasil.statusBaru === STATUS.DISETUJUI) {
      kabariPerdin("approved", lengkapBaru);
    } else if (hasil.statusBaru === STATUS.DITOLAK) {
      kabariPerdin("rejected", lengkapBaru);
    } else if (hasil.statusBaru === STATUS.DRAFT) {
      kabariPerdin("returned", lengkapBaru);
    }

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


// ---------------------------------------------------------------- Fase 2 & 3
// Verifikasi semua baris yang belum diverifikasi (satu transaksi, satu event).
router.post(
  "/api/perdin/:id/costs/verify-all",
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

    const belum = lengkap.biaya.filter((b) => b.amount_verified === null || b.amount_verified === undefined);
    if (!belum.length) throw httpError(409, "Semua baris sudah diverifikasi");

    db.transaction(() => {
      const update = db.prepare(
        "UPDATE travel_cost_items SET amount_verified = amount_requested, updated_at = ? WHERE id = ?"
      );
      for (const b of belum) update.run(Date.now(), b.id);
      catatEvent({
        requestId: p.id,
        actor: user,
        action: "verify_cost",
        after: { jumlah_baris: belum.length, hasil: "sesuai pengajuan" },
        reason: "Verifikasi semua sesuai pengajuan",
        kode: p.code,
      });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Kelayakan uang saku per peserta (HCGA).
router.put(
  "/api/perdin/:id/participants/:pid/allowance",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_hr)) throw httpError(403, "Hanya HCGA yang boleh mengubah status uang saku");

    const status = String(req.body?.allowance_status || "");
    if (!["pending", "eligible", "not_eligible"].includes(status)) {
      throw httpError(422, "Status uang saku tidak dikenal");
    }
    const peserta = lengkap.peserta.find((x) => x.id === req.params.pid);
    if (!peserta) throw httpError(404, "Peserta tidak ditemukan");

    db.transaction(() => {
      db.prepare("UPDATE travel_participants SET allowance_status = ? WHERE id = ?").run(status, peserta.id);
      catatEvent({
        requestId: lengkap.pengajuan.id,
        actor: user,
        action: "allowance_status",
        before: { allowance_status: peserta.allowance_status },
        after: { allowance_status: status, peserta: peserta.name },
        sensitive: 1,
        kode: lengkap.pengajuan.code,
      });
    })();

    const { data } = muat(lengkap.pengajuan.id, user, cfg);
    res.json(data);
  })
);

// Realisasi biaya (HCGA), saat tahap Diproses.
router.put(
  "/api/perdin/:id/costs/:costId/actual",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_hr)) throw httpError(403, "Hanya HCGA yang boleh mencatat realisasi");

    const p = lengkap.pengajuan;
    if (p.status !== STATUS.DIPROSES) throw httpError(409, "Realisasi hanya bisa dicatat saat status Diproses");

    const baris = lengkap.biaya.find((b) => b.id === req.params.costId);
    if (!baris) throw httpError(404, "Baris biaya tidak ditemukan");

    const nominal = Math.round(Number(req.body?.amount_actual));
    if (!Number.isFinite(nominal) || nominal < 0) throw httpError(422, "Nominal realisasi tidak valid");

    const biayaBaru = lengkap.biaya.map((b) => (b.id === baris.id ? { ...b, amount_actual: nominal } : b));
    pastikanBukanMaterial(p, cfg, { totalBaru: hitungTotal(biayaBaru).terverifikasi });

    db.transaction(() => {
      db.prepare("UPDATE travel_cost_items SET amount_actual = ?, updated_at = ? WHERE id = ?").run(nominal, Date.now(), baris.id);
      catatEvent({
        requestId: p.id,
        actor: user,
        action: "actual_cost",
        before: { amount_actual: baris.amount_actual },
        after: { amount_actual: nominal },
        sensitive: baris.category === "Uang saku" ? 1 : 0,
        kode: p.code,
      });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Perubahan non-material (rincian pemesanan) selama Disetujui/Diproses.
router.put(
  "/api/perdin/:id/costs/:costId/booking",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_hr)) throw httpError(403, "Hanya HCGA yang boleh memperbarui pemesanan");

    const p = lengkap.pengajuan;
    if (![STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status)) {
      throw httpError(409, "Pembaruan pemesanan hanya saat status Disetujui atau Diproses");
    }
    const baris = lengkap.biaya.find((b) => b.id === req.params.costId);
    if (!baris) throw httpError(404, "Baris biaya tidak ditemukan");

    const deskripsi = req.body?.description === undefined ? baris.description : String(req.body.description);
    const tanggalLayanan =
      req.body?.service_date === undefined ? baris.service_date : req.body.service_date || null;
    const catatan = req.body?.hcga_note === undefined ? baris.hcga_note : String(req.body.hcga_note);

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_cost_items SET description = ?, service_date = ?, hcga_note = ?, updated_at = ? WHERE id = ?"
      ).run(deskripsi, tanggalLayanan, catatan, Date.now(), baris.id);
      catatEvent({
        requestId: p.id,
        actor: user,
        action: "booking_update",
        before: { description: baris.description, service_date: baris.service_date },
        after: { description: deskripsi, service_date: tanggalLayanan },
        kode: p.code,
      });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Mulai proses (Disetujui -> Diproses) oleh HCGA.
router.post(
  "/api/perdin/:id/start",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_hr)) throw httpError(403, "Hanya HCGA yang boleh memproses");

    const p = lengkap.pengajuan;
    if (p.status !== STATUS.DISETUJUI) throw httpError(409, "Hanya pengajuan berstatus Disetujui yang bisa diproses");

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_requests SET status = 'processing', stage_entered_at = ?, row_rev = row_rev + 1, updated_at = ? WHERE id = ?"
      ).run(Date.now(), Date.now(), p.id);
      catatEvent({ requestId: p.id, actor: user, action: "start_processing", kode: p.code });
    })();

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Selesaikan (Diproses -> Selesai). Semua biaya punya realisasi, transfer lunas.
router.post(
  "/api/perdin/:id/complete",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_hr)) throw httpError(403, "Hanya HCGA yang boleh menyelesaikan");

    const p = lengkap.pengajuan;
    if (p.status !== STATUS.DIPROSES) throw httpError(409, "Hanya pengajuan Diproses yang bisa diselesaikan");

    const tanpaRealisasi = lengkap.biaya.filter((b) => b.amount_actual === null || b.amount_actual === undefined);
    if (tanpaRealisasi.length) {
      throw httpError(422, `Masih ada ${tanpaRealisasi.length} baris biaya tanpa nominal realisasi`);
    }
    const statusKeuangan = hitungStatusKeuangan(p.id);
    if (!["paid", "not_applicable"].includes(statusKeuangan)) {
      throw httpError(422, "Masih ada transfer yang belum dibayar");
    }

    db.transaction(() => {
      db.prepare(
        "UPDATE travel_requests SET status = 'completed', stage_entered_at = ?, row_rev = row_rev + 1, updated_at = ? WHERE id = ?"
      ).run(Date.now(), Date.now(), p.id);
      catatEvent({ requestId: p.id, actor: user, action: "complete", kode: p.code });
    })();

    kabariPerdin("completed", lengkap);
    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Catat pembayaran transfer (Finance).
router.post(
  "/api/perdin/:id/payments",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_finance)) throw httpError(403, "Hanya Finance yang boleh mencatat pembayaran");

    const p = lengkap.pengajuan;
    if (![STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status)) {
      throw httpError(409, "Pembayaran hanya untuk pengajuan Disetujui atau Diproses");
    }

    const baris = lengkap.biaya.find((b) => b.id === req.body?.cost_id);
    if (!baris) throw httpError(404, "Baris biaya tidak ditemukan");
    if (baris.payment_method !== "transfer") {
      throw httpError(422, "Biaya ini dibayar kantor, bukan transfer");
    }
    if (baris.amount_verified === null || baris.amount_verified === undefined) {
      throw httpError(422, "Baris ini belum diverifikasi HCGA");
    }

    const nominal = Math.round(Number(req.body?.amount));
    if (!Number.isFinite(nominal) || nominal <= 0) {
      throw httpError(422, "Nominal pembayaran harus lebih dari nol");
    }
    if (nominal !== baris.amount_verified) {
      throw httpError(422, "Nominal pembayaran harus sama dengan nominal terverifikasi");
    }
    if (!baris.recipient_member_id) throw httpError(422, "Baris ini belum punya penerima transfer");

    const paidAt = String(req.body?.paid_at || "").trim();
    if (!TANGGAL.test(paidAt)) throw httpError(422, "Tanggal transfer harus YYYY-MM-DD");
    const referensi = String(req.body?.reference || "").trim();

    let idBayar = null;
    try {
      db.transaction(() => {
        idBayar = idBaru("tpay");
      db.prepare(
        `INSERT INTO travel_payments
           (id, request_id, cost_id, amount, recipient_member_id, paid_at, reference, status, recorded_by, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?)`
      ).run(
        idBayar,
        p.id,
        baris.id,
        nominal,
        baris.recipient_member_id,
        paidAt,
        referensi,
        user.id,
        Date.now()
      );
        catatEvent({
          requestId: p.id,
          actor: user,
          action: "payment_recorded",
          after: { baris: baris.category, jumlah: nominal, penerima: baris.recipient_member_id, referensi },
          sensitive: 1,
          kode: p.code,
        });
        hitungStatusKeuangan(p.id);
      })();
    } catch (err) {
      // Indeks unik aktif mencegah dua pembayaran untuk baris yang sama.
      if (err.code === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed/.test(err.message || "")) {
        throw httpError(409, "Baris ini sudah dibayar");
      }
      throw err;
    }

    if (!idBayar) throw httpError(500, "Pembayaran gagal dicatat");
    kabariPerdin("paid", lengkap, { penerimaId: baris.recipient_member_id });

    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Void pembayaran (Finance) — baris tidak dihapus, hanya dibatalkan.
router.post(
  "/api/perdin/:id/payments/:payId/void",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_finance)) throw httpError(403, "Hanya Finance yang boleh membatalkan pembayaran");

    const bayar = lengkap.pembayaran.find((x) => x.id === req.params.payId && x.status === "paid");
    if (!bayar) throw httpError(404, "Pembayaran aktif tidak ditemukan");

    const alasan = String(req.body?.reason || "").trim();
    if (alasan.length < 5) throw httpError(422, "Alasan pembatalan wajib diisi minimal 5 karakter");

    db.transaction(() => {
      db.prepare("UPDATE travel_payments SET status = 'void', void_reason = ? WHERE id = ?").run(alasan, bayar.id);
      catatEvent({
        requestId: lengkap.pengajuan.id,
        actor: user,
        action: "payment_void",
        before: { jumlah: bayar.amount, referensi: bayar.reference },
        reason: alasan,
        sensitive: 1,
        kode: lengkap.pengajuan.code,
      });
      hitungStatusKeuangan(lengkap.pengajuan.id);
    })();

    const { data } = muat(lengkap.pengajuan.id, user, cfg);
    res.json(data);
  })
);

// Catat pembayaran transfer terkelompok per penerima (Finance) — satu transaksi untuk beberapa komponen.
router.post(
  "/api/perdin/:id/payments/batch",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_finance)) throw httpError(403, "Hanya Finance yang boleh mencatat pembayaran");

    const p = lengkap.pengajuan;
    if (![STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status)) {
      throw httpError(409, "Pembayaran hanya untuk pengajuan Disetujui atau Diproses");
    }

    const recipientId = String(req.body?.recipient_member_id || "").trim();
    if (!recipientId) throw httpError(422, "Penerima transfer wajib dipilih");

    const paidAt = String(req.body?.paid_at || "").trim();
    if (!TANGGAL.test(paidAt)) throw httpError(422, "Tanggal transfer harus YYYY-MM-DD");
    const referensi = String(req.body?.reference || "").trim();

    const sudahBayarSet = new Set(
      (lengkap.pembayaran || []).filter((x) => x.status === "paid").map((x) => x.cost_id)
    );
    const filterIds = Array.isArray(req.body?.cost_ids) && req.body.cost_ids.length
      ? new Set(req.body.cost_ids)
      : null;

    const kandidat = lengkap.biaya.filter(
      (b) =>
        b.payment_method === "transfer" &&
        b.recipient_member_id === recipientId &&
        !sudahBayarSet.has(b.id) &&
        (!filterIds || filterIds.has(b.id))
    );

    if (!kandidat.length) {
      throw httpError(409, "Tidak ada komponen transfer yang belum dibayar untuk penerima ini");
    }

    for (const b of kandidat) {
      if (b.amount_verified === null || b.amount_verified === undefined) {
        throw httpError(422, `Komponen "${b.category}" belum diverifikasi HCGA`);
      }
      if (Number(b.amount_verified) <= 0) {
        throw httpError(422, `Komponen "${b.category}" nominal terverifikasinya harus lebih dari nol`);
      }
    }

    const batchId = idBaru("tbatch");
    const totalNominal = kandidat.reduce((s, b) => s + Math.round(Number(b.amount_verified)), 0);
    const sekarang = Date.now();

    try {
      db.transaction(() => {
        const ins = db.prepare(
          `INSERT INTO travel_payments
             (id, request_id, cost_id, amount, recipient_member_id, paid_at, reference, batch_id, status, recorded_by, recorded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?)`
        );
        for (const b of kandidat) {
          ins.run(
            idBaru("tpay"),
            p.id,
            b.id,
            Math.round(Number(b.amount_verified)),
            recipientId,
            paidAt,
            referensi,
            batchId,
            user.id,
            sekarang
          );
        }
        catatEvent({
          requestId: p.id,
          actor: user,
          action: "payment_recorded",
          after: {
            batch_id: batchId,
            penerima: recipientId,
            jumlah_komponen: kandidat.length,
            total: totalNominal,
            referensi,
          },
          sensitive: 1,
          kode: p.code,
        });
        hitungStatusKeuangan(p.id);
      })();
    } catch (err) {
      if (err.code === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed/.test(err.message || "")) {
        throw httpError(409, "Sebagian komponen sudah dibayar. Muat ulang halaman.");
      }
      throw err;
    }

    kabariPerdin("paid", lengkap, { penerimaId: recipientId });
    const { data } = muat(p.id, user, cfg);
    res.json(data);
  })
);

// Void pembayaran terkelompok (Finance) — membatalkan beberapa komponen dalam 1 transaksi transfer.
router.post(
  "/api/perdin/:id/payments/batch-void",
  requireAuth,
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");
    if (!Number(user.is_finance)) throw httpError(403, "Hanya Finance yang boleh membatalkan pembayaran");

    const alasan = String(req.body?.reason || "").trim();
    if (alasan.length < 5) throw httpError(422, "Alasan pembatalan wajib diisi minimal 5 karakter");

    const idsDiminta = Array.isArray(req.body?.payment_ids) ? new Set(req.body.payment_ids) : null;
    const recipientId = req.body?.recipient_member_id || null;
    const target = (lengkap.pembayaran || []).filter(
      (x) =>
        x.status === "paid" &&
        (idsDiminta ? idsDiminta.has(x.id) : recipientId ? x.recipient_member_id === recipientId : false)
    );
    if (!target.length) throw httpError(404, "Tidak ada pembayaran aktif yang cocok");

    const totalVoid = target.reduce((s, x) => s + Number(x.amount || 0), 0);
    db.transaction(() => {
      const upd = db.prepare("UPDATE travel_payments SET status = 'void', void_reason = ? WHERE id = ?");
      for (const x of target) upd.run(alasan, x.id);
      catatEvent({
        requestId: lengkap.pengajuan.id,
        actor: user,
        action: "payment_void",
        before: { jumlah_komponen: target.length, total: totalVoid },
        reason: alasan,
        sensitive: 1,
        kode: lengkap.pengajuan.code,
      });
      hitungStatusKeuangan(lengkap.pengajuan.id);
    })();

    const { data } = muat(lengkap.pengajuan.id, user, cfg);
    res.json(data);
  })
);

// Lampiran (bukti approval, struk, dll).
router.post(
  "/api/perdin/:id/attachments",
  requireAuth,
  unggah.single("file"),
  tangani(async (req, res) => {
    const user = req.user;
    tolakImpersonasi(user);
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");

    const r = relasi(user, lengkap);
    r.approverFinal = (cfg.final_approver_ids || []).includes(user.id);
    const bolehUnggah = r.pic || r.hcga || r.finance || r.admin || r.pembuat;
    if (!bolehUnggah) throw httpError(403, "Tidak berhak menambah lampiran");
    if (!req.file) throw httpError(422, "Berkas wajib dikirim");

    const idLampiran = idBaru("lat");
    db.transaction(() => {
      db.prepare(
        `INSERT INTO travel_attachments (id, request_id, kind, file_name, original_name, mime, size, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        idLampiran,
        lengkap.pengajuan.id,
        String(req.body?.kind || "other"),
        req.file.filename,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
        user.id,
        Date.now()
      );
      catatEvent({
        requestId: lengkap.pengajuan.id,
        actor: user,
        action: "attachment_added",
        after: { berkas: req.file.originalname, jenis: req.body?.kind || "other" },
        kode: lengkap.pengajuan.code,
      });
    })();

    res.status(201).json({ id: idLampiran, original_name: req.file.originalname });
  })
);

router.get(
  "/api/perdin/:id/attachments/:attId",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");

    const r = relasi(req.user, lengkap);
    r.approverFinal = (cfg.final_approver_ids || []).includes(req.user.id);
    if (!bolehLihat(r)) throw httpError(404, "Pengajuan tidak ditemukan");

    const lampiran = db
      .prepare("SELECT * FROM travel_attachments WHERE id = ? AND request_id = ?")
      .get(req.params.attId, lengkap.pengajuan.id);
    if (!lampiran) throw httpError(404, "Lampiran tidak ditemukan");

    res.download(join(folderLampiran, lampiran.file_name), lampiran.original_name);
  })
);

// Ekspor CSV satu pengajuan.
router.get(
  "/api/perdin/:id/export.csv",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const lengkap = ambilPengajuan(req.params.id);
    if (!lengkap) throw httpError(404, "Pengajuan tidak ditemukan");

    const r = relasi(req.user, lengkap);
    r.approverFinal = (cfg.final_approver_ids || []).includes(req.user.id);
    const boleh = r.finance || r.hcga || punyaIzin(req.user, "perdin", "export");
    if (!boleh) throw httpError(403, "Tidak punya izin ekspor perjalanan dinas");

    const modeRekap = req.query.mode === "rekap";
    const denganNik = r.finance || r.hcga;
    // Administrator tanpa peran HCGA/Finance tetap boleh mengekspor, tetapi
    // nominal uang saku disensor (AC-06).
    const lihatUangSaku = r.finance || r.hcga || r.approverFinal;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    const sufiks = modeRekap ? "-rekap-transfer" : "";
    res.setHeader("Content-Disposition", `attachment; filename="perdin-${lengkap.pengajuan.code}${sufiks}.csv"`);
    const fnCsv = modeRekap ? csvPerdinRekap : csvPerdin;
    res.send(fnCsv(lengkap, { denganNik, lihatUangSaku }));
  })
);

// Halaman cetak (HTML) & PDF — Fase 3.
router.get(
  "/api/perdin/:id/cetak",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const { data } = muat(req.params.id, req.user, cfg);
    // Lapisan kedua selain esc(): halaman cetak tidak butuh skrip sama sekali.
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
    );
    res.type("html").send(halamanCetak(data, cfg));
  })
);

router.get(
  "/api/perdin/:id/print",
  requireAuth,
  tangani(async (req, res) => {
    const cfg = configPerdin();
    const { data } = muat(req.params.id, req.user, cfg);

    const dasar = `http://127.0.0.1:${process.env.PORT || 5170}`;
    const pdf = await pdfDariHalaman({
      url: `${dasar}/api/perdin/${data.id}/cetak`,
      cookieHeader: req.headers.cookie || "",
    });
    if (!pdf) throw httpError(503, "PDF gagal dibuat — coba lagi beberapa saat");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="perdin-${data.code}.pdf"`);
    res.send(pdf);
  })
);

/**
 * Logo kop surat, dibaca dari build klien lalu dijadikan data URI agar Chromium
 * tidak perlu meminta berkas statis saat mencetak PDF.
 */
let cacheLogo = null;
function logoKop() {
  if (cacheLogo !== null) return cacheLogo;
  const kandidat = [
    join(__dirname, "..", "..", "client", "dist", "apple-touch-icon.png"),
    join(__dirname, "..", "..", "client", "public", "apple-touch-icon.png"),
  ];
  for (const jalur of kandidat) {
    if (existsSync(jalur)) {
      cacheLogo = `data:image/png;base64,${readFileSync(jalur).toString("base64")}`;
      return cacheLogo;
    }
  }
  cacheLogo = "";
  return cacheLogo;
}

/** Escape HTML untuk semua data pengguna di halaman cetak. */
function esc(nilai) {
  return String(nilai ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Format ISO YYYY-MM-DD -> dd/mm/yyyy untuk dokumen cetak. */
function tglDdMmYyyy(iso) {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso).trim());
  if (!m) return String(iso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** Hitung jumlah hari Sabtu, Minggu, dan hari libur pada rentang keberangkatan-kepulangan. */
function hitungHariKhusus(mulai, selesai, holidays = []) {
  if (!mulai || !selesai || selesai < mulai) return 0;
  const setLibur = new Set(holidays || []);
  const [y1, m1, d1] = String(mulai).split("-").map(Number);
  const [y2, m2, d2] = String(selesai).split("-").map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const cursor = new Date(Date.UTC(y1, m1 - 1, d1));
  const akhir = new Date(Date.UTC(y2, m2 - 1, d2));
  let total = 0;
  let guard = 0;
  while (cursor <= akhir && guard < 120) {
    guard += 1;
    const iso = cursor.toISOString().slice(0, 10);
    const hari = cursor.getUTCDay();
    if (hari === 0 || hari === 6 || setLibur.has(iso)) total += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return total;
}

function halamanCetak(data, cfg = {}) {
  const logo = logoKop();
  const labelStatus = LABEL_STATUS[data.status] || data.status;
  const labelKeuangan = {
    not_applicable: "",
    unpaid: "Belum dibayar",
    partial: "Sebagian dibayar",
    paid: "Lunas",
  }[data.finance_status] || "";

  const dicetak = new Date().toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const petaPeserta = new Map((data.peserta || []).map((p) => [p.member_id, p]));

  const barisPeserta = (data.peserta || [])
    .map((p) => {
      const statusSaku =
        p.allowance_status === "eligible"
          ? "Berhak"
          : p.allowance_status === "not_eligible"
          ? "Tidak berhak"
          : "Menunggu";
      const jmlLibur = hitungHariKhusus(p.departure_date, p.return_date, cfg?.holidays || []);
      return `<tr>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.division_name || "—")}<div class="sub-cell">${esc(p.level || "—")}</div></td>
        <td class="nowrap">${esc(tglDdMmYyyy(p.departure_date))}</td>
        <td class="nowrap">${esc(tglDdMmYyyy(p.return_date))}</td>
        <td>${esc(statusSaku)}${jmlLibur > 0 ? `<div class="sub-cell amber">${jmlLibur} hari akhir pekan/libur</div>` : ""}</td>
        <td>${esc(p.note || "—")}</td>
      </tr>`;
    })
    .join("");

  const barisBiaya = (data.biaya || [])
    .map((b) => {
      let detailHitung = "";
      if (!b.masked && b.calc_mode === "per_person" && b.unit_amount > 0) {
        detailHitung = `<div class="sub-cell">Per orang: ${rupiahTeks(b.unit_amount)} × ${(b.participant_ids || []).length} peserta</div>`;
      } else if (!b.masked && b.calc_mode === "meal" && b.meal_counts) {
        const rincianMakan = Object.entries(b.meal_counts)
          .filter(([, n]) => Number(n) > 0)
          .map(([mid, n]) => `${petaPeserta.get(mid)?.short || mid} ${n}×`)
          .join(", ");
        if (rincianMakan) detailHitung = `<div class="sub-cell">Konsumsi: ${esc(rincianMakan)}</div>`;
      }
      const pesertaTeks = (b.participant_ids || [])
        .map((mid) => petaPeserta.get(mid)?.short || mid)
        .join(", ");
      return `<tr>
        <td class="nowrap">${esc(tglDdMmYyyy(b.service_date))}</td>
        <td><strong>${esc(b.category)}</strong></td>
        <td>${esc(b.description || "—")}${detailHitung}</td>
        <td>${esc(pesertaTeks || "—")}</td>
        <td><span class="pill ${b.payment_method === "transfer" ? "pill-blue" : ""}">${b.payment_method === "transfer" ? "Transfer" : "Kantor"}</span></td>
        <td class="num">${b.masked ? "••" : rupiahTeks(b.amount_requested)}</td>
        <td class="num"><strong>${b.masked ? "••" : rupiahTeks(b.amount_verified ?? b.amount_requested)}</strong></td>
      </tr>`;
    })
    .join("");

  // Rekap transfer terkelompok per karyawan penerima (poin 13)
  const petaTransfer = new Map();
  for (const b of (data.biaya || []).filter((x) => x.payment_method === "transfer")) {
    const key = b.recipient_member_id || "__tanpa_penerima__";
    if (!petaTransfer.has(key)) {
      const penerima = petaPeserta.get(b.recipient_member_id);
      petaTransfer.set(key, {
        name: penerima?.name || b.recipient_member_id || "—",
        items: [],
      });
    }
    const bayarAktif = (data.pembayaran || []).find((x) => x.cost_id === b.id && x.status === "paid") || null;
    petaTransfer.get(key).items.push({ ...b, bayarAktif });
  }
  const grupTransfer = [...petaTransfer.values()];
  const barisTransfer = grupTransfer
    .map((g) => {
      const adaMasked = g.items.some((x) => x.masked);
      const total = adaMasked
        ? null
        : g.items.reduce((s, x) => s + Number(x.amount_verified ?? x.amount_requested ?? 0), 0);
      const sudah = g.items.filter((x) => !!x.bayarAktif);
      const statusTeks = adaMasked
        ? "—"
        : sudah.length === 0
        ? "Belum dibayar"
        : sudah.length >= g.items.length
        ? "Lunas"
        : `Sebagian (${sudah.length}/${g.items.length})`;
      const tglUnik = [...new Set(sudah.map((x) => tglDdMmYyyy(x.bayarAktif?.paid_at)).filter((v) => v && v !== "—"))];
      const refUnik = [...new Set(sudah.map((x) => x.bayarAktif?.reference).filter(Boolean))];
      const komponen = g.items.map((x) => x.category).join(", ");
      return `<tr>
        <td><strong>${esc(g.name)}</strong><div class="sub-cell">${g.items.length} komponen: ${esc(komponen)}</div></td>
        <td class="num"><strong>${adaMasked ? "••" : rupiahTeks(total)}</strong></td>
        <td>${esc(statusTeks)}</td>
        <td class="nowrap">${esc(tglUnik.join(", ") || "—")}</td>
        <td>${esc(refUnik.join(", ") || "—")}</td>
      </tr>`;
    })
    .join("");

  const approvalFinal = (data.approvals || [])
    .filter((a) => a.stage === "director_review" && a.decision === "approve")
    .sort((a, b) => b.decided_at - a.decided_at)[0];

  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>${esc(data.code)} — ${esc(data.title)}</title>
<style>
  @page { margin: 15mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #111827; font-size: 11px; margin: 0; line-height: 1.4; }
  .raport-kertas { padding: 0; }

  /* Kop surat */
  .kop { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-bottom: 10px; }
  .kop-kiri { display: flex; align-items: center; gap: 12px; }
  .kop img { width: 50px; height: 50px; object-fit: contain; }
  .kop .merek { font-size: 9px; font-weight: 800; letter-spacing: .22em; text-transform: uppercase; color: #6b7280; }
  .kop .judul { font-size: 17px; font-weight: 800; letter-spacing: -.01em; margin-top: 1px; }
  .kop .sub { font-size: 10.5px; color: #6b7280; margin-top: 2px; }
  .kop-kanan { text-align: right; }
  .kop-kanan .label { font-size: 8.5px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #6b7280; }
  .kop-kanan .nilai { font-size: 10.5px; font-weight: 700; margin-top: 1px; }
  .kop-kanan .badges { margin-top: 4px; display: flex; gap: 5px; justify-content: flex-end; }
  .kop-kanan .status { display: inline-block; padding: 2px 8px; border: 1px solid #d1d5db; border-radius: 999px; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #374151; background: #f9fafb; }
  .garis-ganda { border-top: 2px solid #111827; border-bottom: 1px solid #111827; height: 3px; margin-bottom: 14px; }

  h2 { font-size: 11px; margin: 16px 0 6px; text-transform: uppercase; letter-spacing: .08em; color: #374151; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #e5e7eb; padding: 5.5px 6px; text-align: left; vertical-align: top; }
  th { font-size: 8.5px; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; background: #f9fafb; border-top: 1px solid #e5e7eb; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .nowrap { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .sub-cell { font-size: 9.5px; color: #6b7280; margin-top: 1.5px; }
  .amber { color: #92400e; }
  .pill { display: inline-block; padding: 1px 6px; border-radius: 999px; font-size: 9px; font-weight: 600; background: #f3f4f6; color: #374151; border: 1px solid #e5e7eb; }
  .pill-blue { background: #e0f2fe; color: #075985; border-color: #bae6fd; }

  .identitas { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 24px; padding: 9px 11px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; }
  .identitas div { display: flex; gap: 6px; font-size: 10.5px; }
  .identitas .k { width: 112px; flex: none; color: #6b7280; }
  .identitas .v { font-weight: 600; }

  .total { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 10px; }
  .total-box { padding: 8px 10px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; }
  .total-box .k { font-size: 8.5px; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; }
  .total-box .v { font-size: 13px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }

  .ttd { margin-top: 28px; display: flex; justify-content: space-between; gap: 24px; page-break-inside: avoid; }
  .ttd .kotak { width: 210px; text-align: center; font-size: 10.5px; }
  .ttd .garis { margin-top: 44px; border-top: 1px solid #111827; padding-top: 4px; font-weight: 600; }
  .ttd .jabatan { font-size: 9.5px; color: #6b7280; }
  .catatan { margin-top: 18px; font-size: 9px; color: #6b7280; border-top: 1px dashed #e5e7eb; padding-top: 8px; }
</style></head><body>
  <div class="raport-kertas">
    <div class="kop">
      <div class="kop-kiri">
        ${logo ? `<img src="${logo}" alt="Nyalanesia">` : ""}
        <div>
          <div class="merek">Nyalanesia</div>
          <div class="judul">Pengajuan Perjalanan Dinas</div>
          <div class="sub">${esc(data.code)} · ${esc(data.program || "—")} · Versi ${esc(data.version)}</div>
        </div>
      </div>
      <div class="kop-kanan">
        <div class="label">Dicetak</div>
        <div class="nilai">${esc(dicetak)}</div>
        <div class="badges">
          <span class="status">${esc(labelStatus)}</span>
          ${labelKeuangan ? `<span class="status">${esc(labelKeuangan)}</span>` : ""}
        </div>
      </div>
    </div>
    <div class="garis-ganda"></div>

    <h2>Identitas Pengajuan</h2>
    <div class="identitas">
      <div><span class="k">Nama kegiatan</span><span class="v">${esc(data.title)}</span></div>
      <div><span class="k">Lokasi &amp; Area</span><span class="v">${esc(data.location || "—")} (${esc(data.region || "—")})</span></div>
      <div><span class="k">Jadwal kegiatan</span><span class="v">${esc(tglDdMmYyyy(data.start_date))} s.d. ${esc(tglDdMmYyyy(data.end_date))}</span></div>
      <div><span class="k">PIC (Penanggung Jawab)</span><span class="v">${esc(data.pic_name || "—")}</span></div>
      <div><span class="k">Diajukan oleh</span><span class="v">${esc(data.creator_name || "—")}${data.on_behalf ? " (Atas nama)" : ""}</span></div>
      <div><span class="k">Tujuan</span><span class="v">${esc(data.purpose || "—")}</span></div>
    </div>

    ${data.totals ? `<div class="total">
      <div class="total-box"><div class="k">Total Diajukan</div><div class="v">${rupiahTeks(data.totals.diajukan)}</div></div>
      <div class="total-box"><div class="k">Total Terverifikasi</div><div class="v">${rupiahTeks(data.totals.terverifikasi)}</div></div>
      <div class="total-box"><div class="k">Dibayar Kantor</div><div class="v">${rupiahTeks(data.totals.kantor)}</div></div>
      <div class="total-box"><div class="k">Transfer Karyawan</div><div class="v">${rupiahTeks(data.totals.transfer)}</div></div>
    </div>` : ""}

    <h2>Peserta (${(data.peserta || []).length})</h2>
    <table>
      <thead><tr><th>Nama</th><th>Divisi &amp; Level</th><th>Keberangkatan</th><th>Kepulangan</th><th>Uang Saku</th><th>Catatan</th></tr></thead>
      <tbody>${barisPeserta}</tbody>
    </table>

    <h2>Rincian Biaya (${(data.biaya || []).length} baris)</h2>
    <table>
      <thead><tr><th>Tanggal</th><th>Kategori</th><th>Rincian</th><th>Peserta</th><th>Metode</th><th class="num">Pengajuan</th><th class="num">Verifikasi</th></tr></thead>
      <tbody>${barisBiaya}</tbody>
    </table>

    ${grupTransfer.length > 0 && data.totals ? `
    <h2>Rekap Transfer per Karyawan (${grupTransfer.length} penerima)</h2>
    <table>
      <thead><tr><th>Penerima &amp; Komponen</th><th class="num">Total Transfer</th><th>Status</th><th>Tgl Transfer</th><th>Referensi</th></tr></thead>
      <tbody>${barisTransfer}</tbody>
    </table>` : ""}

    <div class="ttd">
      <div class="kotak">
        <div>Penanggung Jawab (PIC)</div>
        <div class="garis">${esc(data.pic_name || "—")}</div>
        <div class="jabatan">PIC Perdin</div>
      </div>
      <div class="kotak">
        <div>Disetujui oleh</div>
        <div class="garis">${esc(approvalFinal?.decision_maker_name || (data.approved_total !== null && data.approved_total !== undefined ? "Approver Final" : "\u00A0"))}</div>
        <div class="jabatan">Approver Final</div>
      </div>
    </div>

    <div class="catatan">
      Dokumen dihasilkan otomatis oleh Nyala Workspace. Nominal uang saku hanya tercetak bagi pemegang hak
      (HCGA, Finance, approver final). Format tanggal: dd/mm/yyyy.
    </div>
  </div>
</body></html>`;
}

function rupiahTeks(n) {
  if (n === null || n === undefined) return "—";
  return "Rp" + Math.round(Number(n)).toLocaleString("id-ID");
}

export default router;
