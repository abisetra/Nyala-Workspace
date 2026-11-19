import React, { useEffect, useRef, useState } from "react";
import {
  X, Save, Bold, Italic, Underline, Heading1, Heading2, Heading3, List,
  ListOrdered, Quote, Code, Link2, Image as ImageIcon, Video, Paperclip,
  Minus, Undo2, Redo2, Eraser, MousePointerClick, AlignLeft, AlignCenter,
  AlignRight, Table2, Highlighter, ChevronDown, Eye, FileCode2,
} from "lucide-react";
import { api } from "../api.js";
import { IsiHalaman } from "../lib/pageContent.jsx";

const ukuranFile = (n) => {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

const IKON_PILIHAN = [
  "📄", "📘", "📗", "📙", "📕", "📝", "📌", "📎", "🗂️", "📊",
  "📈", "🎯", "🚀", "💡", "🔥", "⚡", "🛠️", "🧭", "🧩", "🏆",
  "✅", "⭐", "🔔", "🕒", "🧾", "📢", "🎉", "🤝", "🌐", "🗺️",
];

/**
 * Editor halaman (Page Control) — layar penuh.
 * Tiga mode: Tulis (WYSIWYG), HTML (sumber), Pratinjau (hasil terbit).
 * Semua dialog memakai modal dalam aplikasi (bukan window.prompt/confirm)
 * supaya tetap berfungsi walau browser memblokir dialog bawaan.
 */
export default function PageEditor({
  palet: p,
  form,
  setForm,
  onSimpan,
  onTutup,
  menyimpan = false,
  galat = "",
  daftarKategori = [],
}) {
  const [mode, setMode] = useState("tulis");
  const [dialog, setDialog] = useState(null);
  const [unggahNama, setUnggahNama] = useState("");
  const editorRef = useRef(null);
  const seleksiRef = useRef(null);

  useEffect(() => {
    if (mode === "tulis" && editorRef.current) {
      editorRef.current.innerHTML = form.content || "";
    }
  }, [mode, form.id]);

  /* -------------------------- seleksi & perintah -------------------------- */
  function catatSeleksi() {
    const sel = window.getSelection?.();
    if (!sel || sel.rangeCount === 0) return;
    const r = sel.getRangeAt(0);
    if (editorRef.current && editorRef.current.contains(r.commonAncestorContainer)) {
      seleksiRef.current = r.cloneRange();
    }
  }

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
      /* range tidak valid lagi */
    }
  }

  const sinkronIsi = () => {
    if (editorRef.current) {
      setForm((f) => ({ ...f, content: editorRef.current.innerHTML }));
    }
  };

  function perintah(cmd, nilai = null) {
    pulihkanSeleksi();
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

  function teksTerpilih() {
    try {
      return String(window.getSelection?.()?.toString() || "");
    } catch {
      return "";
    }
  }

  /* ------------------------------- unggahan ------------------------------- */
  async function unggah(file, jenis) {
    if (!file) return;
    catatSeleksi();
    setUnggahNama(file.name);
    try {
      const hasil = await api.uploadAttachment(file);
      const url = `/api/attachments/${hasil.filename}`;
      if (jenis === "gambar") {
        sisipHtml(`<p><img src="${url}" alt="${hasil.name}" style="max-width:100%;border-radius:10px" /></p>`);
      } else if (jenis === "sampul") {
        setForm((f) => ({ ...f, cover_url: url }));
      } else {
        setForm((f) => ({
          ...f,
          attachments: [
            ...(f.attachments || []),
            { name: hasil.name, filename: hasil.filename, size: hasil.size, mimetype: hasil.mimetype },
          ],
        }));
      }
    } catch (e) {
      setDialog({ jenis: "info", judul: "Gagal mengunggah", pesan: e.message || "Berkas tidak dapat diunggah" });
    } finally {
      setUnggahNama("");
    }
  }

  /* --------------------------------- dialog -------------------------------- */
  const bukaTombol = () =>
    setDialog({ jenis: "tombol", label: "Buka tautan", url: "https://", gaya: "utama" });

  const bukaTautan = () =>
    setDialog({ jenis: "tautan", url: "https://", teks: teksTerpilih() || "", target: "_blank" });

  const bukaVideo = () => setDialog({ jenis: "video", url: "" });

  function terapkanDialog() {
    if (!dialog) return;
    if (dialog.jenis === "tombol") {
      const label = String(dialog.label || "").trim();
      const url = String(dialog.url || "").trim();
      if (!label || !url) return;
      sisipHtml(
        `<p><a class="tombol-halaman ${dialog.gaya === "utama" ? "tombol-utama" : "tombol-garis"}" href="${url}" target="_blank" rel="noreferrer">${label}</a></p>`
      );
    } else if (dialog.jenis === "tautan") {
      const url = String(dialog.url || "").trim();
      if (!url) return;
      if (teksTerpilih()) {
        perintah("createLink", url);
      } else {
        const label = String(dialog.teks || "").trim() || url;
        sisipHtml(`<a href="${url}" target="${dialog.target || "_blank"}" rel="noreferrer">${label}</a>`);
      }
    } else if (dialog.jenis === "video") {
      const url = String(dialog.url || "").trim();
      if (!url) return;
      const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/);
      const vimeo = url.match(/vimeo\.com\/(\d+)/);
      if (yt) {
        sisipHtml(`<p><iframe src="https://www.youtube.com/embed/${yt[1]}" width="100%" height="360" frameborder="0" allowfullscreen style="border-radius:10px"></iframe></p>`);
      } else if (vimeo) {
        sisipHtml(`<p><iframe src="https://player.vimeo.com/video/${vimeo[1]}" width="100%" height="360" frameborder="0" allowfullscreen style="border-radius:10px"></iframe></p>`);
      } else {
        sisipHtml(`<p><video src="${url}" controls style="max-width:100%;border-radius:10px"></video></p>`);
      }
    }
    setDialog(null);
  }

  function sisipTabel() {
    const sel = Array.from({ length: 3 }).map(() => "<tr>" + "<td>&nbsp;</td>".repeat(3) + "</tr>").join("");
    sisipHtml(`<table><tbody>${sel}</tbody></table><p><br/></p>`);
  }

  /* --------------------------------- render -------------------------------- */
  const tab = (id, label, Icon) => (
    <button
      key={id}
      type="button"
      onClick={() => setMode(id)}
      onMouseDown={(e) => e.preventDefault()}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px",
        borderRadius: 7, border: `1px solid ${mode === id ? p.accent : p.border}`,
        background: mode === id ? p.accentSoft : p.card,
        color: mode === id ? p.accent : p.muted, fontSize: 11.5, fontWeight: 700, cursor: "pointer",
      }}>
      <Icon size={12} /> {label}
    </button>
  );

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 240, background: p.surface, display: "flex", flexDirection: "column", fontFamily: p.font }}>
      {/* header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: p.card, borderBottom: `1px solid ${p.border}`, flexWrap: "wrap" }}>
        <button type="button" onClick={onTutup} title="Tutup editor" style={ikonBtn(p)}><X size={15} /></button>
        <input
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          placeholder="Judul halaman…"
          style={{ flex: 1, minWidth: 200, border: 0, background: "transparent", color: p.text, fontSize: 18, fontWeight: 800, outline: "none", fontFamily: p.font }}
        />
        <div style={{ display: "flex", gap: 5 }}>
          {tab("tulis", "Tulis", PencilIcon)}
          {tab("html", "HTML", FileCode2)}
          {tab("pratinjau", "Pratinjau", Eye)}
        </div>
        <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} style={{ ...input(p), width: 104 }}>
          <option value="draft">Draf</option>
          <option value="published">Terbit</option>
        </select>
        <button
          type="button"
          onClick={onSimpan}
          disabled={menyimpan}
          style={{ ...tombolKecil(p), background: p.accent, borderColor: p.accent, color: "#fff", display: "inline-flex", alignItems: "center", gap: 6, opacity: menyimpan ? 0.7 : 1 }}>
          <Save size={14} /> {menyimpan ? "Menyimpan…" : "Simpan"}
        </button>
      </div>

      {galat && <div style={{ background: p.dangerSoft, color: p.danger, fontSize: 12, padding: "7px 16px" }}>{galat}</div>}

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", background: p.card }}>
          {mode === "tulis" && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 3, padding: "7px 12px", borderBottom: `1px solid ${p.border}`, background: p.card }}>
              <TB p={p} title="Tebal" onClick={() => perintah("bold")}><Bold size={14} /></TB>
              <TB p={p} title="Miring" onClick={() => perintah("italic")}><Italic size={14} /></TB>
              <TB p={p} title="Garis bawah" onClick={() => perintah("underline")}><Underline size={14} /></TB>
              <Sep p={p} />
              <TB p={p} title="Rata kiri" onClick={() => perintah("justifyLeft")}><AlignLeft size={14} /></TB>
              <TB p={p} title="Rata tengah" onClick={() => perintah("justifyCenter")}><AlignCenter size={14} /></TB>
              <TB p={p} title="Rata kanan" onClick={() => perintah("justifyRight")}><AlignRight size={14} /></TB>
              <Sep p={p} />
              <TB p={p} title="Judul besar" onClick={() => perintah("formatBlock", "<h1>")}><Heading1 size={14} /></TB>
              <TB p={p} title="Sub judul" onClick={() => perintah("formatBlock", "<h2>")}><Heading2 size={14} /></TB>
              <TB p={p} title="Judul kecil" onClick={() => perintah("formatBlock", "<h3>")}><Heading3 size={14} /></TB>
              <TB p={p} title="Paragraf" onClick={() => perintah("formatBlock", "<p>")}>¶</TB>
              <Sep p={p} />
              <TB p={p} title="Daftar poin" onClick={() => perintah("insertUnorderedList")}><List size={14} /></TB>
              <TB p={p} title="Daftar nomor" onClick={() => perintah("insertOrderedList")}><ListOrdered size={14} /></TB>
              <TB p={p} title="Kutipan" onClick={() => perintah("formatBlock", "<blockquote>")}><Quote size={14} /></TB>
              <TB p={p} title="Blok kode" onClick={() => perintah("formatBlock", "<pre>")}><Code size={14} /></TB>
              <TB p={p} title="Garis pemisah" onClick={() => sisipHtml("<hr />")}><Minus size={14} /></TB>
              <TB p={p} title="Sisipkan tabel 3x3" onClick={sisipTabel}><Table2 size={14} /></TB>
              <Sep p={p} />
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "0 2px" }}>
                {["#111827", "#DC2626", "#EA580C", "#15803D", "#1D4ED8", "#7C3AED"].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => perintah("foreColor", w)}
                    title={`Warna teks ${w}`}
                    style={{ width: 14, height: 14, borderRadius: 4, border: `1px solid ${p.border}`, background: w, cursor: "pointer", padding: 0 }}
                  />
                ))}
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => perintah("hiliteColor", "#FEF08A")}
                  title="Sorot kuning"
                  style={{ width: 24, height: 20, borderRadius: 5, border: `1px solid ${p.border}`, background: p.card, color: p.text, cursor: "pointer", display: "grid", placeItems: "center" }}>
                  <Highlighter size={11} />
                </button>
              </span>
              <Sep p={p} />
              <TB p={p} title="Tautan" onClick={bukaTautan}><Link2 size={14} /></TB>
              <TB p={p} title="Sisipkan tombol" onClick={bukaTombol}><MousePointerClick size={14} /></TB>
              <label title="Sisipkan gambar" style={{ ...ikonBtn(p), cursor: "pointer" }}>
                <ImageIcon size={14} />
                <input type="file" accept="image/*" hidden onChange={(e) => { unggah(e.target.files?.[0], "gambar"); e.target.value = ""; }} />
              </label>
              <TB p={p} title="Sisipkan video" onClick={bukaVideo}><Video size={14} /></TB>
              <label title="Lampirkan berkas" style={{ ...ikonBtn(p), cursor: "pointer" }}>
                <Paperclip size={14} />
                <input type="file" hidden onChange={(e) => { unggah(e.target.files?.[0], "lampiran"); e.target.value = ""; }} />
              </label>
              <Sep p={p} />
              <TB p={p} title="Urungkan" onClick={() => perintah("undo")}><Undo2 size={14} /></TB>
              <TB p={p} title="Ulangi" onClick={() => perintah("redo")}><Redo2 size={14} /></TB>
              <TB p={p} title="Hapus format" onClick={() => perintah("removeFormat")}><Eraser size={14} /></TB>
              {unggahNama && (
                <span style={{ marginLeft: "auto", fontSize: 11, color: p.muted, alignSelf: "center" }}>
                  Mengunggah {unggahNama}…
                </span>
              )}
            </div>
          )}

          {mode === "tulis" && (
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

          {mode === "html" && (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
              <div style={{ padding: "7px 14px", fontSize: 11.5, color: p.muted, borderBottom: `1px solid ${p.border}` }}>
                Mode HTML — edit sumber halaman langsung (mendukung tag HTML penuh).
              </div>
              <textarea
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                spellCheck={false}
                style={{
                  flex: 1, width: "100%", border: 0, outline: "none", resize: "none",
                  padding: "16px 20px", background: p.card, color: p.text,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  fontSize: 12.8, lineHeight: 1.7, boxSizing: "border-box",
                }}
              />
            </div>
          )}

          {mode === "pratinjau" && (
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
          )}
        </div>

        {/* panel pengaturan */}
        <aside style={{ width: 320, flex: "none", borderLeft: `1px solid ${p.border}`, background: p.card, overflowY: "auto", padding: "14px 16px", display: "grid", gap: 12, alignContent: "start" }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: p.text }}>Pengaturan halaman</div>

          <label style={label(p)}>
            Kategori
            <input list="kategori-halaman" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} placeholder="Mis. Panduan, Pengumuman" style={input(p)} />
            <datalist id="kategori-halaman">
              {daftarKategori.map((k) => <option key={k} value={k} />)}
            </datalist>
          </label>

          <div style={label(p)}>
            Ikon halaman
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 22, width: 38, height: 38, display: "grid", placeItems: "center", border: `1px solid ${p.border}`, borderRadius: 9 }}>
                {form.icon || "📄"}
              </span>
              <input value={form.icon} onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))} maxLength={4} style={{ ...input(p), width: 90, textAlign: "center", fontSize: 16 }} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1fr)", gap: 3, marginTop: 6 }}>
              {IKON_PILIHAN.map((ic) => (
                <button key={ic} type="button" onClick={() => setForm((f) => ({ ...f, icon: ic }))} title={ic}
                  style={{
                    border: `1px solid ${form.icon === ic ? p.accent : p.border}`,
                    background: form.icon === ic ? p.accentSoft : p.card,
                    borderRadius: 6, cursor: "pointer", fontSize: 15, padding: "2px 0",
                  }}>{ic}</button>
              ))}
            </div>
          </div>

          <label style={label(p)}>
            Ringkasan
            <textarea value={form.excerpt} onChange={(e) => setForm((f) => ({ ...f, excerpt: e.target.value }))} rows={3} style={{ ...input(p), resize: "vertical" }} />
          </label>

          <div style={label(p)}>
            Gambar sampul
            {form.cover_url ? (
              <div style={{ position: "relative" }}>
                <img src={form.cover_url} alt="" style={{ width: "100%", height: 90, objectFit: "cover", borderRadius: 8 }} />
                <button type="button" onClick={() => setForm((f) => ({ ...f, cover_url: "" }))} style={{ ...ikonBtn(p), position: "absolute", top: 6, right: 6 }}>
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
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={a.name}>{a.name}</span>
                <span style={{ color: p.muted, fontSize: 10.5 }}>{ukuranFile(a.size)}</span>
                <button type="button" onClick={() => setForm((f) => ({ ...f, attachments: f.attachments.filter((_, j) => j !== i) }))}
                  style={{ ...ikonBtn(p), width: 22, height: 22, color: p.danger }}>
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>

          <label style={label(p)}>
            Urutan
            <input type="number" value={form.urutan} onChange={(e) => setForm((f) => ({ ...f, urutan: e.target.value }))} style={input(p)} />
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: p.text }}>
            <input type="checkbox" checked={!!form.in_sidebar} onChange={(e) => setForm((f) => ({ ...f, in_sidebar: e.target.checked }))} />
            Tampilkan di sidebar
          </label>

          <div style={{ fontSize: 11, color: p.muted, lineHeight: 1.6, borderTop: `1px solid ${p.border}`, paddingTop: 10 }}>
            Mode <b>HTML</b> untuk menyunting sumber langsung, <b>Pratinjau</b> untuk melihat hasil terbit.
          </div>
        </aside>
      </div>

      {/* dialog dalam aplikasi */}
      {dialog && (
        <div
          onClick={() => setDialog(null)}
          style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(460px, 96vw)", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, boxShadow: "0 24px 50px -22px rgba(15,23,42,.55)", overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, fontSize: 13.5, fontWeight: 800, color: p.text }}>
              {dialog.jenis === "tombol" && "Sisipkan tombol"}
              {dialog.jenis === "tautan" && "Tautkan teks"}
              {dialog.jenis === "video" && "Sisipkan video"}
              {dialog.jenis === "info" && dialog.judul}
            </div>

            <div style={{ padding: "14px 16px", display: "grid", gap: 10 }}>
              {dialog.jenis === "tombol" && (
                <>
                  <label style={label(p)}>
                    Teks tombol
                    <input autoFocus value={dialog.label} onChange={(e) => setDialog({ ...dialog, label: e.target.value })} style={input(p)} />
                  </label>
                  <label style={label(p)}>
                    URL tujuan
                    <input value={dialog.url} onChange={(e) => setDialog({ ...dialog, url: e.target.value })} style={input(p)} />
                  </label>
                  <label style={label(p)}>
                    Gaya
                    <select value={dialog.gaya} onChange={(e) => setDialog({ ...dialog, gaya: e.target.value })} style={input(p)}>
                      <option value="utama">Tombol utama (berwarna)</option>
                      <option value="garis">Tombol garis tepi</option>
                    </select>
                  </label>
                </>
              )}

              {dialog.jenis === "tautan" && (
                <>
                  <label style={label(p)}>
                    URL tujuan
                    <input autoFocus value={dialog.url} onChange={(e) => setDialog({ ...dialog, url: e.target.value })} style={input(p)} />
                  </label>
                  <label style={label(p)}>
                    {teksTerpilih() ? "Teks terpilih akan ditautkan" : "Teks tautan"}
                    <input
                      value={dialog.teks}
                      disabled={!!teksTerpilih()}
                      onChange={(e) => setDialog({ ...dialog, teks: e.target.value })}
                      placeholder="Teks yang tampil"
                      style={{ ...input(p), opacity: teksTerpilih() ? 0.65 : 1 }}
                    />
                  </label>
                </>
              )}

              {dialog.jenis === "video" && (
                <label style={label(p)}>
                  URL video (YouTube / Vimeo / file)
                  <input autoFocus value={dialog.url} onChange={(e) => setDialog({ ...dialog, url: e.target.value })} placeholder="https://youtube.com/watch?v=…" style={input(p)} />
                </label>
              )}

              {dialog.jenis === "info" && (
                <div style={{ fontSize: 12.5, color: p.muted }}>{dialog.pesan}</div>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "10px 16px", borderTop: `1px solid ${p.border}` }}>
              <button type="button" onClick={() => setDialog(null)} style={tombolKecil(p)}>
                {dialog.jenis === "info" ? "Tutup" : "Batal"}
              </button>
              {dialog.jenis !== "info" && (
                <button type="button" onClick={terapkanDialog}
                  style={{ ...tombolKecil(p), background: p.accent, borderColor: p.accent, color: "#fff" }}>
                  Sisipkan
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------- gaya kecil ------------------------------ */

const PencilIcon = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const TB = ({ p, title, onClick, children }) => (
  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} title={title} style={ikonBtn(p)}>
    {children}
  </button>
);

const Sep = ({ p }) => <span style={{ width: 1, background: p.border, margin: "2px 4px" }} />;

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
