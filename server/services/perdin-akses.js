import { hitungTotal } from "../db/perdin.js";
import { STATUS } from "./perdin-workflow.js";
import { punyaIzin } from "../middleware/auth.js";

/**
 * Resolusi relasi pemakai terhadap satu pengajuan + serializer per peran.
 * Aturan privasi utama: nominal uang saku hanya untuk HCGA, Finance, dan
 * approver final — tanpa pengecualian admin/helpdesk.
 */

export function relasi(user, lengkap) {
  const p = lengkap.pengajuan;
  const pesertaSendiri = lengkap.peserta.find((x) => x.member_id === user.id);
  return {
    pembuat: p.created_by === user.id,
    pic: p.pic_id === user.id,
    peserta: !!pesertaSendiri,
    vpProject: p.vp_project_id === user.id,
    vpDivisi: lengkap.peserta.some((x) => x.division_vp_id && x.division_vp_id === user.id),
    hcga: Number(user.is_hr) === 1,
    finance: Number(user.is_finance) === 1,
    approverFinal: false, // diisi serialisasi karena butuh config
    admin: !!(user.is_admin || user.role === "helpdesk"),
  };
}

export function bolehLihat(r) {
  return Object.values(r).some(Boolean);
}

/** Uang saku: hanya HCGA, Finance, approver final. Admin TIDAK termasuk. */
export function bolehLihatUangSaku(r) {
  return r.hcga || r.finance || r.approverFinal;
}

const KATEGORI_UANG_SAKU = "Uang saku";

function rupiah(n) {
  return n === null || n === undefined ? null : Math.round(n);
}

/**
 * Susun respons untuk satu pemanggil.
 * `lengkap` = { pengajuan, peserta, biaya, approvals, pembayaran }
 */
export function serialisasi(lengkap, user, cfg) {
  const p = lengkap.pengajuan;
  const r = relasi(user, lengkap);
  r.approverFinal = (cfg.final_approver_ids || []).includes(user.id);

  if (!bolehLihat(r)) return null;

  const lihatUangSaku = bolehLihatUangSaku(r);
  const hanyaPeserta = r.peserta && !r.pic && !r.pembuat && !r.vpProject && !r.hcga && !r.finance && !r.admin && !r.approverFinal;
  const bolehLihatSemuaBiaya = !hanyaPeserta && !r.vpDivisi;

  const total = hitungTotal(lengkap.biaya);
  const alokasiSendiri = new Set(
    lengkap.biaya.filter((b) => (b.participant_ids || []).includes(user.id)).map((b) => b.id)
  );

  let biaya = [];
  if (bolehLihatSemuaBiaya) {
    biaya = lengkap.biaya
      // Peserta-saja tidak menerima baris uang saku; peran lain boleh melihat
      // barisnya tetapi nominalnya disensor bila tak berhak.
      .map((b) => {
        const nominalTersembunyi = b.category === KATEGORI_UANG_SAKU && !lihatUangSaku;
        return {
          id: b.id,
          category: b.category,
          service_date: b.service_date,
          description: b.description,
          amount_requested: nominalTersembunyi ? null : rupiah(b.amount_requested),
          amount_verified: nominalTersembunyi ? null : rupiah(b.amount_verified),
          amount_actual: nominalTersembunyi ? null : rupiah(b.amount_actual),
          calc_mode: b.calc_mode || "per_transaction",
          unit_amount: nominalTersembunyi ? null : rupiah(b.unit_amount),
          meal_counts: b.meal_counts_json ? (() => { try { return JSON.parse(b.meal_counts_json); } catch { return null; } })() : null,
          masked: nominalTersembunyi,
          payment_method: b.payment_method,
          recipient_member_id: b.recipient_member_id,
          correction_reason: b.correction_reason,
          hcga_note: b.hcga_note,
          participant_ids: b.participant_ids || [],
        };
      });
  } else if (hanyaPeserta) {
    biaya = lengkap.biaya
      .filter((b) => b.category !== KATEGORI_UANG_SAKU && alokasiSendiri.has(b.id))
      .map((b) => ({
        id: b.id,
        category: b.category,
        service_date: b.service_date,
        description: b.description,
        amount_requested: null,
        amount_verified: null,
        amount_actual: null,
        masked: true,
        payment_method: b.payment_method,
        participant_ids: b.participant_ids || [],
      }));
  }

  const peserta = lengkap.peserta.map((x) => ({
    id: x.id,
    member_id: x.member_id,
    name: x.name,
    short: x.short,
    init: x.init,
    level: x.level,
    division_id: x.division_id,
    division_name: x.division_name,
    departure_date: x.departure_date,
    return_date: x.return_date,
    allowance_status: x.allowance_status,
    note: x.note,
    ...(hanyaPeserta && x.member_id !== user.id ? {} : {}),
  }));

  // Agregat uang saku: hanya bila pemanggil berhak, KECUALI pengajuan satu
  // peserta — karena agregat = nominal per orang.
  const uangSaku = total.perKategori[KATEGORI_UANG_SAKU] || { terverifikasi: 0 };
  const sembunyikanAgregatUangSaku = !lihatUangSaku || (lengkap.peserta.length === 1 && !lihatUangSaku);

  const totals = lainBolehLihatTotal(r, hanyaPeserta)
    ? {
        diajukan: total.diajukan,
        terverifikasi: total.terverifikasi,
        kantor: total.kantor,
        transfer: total.transfer,
        realisasi: total.realisasi,
        perKategori: Object.fromEntries(
          Object.entries(total.perKategori).map(([k, v]) => [
            k,
            k === KATEGORI_UANG_SAKU && sembunyikanAgregatUangSaku
              ? { diajukan: null, terverifikasi: null, realisasi: null, masked: true }
              : v,
          ])
        ),
      }
    : null;

  const izin = izinPemanggil(r, p, user, cfg);

  // Komentar pengembalian terakhir: ditampilkan pada draf hasil return.
  const pengembalian = (lengkap.approvals || [])
    .filter((a) => a.decision === "return")
    .sort((a, b) => b.decided_at - a.decided_at)[0];

  return {
    id: p.id,
    code: p.code,
    project_id: p.project_id,
    program: p.program,
    title: p.title,
    location: p.location,
    region: p.region,
    start_date: p.start_date,
    end_date: p.end_date,
    purpose: p.purpose,
    status: p.status,
    finance_status: p.finance_status,
    version: p.version,
    row_rev: p.row_rev,
    approved_total: r.hcga || r.finance || r.approverFinal || r.admin ? p.approved_total : null,
    submitted_at: p.submitted_at,
    created_by: p.created_by,
    creator_name: lengkap.pengajuan.creator_name || null,
    pic_id: p.pic_id,
    pic_name: lengkap.pengajuan.pic_name || null,
    vp_project_id: p.vp_project_id,
    on_behalf: p.on_behalf,
    created_at: p.created_at,
    updated_at: p.updated_at,
    biaya,
    peserta: hanyaPeserta ? peserta.filter((x) => x.member_id === user.id) : peserta,
    totals,
    // Riwayat: peserta-saja & VP divisi tidak menerima timeline.
    approvals: bolehLihatSemuaBiaya ? lengkap.approvals : [],
    komentar_pengembalian:
      p.status === STATUS.DRAFT && p.version > 1 && pengembalian
        ? { komentar: pengembalian.comment, oleh: pengembalian.decision_maker_name, pada: pengembalian.decided_at }
        : null,
    // Pembayaran hanya untuk pemegang hak keuangan; peserta & VP divisi tidak.
    pembayaran:
      lihatUangSaku || r.admin
        ? (lengkap.pembayaran || []).map((x) => ({
            id: x.id,
            cost_id: x.cost_id,
            amount: x.amount,
            recipient_member_id: x.recipient_member_id,
            paid_at: x.paid_at,
            reference: x.reference,
            batch_id: x.batch_id || null,
            status: x.status,
            void_reason: x.void_reason,
            recorded_at: x.recorded_at,
          }))
        : [],
    // Lampiran: bukti approval & struk. Peserta-saja tidak menerimanya.
    lampiran: hanyaPeserta
      ? []
      : (lengkap.lampiran || []).map((x) => ({
          id: x.id,
          kind: x.kind,
          original_name: x.original_name,
          size: x.size,
          created_at: x.created_at,
        })),
    izin,
    relasi: r,
  };
}

function lainBolehLihatTotal(r, hanyaPeserta) {
  if (hanyaPeserta) return false;
  return r.hcga || r.finance || r.approverFinal || r.admin || r.pic || r.pembuat || r.vpProject || r.vpDivisi;
}

function izinPemanggil(r, p, user, cfg) {
  const draft = p.status === STATUS.DRAFT;
  const bolehTulisDraf = draft && (r.pembuat || r.pic);
  const keputusan = [];

  if (p.status === STATUS.PIC && user.id === p.pic_id) keputusan.push("confirm", "return");
  if (p.status === STATUS.HCGA && r.hcga && !r.pic && !r.pembuat) keputusan.push("forward", "return");
  if (p.status === STATUS.VP && user.id === p.vp_project_id && !r.pic && !r.pembuat) keputusan.push("approve", "reject", "return");
  if (p.status === STATUS.DIRUT && r.approverFinal && !r.pic && !r.pembuat) keputusan.push("approve", "reject", "return");

  return {
    bolehEdit: bolehTulisDraf,
    bolehSubmit: bolehTulisDraf,
    bolehBatal: !["completed", "rejected", "cancelled", "approved"].includes(p.status) && (r.pic || r.pembuat),
    keputusan,
    bolehVerifikasi: r.hcga && p.status === STATUS.HCGA,
    bolehBayar: r.finance && [STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status),
    bolehSelesai: r.hcga && p.status === STATUS.DIPROSES,
    bolehRevisi: r.pic && [STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status),
    bolehHapus: draft && p.version === 1 && !p.submitted_at && r.pembuat,
    // Rincian pemesanan non-material (deskripsi, tanggal layanan, catatan).
    bolehBooking: r.hcga && [STATUS.DISETUJUI, STATUS.DIPROSES].includes(p.status),
    // Sama dengan penjaga GET /api/perdin/:id/export.csv.
    bolehEkspor: !!(r.finance || r.hcga || punyaIzin(user, "perdin", "export")),
    bolehLihatUangSaku: bolehLihatUangSaku(r),
  };
}
