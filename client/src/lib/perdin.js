/** Label & helper tampilan modul Perjalanan Dinas. */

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

export const LABEL_KEUANGAN = {
  not_applicable: "Tidak ada transfer",
  unpaid: "Belum dibayar",
  partial: "Sebagian dibayar",
  paid: "Lunas",
};

/** Nada StatusBadge per status pengajuan. */
export const NADA_STATUS = {
  draft: "neutral",
  pic_confirm: "warn",
  hcga_review: "warn",
  vp_review: "warn",
  director_review: "warn",
  approved: "success",
  processing: "info",
  completed: "success",
  rejected: "danger",
  cancelled: "neutral",
};

/** Rp penuh tanpa desimal: 2100000 -> "Rp2.100.000". */
export function rupiah(n) {
  if (n === null || n === undefined) return "—";
  return `Rp${Math.round(Number(n)).toLocaleString("id-ID")}`;
}

/** Tanggal ISO (YYYY-MM-DD) -> "21 Nov 2026". */
export function tanggal(iso) {
  if (!iso) return "—";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${d} ${bulan[m - 1]} ${y}`;
}

export function rentangTanggal(mulai, selesai) {
  if (!mulai && !selesai) return "—";
  if (mulai === selesai) return tanggal(mulai);
  return `${tanggal(mulai)} – ${tanggal(selesai)}`;
}

/** Badge "Dikembalikan" untuk draf yang pernah dikembalikan (version > 1). */
export function pernahDikembalikan(p) {
  return p && p.status === "draft" && Number(p.version) > 1;
}

export const LABEL_KEPUTUSAN = {
  confirm: "Konfirmasi",
  forward: "Teruskan",
  approve: "Setujui",
  reject: "Tolak",
  return: "Kembalikan",
};
