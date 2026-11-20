/**
 * Raport OKR: menyusun PDF per anggota dan mengirimkannya lewat Direct Message.
 *
 * Berkas disimpan di storage lampiran DM dengan struktur:
 *   Raport/<Tahun>/<Bulan>/<Nama Anggota>/Rapor_Performa_<Bulan>_<Tahun>_<Nama>.pdf
 *
 * Nama berkas itulah yang dipakai sebagai attachment_name pada dm_messages,
 * sehingga rute unduh lampiran DM yang sudah ada langsung bisa melayaninya.
 */
import fs from "node:fs";
import path from "node:path";
import { db } from "../db/connection.js";
import { PdfSederhana } from "../lib/pdf-sederhana.js";
import { buildPerformanceRankings } from "./okr-performance.js";

const DM_DIR = path.resolve(process.cwd(), "uploads/dm-attachments");

const BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const WARNA = {
  flame: [0.91, 0.35, 0.05],
  teks: [0.09, 0.11, 0.15],
  redup: [0.42, 0.46, 0.52],
  garis: [0.86, 0.88, 0.91],
  latar: [0.965, 0.97, 0.98],
};

function infoPeriode(periode) {
  const nama = String(periode?.name || "");
  const dariNama = BULAN.find((b) => nama.toLowerCase().includes(b.toLowerCase()));
  const bulan = (periode?.month && BULAN.includes(String(periode.month)))
    ? String(periode.month)
    : dariNama || (periode?.start_date ? BULAN[new Date(periode.start_date).getMonth()] : BULAN[new Date().getMonth()]);
  const tahun = Number(periode?.year) || (periode?.start_date ? new Date(periode.start_date).getFullYear() : new Date().getFullYear());
  return { bulan, tahun };
}

/** Nama berkas: spasi jadi underscore, buang karakter yang tidak aman. */
export function namaFileRaport(periode, namaAnggota) {
  const { bulan, tahun } = infoPeriode(periode);
  const nama = String(namaAnggota || "Anggota").trim().replace(/\s+/g, "_").replace(/[^\w.-]+/g, "");
  return `Rapor_Performa_${bulan}_${tahun}_${nama}.pdf`;
}

/** Path relatif terhadap folder lampiran DM (juga jadi attachment_name). */
export function pathRaport(periode, namaAnggota) {
  const { bulan, tahun } = infoPeriode(periode);
  const folder = String(namaAnggota || "Anggota").trim().replace(/\s+/g, "_").replace(/[^\w.-]+/g, "");
  return path.posix.join("Raport", String(tahun), bulan, folder, namaFileRaport(periode, namaAnggota));
}

function angka(v, digit = 2) {
  return Number(v || 0).toLocaleString("id-ID", { maximumFractionDigits: digit });
}

/** Susun PDF raport satu anggota. */
export function susunRaportPdf({ periode, anggota, ranking, daftarKr = [] }) {
  const pdf = new PdfSederhana({ margin: 40 });
  const kiri = 40;
  const kanan = 555;
  const { bulan, tahun } = infoPeriode(periode);
  const tanggalCetak = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

  // ---- Kop
  pdf.kotak(0, 0, 595.28, 6, { isi: WARNA.flame });
  pdf.teks("NYALANESIA", kiri, 48, { ukuran: 9, tebal: true, warna: WARNA.redup });
  pdf.teks("Raport OKR", kiri, 74, { ukuran: 22, tebal: true, warna: WARNA.teks });
  pdf.teks(`${bulan} ${tahun} · dicetak ${tanggalCetak}`, kiri, 90, { ukuran: 9.5, warna: WARNA.redup });

  const capaian = Number(ranking?.performance_percent) || 0;
  pdf.teksKanan("CAPAIAN", kanan, 52, { ukuran: 8, tebal: true, warna: WARNA.redup });
  pdf.teksKanan(`${angka(capaian, 1)}%`, kanan, 76, { ukuran: 20, tebal: true, warna: WARNA.teks });
  pdf.teksKanan(ranking?.status_label || "Belum ada data", kanan, 90, { ukuran: 9, warna: WARNA.redup });

  pdf.garis(kiri, 104, kanan, 104, { warna: WARNA.garis, tebal: 1 });

  // ---- Identitas
  pdf.teks("IDENTITAS", kiri, 124, { ukuran: 8, tebal: true, warna: WARNA.redup });
  const identitas = [
    ["Nama Karyawan", anggota?.name || "-"],
    ["Jabatan", anggota?.jabatan || "-"],
    ["Job Level", anggota?.level || "-"],
    ["Departemen", anggota?.division_name || "-"],
  ];
  identitas.forEach(([label, nilai], i) => {
    const y = 142 + i * 16;
    pdf.teks(label, kiri, y, { ukuran: 9.5, warna: WARNA.redup });
    pdf.teks(`: ${nilai}`, kiri + 110, y, { ukuran: 9.5, tebal: true, warna: WARNA.teks });
  });

  // ---- Ringkasan
  const ringkas = [
    ["Total Bobot", angka(ranking?.total_bobot, 1)],
    ["Total Nilai", angka(ranking?.total_skor, 2)],
    ["Capaian", `${angka(capaian, 1)}%`],
    ["Predikat", ranking?.status_label || "-"],
  ];
  const lebarKotak = (kanan - kiri - 3 * 8) / 4;
  ringkas.forEach(([label, nilai], i) => {
    const x = kiri + i * (lebarKotak + 8);
    pdf.kotak(x, 212, lebarKotak, 44, { isi: WARNA.latar, garis: WARNA.garis });
    pdf.teks(label.toUpperCase(), x + 8, 227, { ukuran: 7, tebal: true, warna: WARNA.redup });
    pdf.teks(String(nilai), x + 8, 243, { ukuran: 12, tebal: true, warna: WARNA.teks });
  });

  // ---- Tabel per objective
  let y = 284;
  const kolom = { kr: kiri + 4, target: 360, hasil: 415, persen: 470, bobot: 512, status: kanan };

  const kelompok = new Map();
  (ranking?.key_results || []).forEach((kr) => {
    const nama = daftarKr.find((k) => k.id === kr.id)?.objective_name || "Objective";
    if (!kelompok.has(nama)) kelompok.set(nama, []);
    kelompok.get(nama).push(kr);
  });

  if (!kelompok.size) {
    pdf.teks("Belum ada Key Result pada periode ini.", kiri, y, { ukuran: 10, warna: WARNA.redup });
  }

  for (const [namaObj, daftar] of kelompok) {
    if (y > 740) {
      pdf.simpanHalaman();
      y = 60;
    }
    const bobotObj = daftar.reduce((n, k) => n + (Number(k.bobot) || 1), 0);
    const skorObj = daftar.reduce((n, k) => n + (Number(k.total_skor) || 0), 0);
    const persenObj = bobotObj ? (skorObj / bobotObj) * 100 : 0;

    pdf.teks(namaObj, kiri, y, { ukuran: 10.5, tebal: true, warna: WARNA.teks });
    pdf.teksKanan(`bobot ${angka(bobotObj, 1)} · ${angka(persenObj, 1)}%`, kanan, y, { ukuran: 8.5, warna: WARNA.redup });
    y += 14;

    pdf.kotak(kiri, y, kanan - kiri, 16, { isi: WARNA.latar });
    pdf.teks("KEY RESULT", kolom.kr, y + 11, { ukuran: 7, tebal: true, warna: WARNA.redup });
    pdf.teksKanan("TARGET", kolom.target, y + 11, { ukuran: 7, tebal: true, warna: WARNA.redup });
    pdf.teksKanan("CAPAIAN", kolom.hasil, y + 11, { ukuran: 7, tebal: true, warna: WARNA.redup });
    pdf.teksKanan("%", kolom.persen, y + 11, { ukuran: 7, tebal: true, warna: WARNA.redup });
    pdf.teksKanan("BOBOT", kolom.bobot, y + 11, { ukuran: 7, tebal: true, warna: WARNA.redup });
    pdf.teksKanan("STATUS", kolom.status, y + 11, { ukuran: 7, tebal: true, warna: WARNA.redup });
    y += 16;

    daftar.forEach((kr) => {
      if (y > 770) {
        pdf.simpanHalaman();
        y = 60;
      }
      const namaPendek = String(kr.name || "").length > 58 ? String(kr.name).slice(0, 57) + "…" : String(kr.name || "");
      pdf.teks(namaPendek, kolom.kr, y + 10, { ukuran: 8.5, warna: WARNA.teks });
      pdf.teksKanan(angka(kr.qty_target, 2), kolom.target, y + 10, { ukuran: 8.5, warna: WARNA.redup });
      pdf.teksKanan(angka(kr.qty_result, 2), kolom.hasil, y + 10, { ukuran: 8.5, warna: WARNA.teks });
      pdf.teksKanan(`${angka(kr.percent_final, 1)}%`, kolom.persen, y + 10, { ukuran: 8.5, tebal: true, warna: WARNA.teks });
      pdf.teksKanan(angka(kr.bobot, 1), kolom.bobot, y + 10, { ukuran: 8.5, warna: WARNA.redup });
      pdf.teksKanan(String(kr.monitoring || "-"), kolom.status, y + 10, { ukuran: 8, warna: WARNA.redup });
      y += 16;
      pdf.garis(kiri, y, kanan, y, { warna: WARNA.garis, tebal: 0.5 });
    });
    y += 12;
  }

  // ---- Catatan
  if (y > 745) {
    pdf.simpanHalaman();
    y = 60;
  }
  pdf.garis(kiri, y, kanan, y, { warna: WARNA.garis, tebal: 0.8 });
  pdf.teks("Nilai = %capaian × bobot. Capaian = total nilai ÷ total bobot.", kiri, y + 14, { ukuran: 8, warna: WARNA.redup });
  pdf.teks("Predikat mengikuti ambang performa yang berlaku pada OKR Monitoring.", kiri, y + 26, { ukuran: 8, warna: WARNA.redup });

  return pdf.buffer();
}

/** Cari percakapan antara dua anggota, buat bila belum ada. */
function percakapanAntara(a, b) {
  const ada = db
    .prepare(
      `SELECT id FROM dm_conversations
       WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)`
    )
    .get(a, b, b, a);
  if (ada) return ada.id;
  const id = "dmconv_" + Date.now() + Math.random().toString(36).slice(2, 6);
  db.prepare("INSERT INTO dm_conversations (id, user1_id, user2_id, created_at) VALUES (?, ?, ?, ?)")
    .run(id, a, b, Date.now());
  return id;
}

/**
 * Kirim raport periode tertentu ke seluruh anggota yang terdaftar di OKR
 * (anggota dengan minimal satu Key Result pada periode itu).
 */
export function kirimRaportPeriode({ periodeId, pengirim, anggotaId = null }) {
  const periode = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(periodeId);
  if (!periode) {
    const err = new Error("Periode tidak ditemukan");
    err.status = 400;
    throw err;
  }

  const { rankings } = buildPerformanceRankings(periodeId, {});
  const terkirim = [];
  const dilewati = [];

  // Bila anggotaId diisi, hanya anggota itu yang dikirimi.
  let target = rankings;
  if (anggotaId) {
    target = rankings.filter((r) => r.user_id === anggotaId);
    if (!target.length) {
      const err = new Error("Anggota ini tidak terdaftar pada OKR periode tersebut.");
      err.status = 400;
      throw err;
    }
  }

  const daftarKr = db
    .prepare(
      `SELECT kr.id, kr.name, kr.objective_id, obj.name as objective_name, kr.qty_target, kr.qty_result,
              kr.bobot, kr.capping_point, kr.tipe_okr, kr.monitoring, kr.checklist
       FROM okr_key_results kr
       JOIN okr_objectives obj ON obj.id = kr.objective_id
       WHERE obj.period_id = ?`
    )
    .all(periodeId);

  target.forEach((ranking) => {
    const anggota = db.prepare("SELECT * FROM members WHERE id = ?").get(ranking.user_id);
    if (!anggota) return;
    // Hanya anggota yang benar-benar punya KR pada periode ini.
    if (!ranking.key_results?.length) {
      dilewati.push(anggota.name);
      return;
    }
    // Tidak mengirim ke diri sendiri.
    if (anggota.id === pengirim?.id) {
      dilewati.push(`${anggota.name} (akun pengirim)`);
      return;
    }

    const relatif = pathRaport(periode, anggota.name);
    const absolut = path.join(DM_DIR, relatif);

    // Berkas yang sudah pernah dibuat dipakai ulang (tidak digenerate lagi),
    // dan penulisan selalu menimpa nama yang sama agar tidak menumpuk.
    let ukuran = 0;
    let dipakaiUlang = false;
    try {
      const info = fs.statSync(absolut);
      if (info.size > 0) {
        ukuran = info.size;
        dipakaiUlang = true;
      }
    } catch {
      /* belum ada */
    }

    if (!dipakaiUlang) {
      const pdf = susunRaportPdf({ periode, anggota, ranking, daftarKr });
      fs.mkdirSync(path.dirname(absolut), { recursive: true });
      fs.writeFileSync(absolut, pdf);
      ukuran = pdf.length;
    }

    const conversationId = percakapanAntara(pengirim.id, anggota.id);
    const pesanId = "dmmsg_" + Date.now() + Math.random().toString(36).slice(2, 6);
    const namaFile = namaFileRaport(periode, anggota.name);

    db.prepare(
      `INSERT INTO dm_messages
         (id, conversation_id, sender_id, message, created_at,
          attachment_name, attachment_original, attachment_mime, attachment_size)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      pesanId,
      conversationId,
      pengirim.id,
      `Raport OKR ${infoPeriode(periode).bulan} ${infoPeriode(periode).tahun} untuk ${anggota.name}.`,
      Date.now(),
      relatif,
      namaFile,
      "application/pdf",
      ukuran
    );

    terkirim.push({
      id: anggota.id,
      nama: anggota.name,
      file: relatif,
      ukuran,
      dipakai_ulang: dipakaiUlang,
    });
  });

  // Anggota yang sama sekali tidak punya KR pada periode ini (mis. staf baru
  // atau akun di luar OKR) tidak dikirimi raport — dilaporkan sebagai info.
  const terdaftar = new Set(rankings.map((r) => r.user_id));
  const tidakTerdaftar = db
    .prepare("SELECT id, name FROM members WHERE is_bot = 0 ORDER BY name")
    .all()
    .filter((m) => !terdaftar.has(m.id) && m.id !== pengirim?.id)
    .map((m) => m.name);

  return {
    periode: { id: periode.id, nama: periode.name, ...infoPeriode(periode) },
    terkirim,
    dilewati,
    tidak_terdaftar: tidakTerdaftar,
    total: terkirim.length,
  };
}
