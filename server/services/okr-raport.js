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
import { pdfDariHalaman } from "../lib/cetak-html.js";
import { buatZip } from "../lib/zip.js";
import { buildPerformanceRankings } from "./okr-performance.js";
import { createNotification } from "../routes/notifications.js";

const DM_DIR = path.resolve(process.cwd(), "uploads/dm-attachments");

const BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const WARNA = {
  flame: [0.91, 0.35, 0.05],
  // #111827 / #667085 / #EBEDF1 / #FAFBFC — sama dengan token tema terang
  teks: [0.067, 0.094, 0.153],
  redup: [0.4, 0.44, 0.52],
  garis: [0.922, 0.929, 0.945],
  latar: [0.98, 0.984, 0.988],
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

/** Salam sesuai jam setempat (WIB): pagi 5-11, siang 11-15, sore 15-18, malam 18-5. */
function salamWaktu(tanggal = new Date()) {
  let jam = Number(
    new Intl.DateTimeFormat("id-ID", {
      hour: "numeric",
      hour12: false,
      timeZone: process.env.TZ || "Asia/Jakarta",
    }).format(tanggal)
  );
  if (!Number.isFinite(jam)) jam = tanggal.getHours();
  if (jam >= 5 && jam < 11) return "Selamat Pagi";
  if (jam >= 11 && jam < 15) return "Selamat Siang";
  if (jam >= 15 && jam < 18) return "Selamat Sore";
  return "Selamat Malam";
}

function amanHtml(teks) {
  return String(teks ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const LABEL_MONITORING = {
  "kick off": "Kick Off",
  "on track": "On Track",
  problem: "Problem",
  tertinggal: "Tertinggal",
};

function labelMonitoring(nilai) {
  const k = String(nilai || "-").toLowerCase();
  return LABEL_MONITORING[k] || String(nilai || "-");
}

function angka(v, digit = 2) {
  return Number(v || 0).toLocaleString("id-ID", { maximumFractionDigits: digit });
}

// Naikkan versi bila tata letak berubah agar berkas lama dibuat ulang.
const RAPORT_VERSI = "Nyala-Raport-v6";

const LOGO_PATH = path.resolve(process.cwd(), "..", "client", "public", "apple-touch-icon.png");

function hexKeRgb(hex, cadangan = [0.09, 0.11, 0.15]) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return cadangan;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Susun PDF raport satu anggota — tata letak mengikuti halaman Raport OKR. */
export function susunRaportPdf({ periode, anggota, ranking, daftarKr = [], pengirimNama = "" }) {
  const pdf = new PdfSederhana({ margin: 46, producer: RAPORT_VERSI });
  const kiri = 46;
  const kanan = 549;
  const lebarIsi = kanan - kiri;
  const { bulan, tahun } = infoPeriode(periode);
  const tanggalCetak = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const capaian = Number(ranking?.performance_percent) || 0;
  const warnaStatus = hexKeRgb(ranking?.status_color, WARNA.teks);

  // ---- Kop (mengikuti kartu raport di halaman, tanpa bar warna)
  try {
    const logo = fs.readFileSync(LOGO_PATH);
    pdf.gambar(logo, kiri, 40, 34, 34);
  } catch {
    /* logo opsional */
  }
  const teksX = kiri + 44;
  pdf.teks("NYALANESIA", teksX, 48, { ukuran: 7, tebal: true, warna: WARNA.redup, jarak: 1.2 });
  pdf.teks("Raport OKR", teksX, 64, { ukuran: 12.5, tebal: true, warna: WARNA.teks });
  pdf.teks(`${periode?.name || `${bulan} ${tahun}`} · dicetak ${tanggalCetak}`, teksX, 77, {
    ukuran: 8.2,
    warna: WARNA.redup,
  });

  pdf.teksKanan("CAPAIAN", kanan, 48, { ukuran: 6.8, tebal: true, warna: WARNA.redup, jarak: 0.6 });
  pdf.teksKanan(`${angka(capaian, 1)}%`, kanan, 68, { ukuran: 16.5, tebal: true, warna: warnaStatus });
  pdf.teksKanan(ranking?.status_label || "Belum ada data", kanan, 80, {
    ukuran: 8,
    warna: ranking?.status_color ? warnaStatus : WARNA.redup,
  });

  pdf.garis(kiri, 96, kanan, 96, { warna: WARNA.garis, tebal: 0.8 });

  // ---- Identitas
  pdf.teks("IDENTITAS", kiri, 114, { ukuran: 7.5, tebal: true, warna: WARNA.redup, jarak: 0.5 });
  const identitas = [
    ["Nama Karyawan", anggota?.name || "—"],
    ["Jabatan", anggota?.jabatan || "—"],
    ["Job Level", anggota?.level || "—"],
    ["Departemen", anggota?.division_name || "—"],
  ];
  identitas.forEach(([label, nilai], i) => {
    const kolom = i % 2;
    const baris = Math.floor(i / 2);
    const x = kiri + kolom * (lebarIsi / 2);
    const y = 132 + baris * 16;
    pdf.teks(label, x, y, { ukuran: 9, warna: WARNA.redup });
    pdf.teks(`: ${String(nilai).slice(0, 32)}`, x + 74, y, { ukuran: 9, tebal: true, warna: WARNA.teks });
  });

  // ---- Kartu ringkasan (latar terang + garis tipis, sama seperti di layar)
  const ringkas = [
    ["TOTAL BOBOT", angka(ranking?.total_bobot, 1)],
    ["TOTAL NILAI", angka(ranking?.total_skor, 2)],
    ["CAPAIAN", `${angka(capaian, 1)}%`],
    ["PREDIKAT", ranking?.status_label || "—"],
  ];
  const celah = 8;
  const lebarKartu = (lebarIsi - 3 * celah) / 4;
  ringkas.forEach(([label, nilai], i) => {
    const x = kiri + i * (lebarKartu + celah);
    pdf.kotak(x, 166, lebarKartu, 42, { isi: WARNA.latar, garis: WARNA.garis, radius: 6 });
    pdf.teks(label, x + 9, 180, { ukuran: 6.4, tebal: true, warna: WARNA.redup, jarak: 0.35 });
    pdf.teks(String(nilai).slice(0, 22), x + 9, 197, { ukuran: 11.5, tebal: true, warna: WARNA.teks });
  });

  // ---- Kelompokkan KR per objective
  const kelompok = new Map();
  (ranking?.key_results || []).forEach((kr) => {
    const nama = daftarKr.find((k) => k.id === kr.id)?.objective_name || "Objective";
    if (!kelompok.has(nama)) kelompok.set(nama, []);
    kelompok.get(nama).push(kr);
  });

  let y = 230;
  const kolom = { kr: kiri + 6, target: 352, hasil: 392, persen: 424, bobot: 452, nilai: 486, status: kanan - 6 };

  if (!kelompok.size) {
    pdf.teks("Belum ada Key Result pada periode ini.", kiri, y, { ukuran: 9.5, warna: WARNA.redup });
  }

  for (const [namaObj, daftar] of kelompok) {
    if (y > 730) {
      pdf.simpanHalaman();
      y = 48;
    }
    // KR N/A (target 0) tidak ikut bobot maupun persen objective.
    const daftarBerlaku = daftar.filter((k) => !k.tidak_berlaku);
    const bobotObj = daftarBerlaku.reduce((n, k) => n + (Number(k.bobot) || 1), 0);
    const skorObj = daftarBerlaku.reduce((n, k) => n + (Number(k.total_skor) || 0), 0);
    const persenObj = bobotObj ? (skorObj / bobotObj) * 100 : 0;

    pdf.teks(String(namaObj).slice(0, 68), kiri, y, { ukuran: 10, tebal: true, warna: WARNA.teks });
    pdf.teksKanan(`bobot ${angka(bobotObj, 1)} · ${angka(persenObj, 2)}%`, kanan, y, {
      ukuran: 8,
      warna: WARNA.redup,
    });
    y += 8;

    pdf.kotak(kiri, y, lebarIsi, 17, { isi: WARNA.latar, radius: 3 });
    pdf.teks("Key Result", kolom.kr, y + 11.4, { ukuran: 6.6, tebal: true, warna: WARNA.redup, jarak: 0.25 });
    ["Target", "Capaian", "%", "Bobot", "Nilai"].forEach((judul, i) => {
      const x = [kolom.target, kolom.hasil, kolom.persen, kolom.bobot, kolom.nilai][i];
      pdf.teksKanan(judul, x, y + 11.4, { ukuran: 6.6, tebal: true, warna: WARNA.redup, jarak: 0.25 });
    });
    pdf.teksKanan("Status", kolom.status, y + 11.4, { ukuran: 6.6, tebal: true, warna: WARNA.redup, jarak: 0.25 });
    y += 17;

    daftar.forEach((kr) => {
      if (y > 762) {
        pdf.simpanHalaman();
        y = 48;
      }
      const namaPendek = String(kr.name || "").length > 52 ? String(kr.name).slice(0, 51) + "…" : String(kr.name || "");
      pdf.teks(namaPendek, kolom.kr, y + 11.5, { ukuran: 8.4, warna: WARNA.teks });
      pdf.teksKanan(angka(kr.qty_target, 2), kolom.target, y + 11.5, { ukuran: 8.4, warna: WARNA.teks });
      pdf.teksKanan(angka(kr.qty_result, 2), kolom.hasil, y + 11.5, { ukuran: 8.4, warna: WARNA.teks });
      const na = !!kr.tidak_berlaku;
      pdf.teksKanan(na ? "—" : `${angka(kr.percent_final, 2)}%`, kolom.persen, y + 11.5, { ukuran: 8.4, tebal: true, warna: WARNA.teks });
      pdf.teksKanan(angka(kr.bobot, 1), kolom.bobot, y + 11.5, { ukuran: 8.4, warna: na ? WARNA.redup : WARNA.teks });
      pdf.teksKanan(na ? "—" : angka(kr.total_skor, 2), kolom.nilai, y + 11.5, { ukuran: 8.4, warna: WARNA.teks });
      pdf.teksKanan(na ? "N/A" : labelMonitoring(kr.monitoring), kolom.status, y + 11.5, { ukuran: 7.4, warna: WARNA.redup });
      y += 16;
      pdf.garis(kiri, y, kanan, y, { warna: WARNA.garis, tebal: 0.4 });
    });
    y += 14;
  }

  // ---- Catatan + tanda tangan
  if (y > 700) {
    pdf.simpanHalaman();
    y = 48;
  }
  pdf.garis(kiri, y + 4, kanan, y + 4, { warna: WARNA.garis, tebal: 0.6 });
  pdf.teks("Nilai = %capaian × bobot. Capaian = total nilai ÷ total bobot.", kiri, y + 18, {
    ukuran: 7.4,
    warna: WARNA.redup,
  });
  pdf.teks("Predikat mengikuti ambang performa yang berlaku pada OKR Monitoring.", kiri, y + 29, {
    ukuran: 7.4,
    warna: WARNA.redup,
  });

  const ttdX = kanan - 150;
  pdf.teks("Diperiksa oleh", ttdX, y + 18, { ukuran: 7.4, warna: WARNA.redup });
  pdf.garis(ttdX, y + 56, kanan, y + 56, { warna: WARNA.garis, tebal: 0.5 });
  pdf.teksTengah(pengirimNama || "—", ttdX + 75, y + 68, { ukuran: 8.2, tebal: true, warna: WARNA.teks });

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
export async function kirimRaportPeriode({ periodeId, pengirim, anggotaId = null, cookieHeader = "" }) {
  const periode = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(periodeId);
  if (!periode) {
    const err = new Error("Periode tidak ditemukan");
    err.status = 400;
    throw err;
  }

  const { rankings } = buildPerformanceRankings(periodeId, { sertakanDireksi: true });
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

  const prosesSatu = async (ranking) => {
    const anggota = db.prepare("SELECT * FROM members WHERE id = ?").get(ranking.user_id);
    if (!anggota) return;
    // Hanya anggota yang benar-benar punya KR atau Objective pada periode ini.
    if (!ranking.key_results?.length && !ranking.objectives?.length) {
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
      const penanda = fs.readFileSync(absolut + ".versi", "utf8").trim();
      // Hanya berkas hasil cetak Chromium yang dipakai ulang; PDF cadangan
      // atau versi lama harus dibuat ulang agar logo/tema ikut terbarui.
      const isi = fs.readFileSync(absolut).toString("latin1");
      if (info.size > 0 && penanda === RAPORT_VERSI && isi.includes("Skia/PDF")) {
        ukuran = info.size;
        dipakaiUlang = true;
      }
    } catch {
      /* belum ada atau versi lama */
    }

    if (!dipakaiUlang) {
      const basis = process.env.CETAK_URL_BASE || "http://127.0.0.1:5170";
      const urlCetak =
        `${basis}/?cetak=1` +
        `&period=${encodeURIComponent(periode.id)}&member=${encodeURIComponent(anggota.id)}` +
        `#raport-okr`;

      // Utamakan cetak lewat Chromium supaya hasilnya sama dengan menu
      // Raport OKR; generator sederhana hanya dipakai bila Chromium gagal.
      let pdf = await pdfDariHalaman({ url: urlCetak, cookieHeader });
      const lewatCetak = !!pdf;
      if (!pdf) {
        pdf = susunRaportPdf({ periode, anggota, ranking, daftarKr, pengirimNama: pengirim?.name || "" });
      }
      fs.mkdirSync(path.dirname(absolut), { recursive: true });
      fs.writeFileSync(absolut, pdf);
      // Berkas cadangan (bukan hasil Chromium) sengaja tidak ditandai versi
      // final supaya percobaan berikutnya tetap mencetak ulang.
      fs.writeFileSync(absolut + ".versi", lewatCetak ? RAPORT_VERSI : `${RAPORT_VERSI}-cadangan`);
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

    // Notifikasi di aplikasi: nama penerima ditebalkan, isi mengikuti format
    // yang dipakai Human Capital saat mengirim raport.
    const { bulan: bulanRaport, tahun: tahunRaport } = infoPeriode(periode);
    try {
      createNotification(
        anggota.id,
        "dm",
        `${salamWaktu()}, **${anggota.name}**`,
        `Rapor Performa ${bulanRaport} ${tahunRaport} sudah tersedia, silahkan cek pesan dari Human Capital.`,
        "dm"
      );
    } catch (e) {
      console.error("[raport] gagal membuat notifikasi:", e.message);
    }

    terkirim.push({
      id: anggota.id,
      nama: anggota.name,
      file: relatif,
      ukuran,
      dipakai_ulang: dipakaiUlang,
    });
  };

  // Cetak berjalan di Chromium (~7 detik per anggota): kerjakan tiga sekaligus
  // supaya pengiriman massal selesai dalam hitungan puluhan detik, bukan menit.
  let kursor = 0;
  const pekerja = async () => {
    while (kursor < target.length) {
      const ke = kursor;
      kursor += 1;
      await prosesSatu(target[ke]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, target.length) }, () => pekerja()));

  // Anggota yang sama sekali tidak punya KR pada periode ini (mis. staf baru
  // atau akun di luar OKR) tidak dikirimi raport — dilaporkan sebagai info.
  const terdaftar = new Set(rankings.map((r) => r.user_id));
  const tidakTerdaftar = db
    .prepare("SELECT id, name FROM members WHERE is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1 ORDER BY name")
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

/**
 * Susun raport PDF semua anggota pada satu periode, dibungkus satu ZIP.
 * Dipakai tombol "Unduh semua raport".
 */
/** Cap waktu untuk nama berkas ZIP: 20261201-1930 (waktu lokal server). */
function capWaktu(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
}

export async function susunSemuaRaportZip({ periodeId, pengirimNama = "", cookieHeader = "", onProgres = null }) {
  const periode = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(periodeId);
  if (!periode) {
    const err = new Error("Periode tidak ditemukan");
    err.status = 400;
    throw err;
  }

  const { rankings } = buildPerformanceRankings(periodeId, { sertakanDireksi: true });
  const basis = process.env.CETAK_URL_BASE || "http://127.0.0.1:5170";
  const berkas = [];
  const dipakai = new Set();

  for (const ranking of rankings) {
    const anggota = db.prepare("SELECT * FROM members WHERE id = ?").get(ranking.user_id) || {};
    const daftarKr = ranking.key_results || [];
    if (!daftarKr.length) continue;

    // Cetak lewat Chromium supaya hasilnya identik dengan menu Raport OKR
    // (satu per satu). Generator sederhana hanya jadi cadangan.
    const urlCetak =
      `${basis}/?cetak=1&period=${encodeURIComponent(periode.id)}` +
      `&member=${encodeURIComponent(anggota.id || ranking.user_id)}#raport-okr`;
    let pdf = null;
    try {
      pdf = await pdfDariHalaman({ url: urlCetak, cookieHeader });
    } catch {
      pdf = null;
    }
    if (!pdf) {
      // Terlihat di `docker logs` bila suatu saat Chromium gagal, supaya tidak
      // diam-diam menghasilkan PDF dengan tampilan berbeda.
      console.warn(
        `[raport] cetak Chromium gagal untuk ${anggota.name || ranking.user_id}; memakai generator cadangan`
      );
      pdf = susunRaportPdf({ periode, anggota, ranking, daftarKr, pengirimNama });
    }

    let nama = namaFileRaport(periode, anggota.name || ranking.user_name || ranking.user_id);
    if (dipakai.has(nama)) {
      const titik = nama.toLowerCase().lastIndexOf(".pdf");
      nama = `${nama.slice(0, titik)} (${ranking.user_id})${nama.slice(titik)}`;
    }
    dipakai.add(nama);
    berkas.push({ nama, data: pdf });
    if (onProgres) onProgres(berkas.length, rankings.length);
  }

  return {
    zip: buatZip(berkas),
    jumlah: berkas.length,
    nama: `Raport_OKR_${String(periode.month || "").replace(/\s+/g, "_")}_${periode.year || ""}_${capWaktu()}.zip`,
  };
}
