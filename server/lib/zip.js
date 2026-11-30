/**
 * Penulis ZIP minimal (metode "store", tanpa kompresi) — cukup untuk
 * menggabungkan beberapa PDF menjadi satu unduhan.
 *
 * Kenapa tidak memakai paket pihak ketiga: repo ini hanya memakai dependensi
 * yang benar-benar perlu, dan menambah `archiver` (beserta tree-nya) untuk satu
 * fitur unduhan terasa berlebihan. PDF sudah terkompresi internal, jadi store
 * tidak banyak merugikan ukuran.
 */
const TABEL_CRC = (() => {
  const tabel = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabel[i] = c >>> 0;
  }
  return tabel;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = TABEL_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {{nama: string, data: Buffer}[]} berkas
 * @returns {Buffer} isi berkas .zip
 */
export function buatZip(berkas) {
  const bagian = [];
  const pusat = [];
  let offset = 0;

  for (const f of berkas) {
    const nama = Buffer.from(f.nama, "utf8");
    const data = f.data;
    const crc = crc32(data);

    const lokal = Buffer.alloc(30);
    lokal.writeUInt32LE(0x04034b50, 0); // signature
    lokal.writeUInt16LE(20, 4); // versi minimum
    lokal.writeUInt16LE(0x0800, 6); // flag: nama UTF-8
    lokal.writeUInt16LE(0, 8); // metode: store
    lokal.writeUInt16LE(0, 10); // waktu
    lokal.writeUInt16LE(0, 12); // tanggal
    lokal.writeUInt32LE(crc, 14);
    lokal.writeUInt32LE(data.length, 18);
    lokal.writeUInt32LE(data.length, 22);
    lokal.writeUInt16LE(nama.length, 26);
    lokal.writeUInt16LE(0, 28);
    bagian.push(lokal, nama, data);

    const pusatSatu = Buffer.alloc(46);
    pusatSatu.writeUInt32LE(0x02014b50, 0);
    pusatSatu.writeUInt16LE(20, 4); // versi pembuat
    pusatSatu.writeUInt16LE(20, 6); // versi minimum
    pusatSatu.writeUInt16LE(0x0800, 8);
    pusatSatu.writeUInt16LE(0, 10);
    pusatSatu.writeUInt16LE(0, 12);
    pusatSatu.writeUInt16LE(0, 14);
    pusatSatu.writeUInt32LE(crc, 16);
    pusatSatu.writeUInt32LE(data.length, 20);
    pusatSatu.writeUInt32LE(data.length, 24);
    pusatSatu.writeUInt16LE(nama.length, 28);
    pusatSatu.writeUInt16LE(0, 30); // extra
    pusatSatu.writeUInt16LE(0, 32); // komentar
    pusatSatu.writeUInt16LE(0, 34); // disk
    pusatSatu.writeUInt16LE(0, 36); // atribut internal
    pusatSatu.writeUInt32LE(0, 38); // atribut eksternal
    pusatSatu.writeUInt32LE(offset, 42);
    pusat.push(pusatSatu, nama);

    offset += 30 + nama.length + data.length;
  }

  const ukuranPusat = pusat.reduce((n, b) => n + b.length, 0);
  const akhir = Buffer.alloc(22);
  akhir.writeUInt32LE(0x06054b50, 0);
  akhir.writeUInt16LE(0, 4);
  akhir.writeUInt16LE(0, 6);
  akhir.writeUInt16LE(berkas.length, 8);
  akhir.writeUInt16LE(berkas.length, 10);
  akhir.writeUInt32LE(ukuranPusat, 12);
  akhir.writeUInt32LE(offset, 16);
  akhir.writeUInt16LE(0, 20);

  return Buffer.concat([...bagian, ...pusat, akhir]);
}
