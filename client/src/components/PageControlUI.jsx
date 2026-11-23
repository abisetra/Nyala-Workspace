import React, { useEffect, useMemo, useState } from "react";
import {
  FileText, Plus, Pencil, Trash2, Eye, Globe, EyeOff, ChevronDown, ChevronUp, Paperclip, X, ArrowLeft, RotateCcw, Tag, Check, History,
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
  const [arsip, setArsip] = useState(false);
  const [jumlahSampah, setJumlahSampah] = useState(0);
  const [kategoriBuka, setKategoriBuka] = useState(false);
  const [kategoriList, setKategoriList] = useState([]);
  const [kategoriBaru, setKategoriBaru] = useState("");
  const [kategoriEdit, setKategoriEdit] = useState({});
  // Riwayat versi halaman (pemulihan konten yang tertimpa/terhapus).
  const [riwayatTarget, setRiwayatTarget] = useState(null);
  const [riwayatList, setRiwayatList] = useState([]);
  const [riwayatMemuat, setRiwayatMemuat] = useState(false);
  const [riwayatPratinjau, setRiwayatPratinjau] = useState(null);

  async function muat() {
    try {
      const rows = await api.getPages(arsip);
      setDaftar(Array.isArray(rows) ? rows : []);
      const sampah = await api.getPages(true);
      setJumlahSampah(Array.isArray(sampah) ? sampah.length : 0);
    } catch (e) {
      setGalat(e.message || "Gagal memuat halaman");
    } finally {
      setMemuat(false);
    }
  }

  useEffect(() => {
    muat();
    muatKategori(); // urutan kategori dipakai untuk menyusun daftar & dropdown
  }, [arsip]);

  const baru = () => {
    setForm({
      id: null, title: "", slug: "", excerpt: "", content: "", cover_url: "",
      status: "draft", in_sidebar: true, urutan: 0, icon: "📄", category: "", attachments: [],
      title_style: { size: 30, align: "left", color: "" },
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
      title_style: row.title_style && typeof row.title_style === "object" ? row.title_style : { size: 30, align: "left", color: "" },
    });
    setGalat("");
  };

  async function simpan(kontenKustom = null) {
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
        content: typeof kontenKustom === "string" ? kontenKustom : form.content,
        cover_url: form.cover_url,
        status: form.status,
        in_sidebar: form.in_sidebar,
        urutan: Number(form.urutan) || 0,
        icon: form.icon || "📄",
        category: form.category || "",
        attachments: form.attachments || [],
        title_style: form.title_style || {},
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

  async function muatKategori() {
    try {
      const rows = await api.getPageCategories();
      setKategoriList(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setGalat(e.message || "Gagal memuat kategori");
    }
  }

  async function tambahKategori() {
    const nama = kategoriBaru.trim();
    if (!nama) return;
    try {
      await api.addPageCategory(nama);
      setKategoriBaru("");
      await muatKategori();
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal menambah kategori");
    }
  }

  async function simpanNamaKategori(row) {
    const baru = String(kategoriEdit[row.id] ?? row.name).trim();
    if (!baru || baru === row.name) return;
    try {
      await api.renamePageCategory(row.id, baru);
      setKategoriEdit((m) => ({ ...m, [row.id]: undefined }));
      await muatKategori();
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal mengubah nama kategori");
    }
  }

  /** Geser kategori naik/turun lalu simpan seluruh urutan sekaligus. */
  async function geserKategori(row, arah) {
    const idx = kategoriList.findIndex((k) => k.id === row.id);
    const target = idx + arah;
    if (idx < 0 || target < 0 || target >= kategoriList.length) return;
    const baru = [...kategoriList];
    [baru[idx], baru[target]] = [baru[target], baru[idx]];
    try {
      await api.urutPageCategories(baru.map((k, i) => ({ id: k.id, urutan: i + 1 })));
      await muatKategori();
    } catch (e) {
      setGalat(e.message || "Gagal mengubah urutan kategori");
    }
  }

  async function hapusKategori(row) {
    try {
      await api.deletePageCategory(row.id);
      await muatKategori();
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal menghapus kategori");
    }
  }

  async function hapus(row, permanen = false) {
    try {
      await api.deletePage(row.id, permanen);
      setHapusTarget(null);
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal menghapus halaman");
    }
  }

  async function pulihkan(row) {
    try {
      await api.restorePage(row.id);
      await muat();
    } catch (e) {
      setGalat(e.message || "Gagal memulihkan halaman");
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

  /* ----------------------------- riwayat versi ---------------------------- */

  async function bukaRiwayat(row) {
    setRiwayatTarget(row);
    setRiwayatPratinjau(null);
    setRiwayatList([]);
    setRiwayatMemuat(true);
    try {
      setRiwayatList(await api.getPageVersions(row.id));
    } catch (e) {
      setGalat(e.message || "Gagal memuat riwayat");
    } finally {
      setRiwayatMemuat(false);
    }
  }

  async function pratinjauVersi(row, versi) {
    try {
      const isi = await api.getPageVersion(row.id, versi.id);
      setRiwayatPratinjau({ ...isi, ringkas: versi });
    } catch (e) {
      setGalat(e.message || "Gagal membuka versi");
    }
  }

  async function pulihkanVersi(row, versi) {
    const yakin = window.confirm(
      `Pulihkan halaman "${row.title}" ke versi ${tanggal(versi.created_at)} ` +
        `(${versi.panjang_isi} karakter)?\n\nIsi yang sekarang akan disimpan dulu sebagai versi baru, ` +
        `jadi masih bisa dibatalkan.`
    );
    if (!yakin) return;
    setRiwayatMemuat(true);
    try {
      const hasil = await api.restorePageVersion(row.id, versi.id);
      await muat();
      setRiwayatList(await api.getPageVersions(row.id));
      setRiwayatPratinjau(null);
      setGalat("");
      window.alert(`Halaman dipulihkan (${hasil.panjang_isi} karakter).`);
    } catch (e) {
      setGalat(e.message || "Gagal memulihkan versi");
    } finally {
      setRiwayatMemuat(false);
    }
  }

  const perKategori = useMemo(() => {
    // Urutan kategori mengikuti pengaturan helpdesk (page_categories.urutan),
    // bukan abjad. Nama yang belum ada di daftar kategori ditaruh paling akhir.
    const urut = new Map(kategoriList.map((k, i) => [String(k.name).trim(), Number(k.urutan) || i + 1]));
    const map = new Map();
    daftar.forEach((row) => {
      const kunci = (row.category || "").trim() || "Tanpa kategori";
      if (!map.has(kunci)) map.set(kunci, []);
      map.get(kunci).push(row);
    });
    return [...map.entries()].sort(
      (a, b) => (urut.get(a[0]) ?? 9999) - (urut.get(b[0]) ?? 9999) || a[0].localeCompare(b[0])
    );
  }, [daftar, kategoriList]);

  const daftarKategori = useMemo(() => {
    const urut = new Map(kategoriList.map((k, i) => [String(k.name).trim(), Number(k.urutan) || i + 1]));
    return [...new Set(daftar.map((r) => (r.category || "").trim()).filter(Boolean))].sort(
      (a, b) => (urut.get(a) ?? 9999) - (urut.get(b) ?? 9999) || a.localeCompare(b)
    );
  }, [daftar, kategoriList]);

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
        daftarHalaman={daftar.filter((r) => r.status === "published")}
      />
    );
  }

  return (
    <div style={{ padding: "18px 20px 28px", display: "grid", gap: 14, fontFamily: p.font, height: "100%", overflowY: "auto", boxSizing: "border-box", alignContent: "start", gridAutoRows: "max-content" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 19, fontWeight: 800, color: p.text }}>
            <FileText size={18} style={{ color: p.accent }} /> Page Control
          </div>
          <div style={{ fontSize: 12.5, color: p.muted, marginTop: 3 }}>
            {arsip ? `${daftar.length} halaman di sampah` : `${daftar.length} halaman · ${terbit} terbit · ${perKategori.length} kategori`}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button
            onClick={() => { setKategoriBuka(true); muatKategori(); }}
            title="Kelola kategori / submenu halaman"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 11px",
              borderRadius: 9, border: `1px solid ${p.border}`, background: p.card,
              color: p.text, fontSize: 12, fontWeight: 700, cursor: "pointer",
            }}>
            <Tag size={13} /> Kategori
          </button>
          <button
            onClick={() => setArsip((v) => !v)}
            title={arsip ? "Kembali ke daftar halaman" : "Lihat sampah (halaman terhapus)"}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 11px",
              borderRadius: 9, border: `1px solid ${arsip ? p.accent : p.border}`,
              background: arsip ? p.accentSoft : p.card, color: arsip ? p.accent : p.text,
              fontSize: 12, fontWeight: 700, cursor: "pointer",
            }}>
            <RotateCcw size={13} /> {arsip ? "Kembali" : `Sampah${jumlahSampah ? ` (${jumlahSampah})` : ""}`}
          </button>
          {!arsip && (
          <button
            onClick={baru}
            style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 13px",
            borderRadius: 9, border: 0, background: p.accent, color: "#fff",
            fontSize: 12.5, fontWeight: 700, cursor: "pointer",
          }}>
            <Plus size={14} /> Halaman baru
          </button>
          )}
        </div>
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
                            {arsip ? (
                              <>
                                <button onClick={() => pulihkan(row)} title="Pulihkan halaman" style={ikonBtn(p)}><RotateCcw size={13} /></button>
                                <button onClick={() => setHapusTarget({ ...row, permanen: true })} title="Hapus permanen" style={{ ...ikonBtn(p), color: p.danger }}><Trash2 size={13} /></button>
                              </>
                            ) : (
                              <>
                                <button onClick={() => onLihat?.(row.slug)} title="Lihat halaman" style={ikonBtn(p)}><Eye size={13} /></button>
                                <button onClick={() => bukaRiwayat(row)} title="Riwayat versi & pulihkan" style={ikonBtn(p)}><History size={13} /></button>
                                <button onClick={() => edit(row)} title="Edit halaman" style={ikonBtn(p)}><Pencil size={13} /></button>
                                <button onClick={() => setHapusTarget(row)} title="Pindahkan ke sampah" style={{ ...ikonBtn(p), color: p.danger }}><Trash2 size={13} /></button>
                              </>
                            )}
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

      {riwayatTarget && (
        <div onClick={() => setRiwayatTarget(null)} style={{ position: "fixed", inset: 0, zIndex: 265, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(680px,96vw)", maxHeight: "86vh", display: "flex", flexDirection: "column", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, display: "flex", alignItems: "center", gap: 8 }}>
              <History size={15} color={p.accent} />
              <div style={{ fontSize: 13.5, fontWeight: 800, color: p.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                Riwayat: {riwayatTarget.title}
              </div>
              <button onClick={() => setRiwayatTarget(null)} style={ikonBtn(p)} title="Tutup"><X size={14} /></button>
            </div>

            <div style={{ padding: "12px 16px", overflowY: "auto", display: "grid", gap: 8 }}>
              {riwayatMemuat && riwayatList.length === 0 && (
                <div style={{ fontSize: 12.5, color: p.muted }}>Memuat riwayat…</div>
              )}
              {!riwayatMemuat && riwayatList.length === 0 && (
                <div style={{ fontSize: 12.5, color: p.muted }}>
                  Belum ada riwayat. Versi tercatat mulai sekarang: setiap penyuntingan, penghapusan,
                  dan pemulihan akan menyimpan isi sebelumnya.
                </div>
              )}
              {riwayatList.map((v) => (
                <div key={v.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, border: `1px solid ${p.border}`, background: p.surface }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: p.text }}>
                      {tanggal(v.created_at)} · {v.panjang_isi} karakter
                    </div>
                    <div style={{ fontSize: 10.5, color: p.muted }}>
                      {v.sumber || "ubah"} · oleh {v.author || "-"}
                    </div>
                  </div>
                  <button onClick={() => pratinjauVersi(riwayatTarget, v)} style={tombolKecil(p)}>Lihat</button>
                  <button onClick={() => pulihkanVersi(riwayatTarget, v)} style={{ ...tombolKecil(p), color: p.accent, borderColor: p.accent }}>
                    <RotateCcw size={12} /> Pulihkan
                  </button>
                </div>
              ))}

              {riwayatPratinjau && (
                <div style={{ marginTop: 6, borderTop: `1px solid ${p.border}`, paddingTop: 10 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: p.text, marginBottom: 6 }}>
                    Pratinjau versi {tanggal(riwayatPratinjau.created_at)} ({riwayatPratinjau.panjang_isi} karakter)
                  </div>
                  <div style={{ maxHeight: 220, overflowY: "auto", border: `1px solid ${p.border}`, borderRadius: 8, padding: 10, background: "#fff" }}>
                    <IsiHalaman isi={riwayatPratinjau.snapshot?.content || ""} palet={p} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {kategoriBuka && (
        <div onClick={() => setKategoriBuka(false)} style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(520px,96vw)", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, fontSize: 13.5, fontWeight: 800, color: p.text }}>
              Kelola kategori (submenu)
            </div>

            <div style={{ padding: "12px 16px", display: "grid", gap: 8, maxHeight: "52vh", overflowY: "auto" }}>
              {kategoriList.length === 0 ? (
                <div style={{ fontSize: 12.5, color: p.muted }}>Belum ada kategori. Tambahkan di bawah.</div>
              ) : (
                kategoriList.map((row, i) => (
                  <div key={row.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 800, color: p.muted, width: 14, textAlign: "center" }}>{i + 1}</span>
                    <button
                      onClick={() => geserKategori(row, -1)}
                      disabled={i === 0}
                      title="Naikkan urutan"
                      style={{ ...ikonBtn(p), opacity: i === 0 ? 0.35 : 1, cursor: i === 0 ? "default" : "pointer" }}>
                      <ChevronUp size={13} />
                    </button>
                    <button
                      onClick={() => geserKategori(row, 1)}
                      disabled={i === kategoriList.length - 1}
                      title="Turunkan urutan"
                      style={{ ...ikonBtn(p), opacity: i === kategoriList.length - 1 ? 0.35 : 1, cursor: i === kategoriList.length - 1 ? "default" : "pointer" }}>
                      <ChevronDown size={13} />
                    </button>
                    <input
                      value={kategoriEdit[row.id] ?? row.name}
                      onChange={(e) => setKategoriEdit((m) => ({ ...m, [row.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") simpanNamaKategori(row); }}
                      style={{ ...input(p), flex: 1 }}
                    />
                    <span style={{ fontSize: 10.5, color: p.muted, width: 62, textAlign: "right" }}>{row.jumlah} halaman</span>
                    <button
                      onClick={() => simpanNamaKategori(row)}
                      title="Simpan nama"
                      style={{ ...ikonBtn(p), color: p.success }}>
                      <Check size={13} />
                    </button>
                    <button
                      onClick={() => hapusKategori(row)}
                      title="Hapus kategori (halaman tetap ada)"
                      style={{ ...ikonBtn(p), color: p.danger }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: "flex", gap: 6, padding: "10px 16px", borderTop: `1px solid ${p.border}` }}>
              <input
                value={kategoriBaru}
                onChange={(e) => setKategoriBaru(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") tambahKategori(); }}
                placeholder="Nama kategori baru…"
                style={{ ...input(p), flex: 1 }}
              />
              <button onClick={tambahKategori} style={{ ...tombolKecil(p), background: p.accent, borderColor: p.accent, color: "#fff" }}>
                Tambah
              </button>
              <button onClick={() => setKategoriBuka(false)} style={tombolKecil(p)}>Tutup</button>
            </div>
          </div>
        </div>
      )}

      {hapusTarget && (
        <div onClick={() => setHapusTarget(null)} style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(420px,96vw)", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, fontSize: 13.5, fontWeight: 800, color: p.text }}>
              {hapusTarget.permanen ? "Hapus permanen?" : "Pindahkan ke sampah?"}
            </div>
            <div style={{ padding: "14px 16px", fontSize: 12.5, color: p.muted }}>
              {hapusTarget.permanen ? (
                <>Halaman <b style={{ color: p.text }}>{hapusTarget.title}</b> akan dihapus selamanya dan tidak bisa dipulihkan.</>
              ) : (
                <>Halaman <b style={{ color: p.text }}>{hapusTarget.title}</b> dipindahkan ke sampah — masih bisa dipulihkan kapan saja.</>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "10px 16px", borderTop: `1px solid ${p.border}` }}>
              <button onClick={() => setHapusTarget(null)} style={tombolKecil(p)}>Batal</button>
              <button
                onClick={() => hapus(hapusTarget, !!hapusTarget.permanen)}
                style={{ ...tombolKecil(p), background: p.danger, borderColor: p.danger, color: "#fff" }}>
                {hapusTarget.permanen ? "Hapus permanen" : "Pindahkan ke sampah"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Viewer -------------------------------- */

export function PageContentView({ slug, palet: p, onKembali = null, kembaliLabel = "Kembali ke post sebelumnya", onJudul = null }) {
  const [page, setPage] = useState(null);
  const [galat, setGalat] = useState("");
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    let batal = false;
    setMemuat(true);
    api.getPublicPage(slug)
      .then((d) => {
        if (batal) return;
        setPage(d);
        onJudul?.(d?.title || "");
        if (d?.title) document.title = `${d.title} · Nyala Workspace`;
      })
      .catch((e) => {
        if (batal) return;
        setGalat(e.message || "Halaman tidak ditemukan");
        onJudul?.("");
      })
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

  const gaya = page.title_style && typeof page.title_style === "object" ? page.title_style : {};
  const ukuranJudul = Number(gaya.size) || 30;
  const rataJudul = gaya.align || "left";
  const warnaJudul = gaya.color || "#ffffff";

  const lebarIsi = 880; // lebar baca yang nyaman untuk teks

  return (
    <div style={{ height: "100%", overflowY: "auto", background: p.page || p.surface, fontFamily: p.font, boxSizing: "border-box" }}>
      {/* Hero: melebar penuh dari tepi kiri ke tepi kanan area konten */}
      <div style={{
        position: "relative", width: "100%", overflow: "hidden",
        background: page.cover_url
          ? `url(${page.cover_url}) center/cover no-repeat`
          : `linear-gradient(135deg, ${p.accent}, color-mix(in srgb, ${p.accent} 55%, #0f172a))`,
        height: 120, minHeight: 120,
        display: "flex", alignItems: "flex-end",
      }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(15,23,42,.82) 8%, rgba(15,23,42,.28) 55%, rgba(15,23,42,.05) 100%)" }} />
        <div style={{ position: "relative", width: "100%", maxWidth: 1120, margin: "0 auto", padding: "12px 22px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, justifyContent: rataJudul === "center" ? "center" : rataJudul === "right" ? "flex-end" : "flex-start", color: "rgba(255,255,255,.86)", marginBottom: 6 }}>
            <FileText size={13} />
            {page.category ? <span style={{ fontWeight: 700 }}>{page.category}</span> : <span>Halaman</span>}
            <span>·</span>
            <span>Diperbarui {tanggal(page.updated_at)}</span>
          </div>
          <h1 style={{
            display: "flex", alignItems: "center", gap: 10,
            justifyContent: rataJudul === "center" ? "center" : rataJudul === "right" ? "flex-end" : "flex-start",
            fontSize: ukuranJudul, fontWeight: 800, letterSpacing: "-.02em",
            color: warnaJudul, margin: 0, lineHeight: 1.15,
            textShadow: "0 2px 12px rgba(0,0,0,.35)",
          }}>
            <span>{page.icon || "📄"}</span> {page.title}
          </h1>
          {page.excerpt ? (
            <div style={{ fontSize: 13.5, color: "rgba(255,255,255,.9)", margin: "6px 0 0", lineHeight: 1.55, maxWidth: lebarIsi }}>
              {page.excerpt}
            </div>
          ) : null}
        </div>
      </div>

      {/* Body: kartu konten di tengah, teks tetap pada lebar baca nyaman */}
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "18px 22px 44px" }}>
        <div style={{
          background: p.card, border: `1px solid ${p.border}`, borderRadius: 14,
          padding: "22px 26px 26px",
          boxShadow: "0 1px 2px rgba(18,26,51,.05), 0 12px 32px -24px rgba(18,26,51,.4)",
        }}>
          <div style={{ maxWidth: lebarIsi, margin: "0 auto" }}>
            <IsiHalaman isi={page.content} palet={p} />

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
        </div>
      </div>

      {/* Kembali ke post sebelumnya: di paling bawah, setelah kartu body */}
      {onKembali && (
        <div style={{ maxWidth: 1120, margin: "0 auto", padding: "0 22px 44px", display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={onKembali}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "8px 14px", borderRadius: 8, border: `1px solid ${p.border}`,
              background: p.card, color: p.text, fontSize: 12, fontWeight: 650, cursor: "pointer",
            }}>
            <ArrowLeft size={13} /> {kembaliLabel}
          </button>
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

const input = (p) => ({
  width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${p.border}`,
  background: p.card, color: p.text, fontSize: 12.5, outline: "none",
});

const label = (p) => ({ display: "grid", gap: 5, fontSize: 11.5, fontWeight: 650, color: p.muted });

const tombolKecil = (p) => ({
  padding: "6px 11px", borderRadius: 8, border: `1px solid ${p.border}`,
  background: p.card, color: p.text, fontSize: 12, fontWeight: 650, cursor: "pointer",
});

export default PageControlUI;
