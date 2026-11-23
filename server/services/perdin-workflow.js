import { db } from "../db/connection.js";
import { hitungTotal } from "../db/perdin.js";

/** Mesin status modul Perjalanan Dinas (Fase 1). */

export const STATUS = {
  DRAFT: "draft",
  PIC: "pic_confirm",
  HCGA: "hcga_review",
  VP: "vp_review",
  DIRUT: "director_review",
  DISETUJUI: "approved",
  DIPROSES: "processing",
  SELESAI: "completed",
  DITOLAK: "rejected",
  DIBATALKAN: "cancelled",
};

export const STATUS_FINAL = new Set([STATUS.SELESAI, STATUS.DITOLAK, STATUS.DIBATALKAN]);
export const TAHAP_APPROVAL = new Set([STATUS.PIC, STATUS.HCGA, STATUS.VP, STATUS.DIRUT]);

export const LABEL_STATUS = {
  draft: "Draft",
  pic_confirm: "Menunggu Konfirmasi PIC",
  hcga_review: "Verifikasi HCGA",
  vp_review: "Menunggu VP",
  director_review: "Menunggu Dirut",
  approved: "Disetujui",
  processing: "Diproses",
  completed: "Selesai",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

export function httpError(status, pesan, tambahan = {}) {
  const err = new Error(pesan);
  err.status = status;
  Object.assign(err, tambahan);
  return err;
}

/**
 * Konfigurasi kategori `perdin` dari system_config, sudah diubah ke tipe asli
 * dan diberi default aman bila baris belum ada.
 */
export function configPerdin() {
  const rows = db.prepare("SELECT key, value, type FROM system_config WHERE category = 'perdin'").all();
  const c = {};
  for (const r of rows) {
    try {
      c[r.key] = r.type && r.type.startsWith("json") ? JSON.parse(r.value) : r.type === "number" ? Number(r.value) : r.value;
    } catch {
      c[r.key] = r.value;
    }
  }
  c.vp_project_required = c.vp_project_required !== "false";
  c.skip_vp_if_pic_is_vp = c.skip_vp_if_pic_is_vp !== "false";
  c.allow_record_on_behalf = c.allow_record_on_behalf === "true";
  c.material_change_pct = Number(c.material_change_pct ?? 10);
  c.final_approver_ids = Array.isArray(c.final_approver_ids) ? c.final_approver_ids : [];
  c.cost_categories = Array.isArray(c.cost_categories) ? c.cost_categories : [];
  c.meal_rates = c.meal_rates && typeof c.meal_rates === "object" ? c.meal_rates : {};
  c.sla_days = c.sla_days && typeof c.sla_days === "object" ? c.sla_days : {};
  return c;
}

/** Sesi impersonasi tidak boleh menulis data perdin apa pun. */
export function tolakImpersonasi(user) {
  if (user?.impersonated_by) {
    throw httpError(403, "Aksi perjalanan dinas tidak boleh dilakukan saat impersonasi");
  }
}

/** Anti-self-approval: approver tidak boleh PIC atau pembuat pengajuan. */
export function bukanDiriSendiri(user, pengajuan, aksi = "menyetujui") {
  if (user.id === pengajuan.pic_id || user.id === pengajuan.created_by) {
    throw httpError(403, `Tidak boleh ${aksi} pengajuan yang Anda buat atau Anda PIC-i`);
  }
}

/** Status sesudah HCGA meneruskan: lewati tahap VP bila aturannya begitu. */
export function tahapSetelahHcga(pengajuan, cfg) {
  const lewatiVp =
    (!pengajuan.vp_project_id && !cfg.vp_project_required) ||
    (cfg.skip_vp_if_pic_is_vp && !!pengajuan.vp_project_id && pengajuan.vp_project_id === pengajuan.pic_id);
  return lewatiVp ? STATUS.DIRUT : STATUS.VP;
}

/** Approver final yang sah (bukan PIC/pembuat) — untuk notifikasi & validasi. */
export function approverFinalSah(pengajuan, cfg) {
  return (cfg.final_approver_ids || []).filter(
    (id) => id !== pengajuan.pic_id && id !== pengajuan.created_by
  );
}

const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Validasi kelengkapan sebelum submit. Mengembalikan array pesan error. */
export function validasiSubmit(lengkap, cfg) {
  const { pengajuan, peserta, biaya } = lengkap;
  const errors = [];

  if (!String(pengajuan.title || "").trim()) errors.push("Nama kegiatan wajib diisi");
  if (!pengajuan.pic_id) errors.push("PIC wajib dipilih");
  if (!pengajuan.start_date || !TANGGAL.test(pengajuan.start_date)) errors.push("Tanggal mulai tidak valid");
  if (!pengajuan.end_date || !TANGGAL.test(pengajuan.end_date)) errors.push("Tanggal selesai tidak valid");
  if (pengajuan.start_date && pengajuan.end_date && pengajuan.end_date < pengajuan.start_date) {
    errors.push("Tanggal selesai tidak boleh sebelum tanggal mulai");
  }
  if (cfg.vp_project_required && !pengajuan.vp_project_id) {
    errors.push("VP project wajib dipilih");
  }
  if (!peserta.length) errors.push("Minimal satu peserta");
  if (!biaya.length) errors.push("Minimal satu baris biaya");

  for (const p of peserta) {
    if (!p.departure_date || !participantTanggalValid(p.departure_date)) {
      errors.push(`Tanggal berangkat ${p.name || p.member_id} tidak valid`);
    }
    if (!p.return_date || !participantTanggalValid(p.return_date)) {
      errors.push(`Tanggal kembali ${p.name || p.member_id} tidak valid`);
    }
    if (p.departure_date && p.return_date && p.return_date < p.departure_date) {
      errors.push(`Tanggal kembali ${p.name || p.member_id} sebelum tanggal berangkat`);
    }
  }

  const anggotaPeserta = new Set(peserta.map((p) => p.member_id));
  for (const b of biaya) {
    if (cfg.cost_categories.length && !cfg.cost_categories.includes(b.category)) {
      errors.push(`Kategori biaya "${b.category}" tidak dikenal`);
    }
    if (!Number.isInteger(b.amount_requested) || b.amount_requested < 0) {
      errors.push(`Nominal baris ${b.category} tidak valid`);
    }
    if (b.payment_method === "transfer" && !anggotaPeserta.has(b.recipient_member_id)) {
      errors.push(`Penerima transfer baris ${b.category} harus salah satu peserta`);
    }
  }

  return errors;
}

function participantTanggalValid(v) {
  return typeof v === "string" && TANGGAL.test(v);
}

/**
 * Jalankan keputusan approval. Mengembalikan status & kolom tambahan;
 * penulisan dilakukan pemanggil di dalam satu transaksi.
 */
export function putuskan({ user, pengajuan, stage, decision, comment = "", cfg, lengkap }) {
  tolakImpersonasi(user);

  if (pengajuan.status !== stage) {
    throw httpError(409, "Tahap sudah berubah, muat ulang halaman");
  }

  const izinTahap = {
    pic_confirm: ["confirm", "return"],
    hcga_review: ["forward", "return"],
    vp_review: ["approve", "reject", "return"],
    director_review: ["approve", "reject", "return"],
  }[stage] || [];
  if (!izinTahap.includes(decision)) {
    throw httpError(422, `Keputusan "${decision}" tidak berlaku pada tahap ini`);
  }

  if (stage === STATUS.PIC) {
    if (user.id !== pengajuan.pic_id) throw httpError(403, "Hanya PIC yang boleh mengonfirmasi");
  } else if (stage === STATUS.HCGA) {
    if (!user.is_hr) throw httpError(403, "Hanya HCGA yang boleh memverifikasi");
    bukanDiriSendiri(user, pengajuan, "memverifikasi");
  } else if (stage === STATUS.VP) {
    if (user.id !== pengajuan.vp_project_id) throw httpError(403, "Hanya VP project yang boleh memutuskan tahap ini");
    bukanDiriSendiri(user, pengajuan);
  } else if (stage === STATUS.DIRUT) {
    const sah = approverFinalSah(pengajuan, cfg);
    if (!sah.length) {
      throw httpError(409, "Tidak ada approver final yang sah untuk pengajuan ini — hubungi admin");
    }
    if (!sah.includes(user.id)) throw httpError(403, "Hanya approver final yang boleh memutuskan tahap ini");
    if (!(user.is_hr || user.is_admin || user.role === "helpdesk")) {
      // approver final tetap tidak boleh menyetujui pengajuannya sendiri
      bukanDiriSendiri(user, pengajuan);
    }
  }

  if ((decision === "reject" || decision === "return") && String(comment).trim().length < 5) {
    throw httpError(422, "Alasan wajib diisi minimal 5 karakter");
  }

  if (stage === STATUS.HCGA && decision === "forward") {
    const belum = lengkap.biaya.filter((b) => b.amount_verified === null || b.amount_verified === undefined);
    if (belum.length) {
      throw httpError(422, `Masih ada ${belum.length} baris biaya yang belum diverifikasi`);
    }
    const tanpaAlasan = lengkap.biaya.filter(
      (b) => b.amount_verified !== b.amount_requested && String(b.correction_reason || "").trim().length < 5
    );
    if (tanpaAlasan.length) {
      throw httpError(422, "Baris yang nominalnya dikoreksi wajib punya alasan minimal 5 karakter");
    }
  }

  const hasil = { statusBaru: pengajuan.status, tambahan: {} };

  if (decision === "return") {
    hasil.statusBaru = STATUS.DRAFT;
    hasil.tambahan.version = pengajuan.version + 1;
    hasil.tambahan.approved_total = null;
    return hasil;
  }

  switch (stage) {
    case STATUS.PIC:
      hasil.statusBaru = STATUS.HCGA;
      break;
    case STATUS.HCGA:
      hasil.statusBaru = tahapSetelahHcga(pengajuan, cfg);
      break;
    case STATUS.VP:
      hasil.statusBaru = decision === "reject" ? STATUS.DITOLAK : STATUS.DIRUT;
      break;
    case STATUS.DIRUT:
      if (decision === "reject") {
        hasil.statusBaru = STATUS.DITOLAK;
      } else {
        hasil.statusBaru = STATUS.DISETUJUI;
        hasil.tambahan.approved_total = hitungTotal(lengkap.biaya).terverifikasi;
      }
      break;
    default:
      throw httpError(409, "Tahap tidak dikenal");
  }

  return hasil;
}
