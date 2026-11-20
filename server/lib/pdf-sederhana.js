/**
 * Pembuat PDF minimal tanpa dependensi (untuk raport OKR).
 * Mendukung teks Helvetica, garis, kotak (termasuk sudut membulat), dan gambar PNG.
 */
import zlib from "node:zlib";

const LEBAR_A4 = 595.28;
const TINGGI_A4 = 841.89;

function esc(teks) {
  return String(teks ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function perkiraanLebar(teks, ukuran, tebal = false) {
  const faktor = tebal ? 0.552 : 0.5;
  return String(teks ?? "").length * ukuran * faktor;
}

/** Decode PNG 8-bit (color type 2/6) menjadi RGB dengan latar putih. */
export function pngKeRgb(png) {
  if (png.readUInt32BE(0) !== 0x89504e47) throw new Error("Bukan berkas PNG");
  let pos = 8;
  let lebar = 0;
  let tinggi = 0;
  let kedalaman = 8;
  let tipe = 6;
  const idat = [];

  while (pos < png.length) {
    const panjang = png.readUInt32BE(pos);
    const jenis = png.toString("ascii", pos + 4, pos + 8);
    const data = png.subarray(pos + 8, pos + 8 + panjang);
    if (jenis === "IHDR") {
      lebar = data.readUInt32BE(0);
      tinggi = data.readUInt32BE(4);
      kedalaman = data[8];
      tipe = data[9];
      if (data[12] !== 0) throw new Error("PNG interlace belum didukung");
    } else if (jenis === "IDAT") {
      idat.push(data);
    } else if (jenis === "IEND") {
      break;
    }
    pos += 12 + panjang;
  }

  if (kedalaman !== 8 || (tipe !== 2 && tipe !== 6)) {
    throw new Error("Hanya PNG 8-bit RGB/RGBA yang didukung");
  }

  const mentah = zlib.inflateSync(Buffer.concat(idat));
  const kanal = tipe === 6 ? 4 : 3;
  const baris = lebar * kanal;
  const hasil = Buffer.alloc(lebar * tinggi * 3);

  let sebelumnya = Buffer.alloc(baris);
  for (let y = 0; y < tinggi; y += 1) {
    const filter = mentah[y * (baris + 1)];
    const isi = mentah.subarray(y * (baris + 1) + 1, y * (baris + 1) + 1 + baris);
    const kini = Buffer.alloc(baris);
    for (let x = 0; x < baris; x += 1) {
      const a = x >= kanal ? kini[x - kanal] : 0;
      const b = sebelumnya[x];
      const c = x >= kanal ? sebelumnya[x - kanal] : 0;
      let nilai = isi[x];
      if (filter === 1) nilai += a;
      else if (filter === 2) nilai += b;
      else if (filter === 3) nilai += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        nilai += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      kini[x] = nilai & 0xff;
    }
    sebelumnya = kini;

    for (let x = 0; x < lebar; x += 1) {
      const i = x * kanal;
      const alfa = kanal === 4 ? kini[i + 3] / 255 : 1;
      const j = (y * lebar + x) * 3;
      hasil[j] = Math.round(kini[i] * alfa + 255 * (1 - alfa));
      hasil[j + 1] = Math.round(kini[i + 1] * alfa + 255 * (1 - alfa));
      hasil[j + 2] = Math.round(kini[i + 2] * alfa + 255 * (1 - alfa));
    }
  }

  return { lebar, tinggi, data: hasil };
}

export class PdfSederhana {
  constructor({ lebar = LEBAR_A4, tinggi = TINGGI_A4, margin = 40, producer = "Nyala-Raport-v2" } = {}) {
    this.producer = producer;
    this.lebar = lebar;
    this.tinggi = tinggi;
    this.margin = margin;
    this.halaman = [];
    this.gambarTerdaftar = [];
    this.baru();
  }

  baru() {
    this.isi = [];
  }

  teks(isi, x, y, { ukuran = 10, tebal = false, warna = [0, 0, 0], jarak = 0 } = {}) {
    const yy = this.tinggi - y;
    const tc = jarak ? ` ${jarak.toFixed(2)} Tc` : "";
    this.isi.push(
      `${warna[0]} ${warna[1]} ${warna[2]} rg BT /${tebal ? "F2" : "F1"} ${ukuran} Tf${tc} 1 0 0 1 ${x.toFixed(2)} ${yy.toFixed(2)} Tm (${esc(isi)}) Tj ET`
    );
    return this;
  }

  teksKanan(isi, xKanan, y, opsi = {}) {
    const dasar = perkiraanLebar(isi, opsi.ukuran ?? 10, opsi.tebal);
    const lebar = dasar + (opsi.jarak || 0) * Math.max(0, String(isi).length - 1);
    return this.teks(isi, Math.max(this.margin, xKanan - lebar), y, opsi);
  }

  teksTengah(isi, xTengah, y, opsi = {}) {
    const lebar = perkiraanLebar(isi, opsi.ukuran ?? 10, opsi.tebal);
    return this.teks(isi, xTengah - lebar / 2, y, opsi);
  }

  kotak(x, y, w, h, { isi = null, garis = null, tebal = 0.6, radius = 0 } = {}) {
    const yy = this.tinggi - y - h;
    if (isi) {
      this.isi.push(`${isi[0]} ${isi[1]} ${isi[2]} rg`);
      if (radius > 0) this._kotakBulat(x, yy, w, h, radius, "f");
      else this.isi.push(`${x} ${yy} ${w} ${h} re f`);
    }
    if (garis) {
      this.isi.push(`${garis[0]} ${garis[1]} ${garis[2]} RG ${tebal} w`);
      if (radius > 0) this._kotakBulat(x, yy, w, h, radius, "S");
      else this.isi.push(`${x} ${yy} ${w} ${h} re S`);
    }
    return this;
  }

  _kotakBulat(x, y, w, h, r, mode) {
    const k = 0.5523 * r;
    this.isi.push(
      `${x + r} ${y} m ${x + w - r} ${y} l ` +
        `${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r} c ` +
        `${x + w} ${y + h - r} l ` +
        `${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h} c ` +
        `${x + r} ${y + h} l ` +
        `${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r} c ` +
        `${x} ${y + r} l ` +
        `${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y} c ${mode}`
    );
  }

  garis(x1, y1, x2, y2, { warna = [0.85, 0.87, 0.9], tebal = 0.6 } = {}) {
    this.isi.push(
      `${warna[0]} ${warna[1]} ${warna[2]} RG ${tebal} w ${x1.toFixed(2)} ${(this.tinggi - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.tinggi - y2).toFixed(2)} l S`
    );
    return this;
  }

  /** Gambar PNG; y = jarak dari atas halaman. */
  gambar(png, x, y, w, h) {
    const { lebar, tinggi, data } = pngKeRgb(png);
    const nama = `Im${this.gambarTerdaftar.length + 1}`;
    this.gambarTerdaftar.push({ nama, lebar, tinggi, data });
    const yy = this.tinggi - y - h;
    this.isi.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${yy.toFixed(2)} cm /${nama} Do Q`);
    return this;
  }

  simpanHalaman() {
    this.halaman.push(this.isi.join("\n"));
    this.isi = [];
  }

  buffer() {
    if (this.isi.length) this.simpanHalaman();

    const objek = [];
    const tambah = (isi) => {
      objek.push(isi);
      return objek.length;
    };

    const katalogId = tambah("<< /Type /Catalog /Pages 2 0 R >>");
    const halamanId = tambah("");
    const fontBiasaId = tambah("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const fontTebalId = tambah("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

    const petaGambar = {};
    this.gambarTerdaftar.forEach((g) => {
      const terkompresi = zlib.deflateSync(g.data);
      const id = tambah(
        `<< /Type /XObject /Subtype /Image /Width ${g.lebar} /Height ${g.tinggi} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${terkompresi.length} >>\n` +
          `stream\n${terkompresi.toString("latin1")}\nendstream`
      );
      petaGambar[g.nama] = id;
    });

    const xobject = Object.keys(petaGambar).length
      ? `/XObject << ${Object.entries(petaGambar).map(([n, i]) => `/${n} ${i} 0 R`).join(" ")} >> `
      : "";

    const halamanIds = [];
    this.halaman.forEach((stream) => {
      const kontenId = tambah(
        `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`
      );
      const id = tambah(
        `<< /Type /Page /Parent ${halamanId} 0 R /MediaBox [0 0 ${this.lebar} ${this.tinggi}] ` +
          `/Resources << /Font << /F1 ${fontBiasaId} 0 R /F2 ${fontTebalId} 0 R >> ${xobject}>> ` +
          `/Contents ${kontenId} 0 R >>`
      );
      halamanIds.push(id);
    });

    objek[halamanId - 1] =
      `<< /Type /Pages /Kids [${halamanIds.map((i) => `${i} 0 R`).join(" ")}] /Count ${halamanIds.length} >>`;

    const infoId = tambah(
      `<< /Producer (${this.producer || "Nyala-Raport-v2"}) /Creator (Nyala Workspace) /CreationDate (D:${new Date()
        .toISOString()
        .replace(/[-:T]/g, "")
        .slice(0, 14)}Z) >>`
    );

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
      `trailer\n<< /Size ${objek.length + 1} /Root ${katalogId} 0 R /Info ${infoId} 0 R >>\n` +
      `startxref\n${xrefPos}\n%%EOF\n`;

    return Buffer.from(keluaran, "latin1");
  }
}

export const UKURAN_A4 = { lebar: LEBAR_A4, tinggi: TINGGI_A4 };
