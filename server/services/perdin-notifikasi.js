import { db } from "../db/connection.js";
import { createNotification } from "../routes/notifications.js";

/**
 * Notifikasi modul Perdin.
 *
 * Aturan: dipanggil SETELAH transaksi DB commit, tidak pernah memuat nominal
 * uang saku, dan tautan selalu menuju halaman detail modul.
 */

const tautan = (id) => `#perdin:${id}`;

function kirim(userId, type, title, message, requestId) {
  if (!userId) return;
  try {
    createNotification(userId, type, title, message, tautan(requestId));
  } catch (err) {
    // Notifikasi tidak boleh menggagalkan aksi utama.
    console.error("[perdin-notif]", err.message);
  }
}

function idHr() {
  return db
    .prepare("SELECT id FROM members WHERE is_hr = 1 AND is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
    .all()
    .map((r) => r.id);
}

function idFinance() {
  return db
    .prepare("SELECT id FROM members WHERE is_finance = 1 AND is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
    .all()
    .map((r) => r.id);
}

function nama(idAnggota) {
  return db.prepare("SELECT name FROM members WHERE id = ?").get(idAnggota)?.name || "Rekan";
}

/**
 * Fan-out notifikasi untuk satu kejadian.
 * `kejadian` salah satu: submit, pic_confirm, hcga_needed, vp_needed,
 * director_needed, returned, rejected, approved, paid, completed, sla_overdue.
 */
export function kabariPerdin(kejadian, lengkap, tambahan = {}) {
  const p = lengkap.pengajuan;
  const kode = p.code;
  const judul = p.title;

  switch (kejadian) {
    case "submit": {
      if (p.status === "pic_confirm") {
        kirim(p.pic_id, "perdin_confirm_needed", "Perlu konfirmasi pengajuan dinas", `${kode} — ${judul} dibuat atas nama Anda dan menunggu konfirmasi.`, p.id);
      } else {
        for (const id of idHr()) {
          kirim(id, "perdin_hcga_needed", "Pengajuan dinas baru", `${kode} — ${judul} menunggu verifikasi HCGA.`, p.id);
        }
      }
      break;
    }
    case "hcga_needed": {
      for (const id of idHr()) {
        if (id === p.pic_id || id === p.created_by) continue;
        kirim(id, "perdin_hcga_needed", "Perlu verifikasi HCGA", `${kode} — ${judul} siap diverifikasi.`, p.id);
      }
      break;
    }
    case "vp_needed": {
      kirim(p.vp_project_id, "perdin_vp_needed", "Perlu persetujuan VP", `${kode} — ${judul} menunggu persetujuan Anda.`, p.id);
      break;
    }
    case "director_needed": {
      for (const id of tambahan.approverIds || []) {
        if (id === p.pic_id || id === p.created_by) continue;
        kirim(id, "perdin_director_needed", "Perlu persetujuan akhir", `${kode} — ${judul} menunggu persetujuan akhir.`, p.id);
      }
      break;
    }
    case "returned":
    case "rejected": {
      const type = kejadian === "returned" ? "perdin_returned" : "perdin_rejected";
      const kata = kejadian === "returned" ? "dikembalikan untuk perbaikan" : "ditolak";
      for (const id of unik([p.pic_id, p.created_by])) {
        kirim(id, type, `Pengajuan dinas ${kata}`, `${kode} — ${judul} ${kata}.`, p.id);
      }
      break;
    }
    case "approved": {
      const penerima = unik([
        p.pic_id,
        p.created_by,
        ...lengkap.peserta.map((x) => x.member_id),
        ...(lengkap.biaya.some((b) => b.payment_method === "transfer") ? idFinance() : []),
      ]);
      for (const id of penerima) {
        kirim(id, "perdin_approved", "Pengajuan dinas disetujui", `${kode} — ${judul} sudah disetujui.`, p.id);
      }

      // FYI ke VP divisi setiap peserta (kecuali VP project).
      const vpDivisi = unik(
        lengkap.peserta
          .map((x) => x.division_vp_id)
          .filter((x) => x && x !== p.vp_project_id && !penerima.includes(x))
      );
      for (const id of vpDivisi) {
        kirim(id, "perdin_fyi", "Info perjalanan dinas", `${kode} — ${judul} disetujui untuk anggota divisi Anda.`, p.id);
      }
      break;
    }
    case "paid": {
      kirim(tambahan.penerimaId, "perdin_paid", "Pembayaran perjalanan dinas", `Pembayaran untuk ${kode} sudah dicatat.`, p.id);
      break;
    }
    case "completed": {
      kirim(p.pic_id, "perdin_completed", "Perjalanan dinas selesai", `${kode} — ${judul} ditandai selesai.`, p.id);
      break;
    }
    case "sla_overdue": {
      for (const id of tambahan.penerimaIds || []) {
        kirim(id, "perdin_sla_overdue", "Pengajuan dinas melewati SLA", `${kode} — ${judul} sudah lewat batas waktu tahap ${tambahan.tahap}.`, p.id);
      }
      break;
    }
    default:
      break;
  }
}

function unik(daftar) {
  return [...new Set(daftar.filter(Boolean))];
}

/** Nama pembuat/PIC untuk pesan yang lebih ramah (dipakai pemanggil lain). */
export { nama as namaAnggota };
