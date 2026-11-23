// Page Control — halaman konten (mirip blog) yang dikelola helpdesk/admin.
import { Router } from "express";
import { sanitasiHtml } from "../lib/sanitasi-html.js";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth, requireAdminOrHrOrPermission } from "../middleware/auth.js";

const router = Router();

// Pengelola halaman: admin/helpdesk/HR atau pemegang izin settings.edit
// (hasil plotting Level & Hak Akses).
// Admin/helpdesk/HR atau pemegang page_control.edit (Level & Hak Akses).
const hanyaPengelola = requireAdminOrHrOrPermission("page_control", "edit");

function uid() {
  return "pg_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function slugify(teks) {
  return String(teks || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Pastikan slug unik (kecuali untuk id yang sedang diedit). */
function slugUnik(slug, kecualiId = null) {
  let dasar = slugify(slug) || "halaman";
  let calon = dasar;
  let n = 2;
  while (
    db
      .prepare("SELECT id FROM content_pages WHERE slug = ? AND id <> ?")
      .get(calon, kecualiId || "")
  ) {
    calon = `${dasar}-${n}`;
    n += 1;
  }
  return calon;
}

/**
 * Lampiran harus selalu disimpan sebagai path relatif. Konten hasil paste
 * (mis. dari Google Docs di mesin developer) kadang membawa origin absolut
 * `http://localhost:5373/...`; saat halaman dibuka dari domain produksi,
 * browser akan meminta akses ke localhost (Private Network Access) lalu
 * permintaannya gagal 401 karena cookie sesi tidak ikut ke origin lain.
 */
/**
 * Isi halaman berupa HTML disanitasi (allowlist) saat disimpan DAN saat
 * dikirim, sehingga isi lama yang tersimpan sebelum 2.2.1 juga aman.
 * Isi Markdown (halaman lama tanpa tag) dibiarkan apa adanya.
 */
function bersihkanIsi(teks) {
  if (typeof teks !== "string" || !/<[a-z][\s\S]*>/i.test(teks)) return teks;
  return sanitasiHtml(teks);
}

function tautanLampiranNormal(teks) {
  if (typeof teks !== "string") return teks;
  return teks
    .replace(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=\/)/gi, "")
    .replace(/https?:\/\/workspace\.nyalanesia\.id(?=\/)/gi, "");
}

/**
 * Editor menyimpan tautan di `data-href` supaya tautan tidak terbuka saat
 * menyunting. Saat disimpan, tautan WAJIB kembali menjadi `href` agar bisa
 * diklik di halaman terbit (gambar/tombol/teks bertaut).
 */
function tautanNormal(html) {
  const teks = String(html || "");
  if (!teks.includes("data-href")) return teks;
  return teks
    .replace(/<a\b[^>]*>/gi, (tag) => {
      const cocok = tag.match(/\sdata-href="([^"]*)"/i);
      if (!cocok) return tag;
      const tanpaHref = tag.replace(/\shref="[^"]*"/gi, "");
      return tanpaHref.replace(/>$/, ` href="${cocok[1]}">`);
    })
    .replace(/<img\b[^>]*>/gi, (tag) => tag.replace(/\sdata-href="[^"]*"/gi, ""));
}

/** Pastikan kategori dengan nama ini ada di page_categories. */
function pastikanKategori(nama) {
  const bersihNama = String(nama || "").trim();
  if (!bersihNama) return null;
  const ada = db.prepare("SELECT id FROM page_categories WHERE name = ? COLLATE NOCASE").get(bersihNama);
  if (ada) return ada.id;
  const urut = (db.prepare("SELECT COALESCE(MAX(urutan),0)+1 AS n FROM page_categories").get() || {}).n || 1;
  const id = "pcat_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  db.prepare("INSERT INTO page_categories (id, name, urutan, created_at) VALUES (?,?,?,?)")
    .run(id, bersihNama, urut, Date.now());
  return id;
}

const bersih = (baris) => {
  let lampiran = [];
  try {
    lampiran = baris.attachments ? JSON.parse(baris.attachments) : [];
  } catch {
    lampiran = [];
  }
  let gayaJudul = {};
  try {
    gayaJudul = baris.title_style ? JSON.parse(baris.title_style) : {};
  } catch {
    gayaJudul = {};
  }
  return {
    ...baris,
    content: bersihkanIsi(tautanLampiranNormal(baris.content)),
    cover_url: tautanLampiranNormal(baris.cover_url),
    in_sidebar: Number(baris.in_sidebar) === 1,
    attachments: Array.isArray(lampiran) ? lampiran : [],
    title_style: gayaJudul && typeof gayaJudul === "object" ? gayaJudul : {},
  };
};

/* ------------------------------- publik -------------------------------- */

// Daftar halaman terbit (dipakai landing/blog).
router.get("/api/public/pages", (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, slug, title, excerpt, icon, category, cover_url, updated_at
         FROM content_pages WHERE status = 'published' AND deleted_at IS NULL
        ORDER BY urutan ASC, updated_at DESC`
    )
    .all();
  res.json(rows);
});

// Satu halaman terbit berdasarkan slug.
router.get("/api/public/pages/:slug", (req, res) => {
  const page = db
    .prepare("SELECT * FROM content_pages WHERE slug = ? AND status = 'published' AND deleted_at IS NULL")
    .get(req.params.slug);
  if (!page) return res.status(404).json({ error: "Halaman tidak ditemukan" });
  res.json(bersih(page));
});

/* ------------------------------ internal ------------------------------- */

// Halaman yang tampil di sidebar (untuk semua pengguna login).
router.get("/api/pages/sidebar", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.icon, p.category, p.urutan,
              COALESCE(c.urutan, 9999) AS category_urutan
         FROM content_pages p
         LEFT JOIN page_categories c ON c.name = p.category
        WHERE p.status = 'published' AND p.in_sidebar = 1 AND p.deleted_at IS NULL
        ORDER BY COALESCE(c.urutan, 9999) ASC, p.urutan ASC, p.title COLLATE NOCASE ASC`
    )
    .all();
  res.json(rows);
});

// Semua halaman (kelola) — helpdesk/admin.
router.get("/api/pages", requireAuth, hanyaPengelola, (req, res) => {
  const arsip = String(req.query.arsip || "") === "1";
  const rows = db
    .prepare(
      `SELECT p.*, m.name AS author_name
         FROM content_pages p LEFT JOIN members m ON m.id = p.author_id
        WHERE ${arsip ? "p.deleted_at IS NOT NULL" : "p.deleted_at IS NULL"}
        ORDER BY p.urutan ASC, p.updated_at DESC`
    )
    .all();
  res.json(rows.map(bersih));
});

// Pulihkan halaman dari sampah.
router.post("/api/pages/:id/pulihkan", requireAuth, hanyaPengelola, (req, res) => {
  const hasil = db
    .prepare("UPDATE content_pages SET deleted_at = NULL, updated_at = ? WHERE id = ?")
    .run(Date.now(), req.params.id);
  const halaman = db.prepare("SELECT title FROM content_pages WHERE id = ?").get(req.params.id);
  recordLog({
    actorId: req.user.id,
    action: "pulihkan",
    entityType: "page",
    entityId: req.params.id,
    entityName: halaman?.title || null,
    summary: `Memulihkan halaman "${halaman?.title || req.params.id}" dari sampah`,
  });
  res.json({ ok: true, dipulihkan: hasil.changes });
});

/* ------------------------------ kategori ------------------------------- */
// Daftar kategori + jumlah halaman.
router.get("/api/pages/categories", requireAuth, hanyaPengelola, (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.urutan,
              (SELECT COUNT(*) FROM content_pages p
                WHERE p.deleted_at IS NULL AND TRIM(p.category) = c.name) AS jumlah
         FROM page_categories c
        ORDER BY c.urutan ASC, c.name COLLATE NOCASE ASC`
    )
    .all();
  res.json(rows);
});

// Tambah kategori baru.
router.post("/api/pages/categories", requireAuth, hanyaPengelola, (req, res) => {
  const nama = String(req.body?.name || "").trim();
  if (!nama) return res.status(400).json({ error: "Nama kategori wajib diisi" });
  const ada = db.prepare("SELECT id FROM page_categories WHERE name = ? COLLATE NOCASE").get(nama);
  if (ada) return res.status(409).json({ error: "Kategori sudah ada" });
  const urut = (db.prepare("SELECT COALESCE(MAX(urutan),0)+1 AS n FROM page_categories").get() || {}).n || 1;
  const id = "pcat_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  db.prepare("INSERT INTO page_categories (id, name, urutan, created_at) VALUES (?,?,?,?)").run(id, nama, urut, Date.now());
  res.status(201).json({ id, name: nama });
});

// Ubah nama kategori dan/atau urutannya (halaman terkait ikut diperbarui).
router.patch("/api/pages/categories/:id", requireAuth, hanyaPengelola, (req, res) => {
  const row = db.prepare("SELECT * FROM page_categories WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Kategori tidak ditemukan" });

  const adaNama = req.body?.name !== undefined;
  const adaUrutan = req.body?.urutan !== undefined;
  if (!adaNama && !adaUrutan) return res.status(400).json({ error: "Tidak ada perubahan" });

  if (adaNama) {
    const baru = String(req.body?.name || "").trim();
    if (!baru) return res.status(400).json({ error: "Nama kategori wajib diisi" });
    const bentrok = db
      .prepare("SELECT id FROM page_categories WHERE name = ? COLLATE NOCASE AND id <> ?")
      .get(baru, req.params.id);
    if (bentrok) return res.status(409).json({ error: "Nama kategori sudah dipakai" });

    db.prepare("UPDATE page_categories SET name = ? WHERE id = ?").run(baru, req.params.id);
    db.prepare("UPDATE content_pages SET category = ? WHERE TRIM(category) = ?").run(baru, row.name);
  }

  if (adaUrutan) {
    db.prepare("UPDATE page_categories SET urutan = ? WHERE id = ?").run(
      Number(req.body.urutan) || 0,
      req.params.id
    );
  }

  res.json({ ok: true });
});

// Simpan urutan kategori sekaligus (dipakai tombol naik/turun).
router.post("/api/pages/categories/urutan", requireAuth, hanyaPengelola, (req, res) => {
  const daftar = Array.isArray(req.body?.urutan) ? req.body.urutan : null;
  if (!daftar) return res.status(400).json({ error: "Payload urutan tidak valid" });
  const ubah = db.prepare("UPDATE page_categories SET urutan = ? WHERE id = ?");
  const jalankan = db.transaction((rows) => {
    rows.forEach((r, i) => {
      if (r && r.id) ubah.run(Number(r.urutan ?? i + 1) || i + 1, r.id);
    });
  });
  jalankan(daftar);
  res.json({ ok: true, jumlah: daftar.length });
});

// Hapus kategori (halaman tetap ada, kategorinya dikosongkan).
router.delete("/api/pages/categories/:id", requireAuth, hanyaPengelola, (req, res) => {
  const row = db.prepare("SELECT * FROM page_categories WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Kategori tidak ditemukan" });
  db.prepare("UPDATE content_pages SET category = '' WHERE TRIM(category) = ?").run(row.name);
  db.prepare("DELETE FROM page_categories WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// Detail satu halaman untuk editor (boleh draft).
router.get("/api/pages/:id", requireAuth, hanyaPengelola, (req, res) => {
  const page = db.prepare("SELECT * FROM content_pages WHERE id = ?").get(req.params.id);
  if (!page) return res.status(404).json({ error: "Halaman tidak ditemukan" });
  res.json(bersih(page));
});

/* --------------------------- riwayat versi ----------------------------- */

// Batas simpanan per halaman: cukup untuk beberapa hari penyuntingan, tidak
// membuat tabel membengkak (isi halaman bisa 6-9 KB per versi).
const MAKS_VERSI = 30;

/** Simpan salinan isi halaman SEBELUM diubah/dihapus. */
function simpanVersi(halaman, sumber, authorId) {
  if (!halaman) return null;
  const id = uid().replace(/^pg_/, "pv_");
  const tulis = db.transaction(() => {
  db.prepare(`
    INSERT INTO page_versions
      (id, page_id, title, slug, panjang_isi, sumber, author_id, snapshot, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    halaman.id,
    halaman.title || null,
    halaman.slug || null,
    String(halaman.content || "").length,
    sumber,
    authorId || null,
    JSON.stringify(halaman),
    Date.now()
  );
  db.prepare(`
    DELETE FROM page_versions WHERE page_id = ? AND id NOT IN (
      SELECT id FROM page_versions WHERE page_id = ? ORDER BY created_at DESC LIMIT ?
    )
  `).run(halaman.id, halaman.id, MAKS_VERSI);
  });
  tulis();
  return id;
}

// Daftar versi (tanpa isi penuh, agar ringan).
router.get("/api/pages/:id/versions", requireAuth, hanyaPengelola, (req, res) => {
  const rows = db.prepare(`
    SELECT v.id, v.created_at, v.panjang_isi, v.sumber, v.title,
           COALESCE(m.name, v.author_id, '-') AS author
    FROM page_versions v LEFT JOIN members m ON m.id = v.author_id
    WHERE v.page_id = ?
    ORDER BY v.created_at DESC
  `).all(req.params.id);
  res.json(rows);
});

// Isi lengkap satu versi.
router.get("/api/pages/:id/versions/:versiId", requireAuth, hanyaPengelola, (req, res) => {
  const row = db.prepare(
    "SELECT * FROM page_versions WHERE id = ? AND page_id = ?"
  ).get(req.params.versiId, req.params.id);
  if (!row) return res.status(404).json({ error: "Versi tidak ditemukan" });
  let isi = {};
  try {
    isi = JSON.parse(row.snapshot);
  } catch {
    isi = {};
  }
  if (isi && typeof isi.content === "string") isi.content = bersihkanIsi(isi.content);
  res.json({ ...row, snapshot: isi });
});

// Pulihkan halaman ke versi tertentu. Keadaan sekarang disimpan dulu sebagai
// versi baru, jadi pemulihan pun bisa dibatalkan.
router.post("/api/pages/:id/versions/:versiId/pulihkan", requireAuth, hanyaPengelola, (req, res) => {
  const sekarang = db.prepare("SELECT * FROM content_pages WHERE id = ?").get(req.params.id);
  if (!sekarang) return res.status(404).json({ error: "Halaman tidak ditemukan" });

  const versi = db.prepare(
    "SELECT * FROM page_versions WHERE id = ? AND page_id = ?"
  ).get(req.params.versiId, req.params.id);
  if (!versi) return res.status(404).json({ error: "Versi tidak ditemukan" });

  let isi;
  try {
    isi = JSON.parse(versi.snapshot);
  } catch {
    return res.status(400).json({ error: "Isi versi rusak, tidak bisa dipulihkan" });
  }

  simpanVersi(sekarang, "sebelum-pulihkan", req.user.id);

  db.prepare(`
    UPDATE content_pages SET
      title = ?, slug = ?, excerpt = ?, content = ?, cover_url = ?, status = ?,
      in_sidebar = ?, urutan = ?, icon = ?, category = ?, attachments = ?,
      title_style = ?, updated_at = ?
    WHERE id = ?
  `).run(
    isi.title ?? sekarang.title,
    sekarang.slug, // slug dibiarkan agar tautan lama tetap hidup
    isi.excerpt ?? sekarang.excerpt,
    bersihkanIsi(isi.content ?? sekarang.content),
    isi.cover_url ?? sekarang.cover_url,
    isi.status ?? sekarang.status,
    isi.in_sidebar === undefined ? sekarang.in_sidebar : (isi.in_sidebar ? 1 : 0),
    isi.urutan ?? sekarang.urutan,
    isi.icon ?? sekarang.icon,
    isi.category ?? sekarang.category,
    isi.attachments ?? sekarang.attachments,
    isi.title_style ?? sekarang.title_style,
    Date.now(),
    req.params.id
  );

  recordLog({
    actorId: req.user.id,
    action: "pulihkan-versi",
    entityType: "page",
    entityId: sekarang.id,
    entityName: sekarang.title,
    summary: `Memulihkan isi halaman "${sekarang.title}" dari versi ${new Date(versi.created_at).toLocaleString("id-ID")}`,
    changes: {
      isi_sebelum: String(sekarang.content || "").length,
      isi_sesudah: String(isi.content || "").length,
      versi_id: versi.id,
    },
  });

  res.json({ ok: true, panjang_isi: String(isi.content || "").length, dari_versi: versi.id });
});

router.post("/api/pages", requireAuth, hanyaPengelola, (req, res) => {
  const { title, slug, excerpt, content, cover_url, status, in_sidebar, urutan, icon, category, attachments, title_style } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Judul halaman wajib diisi" });
  }
  const id = uid();
  const now = Date.now();
  const slugFinal = slugUnik(slug || title);
  if (category && String(category).trim()) pastikanKategori(category);
  db.prepare(
    `INSERT INTO content_pages
       (id, slug, title, excerpt, content, cover_url, status, in_sidebar, urutan, author_id, created_at, updated_at, icon, category, attachments, title_style)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    slugFinal,
    String(title).trim(),
    excerpt || null,
    bersihkanIsi(tautanLampiranNormal(tautanNormal(content))),
    tautanLampiranNormal(cover_url) || null,
    status === "published" ? "published" : "draft",
    in_sidebar === false ? 0 : 1,
    Number(urutan) || 0,
    req.user.id,
    now,
    now,
    icon || "📄",
    category || null,
    JSON.stringify(Array.isArray(attachments) ? attachments : []),
    JSON.stringify(title_style && typeof title_style === "object" ? title_style : {})
  );
  recordLog({
    actorId: req.user.id,
    action: "buat",
    entityType: "page",
    entityId: id,
    entityName: String(title).trim(),
    summary: `Membuat halaman "${String(title).trim()}" (${String(content || "").length} karakter)`,
    changes: { status: status === "published" ? "published" : "draft", in_sidebar: in_sidebar === false ? 0 : 1 },
  });

  res.status(201).json({ id, slug: slugFinal });
});

router.patch("/api/pages/:id", requireAuth, hanyaPengelola, (req, res) => {
  const ada = db.prepare("SELECT * FROM content_pages WHERE id = ?").get(req.params.id);
  if (!ada) return res.status(404).json({ error: "Halaman tidak ditemukan" });

  const b = req.body || {};

  // Pengaman: jangan sampai konten yang ada berubah jadi kosong tanpa sengaja
  // (pernah terjadi — 4 halaman jadi kosong dan tidak ada salinan).
  if (b.content !== undefined) {
    const isiLama = String(ada.content || "").trim();
    const isiBaru = String(b.content || "").trim();
    if (isiLama && !isiBaru && b.konfirmasi_kosong !== true) {
      return res.status(400).json({
        error:
          "Konten akan menjadi kosong. Kirim konfirmasi_kosong: true kalau memang disengaja.",
      });
    }
  }

  const updates = [];
  const values = [];

  if (b.title !== undefined) {
    if (!String(b.title).trim()) return res.status(400).json({ error: "Judul tidak boleh kosong" });
    updates.push("title = ?");
    values.push(String(b.title).trim());
  }
  if (b.slug !== undefined) {
    updates.push("slug = ?");
    values.push(slugUnik(b.slug, req.params.id));
  }
  for (const f of ["icon", "category"]) {
    if (b[f] !== undefined) {
      updates.push(`${f} = ?`);
      values.push(b[f]);
    }
  }
  if (b.attachments !== undefined) {
    updates.push("attachments = ?");
    values.push(JSON.stringify(Array.isArray(b.attachments) ? b.attachments : []));
  }
  if (b.category !== undefined && String(b.category || "").trim()) {
    pastikanKategori(b.category);
  }
  if (b.title_style !== undefined) {
    updates.push("title_style = ?");
    values.push(JSON.stringify(b.title_style && typeof b.title_style === "object" ? b.title_style : {}));
  }
  for (const f of ["excerpt", "content", "cover_url"]) {
    if (b[f] !== undefined) {
      updates.push(`${f} = ?`);
      values.push(
        f === "content"
          ? bersihkanIsi(tautanLampiranNormal(tautanNormal(b[f])))
          : tautanLampiranNormal(b[f])
      );
    }
  }
  if (b.status !== undefined) {
    updates.push("status = ?");
    values.push(b.status === "published" ? "published" : "draft");
  }
  if (b.in_sidebar !== undefined) {
    updates.push("in_sidebar = ?");
    values.push(b.in_sidebar ? 1 : 0);
  }
  if (b.urutan !== undefined) {
    updates.push("urutan = ?");
    values.push(Number(b.urutan) || 0);
  }

  if (!updates.length) return res.json({ ok: true });

  // Simpan keadaan SEBELUM ditimpa, sehingga setiap perubahan bisa dibatalkan.
  simpanVersi(ada, "sebelum-ubah", req.user.id);

  updates.push("updated_at = ?");
  values.push(Date.now());
  values.push(req.params.id);
  db.prepare(`UPDATE content_pages SET ${updates.join(", ")} WHERE id = ?`).run(...values);

  // Catat ke activity log — khususnya panjang isi sebelum/sesudah, supaya
  // penghapusan konten (yang dulu tak berjejak) bisa dilacak.
  const isiSebelum = String(ada.content || "").length;
  const isiSesudah = b.content !== undefined ? String(b.content || "").length : isiSebelum;
  const bagianUbah = [];
  if (b.title !== undefined) bagianUbah.push("judul");
  if (b.content !== undefined) bagianUbah.push(`isi ${isiSebelum}->${isiSesudah} kar.`);
  if (b.in_sidebar !== undefined) bagianUbah.push(b.in_sidebar ? "tampil di sidebar" : "disembunyikan dari sidebar");
  if (b.status !== undefined) bagianUbah.push(`status ${b.status}`);

  recordLog({
    actorId: req.user.id,
    action: "ubah",
    entityType: "page",
    entityId: ada.id,
    entityName: ada.title,
    summary: `Mengubah halaman "${b.title || ada.title}"${bagianUbah.length ? ": " + bagianUbah.join(", ") : ""}`,
    changes: { isi_sebelum: isiSebelum, isi_sesudah: isiSesudah, kolom: bagianUbah },
  });

  res.json({ ok: true });
});

router.delete("/api/pages/:id", requireAuth, hanyaPengelola, (req, res) => {
  // Simpan isi terakhir sebelum dihapus, baik ke sampah maupun permanen.
  const ada = db.prepare("SELECT * FROM content_pages WHERE id = ?").get(req.params.id);
  if (ada) simpanVersi(ada, "sebelum-hapus", req.user.id);

  // Default: pindahkan ke sampah (masih bisa dipulihkan). ?permanen=1 untuk
  // menghapus benar-benar.
  if (String(req.query.permanen || "") === "1") {
    const hasil = db.prepare("DELETE FROM content_pages WHERE id = ?").run(req.params.id);
    recordLog({
      actorId: req.user.id,
      action: "hapus-permanen",
      entityType: "page",
      entityId: req.params.id,
      entityName: ada?.title || null,
      summary: `Menghapus permanen halaman "${ada?.title || req.params.id}" (${String(ada?.content || "").length} karakter)`,
    });
    return res.json({ ok: true, dihapus: hasil.changes, permanen: true });
  }
  const hasil = db
    .prepare("UPDATE content_pages SET deleted_at = ?, updated_at = ? WHERE id = ?")
    .run(Date.now(), Date.now(), req.params.id);
  recordLog({
    actorId: req.user.id,
    action: "hapus",
    entityType: "page",
    entityId: req.params.id,
    entityName: ada?.title || null,
    summary: `Memindahkan halaman "${ada?.title || req.params.id}" ke sampah (${String(ada?.content || "").length} karakter)`,
  });
  res.json({ ok: true, dihapus: hasil.changes, keSampah: true });
});

export default router;
