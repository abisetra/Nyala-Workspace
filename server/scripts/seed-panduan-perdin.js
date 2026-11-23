/**
 * Terbitkan halaman panduan "Perjalanan Dinas" di Page Control.
 * Idempoten: bila slug sudah ada, isi tidak ditimpa.
 *
 * Jalankan di dalam container:
 *   docker exec nyala-api-local sh -c 'cd /app/server && node scripts/seed-panduan-perdin.js'
 */
import { db } from "../db/connection.js";
import { uid } from "../utils.js";

const SLUG = "perjalanan-dinas";

const ISI = `
<h2>Perjalanan Dinas</h2>
<p>Modul ini mengatur pengajuan perjalanan dinas, verifikasi biaya oleh HCGA,
persetujuan berjenjang, dan pembayaran oleh Finance. Buka menu
<strong>Perjalanan Dinas</strong> di sidebar.</p>

<h3>Alur singkat</h3>
<ol>
  <li><strong>Pengajuan</strong> — PIC (atau pembuat atas nama PIC) mengisi kegiatan,
      peserta, dan rincian biaya, lalu menekan <em>Ajukan</em>.</li>
  <li><strong>Konfirmasi PIC</strong> — hanya bila pengajuan dibuat orang lain atas nama PIC.</li>
  <li><strong>Verifikasi HCGA</strong> — nominal tiap baris diverifikasi; koreksi wajib beralasan.
      Nominal uang saku ditentukan HCGA, bukan PIC.</li>
  <li><strong>Persetujuan VP project</strong> — dilewati bila PIC adalah VP project itu sendiri.</li>
  <li><strong>Persetujuan akhir</strong> — approver final yang ditunjuk admin.</li>
  <li><strong>Proses &amp; pembayaran</strong> — HCGA mencatat realisasi, Finance mencatat transfer.</li>
  <li><strong>Selesai</strong> — setelah semua realisasi terisi dan transfer lunas.</li>
</ol>

<h3>Siapa boleh apa</h3>
<ul>
  <li><strong>PIC</strong> — membuat/mengubah draf, mengajukan, mengonfirmasi, meminta revisi.</li>
  <li><strong>HCGA (penanda HR)</strong> — memverifikasi biaya, mencatat realisasi, memproses.</li>
  <li><strong>Finance</strong> — mencatat pembayaran transfer dan membatalkannya (void).</li>
  <li><strong>Approver final</strong> — menyetujui tahap terakhir.</li>
  <li><strong>Peserta</strong> — hanya melihat penugasannya, tanpa nominal.</li>
</ul>

<h3>Catatan penting</h3>
<ul>
  <li>Nominal uang saku hanya terlihat oleh HCGA, Finance, dan approver final.</li>
  <li>Pengajuan yang sudah disetujui tidak bisa diubah langsung — gunakan
      <em>Revisi</em> agar versinya naik dan disetujui ulang.</li>
  <li>Persetujuan tidak boleh dilakukan oleh PIC atau pembuat pengajuan itu sendiri.</li>
</ul>
`;

function main() {
  const sekarang = Date.now();
  const admin = db
    .prepare("SELECT id FROM members WHERE is_admin = 1 AND is_bot = 0 ORDER BY id LIMIT 1")
    .get();

  // Slug mungkin sudah dipakai halaman lama yang statusnya draft/terhapus
  // (UNIQUE di slug berlaku untuk semua baris). Hidupkan kembali, jangan duplikasi.
  const sudah = db.prepare("SELECT id, deleted_at, status, in_sidebar FROM content_pages WHERE slug = ?").get(SLUG);
  if (sudah) {
    db.prepare(
      `UPDATE content_pages
          SET title = ?, excerpt = ?, content = ?, status = 'published', in_sidebar = 1,
              icon = '✈️', category = 'Panduan', deleted_at = NULL, updated_at = ?
        WHERE id = ?`
    ).run(
      "Perjalanan Dinas",
      "Alur pengajuan, verifikasi HCGA, persetujuan, dan pembayaran perjalanan dinas.",
      ISI.trim(),
      sekarang,
      sudah.id
    );
    console.log(
      `[seed-panduan-perdin] halaman "${SLUG}" dipulihkan & diterbitkan (${sudah.id})` +
        (sudah.deleted_at ? " — sebelumnya terhapus" : "")
    );
    return;
  }

  const id = `pg_${uid()}`;

  db.prepare(
    `INSERT INTO content_pages
       (id, slug, title, excerpt, content, status, in_sidebar, urutan, author_id, created_at, updated_at, icon, category)
     VALUES (?, ?, ?, ?, ?, 'published', 1, 5, ?, ?, ?, '✈️', 'Panduan')`
  ).run(
    id,
    SLUG,
    "Perjalanan Dinas",
    "Alur pengajuan, verifikasi HCGA, persetujuan, dan pembayaran perjalanan dinas.",
    ISI.trim(),
    admin?.id || null,
    sekarang,
    sekarang
  );

  console.log(`[seed-panduan-perdin] halaman dibuat: ${id}`);
}

main();
