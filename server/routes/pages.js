// Page Control — halaman konten (mirip blog) yang dikelola helpdesk/admin.
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const hanyaPengelola = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "unauthorized" });
  if (req.user.is_admin || req.user.role === "helpdesk") return next();
  return res.status(403).json({ error: "Hanya helpdesk/admin yang dapat mengelola halaman" });
};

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

const bersih = (baris) => {
  let lampiran = [];
  try {
    lampiran = baris.attachments ? JSON.parse(baris.attachments) : [];
  } catch {
    lampiran = [];
  }
  return {
    ...baris,
    in_sidebar: Number(baris.in_sidebar) === 1,
    attachments: Array.isArray(lampiran) ? lampiran : [],
  };
};

/* ------------------------------- publik -------------------------------- */

// Daftar halaman terbit (dipakai landing/blog).
router.get("/api/public/pages", (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, slug, title, excerpt, icon, category, cover_url, updated_at
         FROM content_pages WHERE status = 'published'
        ORDER BY urutan ASC, updated_at DESC`
    )
    .all();
  res.json(rows);
});

// Satu halaman terbit berdasarkan slug.
router.get("/api/public/pages/:slug", (req, res) => {
  const page = db
    .prepare("SELECT * FROM content_pages WHERE slug = ? AND status = 'published'")
    .get(req.params.slug);
  if (!page) return res.status(404).json({ error: "Halaman tidak ditemukan" });
  res.json(bersih(page));
});

/* ------------------------------ internal ------------------------------- */

// Halaman yang tampil di sidebar (untuk semua pengguna login).
router.get("/api/pages/sidebar", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, slug, title, icon, category, urutan FROM content_pages
        WHERE status = 'published' AND in_sidebar = 1
        ORDER BY urutan ASC, title COLLATE NOCASE ASC`
    )
    .all();
  res.json(rows);
});

// Semua halaman (kelola) — helpdesk/admin.
router.get("/api/pages", requireAuth, hanyaPengelola, (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, m.name AS author_name
         FROM content_pages p LEFT JOIN members m ON m.id = p.author_id
        ORDER BY p.urutan ASC, p.updated_at DESC`
    )
    .all();
  res.json(rows.map(bersih));
});

// Detail satu halaman untuk editor (boleh draft).
router.get("/api/pages/:id", requireAuth, hanyaPengelola, (req, res) => {
  const page = db.prepare("SELECT * FROM content_pages WHERE id = ?").get(req.params.id);
  if (!page) return res.status(404).json({ error: "Halaman tidak ditemukan" });
  res.json(bersih(page));
});

router.post("/api/pages", requireAuth, hanyaPengelola, (req, res) => {
  const { title, slug, excerpt, content, cover_url, status, in_sidebar, urutan, icon, category, attachments } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Judul halaman wajib diisi" });
  }
  const id = uid();
  const now = Date.now();
  const slugFinal = slugUnik(slug || title);
  db.prepare(
    `INSERT INTO content_pages
       (id, slug, title, excerpt, content, cover_url, status, in_sidebar, urutan, author_id, created_at, updated_at, icon, category, attachments)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    slugFinal,
    String(title).trim(),
    excerpt || null,
    content || "",
    cover_url || null,
    status === "published" ? "published" : "draft",
    in_sidebar === false ? 0 : 1,
    Number(urutan) || 0,
    req.user.id,
    now,
    now,
    icon || "📄",
    category || null,
    JSON.stringify(Array.isArray(attachments) ? attachments : [])
  );
  res.status(201).json({ id, slug: slugFinal });
});

router.patch("/api/pages/:id", requireAuth, hanyaPengelola, (req, res) => {
  const ada = db.prepare("SELECT * FROM content_pages WHERE id = ?").get(req.params.id);
  if (!ada) return res.status(404).json({ error: "Halaman tidak ditemukan" });

  const b = req.body || {};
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
  for (const f of ["excerpt", "content", "cover_url"]) {
    if (b[f] !== undefined) {
      updates.push(`${f} = ?`);
      values.push(b[f]);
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
  updates.push("updated_at = ?");
  values.push(Date.now());
  values.push(req.params.id);
  db.prepare(`UPDATE content_pages SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  res.json({ ok: true });
});

router.delete("/api/pages/:id", requireAuth, hanyaPengelola, (req, res) => {
  const hasil = db.prepare("DELETE FROM content_pages WHERE id = ?").run(req.params.id);
  res.json({ ok: true, dihapus: hasil.changes });
});

export default router;
