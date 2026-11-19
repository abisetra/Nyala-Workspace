import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileText, Plus, Pencil, Trash2, Eye, Globe, EyeOff, X, Save, Bold, Italic,
  Underline, Heading1, Heading2, Heading3, List, ListOrdered, Quote, Code,
  Link2, Image as ImageIcon, Video, Paperclip, Minus, Undo2, Redo2, Eraser, ChevronDown, MousePointerClick,
  AlignLeft, AlignCenter, AlignRight, Table2, Highlighter,
} from "lucide-react";
import { api } from "../api.js";
import { Markdown } from "../lib/markdown.jsx";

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
  ms
    ? new Date(Number(ms)).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

const slugify = (teks) =>
  String(teks || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

const ukuranFile = (n) => {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

/** Buang script/style dan atribut berbahaya sebelum HTML ditampilkan. */
function bersihkanHtml(html) {
  try {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    doc.querySelectorAll("script,style,link,meta").forEach((n) => n.remove());
    doc.body.querySelectorAll("*").forEach((el) => {
      [...el.attributes].forEach((a) => {
        const nama = a.name.toLowerCase();
        const nilai = String(a.value || "").trim().toLowerCase();
        if (nama.startsWith("on")) el.removeAttribute(a.name);
        if ((nama === "href" || nama === "src") && nilai.startsWith("javascript:")) el.removeAttribute(a.name);
      });
    });
    return doc.body.innerHTML;
  } catch {
    return "";
  }
}

const htmlDariTeks = (teks) => {
  const t = String(teks || "").trim();
  if (!t) return "";
  return /<[a-z][\s\S]*>/i.test(t) ? t : "";
};

const IKON_PILIHAN = [
  "📄", "📘", "📗", "📙", "📕", "📝", "📌", "📎", "🗂️", "📊",
  "📈", "🎯", "🚀", "💡", "🔥", "⚡", "🛠️", "🧭", "🧩", "🏆",
  "✅", "⭐", "🔔", "🕒", "🧾", "📢", "🎉", "🤝", "🌐", "🗺️",
];

/* ------------------------------- Page Control ------------------------------ */

export function PageControlUI({ palet: p, onLihat }) {
  const [daftar, setDaftar] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [form, setForm] = useState(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pratinjau, setPratinjau] = useState(false);
  const [galat, setGalat] = useState("");
  const [tutupKategori, setTutupKategori] = useState({});
  const editorRef = useRef(null);
  const seleksiRef = useRef(null);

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

  useEffect(() => {
    if (form && editorRef.current && !pratinjau) {
      editorRef.current.innerHTML = form.content || "";
    }
  }, [form?.id, pratinjau]);

  const baru = () => {
    setForm({
      id: null, title: "", slug: "", excerpt: "", content: "", cover_url: "",
      status: "draft", in_sidebar: true, urutan: 0, icon: "📄", category: "", attachments: [],
    });
    setPratinjau(false);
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
    setPratinjau(false);
    setGalat("");
  };

  /** Simpan posisi kursor/seleksi di dalam editor (agar tidak hilang saat
   *  tombol toolbar diklik). */
  function catatSeleksi() {
    const sel = window.getSelection?.();
    if (!sel || sel.rangeCount === 0) return;
    const r = sel.getRangeAt(0);
    if (editorRef.current && editorRef.current.contains(r.commonAncestorContainer)) {
      seleksiRef.current = r.cloneRange();
    }
  }

  /** Kembalikan seleksi terakhir ke dalam editor. */
  function pulihkanSeleksi() {
    const ed = editorRef.current;
    if (!ed) return;
    ed.focus();
    const r = seleksiRef.current;
    if (!r) return;
    try {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    } catch {
      /* range sudah tidak valid */
    }
  }

  const sinkronIsi = () => {
    if (editorRef.current) {
      const html = editorRef.current.innerHTML;
      setForm((f) => (f ? { ...f, content: html } : f));
    }
  };

  function perintah(cmd, nilai = null) {
    pulihkanSeleksi();
    // WYSIWYG: hasil format disimpan sebagai CSS (bukan tag <font>), sehingga
    // tampilan di editor identik dengan halaman yang sudah terbit.
    try {
      document.execCommand("styleWithCSS", false, true);
    } catch {
      /* browser lama */
    }
    document.execCommand(cmd, false, nilai);
    sinkronIsi();
  }

  function sisipHtml(html) {
    pulihkanSeleksi();
    document.execCommand("insertHTML", false, html);
    sinkronIsi();
  }

  async function unggah(file, jenis) {
    if (!file) return;
    catatSeleksi();
    try {
      setGalat("");
      const hasil = await api.uploadAttachment(file);
      const url = `/api/attachments/${hasil.filename}`;
      if (jenis === "gambar") {
        sisipHtml(`<p><img src="${url}" alt="${hasil.name}" style="max-width:100%;border-radius:10px" /></p>`);
      } else if (jenis === "sampul") {
        setForm((f) => (f ? { ...f, cover_url: url } : f));
      } else {
        setForm((f) =>
          f
            ? {
                ...f,
                attachments: [
                  ...(f.attachments || []),
                  { name: hasil.name, filename: hasil.filename, size: hasil.size, mimetype: hasil.mimetype },
                ],
              }
            : f
        );
      }
    } catch (e) {
      setGalat(e.message || "Gagal mengunggah berkas");
    }
  }

  function sisipVideo() {
    const url = window.prompt("Tempel tautan video (YouTube/Vimeo) atau URL file video:");
    if (!url) return;
    const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/);
    if (yt) {
      sisipHtml(`<p><iframe src="https://www.youtube.com/embed/${yt[1]}" width="100%" height="360" frameborder="0" allowfullscreen style="border-radius:10px"></iframe></p>`);
      return;
    }
    const vimeo = url.match(/vimeo\.com\/(\d+)/);
    if (vimeo) {
      sisipHtml(`<p><iframe src="https://player.vimeo.com/video/${vimeo[1]}" width="100%" height="360" frameborder="0" allowfullscreen style="border-radius:10px"></iframe></p>`);
      return;
    }
    sisipHtml(`<p><video src="${url}" controls style="max-width:100%;border-radius:10px"></video></p>`);
  }

  /** Sisipkan tabel 3x3 siap isi. */
  function sisipTabel() {
    const baris = Array.from({ length: 3 })
      .map(() => "<tr>" + Array.from({ length: 3 }).map(() => "<td>&nbsp;</td>").join("") + "</tr>")
      .join("");
    sisipHtml(`<table><tbody>${baris}</tbody></table><p><br/></p>`);
  }

  /** Warnai teks terpilih. */
  function warnaiTeks(warna) {
    perintah("foreColor", warna);
  }

  /** Sorot teks terpilih. */
  function sorotTeks(warna) {
    perintah("hiliteColor", warna);
  }

  /** Sisipkan tombol CTA (tautan bergaya tombol) ke dalam isi halaman. */
  function sisipTombol() {
    const label = window.prompt("Teks tombol:", "Buka tautan");
    if (!label) return;
    const url = window.prompt("URL tujuan tombol:", "https://");
    if (!url) return;
    const utama = window.confirm("Tombol utama (berwarna)? OK = utama, Batal = garis tepi.");
    sisipHtml(
      `<p><a class="tombol-halaman ${utama ? "tombol-utama" : "tombol-garis"}" href="${url}" target="_blank" rel="noreferrer">${label}</a></p>`
    );
  }

  function sisipTautan() {
    const url = window.prompt("URL tautan:", "https://");
    if (!url) return;
    perintah("createLink", url);
  }

  async function simpan() {
    if (!form?.title?.trim()) {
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
    if (!window.confirm(`Hapus halaman "${row.title}"? Tindakan ini permanen.`)) return;
    try {
      await api.deletePage(row.id);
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

  /* --------------------------- EDITOR LAYAR PENUH -------------------------- */
  if (form) {
    return (
      <div style={{ position: "fixed", inset: 0, zIndex: 240, background: p.surface, display: "flex", flexDirection: "column", fontFamily: p.font }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: p.card, borderBottom: `1px solid ${p.border}`, flexWrap: "wrap" }}>
          <button onClick={() => setForm(null)} title="Tutup editor" style={ikonBtn(p)}><X size={15} /></button>
          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value, slug: form.id ? form.slug : slugify(e.target.value) })}
            placeholder="Judul halaman…"
            style={{
              flex: 1, minWidth: 220, border: 0, background: "transparent", color: p.text,
              fontSize: 18, fontWeight: 800, outline: "none", fontFamily: p.font,
            }}
          />
          <span style={{ fontSize: 11, color: p.muted, whiteSpace: "nowrap" }}>/{form.slug || slugify(form.title) || "slug"}</span>
          <button
            onClick={() => setPratinjau((v) => !v)}
            style={{ ...tombolKecil(p), background: pratinjau ? p.accentSoft : p.card, color: pratinjau ? p.accent : p.text }}>
            {pratinjau ? "Kembali menulis" : "Pratinjau"}
          </button>
          <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} style={{ ...input(p), width: 110 }}>
            <option value="draft">Draf</option>
            <option value="published">Terbit</option>
          </select>
          <button
            onClick={simpan}
            disabled={menyimpan}
            style={{
              ...tombolKecil(p), background: p.accent, borderColor: p.accent, color: "#fff",
              display: "inline-flex", alignItems: "center", gap: 6, opacity: menyimpan ? 0.7 : 1,
            }}>
            <Save size={14} /> {menyimpan ? "Menyimpan…" : "Simpan"}
          </button>
        </div>

        {galat && (
          <div style={{ background: p.dangerSoft, color: p.danger, fontSize: 12, padding: "7px 16px" }}>{galat}</div>
        )}

        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", background: p.card }}>
            {!pratinjau && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 3, padding: "7px 12px", borderBottom: `1px solid ${p.border}`, background: p.card }}>
                <ToolbarBtn p={p} title="Tebal" onClick={() => perintah("bold")}><Bold size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Miring" onClick={() => perintah("italic")}><Italic size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Garis bawah" onClick={() => perintah("underline")}><Underline size={14} /></ToolbarBtn>
                <Pemisah p={p} />
                <ToolbarBtn p={p} title="Rata kiri" onClick={() => perintah("justifyLeft")}><AlignLeft size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Rata tengah" onClick={() => perintah("justifyCenter")}><AlignCenter size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Rata kanan" onClick={() => perintah("justifyRight")}><AlignRight size={14} /></ToolbarBtn>
                <Pemisah p={p} />
                <ToolbarBtn p={p} title="Judul besar" onClick={() => perintah("formatBlock", "<h1>")}><Heading1 size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Sub judul" onClick={() => perintah("formatBlock", "<h2>")}><Heading2 size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Judul kecil" onClick={() => perintah("formatBlock", "<h3>")}><Heading3 size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Paragraf" onClick={() => perintah("formatBlock", "<p>")}>¶</ToolbarBtn>
                <Pemisah p={p} />
                <ToolbarBtn p={p} title="Daftar poin" onClick={() => perintah("insertUnorderedList")}><List size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Daftar nomor" onClick={() => perintah("insertOrderedList")}><ListOrdered size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Kutipan" onClick={() => perintah("formatBlock", "<blockquote>")}><Quote size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Blok kode" onClick={() => perintah("formatBlock", "<pre>")}><Code size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Garis pemisah" onClick={() => sisipHtml("<hr />")}><Minus size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Sisipkan tabel 3x3" onClick={sisipTabel}><Table2 size={14} /></ToolbarBtn>
                <Pemisah p={p} />
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "0 2px" }} title="Warna teks">
                  {["#111827", "#DC2626", "#EA580C", "#15803D", "#1D4ED8", "#7C3AED"].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => warnaiTeks(w)}
                      title={`Warna teks ${w}`}
                      style={{
                        width: 14, height: 14, borderRadius: 4, border: `1px solid ${p.border}`,
                        background: w, cursor: "pointer", padding: 0,
                      }}
                    />
                  ))}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => sorotTeks("#FEF08A")}
                    title="Sorot kuning"
                    style={{
                      width: 24, height: 20, borderRadius: 5, border: `1px solid ${p.border}`,
                      background: p.card, color: p.text, cursor: "pointer", display: "grid", placeItems: "center",
                    }}>
                    <Highlighter size={11} />
                  </button>
                </span>
                <Pemisah p={p} />
                <ToolbarBtn p={p} title="Tautan" onClick={sisipTautan}><Link2 size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Sisipkan tombol" onClick={sisipTombol}><MousePointerClick size={14} /></ToolbarBtn>
                <label title="Sisipkan gambar" style={{ ...ikonBtn(p), cursor: "pointer" }}>
                  <ImageIcon size={14} />
                  <input type="file" accept="image/*" hidden onChange={(e) => { unggah(e.target.files?.[0], "gambar"); e.target.value = ""; }} />
                </label>
                <ToolbarBtn p={p} title="Sisipkan video" onClick={sisipVideo}><Video size={14} /></ToolbarBtn>
                <label title="Lampirkan berkas" style={{ ...ikonBtn(p), cursor: "pointer" }}>
                  <Paperclip size={14} />
                  <input type="file" hidden onChange={(e) => { unggah(e.target.files?.[0], "lampiran"); e.target.value = ""; }} />
                </label>
                <Pemisah p={p} />
                <ToolbarBtn p={p} title="Urungkan" onClick={() => perintah("undo")}><Undo2 size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Ulangi" onClick={() => perintah("redo")}><Redo2 size={14} /></ToolbarBtn>
                <ToolbarBtn p={p} title="Hapus format" onClick={() => perintah("removeFormat")}><Eraser size={14} /></ToolbarBtn>
              </div>
            )}

            {pratinjau ? (
              <div style={{ flex: 1, overflowY: "auto", padding: "24px 26px" }}>
                <div style={{ maxWidth: 760, margin: "0 auto" }}>
                  {form.cover_url ? (
                    <img src={form.cover_url} alt="" style={{ width: "100%", maxHeight: 240, objectFit: "cover", borderRadius: 10, marginBottom: 16 }} />
                  ) : null}
                  <div style={{ fontSize: 28, fontWeight: 800, color: p.text, display: "flex", alignItems: "center", gap: 10 }}>
                    <span>{form.icon || "📄"}</span> {form.title || "(tanpa judul)"}
                  </div>
                  {form.category ? (
                    <div style={{ fontSize: 11.5, color: p.accent, marginTop: 6, fontWeight: 700 }}>{form.category}</div>
                  ) : null}
                  {form.excerpt ? (
                    <div style={{ fontSize: 13.5, color: p.muted, margin: "10px 0" }}>{form.excerpt}</div>
                  ) : null}
                  <IsiHalaman isi={form.content} palet={p} />
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, overflowY: "auto", background: p.card }}>
                <div
                  ref={editorRef}
                  className="isi-halaman"
                  contentEditable
                  suppressContentEditableWarning
                  onInput={sinkronIsi}
                  onBlur={() => { catatSeleksi(); sinkronIsi(); }}
                  onMouseUp={catatSeleksi}
                  onKeyUp={catatSeleksi}
                  onFocus={catatSeleksi}
                  data-placeholder="Mulai tulis isi halaman…"
                  style={{
                    minHeight: 420, padding: "26px 30px 80px", outline: "none",
                    color: p.text, fontSize: 14.5, lineHeight: 1.75,
                    maxWidth: 860, width: "100%", margin: "0 auto", boxSizing: "border-box",
                  }}
                />
              </div>
            )}
          </div>

          <aside style={{
            width: 320, flex: "none", borderLeft: `1px solid ${p.border}`, background: p.card,
            overflowY: "auto", padding: "14px 16px", display: "grid", gap: 12, alignContent: "start",
          }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: p.text }}>Pengaturan halaman</div>

            <label style={label(p)}>
              Kategori
              <input
                list="kategori-halaman"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Mis. Panduan, Pengumuman"
                style={input(p)}
              />
              <datalist id="kategori-halaman">
                {daftarKategori.map((k) => <option key={k} value={k} />)}
              </datalist>
            </label>

            <div style={label(p)}>
              Ikon halaman
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{
                  fontSize: 22, width: 38, height: 38, display: "grid", placeItems: "center",
                  border: `1px solid ${p.border}`, borderRadius: 9,
                }}>
                  {form.icon || "📄"}
                </span>
                <input
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  maxLength={4}
                  style={{ ...input(p), width: 90, textAlign: "center", fontSize: 16 }}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1fr)", gap: 3, marginTop: 6 }}>
                {IKON_PILIHAN.map((ic) => (
                  <button
                    key={ic}
                    onClick={() => setForm({ ...form, icon: ic })}
                    title={ic}
                    style={{
                      border: `1px solid ${form.icon === ic ? p.accent : p.border}`,
                      background: form.icon === ic ? p.accentSoft : p.card,
                      borderRadius: 6, cursor: "pointer", fontSize: 15, padding: "2px 0",
                    }}>
                    {ic}
                  </button>
                ))}
              </div>
            </div>

            <label style={label(p)}>
              Ringkasan
              <textarea
                value={form.excerpt}
                onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                rows={3}
                style={{ ...input(p), resize: "vertical" }}
              />
            </label>

            <div style={label(p)}>
              Gambar sampul
              {form.cover_url ? (
                <div style={{ position: "relative" }}>
                  <img src={form.cover_url} alt="" style={{ width: "100%", height: 90, objectFit: "cover", borderRadius: 8 }} />
                  <button
                    onClick={() => setForm({ ...form, cover_url: "" })}
                    style={{ ...ikonBtn(p), position: "absolute", top: 6, right: 6 }}>
                    <X size={12} />
                  </button>
                </div>
              ) : null}
              <label style={{ ...tombolKecil(p), textAlign: "center", cursor: "pointer", marginTop: 6 }}>
                Pilih gambar sampul
                <input type="file" accept="image/*" hidden onChange={(e) => { unggah(e.target.files?.[0], "sampul"); e.target.value = ""; }} />
              </label>
            </div>

            <div style={label(p)}>
              Lampiran ({form.attachments?.length || 0})
              <label style={{ ...tombolKecil(p), textAlign: "center", cursor: "pointer" }}>
                + Tambah lampiran
                <input type="file" hidden onChange={(e) => { unggah(e.target.files?.[0], "lampiran"); e.target.value = ""; }} />
              </label>
              {(form.attachments || []).map((a, i) => (
                <div key={a.filename + i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: p.text }}>
                  <Paperclip size={12} style={{ color: p.muted, flex: "none" }} />
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={a.name}>
                    {a.name}
                  </span>
                  <span style={{ color: p.muted, fontSize: 10.5 }}>{ukuranFile(a.size)}</span>
                  <button
                    onClick={() => setForm({ ...form, attachments: form.attachments.filter((_, j) => j !== i) })}
                    style={{ ...ikonBtn(p), width: 22, height: 22, color: p.danger }}>
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>

            <label style={label(p)}>
              Urutan
              <input
                type="number"
                value={form.urutan}
                onChange={(e) => setForm({ ...form, urutan: e.target.value })}
                style={input(p)}
              />
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: p.text }}>
              <input
                type="checkbox"
                checked={!!form.in_sidebar}
                onChange={(e) => setForm({ ...form, in_sidebar: e.target.checked })}
              />
              Tampilkan di sidebar
            </label>

            <div style={{ fontSize: 11, color: p.muted, lineHeight: 1.6, borderTop: `1px solid ${p.border}`, paddingTop: 10 }}>
              Editor mendukung gambar, video (YouTube/Vimeo), lampiran berkas, dan pemformatan teks.
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* --------------------------------- DAFTAR -------------------------------- */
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
                background: p.surface, border: 0, cursor: "pointer", color: p.text,
                fontSize: 12.5, fontWeight: 800,
              }}>
              <ChevronDown
                size={14}
                style={{ transform: tutupKategori[kategori] ? "rotate(-90deg)" : "none", transition: "transform .15s" }}
              />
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
                            <button onClick={() => hapus(row)} title="Hapus halaman" style={{ ...ikonBtn(p), color: p.danger }}><Trash2 size={13} /></button>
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
    </div>
  );
}

/* --------------------------------- Isi ----------------------------------- */

function IsiHalaman({ isi, palet: p }) {
  const html = htmlDariTeks(isi);
  if (html) {
    return (
      <div
        className="isi-halaman"
        dangerouslySetInnerHTML={{ __html: bersihkanHtml(html) }}
        style={{ color: p.text, fontSize: 14.5, lineHeight: 1.75 }}
      />
    );
  }
  return <Markdown teks={isi} warna={p} />;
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

  if (memuat) {
    return <div style={{ padding: 24, fontSize: 12.5, color: p.muted }}>Memuat halaman…</div>;
  }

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
        {page.category ? (
          <span style={{ color: p.accent, fontWeight: 700 }}>{page.category}</span>
        ) : (
          <span>Halaman</span>
        )}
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
              <a
                key={a.filename + i}
                href={`/api/attachments/${a.filename}`}
                target="_blank"
                rel="noreferrer"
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

const ToolbarBtn = ({ p, title, onClick, children }) => (
  <button
    type="button"
    // WYSIWYG: jangan pindahkan fokus dari area tulis, supaya seleksi tetap
    // hidup dan klik tidak dibatalkan oleh re-render saat editor blur.
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    title={title}
    style={ikonBtn(p)}>
    {children}
  </button>
);

const Pemisah = ({ p }) => <span style={{ width: 1, background: p.border, margin: "2px 4px" }} />;

const ikonBtn = (p) => ({
  display: "inline-grid", placeItems: "center", minWidth: 27, height: 27, borderRadius: 7,
  border: `1px solid ${p.border}`, background: p.card, color: p.text, cursor: "pointer", padding: "0 4px",
});

const tombolKecil = (p) => ({
  padding: "6px 11px", borderRadius: 8, border: `1px solid ${p.border}`,
  background: p.card, color: p.text, fontSize: 12, fontWeight: 650, cursor: "pointer",
});

const label = (p) => ({ display: "grid", gap: 5, fontSize: 11.5, fontWeight: 650, color: p.muted });

const input = (p) => ({
  width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${p.border}`,
  background: p.card, color: p.text, fontSize: 12.5, outline: "none",
});

export default PageControlUI;
