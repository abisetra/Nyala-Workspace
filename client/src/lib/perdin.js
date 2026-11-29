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

export const LABEL_AKSI = {
  create: "Membuat draf pengajuan",
  update_draft: "Memperbarui draf",
  delete_draft: "Menghapus draf",
  submit: "Mengirim pengajuan",
  pic_confirm: "Konfirmasi PIC",
  forward: "Meneruskan pengajuan",
  approve: "Menyetujui pengajuan",
  reject: "Menolak pengajuan",
  return: "Mengembalikan ke draf",
  cancel: "Membatalkan pengajuan",
  revise: "Mengajukan revisi",
  verify_cost: "Memverifikasi biaya",
  allowance_status: "Memperbarui kelayakan uang saku",
  booking_update: "Memperbarui rincian pemesanan",
  start_processing: "Mulai memproses perjalanan",
  actual_cost: "Mencatat realisasi biaya",
  payment_recorded: "Mencatat pembayaran transfer",
  payment_void: "Membatalkan pembayaran",
  attachment_added: "Menambahkan lampiran",
  complete: "Menyelesaikan perjalanan dinas",
  import: "Mengimpor data pengajuan",
};

/**
 * Parsing input nominal rupiah yang fleksibel:
 * - Menerima pemisah ribuan (titik/koma/spasi), mis. "3.576.600" -> 3576600.
 * - Menghapus angka nol di depan secara otomatis, mis. "0350000" -> 350000.
 */
export function parseNominal(nilai) {
  if (nilai === null || nilai === undefined) return 0;
  const digit = String(nilai).replace(/\D/g, "");
  if (!digit) return 0;
  const angka = parseInt(digit, 10);
  return Number.isFinite(angka) && angka >= 0 ? angka : 0;
}

/**
 * Format angka dengan pemisah ribuan titik (tanpa awalan "Rp"):
 * 3576600 -> "3.576.600", 0 -> "" (agar kolom tidak menampilkan nol menggantung saat diketik).
 */
export function formatRibuan(nilai, { tampilkanNol = false } = {}) {
  if (nilai === null || nilai === undefined || nilai === "") return "";
  const angka = typeof nilai === "number" ? Math.max(0, Math.round(nilai)) : parseNominal(nilai);
  if (angka === 0 && !tampilkanNol) return "";
  return angka.toLocaleString("id-ID");
}

/** Tarif makan per kali makan sesuai klasifikasi area & level jabatan anggota. */
export function tarifMakanPeserta(region, level, mealRates) {
  const area = mealRates?.[region] || mealRates?.["Luar Jawa–Bali"] || {};
  return Number(area[level] ?? area.Staff ?? 0);
}

/**
 * Deteksi hari Sabtu, Minggu, dan hari libur nasional (konfigurasi) pada rentang
 * perjalanan peserta. Mengembalikan daftar per peserta dan daftar ringkas.
 */
export function deteksiHariLiburDanAkhirPekan(peserta = [], holidays = [], namaDariId) {
  const setLibur = new Set(holidays || []);
  const perPeserta = {};
  const ringkas = [];

  for (const p of peserta || []) {
    const mulai = p.departure_date;
    const selesai = p.return_date;
    if (!mulai || !selesai || selesai < mulai) continue;

    const [y1, m1, d1] = String(mulai).split("-").map(Number);
    const [y2, m2, d2] = String(selesai).split("-").map(Number);
    if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) continue;

    const cursor = new Date(Date.UTC(y1, m1 - 1, d1));
    const akhir = new Date(Date.UTC(y2, m2 - 1, d2));
    const ditemukan = [];
    let guard = 0;

    while (cursor <= akhir && guard < 120) {
      guard += 1;
      const iso = cursor.toISOString().slice(0, 10);
      const hari = cursor.getUTCDay(); // 0 = Minggu, 6 = Sabtu
      const jenis = [];
      if (hari === 6) jenis.push("Sabtu");
      if (hari === 0) jenis.push("Minggu");
      if (setLibur.has(iso)) jenis.push("Libur");

      if (jenis.length) {
        ditemukan.push({ tanggal: iso, label: `${tanggal(iso)} (${jenis.join("/")})` });
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    if (ditemukan.length) {
      const mid = p.member_id;
      const nama = p.name || (namaDariId ? namaDariId(mid) : mid);
      perPeserta[mid] = ditemukan;
      ringkas.push({
        member_id: mid,
        name: nama,
        items: ditemukan,
      });
    }
  }

  return { perPeserta, ringkas };
}
