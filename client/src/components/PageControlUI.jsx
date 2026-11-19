import React, { useEffect, useMemo, useState } from "react";
import {
  FileText, Plus, Pencil, Trash2, Eye, Globe, EyeOff, ChevronDown, Paperclip, X,
} from "lucide-react";
import { api } from "../api.js";
import { IsiHalaman } from "../lib/pageContent.jsx";
import PageEditor from "./PageEditor.jsx";

/** Palet seragam untuk desain modern & klasik. */
export function paletDari(t, mode) {
  if (mode === "modern") {
    return {
      accent: t.accent, accentSoft: t.accentSoft, text: t.text, muted: t.textMuted,
      card: t.card, border: t.border, surface: t.accentSoft,
      danger: t.danger, success: t.success, successSoft: t.successSoft, dangerSoft: t.dangerSoft,
      font: t.font,
    };
  }
  const C = t; // tema klasik
  return {
    accent: C.flame, accentSoft: `${C.flame}14`, text: C.text, muted: C.mute,
    card: C.card, border: C.line, surface: C.paper,
    danger: C.red, success: C.green, successSoft: `${C.green}14`, dangerSoft: `${C.red}12`,
    font: undefined,
  };
}

const tanggal = (ms) =>
  ms ? new Date(Number(ms)).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const slugify = (teks) =>
  String(teks || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

const ukuranFile = (n) => {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

/* ------------------------------- Page Control ------------------------------ */

export function PageControlUI({ palet: p, onLihat }) {
  const [daftar, setDaftar] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [form, setForm] = useState(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galat, setGalat] = useState("");
  const [tutupKategori, setTutupKategori] = useState({});
  const [hapusTarget, setHapusTarget] = useState(null);

  async function muat() {
    try {
      const rows = await api.getPages();
      setDaftar(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setGalat(e.message || "Gagal memuat halaman");
    } finally {
      setMemuat(false);
    }
  }

  useEffect(() => {
    muat();
  }, []);

  const baru = () => {
    setForm({
      id: null, title: "", slug: "", excerpt: "", content: "", cover_url: "",
      status: "draft", in_sidebar: true, urutan: 0, icon: "📄", category: "", attachments: [],
    });
    setGalat("");
  };

  const edit = (row) => {
    setForm({
      ...row,
      in_sidebar: !!row.in_sidebar,
      attachments: Array.isArray(row.attachments) ? row.attachments : [],
      icon: row.icon || "📄",
      category: row.category || "",
    });
    setGalat("");
  };

  async function simpan() {
    if (!form) return;
    if (!form.title.trim()) {
      setGalat("Judul halaman wajib diisi");
      return;
    }
    setMenyimpan(true);
    setGalat("");
    try {
      const data = {
        title: form.title,
        slug: form.slug || slugify(form.title),
        excerpt: form.excerpt,
        content: form.content,
        cover_url: form.cover_url,
        status: form.status,
        in_sidebar: form.in_sidebar,
        urutan: Number(form.urutan) || 0,
        icon: form.icon || "📄",
        category: form.category || "",
        attachments: form.attachments || [],
      };
      if (form.id) await api.updatePage(form.id, data);
      else await api.createPage(data);
      setForm(null);
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal menyimpan halaman");
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapus(row) {
    try {
      await api.deletePage(row.id);
      setHapusTarget(null);
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal menghapus halaman");
    }
  }

  async function toggleStatus(row) {
    try {
      await api.updatePage(row.id, { status: row.status === "published" ? "draft" : "published" });
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal mengubah status");
    }
  }

  const perKategori = useMemo(() => {
    const map = new Map();
    daftar.forEach((row) => {
      const kunci = (row.category || "").trim() || "Tanpa kategori";
      if (!map.has(kunci)) map.set(kunci, []);
      map.get(kunci).push(row);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [daftar]);

  const daftarKategori = useMemo(
    () => [...new Set(daftar.map((r) => (r.category || "").trim()).filter(Boolean))],
    [daftar]
  );

  const terbit = daftar.filter((r) => r.status === "published").length;

  if (form) {
    return (
      <PageEditor
        palet={p}
        form={form}
        setForm={setForm}
        onSimpan={simpan}
        onTutup={() => setForm(null)}
        menyimpan={menyimpan}
        galat={galat}
        daftarKategori={daftarKategori}
      />
    );
  }

  return (
    <div style={{ padding: "18px 20px 28px", display: "grid", gap: 14, fontFamily: p.font }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 19, fontWeight: 800, color: p.text }}>
            <FileText size={18} style={{ color: p.accent }} /> Page Control
          </div>
          <div style={{ fontSize: 12.5, color: p.muted, marginTop: 3 }}>
            {daftar.length} halaman · {terbit} terbit · {perKategori.length} kategori
          </div>
        </div>
        <button
          onClick={baru}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 13px",
            borderRadius: 9, border: 0, background: p.accent, color: "#fff",
            fontSize: 12.5, fontWeight: 700, cursor: "pointer",
          }}>
          <Plus size={14} /> Halaman baru
        </button>
      </div>

      {galat && (
        <div style={{ fontSize: 12, color: p.danger, background: p.dangerSoft, padding: "8px 11px", borderRadius: 8 }}>
          {galat}
        </div>
      )}

      {memuat ? (
        <div style={{ padding: 24, fontSize: 12.5, color: p.muted }}>Memuat halaman…</div>
      ) : daftar.length === 0 ? (
        <div style={{ background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, padding: 32, textAlign: "center", color: p.muted, fontSize: 12.5 }}>
          Belum ada halaman. Klik “Halaman baru” untuk membuat halaman pertama.
        </div>
      ) : (
        perKategori.map(([kategori, rows]) => (
          <div key={kategori} style={{ background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, overflow: "hidden" }}>
            <button
              onClick={() => setTutupKategori((s) => ({ ...s, [kategori]: !s[kategori] }))}
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "10px 14px",
                background: p.surface, border: 0, cursor: "pointer", color: p.text, fontSize: 12.5, fontWeight: 800,
              }}>
              <ChevronDown size={14} style={{ transform: tutupKategori[kategori] ? "rotate(-90deg)" : "none", transition: "transform .15s" }} />
              <span style={{ flex: 1, textAlign: "left" }}>{kategori}</span>
              <span style={{ fontSize: 11, color: p.muted, fontWeight: 600 }}>{rows.length} halaman</span>
            </button>

            {!tutupKategori[kategori] && (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ textAlign: "left" }}>
                      {["Judul", "Status", "Di sidebar", "Diperbarui", "Aksi"].map((h, i) => (
                        <th key={h} style={{
                          padding: "8px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".04em",
                          textTransform: "uppercase", color: p.muted, textAlign: i === 4 ? "right" : "left",
                          borderBottom: `1px solid ${p.border}`, whiteSpace: "nowrap",
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} style={{ borderBottom: `1px solid ${p.border}` }}>
                        <td style={{ padding: "10px 12px" }}>
                          <button
                            onClick={() => onLihat?.(row.slug)}
                            style={{ background: "transparent", border: 0, padding: 0, textAlign: "left", cursor: "pointer" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700, color: p.text }}>
                              <span>{row.icon || "📄"}</span> {row.title}
                            </div>
                            <div style={{ fontSize: 11, color: p.muted, marginTop: 2 }}>/{row.slug}</div>
                          </button>
                        </td>
                        <td style={{ padding: "10px 12px" }}>
                          <button
                            onClick={() => toggleStatus(row)}
                            title={row.status === "published" ? "Klik untuk jadikan draf" : "Klik untuk terbitkan"}
                            style={{
                              display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px",
                              borderRadius: 999, border: 0, cursor: "pointer", fontSize: 10.5, fontWeight: 700,
                              background: row.status === "published" ? p.successSoft : p.surface,
                              color: row.status === "published" ? p.success : p.muted,
                            }}>
                            {row.status === "published" ? <Globe size={11} /> : <EyeOff size={11} />}
                            {row.status === "published" ? "Terbit" : "Draf"}
                          </button>
                        </td>
                        <td style={{ padding: "10px 12px", fontSize: 11, color: row.in_sidebar ? p.text : p.muted }}>
                          {row.in_sidebar ? "Ya" : "Tidak"}
                        </td>
                        <td style={{ padding: "10px 12px", color: p.muted, fontSize: 11.5 }}>{tanggal(row.updated_at)}</td>
                        <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", gap: 5 }}>
                            <button onClick={() => onLihat?.(row.slug)} title="Lihat halaman" style={ikonBtn(p)}><Eye size={13} /></button>
                            <button onClick={() => edit(row)} title="Edit halaman" style={ikonBtn(p)}><Pencil size={13} /></button>
                            <button onClick={() => setHapusTarget(row)} title="Hapus halaman" style={{ ...ikonBtn(p), color: p.danger }}><Trash2 size={13} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))
      )}

      {hapusTarget && (
        <div onClick={() => setHapusTarget(null)} style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(420px,96vw)", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, fontSize: 13.5, fontWeight: 800, color: p.text }}>
              Hapus halaman?
            </div>
            <div style={{ padding: "14px 16px", fontSize: 12.5, color: p.muted }}>
              Halaman <b style={{ color: p.text }}>{hapusTarget.title}</b> akan dihapus permanen.
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "10px 16px", borderTop: `1px solid ${p.border}` }}>
              <button onClick={() => setHapusTarget(null)} style={tombolKecil(p)}>Batal</button>
              <button onClick={() => hapus(hapusTarget)} style={{ ...tombolKecil(p), background: p.danger, borderColor: p.danger, color: "#fff" }}>
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Viewer -------------------------------- */

export function PageContentView({ slug, palet: p }) {
  const [page, setPage] = useState(null);
  const [galat, setGalat] = useState("");
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    let batal = false;
    setMemuat(true);
    api.getPublicPage(slug)
      .then((d) => { if (!batal) setPage(d); })
      .catch((e) => { if (!batal) setGalat(e.message || "Halaman tidak ditemukan"); })
      .finally(() => { if (!batal) setMemuat(false); });
    return () => { batal = true; };
  }, [slug]);

  if (memuat) return <div style={{ padding: 24, fontSize: 12.5, color: p.muted }}>Memuat halaman…</div>;

  if (galat) {
    return (
      <div style={{ padding: 24 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: p.text }}>Halaman tidak tersedia</div>
        <div style={{ fontSize: 12.5, color: p.muted, marginTop: 6 }}>{galat}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "20px 24px 40px", maxWidth: 880, fontFamily: p.font }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: p.muted, marginBottom: 12 }}>
        <FileText size={13} />
        {page.category ? <span style={{ color: p.accent, fontWeight: 700 }}>{page.category}</span> : <span>Halaman</span>}
        <span>·</span>
        <span>Diperbarui {tanggal(page.updated_at)}</span>
      </div>

      <h1 style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 27, fontWeight: 800, letterSpacing: "-.02em", color: p.text, margin: 0 }}>
        <span>{page.icon || "📄"}</span> {page.title}
      </h1>

      {page.excerpt ? (
        <div style={{ fontSize: 13.5, color: p.muted, margin: "10px 0 4px", lineHeight: 1.7 }}>{page.excerpt}</div>
      ) : null}

      {page.cover_url ? (
        <img src={page.cover_url} alt="" style={{ width: "100%", maxHeight: 280, objectFit: "cover", borderRadius: 12, margin: "16px 0" }} />
      ) : null}

      <div style={{ marginTop: 8 }}>
        <IsiHalaman isi={page.content} palet={p} />
      </div>

      {Array.isArray(page.attachments) && page.attachments.length > 0 && (
        <div style={{ marginTop: 26, borderTop: `1px solid ${p.border}`, paddingTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: p.text, marginBottom: 8 }}>Lampiran</div>
          <div style={{ display: "grid", gap: 6 }}>
            {page.attachments.map((a, i) => (
              <a key={a.filename + i} href={`/api/attachments/${a.filename}`} target="_blank" rel="noreferrer"
                style={{
                  display: "flex", alignItems: "center", gap: 8, textDecoration: "none",
                  border: `1px solid ${p.border}`, borderRadius: 8, padding: "8px 10px",
                  fontSize: 12.5, color: p.text, background: p.card,
                }}>
                <Paperclip size={13} style={{ color: p.muted }} />
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name}</span>
                <span style={{ fontSize: 10.5, color: p.muted }}>{ukuranFile(a.size)}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------- gaya kecil ------------------------------ */

const ikonBtn = (p) => ({
  display: "inline-grid", placeItems: "center", minWidth: 27, height: 27, borderRadius: 7,
  border: `1px solid ${p.border}`, background: p.card, color: p.text, cursor: "pointer", padding: "0 4px",
});

const tombolKecil = (p) => ({
  padding: "6px 11px", borderRadius: 8, border: `1px solid ${p.border}`,
  background: p.card, color: p.text, fontSize: 12, fontWeight: 650, cursor: "pointer",
});

export default PageControlUI;
