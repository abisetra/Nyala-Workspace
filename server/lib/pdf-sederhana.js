/**
 * Pembuat PDF minimal tanpa dependensi (untuk raport OKR).
 * Hanya mendukung teks Helvetica, garis, dan kotak — cukup untuk raport
 * tabel sederhana, dan aman dijalankan tanpa paket tambahan.
 */

const LEBAR_A4 = 595.28;
const TINGGI_A4 = 841.89;

/** Escape karakter khusus di string PDF. */
function esc(teks) {
  return String(teks ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/** Perkiraan lebar teks (Helvetica) — cukup akurat untuk rata kanan. */
function perkiraanLebar(teks, ukuran, tebal = false) {
  const faktor = tebal ? 0.55 : 0.5;
  return String(teks ?? "").length * ukuran * faktor;
}

export class PdfSederhana {
  constructor({ lebar = LEBAR_A4, tinggi = TINGGI_A4, margin = 40 } = {}) {
    this.lebar = lebar;
    this.tinggi = tinggi;
    this.margin = margin;
    this.halaman = [];
    this.baru();
  }

  baru() {
    this.isi = [];
  }

  /** y dihitung dari ATAS halaman. */
  teks(isi, x, y, { ukuran = 10, tebal = false, warna = [0, 0, 0] } = {}) {
    const yy = this.tinggi - y;
    this.isi.push(
      `${warna[0]} ${warna[1]} ${warna[2]} rg BT /${tebal ? "F2" : "F1"} ${ukuran} Tf 1 0 0 1 ${x.toFixed(2)} ${yy.toFixed(2)} Tm (${esc(isi)}) Tj ET`
    );
    return this;
  }

  /** Teks rata kanan pada koordinat x (tepi kanan). */
  teksKanan(isi, xKanan, y, opsi = {}) {
    const lebar = perkiraanLebar(isi, opsi.ukuran ?? 10, opsi.tebal);
    return this.teks(isi, Math.max(this.margin, xKanan - lebar), y, opsi);
  }

  kotak(x, y, w, h, { isi = null, garis = null, tebal = 0.6 } = {}) {
    const yy = this.tinggi - y - h;
    if (isi) this.isi.push(`${isi[0]} ${isi[1]} ${isi[2]} rg ${x} ${yy} ${w} ${h} re f`);
    if (garis) {
      this.isi.push(
        `${garis[0]} ${garis[1]} ${garis[2]} RG ${tebal} w ${x} ${yy} ${w} ${h} re S`
      );
    }
    return this;
  }

  garis(x1, y1, x2, y2, { warna = [0.85, 0.87, 0.9], tebal = 0.6 } = {}) {
    this.isi.push(
      `${warna[0]} ${warna[1]} ${warna[2]} RG ${tebal} w ${x1} ${(this.tinggi - y1).toFixed(2)} m ${x2} ${(this.tinggi - y2).toFixed(2)} l S`
    );
    return this;
  }

  simpanHalaman() {
    this.halaman.push(this.isi.join("\n"));
    this.isi = [];
  }

  /** Bangun buffer PDF. */
  buffer() {
    if (this.isi.length) this.simpanHalaman();

    const objek = [];
    const tambah = (isi) => {
      objek.push(isi);
      return objek.length; // nomor objek (1-based)
    };

    const katalogId = tambah("<< /Type /Catalog /Pages 2 0 R >>");
    const halamanId = tambah(""); // diisi setelah id halaman diketahui
    const fontBiasaId = tambah("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const fontTebalId = tambah("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

    const halamanIds = [];
    this.halaman.forEach((stream) => {
      const kontenId = tambah(
        `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`
      );
      const id = tambah(
        `<< /Type /Page /Parent ${halamanId} 0 R /MediaBox [0 0 ${this.lebar} ${this.tinggi}] ` +
          `/Resources << /Font << /F1 ${fontBiasaId} 0 R /F2 ${fontTebalId} 0 R >> >> ` +
          `/Contents ${kontenId} 0 R >>`
      );
      halamanIds.push(id);
    });

    objek[halamanId - 1] =
      `<< /Type /Pages /Kids [${halamanIds.map((i) => `${i} 0 R`).join(" ")}] /Count ${halamanIds.length} >>`;

    let keluaran = "%PDF-1.4\n";
    const offset = [];
    objek.forEach((isi, i) => {
      offset.push(Buffer.byteLength(keluaran, "latin1"));
      keluaran += `${i + 1} 0 obj\n${isi}\nendobj\n`;
    });

    const xrefPos = Buffer.byteLength(keluaran, "latin1");
    keluaran += `xref\n0 ${objek.length + 1}\n0000000000 65535 f \n`;
    offset.forEach((o) => {
      keluaran += `${String(o).padStart(10, "0")} 00000 n \n`;
    });
    keluaran +=
      `trailer\n<< /Size ${objek.length + 1} /Root ${katalogId} 0 R >>\n` +
      `startxref\n${xrefPos}\n%%EOF\n`;

    return Buffer.from(keluaran, "latin1");
  }
}

export const UKURAN_A4 = { lebar: LEBAR_A4, tinggi: TINGGI_A4 };
