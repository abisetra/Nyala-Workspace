import React, { useEffect, useRef, useState } from "react";
import {
  X, Save, Bold, Italic, Underline, Heading1, Heading2, Heading3, List,
  ListOrdered, Quote, Code, Link2, Image as ImageIcon, Video, Paperclip,
  Minus, Undo2, Redo2, Eraser, MousePointerClick, AlignLeft, AlignCenter,
  AlignRight, Table2, Highlighter, ChevronDown, Eye, FileCode2, Maximize2, Trash2, RotateCcw, Lock, Unlock, LayoutGrid,
} from "lucide-react";
import { api } from "../api.js";
import { IsiHalaman, bersihkanHtml } from "../lib/pageContent.jsx";

const ukuranFile = (n) => {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

const BLOK_SIAP = [
  {
    id: "kartu",
    nama: "Kartu informasi",
    ket: "Satu kartu dengan ikon, judul, dan teks.",
    html:
      '<div class="blok kartu-info"><div class="kartu-ikon">💡</div><h3>Judul kartu</h3><p>Tulis keterangan kartu di sini.</p></div>',
  },
  {
    id: "grid2",
    nama: "2 kartu berdampingan",
    ket: "Dua kartu sejajar (otomatis menumpuk di layar kecil).",
    html:
      '<div class="blok blok-grid kolom-2">' +
      '<div class="kartu-info"><div class="kartu-ikon">🎯</div><h3>Kartu pertama</h3><p>Keterangan kartu pertama.</p></div>' +
      '<div class="kartu-info"><div class="kartu-ikon">🚀</div><h3>Kartu kedua</h3><p>Keterangan kartu kedua.</p></div>' +
      "</div>",
  },
  {
    id: "grid3",
    nama: "3 kartu",
    ket: "Tiga kartu sejajar untuk keunggulan/fitur.",
    html:
      '<div class="blok blok-grid kolom-3">' +
      '<div class="kartu-info"><div class="kartu-ikon">✅</div><h3>Fitur 1</h3><p>Penjelasan singkat fitur pertama.</p></div>' +
      '<div class="kartu-info"><div class="kartu-ikon">⚡</div><h3>Fitur 2</h3><p>Penjelasan singkat fitur kedua.</p></div>' +
      '<div class="kartu-info"><div class="kartu-ikon">🔒</div><h3>Fitur 3</h3><p>Penjelasan singkat fitur ketiga.</p></div>' +
      "</div>",
  },
  {
    id: "kartu-tombol",
    nama: "Kartu + tombol",
    ket: "Kartu informasi dengan tombol tautan di bawahnya.",
    html:
      '<div class="blok kartu-info"><div class="kartu-ikon">📄</div><h3>Judul kartu</h3>' +
      '<p>Keterangan singkat, lalu tombol menuju halaman lain.</p>' +
      '<a class="tombol-halaman tombol-utama" href="#halaman:benefit-penyala" target="_blank" rel="noreferrer">Lihat detail</a></div>',
  },
  {
    id: "statistik",
    nama: "Statistik",
    ket: "Deretan angka besar dengan label.",
    html:
      '<div class="blok blok-statistik">' +
      '<div class="statistik-item"><b>120+</b><span>Anggota aktif</span></div>' +
      '<div class="statistik-item"><b>24</b><span>Divisi</span></div>' +
      '<div class="statistik-item"><b>98%</b><span>Kepuasan</span></div>' +
      "</div>",
  },
  {
    id: "banner",
    nama: "Banner ajakan",
    ket: "Banner berwarna dengan judul, teks, dan tombol.",
    html:
      '<div class="blok blok-banner"><h2>Judul banner</h2><p>Tulis kalimat ajakan singkat di sini.</p>' +
      '<a class="tombol-halaman tombol-utama" href="https://nyalanesia.id" target="_blank" rel="noreferrer">Mulai sekarang</a></div>',
  },
  {
    id: "daftar",
    nama: "Daftar centang",
    ket: "Daftar poin dengan tanda centang.",
    html:
      '<ul class="blok blok-daftar"><li>Poin pertama</li><li>Poin kedua</li><li>Poin ketiga</li></ul>',
  },
  {
    id: "langkah",
    nama: "Langkah bernomor",
    ket: "Panduan langkah 1-2-3 dengan nomor.",
    html:
      '<div class="blok blok-langkah">' +
      '<div class="langkah-item"><div class="langkah-nomor">1</div><div><h4>Langkah pertama</h4><p>Penjelasan langkah pertama.</p></div></div>' +
      '<div class="langkah-item"><div class="langkah-nomor">2</div><div><h4>Langkah kedua</h4><p>Penjelasan langkah kedua.</p></div></div>' +
      '<div class="langkah-item"><div class="langkah-nomor">3</div><div><h4>Langkah ketiga</h4><p>Penjelasan langkah ketiga.</p></div></div>' +
      "</div>",
  },
  {
    id: "akordeon",
    nama: "Akordeon (buka-tutup)",
    ket: "Pertanyaan/jawaban yang bisa dibuka.",
    html:
      '<details class="blok blok-akordeon"><summary>Pertanyaan pertama</summary><p>Jawaban singkat di sini.</p></details>' +
      '<details class="blok blok-akordeon"><summary>Pertanyaan kedua</summary><p>Jawaban singkat di sini.</p></details>',
  },
];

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
  daftarHalaman = [],
}) {
  const [mode, setMode] = useState("tulis");
  const [dialog, setDialog] = useState(null);
  const [unggahNama, setUnggahNama] = useState("");
  const [kategoriBaru, setKategoriBaru] = useState(false);
  const [galeriBlok, setGaleriBlok] = useState(false);
  const [gambar, setGambar] = useState(null); // { w, h, rasio, rect }
  const [jagaRasio, setJagaRasio] = useState(true);
  const editorRef = useRef(null);
  const imgRef = useRef(null);
  const seleksiRef = useRef(null);

  useEffect(() => {
    if (mode === "tulis" && editorRef.current) {
      // Sanitasi dulu: innerHTML menjalankan handler seperti <img onerror>.
      editorRef.current.innerHTML = bersihkanHtml(form.content || "");
      netralkanTautan(editorRef.current);
    }
  }, [mode, form.id]);

  // Saat mengedit, klik pada tautan di dalam area tulis tidak boleh membuka
  // tab/halaman baru. Ditangkap di fase capture agar default browser batal.
  useEffect(() => {
    if (mode !== "tulis") return undefined;
    const blokir = (e) => {
      const ed = editorRef.current;
      if (!ed) return;
      const a = e.target?.closest?.("a");
      if (a && ed.contains(a)) {
        e.preventDefault();
        e.stopPropagation();
        const img = a.querySelector("img");
        if (img) pilihGambarEl(img);
        else if (a.parentElement?.tagName === "FIGCAPTION") {
          // klik caption: fokuskan gambar pada figure yang sama
          const gambarFig = a.closest("figure.gambar-halaman")?.querySelector("img");
          if (gambarFig) pilihGambarEl(gambarFig);
        }
      }
    };
    document.addEventListener("click", blokir, true);
    document.addEventListener("auxclick", blokir, true);
    return () => {
      document.removeEventListener("click", blokir, true);
      document.removeEventListener("auxclick", blokir, true);
    };
  }, [mode]);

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

  /** Di editor: simpan href ke data-href lalu lepas atribut href supaya
   *  tautan tidak pernah bisa membuka tab/halaman saat diklik. */
  function netralkanTautan(root) {
    if (!root) return;
    root.querySelectorAll("a").forEach((a) => {
      const href = a.getAttribute("href") || a.getAttribute("data-href");
      if (href) {
        a.setAttribute("data-href", href);
        a.removeAttribute("href");
      }
    });
  }

  /** HTML yang disimpan: kembalikan href dari data-href. */
  function htmlTersimpan() {
    const ed = editorRef.current;
    if (!ed) return "";
    const klon = ed.cloneNode(true);
    klon.querySelectorAll("a[data-href]").forEach((a) => {
      a.setAttribute("href", a.getAttribute("data-href"));
    });
    // data-href hanya alat bantu editor: jangan ikut tersimpan.
    klon.querySelectorAll("[data-href]").forEach((el) => el.removeAttribute("data-href"));
    return klon.innerHTML;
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
    netralkanTautan(editorRef.current);
    sinkronIsi();
  }

  /* --------------------------- pengaturan gambar --------------------------- */
  function segarkanRect() {
    if (!imgRef.current) return;
    const r = imgRef.current.getBoundingClientRect();
    setGambar((g) =>
      g
        ? { ...g, rect: { top: r.top, left: r.left, width: r.width, height: r.height } }
        : g
    );
  }

  /** Pilih sebuah <img> di editor (dipakai klik langsung maupun lewat <a>). */
  function pilihGambarEl(t) {
    if (!t) return;
    if (t.tagName === "IMG" && editorRef.current?.contains(t)) {
      imgRef.current = t;
      const r = t.getBoundingClientRect();
      const nw = t.naturalWidth || r.width;
      const nh = t.naturalHeight || r.height;
      const fig = t.closest("figure.gambar-halaman");
      const cap = fig?.querySelector("figcaption")?.textContent || t.getAttribute("data-caption") || "";
      const tautan =
        t.closest("a")?.getAttribute("href") ||
        t.getAttribute("data-href") ||
        fig?.querySelector("figcaption a")?.getAttribute("href") ||
        "";
      setGambar({
        w: Math.round(r.width),
        h: Math.round(r.height),
        alamiW: nw,
        alamiH: nh,
        rasio: nh ? nw / nh : 1,
        caption: cap,
        link: tautan,
        rect: { top: r.top, left: r.left, width: r.width, height: r.height },
      });
    } else if (gambar) {
      setGambar(null);
      imgRef.current = null;
    }
  }

  /** Klik di area tulis: pilih gambar, dan cegah tautan terbuka saat mengedit. */
  function tanganiKlikEditor(e) {
    const a = e.target.closest?.("a");
    const imgDiTautan = a?.querySelector?.("img");
    if (a && editorRef.current?.contains(a)) {
      e.preventDefault();
      e.stopPropagation();
      if (imgDiTautan) pilihGambarEl(imgDiTautan);
      return;
    }
    pilihGambarEl(e.target);
  }

  /**
   * Tombol di dalam area tulis: klik = buka dialog edit (teks, URL, gaya).
   * Dipasang native pada mousedown karena Chrome menelan event `click` pada
   * tautan di dalam contentEditable (click tidak pernah sampai ke React).
   */
  React.useEffect(() => {
    const ed = editorRef.current;
    if (!ed || mode !== "tulis") return undefined;
    const onDown = (ev) => {
      const a = ev.target?.closest?.("a.tombol-halaman");
      if (!a || !ed.contains(a)) return;
      ev.preventDefault();
      ev.stopPropagation();
      bukaTombol(a);
    };
    ed.addEventListener("mousedown", onDown, true);
    return () => ed.removeEventListener("mousedown", onDown, true);
  }, [mode]);

  /**
   * Geser gambar di dalam isi halaman (drag untuk mengubah posisi).
   *
   * Yang dipindahkan adalah BLOK teratas yang memuat gambar (mis. <figure> atau
   * <p>), bukan <img> sendirian — supaya caption, tautan, dan gaya tidak lepas.
   * Sebuah placeholder bergaris putus-putus menandai posisi tujuan; saat tombol
   * dilepas, blok dipindah ke sana lalu isi disinkronkan ke state.
   */
  React.useEffect(() => {
    const ed = editorRef.current;
    if (!ed || mode !== "tulis") return undefined;

    const AMBANG = 4; // px sebelum klik dianggap geser
    let calon = null; // { img, x, y, aktif, blok, placeholder }
    ed.dataset.editorTulis = "1"; // penanda CSS: kursor "grab" pada gambar

    const blokTeratas = (el) => {
      let n = el;
      while (n && n.parentElement && n.parentElement !== ed) n = n.parentElement;
      return n && n.parentElement === ed ? n : null;
    };

    const bersihkan = () => {
      if (calon?.placeholder) calon.placeholder.remove();
      if (calon?.blok) {
        calon.blok.style.display = "";
        calon.blok.style.opacity = "";
      }
      calon = null;
      delete ed.dataset.seretGambar;
    };

    const onDown = (ev) => {
      if (ev.button !== 0) return;
      const img = ev.target?.closest?.("img");
      if (!img || !ed.contains(img)) return;
      calon = { img, x: ev.clientX, y: ev.clientY, aktif: false };
    };

    const mulaiSeret = () => {
      const blok = blokTeratas(calon.img);
      if (!blok) return bersihkan();
      const r = blok.getBoundingClientRect();
      const placeholder = document.createElement("div");
      placeholder.setAttribute("data-seret-placeholder", "1");
      placeholder.style.cssText = `height:${Math.max(24, Math.round(r.height))}px;margin:8px 0;border:2px dashed ${
        getComputedStyle(ed).color || "#94a3b8"
      };border-radius:10px;background:rgba(148,163,184,.10);`;
      blok.parentElement.insertBefore(placeholder, blok);
      blok.style.display = "none";
      calon = { ...calon, aktif: true, blok, placeholder };
      ed.dataset.seretGambar = "1";
      document.body.style.userSelect = "none";
    };

    const onMove = (ev) => {
      if (!calon) return;
      if (!calon.aktif) {
        if (Math.abs(ev.clientX - calon.x) < AMBANG && Math.abs(ev.clientY - calon.y) < AMBANG) return;
        mulaiSeret();
        if (!calon?.aktif) return;
        ev.preventDefault();
      }

      const anak = [...ed.children].filter(
        (n) => n !== calon.placeholder && n !== calon.blok && !n.hasAttribute("data-seret-placeholder")
      );
      let sisipSebelum = null;
      for (const n of anak) {
        const r = n.getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) {
          sisipSebelum = n;
          break;
        }
      }
      if (sisipSebelum) ed.insertBefore(calon.placeholder, sisipSebelum);
      else ed.appendChild(calon.placeholder);
      ev.preventDefault();
    };

    const onUp = () => {
      if (!calon) return;
      const { aktif, blok, placeholder } = calon;
      if (!aktif) {
        calon = null;
        return;
      }
      if (blok && placeholder && placeholder.parentElement) {
        placeholder.parentElement.insertBefore(blok, placeholder);
        blok.style.display = "";
        blok.style.opacity = "";
        const img = blok.querySelector("img");
        if (img) pilihGambarEl(img); // tetap terpilih supaya panel ukuran aktif
      }
      document.body.style.userSelect = "";
      bersihkan();
      sinkronIsi();
    };

    const cegahDragBawaan = (ev) => {
      if (ev.target?.closest?.("img")) ev.preventDefault();
    };

    ed.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    ed.addEventListener("dragstart", cegahDragBawaan);

    return () => {
      document.body.style.userSelect = "";
      bersihkan();
      delete ed.dataset.editorTulis;
      ed.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      ed.removeEventListener("dragstart", cegahDragBawaan);
    };
  }, [mode]);

  /** Terapkan ukuran (piksel) ke gambar terpilih. */
  function aturGambar(lebar, tinggi) {
    const img = imgRef.current;
    if (!img) return;
    const w = Math.max(24, Math.round(Number(lebar) || 0));
    const h = tinggi == null ? null : Math.max(24, Math.round(Number(tinggi) || 0));
    img.style.width = `${w}px`;
    img.style.height = h ? `${h}px` : "auto";
    img.style.maxWidth = "100%";
    const r = img.getBoundingClientRect();
    setGambar((g) => (g ? { ...g, w, h: h ?? Math.round(r.height), rect: { top: r.top, left: r.left, width: r.width, height: r.height } } : g));
    sinkronIsi();
  }

  /** Ubah lebar; tinggi mengikuti rasio bila kunci rasio aktif. */
  function ubahLebar(nilai) {
    const w = Number(nilai) || 0;
    if (jagaRasio && gambar?.rasio) aturGambar(w, w / gambar.rasio);
    else aturGambar(w, gambar?.h);
  }

  function ubahTinggi(nilai) {
    const h = Number(nilai) || 0;
    if (jagaRasio && gambar?.rasio) aturGambar(h * gambar.rasio, h);
    else aturGambar(gambar?.w, h);
  }

  /** Seleksi yang sedang aktif bila berada di dalam area tulis. */
  function seleksiDiEditor() {
    try {
      const sel = window.getSelection?.();
      if (!sel || sel.rangeCount === 0) return null;
      const r = sel.getRangeAt(0);
      if (editorRef.current && editorRef.current.contains(r.commonAncestorContainer)) return r;
      return null;
    } catch {
      return null;
    }
  }

  /** Ubah ukuran font teks terpilih (px). */
  function ubahUkuranFont(px) {
    // Prioritaskan seleksi yang masih hidup di editor, lalu seleksi tersimpan.
    const r = seleksiDiEditor() || seleksiRef.current;
    if (!r) return;
    if (r.collapsed) return;
    const sel = window.getSelection?.();
    if (!sel) return;
    const span = document.createElement("span");
    if (px) span.style.fontSize = `${px}px`;
    try {
      r.surroundContents(span);
    } catch {
      const frag = r.extractContents();
      span.appendChild(frag);
      r.insertNode(span);
    }
    const baru = document.createRange();
    baru.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(baru);
    sinkronIsi();
  }

  /** Ambil ukuran font dari teks terpilih (untuk indikator dropdown). */
  function ukuranSaatIni() {
    try {
      const el = window.getSelection?.()?.anchorNode?.parentElement;
      if (!el) return "";
      return String(Math.round(parseFloat(getComputedStyle(el).fontSize) || 0) || "");
    } catch {
      return "";
    }
  }

  /** Pasang/lepas tautan pada gambar (caption ikut tertaut). */
  function aturTautanGambar(url) {
    const img = imgRef.current;
    if (!img) return;
    let fig = img.closest("figure.gambar-halaman");
    if (!fig) {
      fig = document.createElement("figure");
      fig.className = "gambar-halaman";
      img.parentNode.insertBefore(fig, img);
      fig.appendChild(img);
      fig.appendChild(document.createElement("figcaption"));
    }

    img.setAttribute("data-href", url || "");

    // ----- gambar -----
    const tautanLama = fig.querySelector("a.gambar-link") || (img.parentElement?.tagName === "A" ? img.parentElement : null);
    if (!url) {
      if (tautanLama) tautanLama.replaceWith(img);
    } else {
      let a = tautanLama;
      if (!a) {
        a = document.createElement("a");
        a.className = "gambar-link";
        img.parentNode.insertBefore(a, img);
        a.appendChild(img);
      }
      a.className = "gambar-link";
      a.setAttribute("href", url);
      if (atributTautan(url)) {
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noreferrer");
      } else {
        a.removeAttribute("target");
        a.removeAttribute("rel");
      }
    }

    // ----- caption -----
    const cap = fig.querySelector("figcaption");
    if (cap) {
      const teks = cap.textContent || "";
      cap.innerHTML = "";
      if (url) {
        const ca = document.createElement("a");
        ca.setAttribute("href", url);
        if (atributTautan(url)) {
          ca.setAttribute("target", "_blank");
          ca.setAttribute("rel", "noreferrer");
        }
        ca.textContent = teks;
        cap.appendChild(ca);
      } else {
        cap.textContent = teks;
      }
    }

    netralkanTautan(editorRef.current);
    setGambar((g) => (g ? { ...g, link: url } : g));
    sinkronIsi();
    segarkanRect();
  }

  /** Tambah/ubah caption gambar (dibungkus <figure> + <figcaption>). */
  function aturCaption(teks) {
    const img = imgRef.current;
    if (!img) return;
    let fig = img.closest("figure.gambar-halaman");
    if (!fig) {
      fig = document.createElement("figure");
      fig.className = "gambar-halaman";
      img.parentNode.insertBefore(fig, img);
      fig.appendChild(img);
      const cap = document.createElement("figcaption");
      fig.appendChild(cap);
    }
    let cap = fig.querySelector("figcaption");
    if (!cap) {
      cap = document.createElement("figcaption");
      fig.appendChild(cap);
    }
    if (gambar?.link) {
      cap.innerHTML = "";
      const ca = document.createElement("a");
      ca.setAttribute("href", gambar.link);
      ca.setAttribute("target", "_blank");
      ca.setAttribute("rel", "noreferrer");
      ca.textContent = teks;
      cap.appendChild(ca);
    } else {
      cap.textContent = teks;
    }
    img.setAttribute("data-caption", teks);
    setGambar((g) => (g ? { ...g, caption: teks } : g));
    sinkronIsi();
    segarkanRect();
  }

  /** Atur cara gambar ditampilkan: sebaris (inline) atau blok sendiri. */
  function aturTampilan(modeTampil) {
    const img = imgRef.current;
    if (!img) return;
    if (modeTampil === "sebaris") {
      img.style.display = "inline-block";
      img.style.verticalAlign = "top";
      img.style.margin = "0 6px 8px 0";
    } else {
      img.style.display = "block";
      img.style.margin = "6px 0";
    }
    sinkronIsi();
    segarkanRect();
  }

  function resetUkuran() {
    const img = imgRef.current;
    if (!img) return;
    img.style.width = "";
    img.style.height = "";
    img.style.maxWidth = "100%";
    const r = img.getBoundingClientRect();
    setGambar((g) => (g ? { ...g, w: Math.round(r.width), h: Math.round(r.height), rect: { top: r.top, left: r.left, width: r.width, height: r.height } } : g));
    sinkronIsi();
  }

  function hapusGambar() {
    const img = imgRef.current;
    if (!img) return;
    img.remove();
    imgRef.current = null;
    setGambar(null);
    sinkronIsi();
  }

  /** Tarik sudut kanan bawah untuk resize bebas. */
  function mulaiTarik(e) {
    e.preventDefault();
    e.stopPropagation();
    const img = imgRef.current;
    if (!img) return;
    const kotak = img.getBoundingClientRect();
    const awalX = e.clientX;
    const awalY = e.clientY;
    const awalW = kotak.width;
    const awalH = kotak.height;
    const rasio = awalH ? awalW / awalH : 1;

    const gerak = (ev) => {
      if (jagaRasio) {
        const w = Math.max(40, awalW + (ev.clientX - awalX));
        aturGambar(w, w / rasio);
      } else {
        aturGambar(awalW + (ev.clientX - awalX), awalH + (ev.clientY - awalY));
      }
    };
    const lepas = () => {
      window.removeEventListener("mousemove", gerak);
      window.removeEventListener("mouseup", lepas);
      segarkanRect();
    };
    window.addEventListener("mousemove", gerak);
    window.addEventListener("mouseup", lepas);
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
        sisipHtml(
          `<figure class="gambar-halaman"><img src="${url}" alt="${hasil.name}" style="max-width:100%;display:inline-block;vertical-align:top;border-radius:10px" /><figcaption></figcaption></figure>`
        );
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
  /** Tautan internal (#halaman:… / #page:…) dibuka di tab yang sama. */
  const atributTautan = (url) =>
    String(url || "").trim().startsWith("#") ? "" : ' target="_blank" rel="noreferrer"';

  // Tanpa argumen = sisip tombol baru. Dengan elemen = edit tombol yang sudah ada.
  const bukaTombol = (el = null) => {
    if (el) {
      const kelas = String(el.className || "");
      setDialog({
        jenis: "tombol",
        label: String(el.textContent || "").trim(),
        url: el.getAttribute("data-href") || el.getAttribute("href") || "https://",
        gaya: kelas.includes("tombol-garis") ? "garis" : "utama",
        node: el,
      });
      return;
    }
    setDialog({ jenis: "tombol", label: "Buka tautan", url: "https://", gaya: "utama", node: null });
  };

  const bukaTautan = () =>
    setDialog({ jenis: "tautan", url: "https://", teks: teksTerpilih() || "", target: "_blank" });

  const bukaVideo = () => setDialog({ jenis: "video", url: "" });

  function terapkanDialog() {
    if (!dialog) return;
    if (dialog.jenis === "tombol") {
      const label = String(dialog.label || "").trim();
      const url = String(dialog.url || "").trim();
      if (!label || !url) return;
      const kelas = `tombol-halaman ${dialog.gaya === "utama" ? "tombol-utama" : "tombol-garis"}`;
      const target = atributTautan(url);
      if (dialog.node && dialog.node.isConnected) {
        // Edit tombol yang sudah ada: perbarui teks, tautan, dan gaya di tempat.
        // Di editor tautan disimpan di data-href (href dilepas agar tidak
        // terbuka saat menyunting); htmlTersimpan mengembalikannya saat simpan.
        dialog.node.setAttribute("data-href", url);
        dialog.node.removeAttribute("href");
        if (target) {
          dialog.node.setAttribute("target", "_blank");
          dialog.node.setAttribute("rel", "noopener noreferrer");
        } else {
          dialog.node.removeAttribute("target");
          dialog.node.removeAttribute("rel");
        }
        dialog.node.className = kelas;
        dialog.node.textContent = label;
        sinkronIsi();
      } else {
        sisipHtml(`<p><a class="${kelas}" href="${url}"${target}>${label}</a></p>`);
      }
    } else if (dialog.jenis === "tautan") {
      const url = String(dialog.url || "").trim();
      if (!url) return;
      if (teksTerpilih()) {
        perintah("createLink", url);
      } else {
        const label = String(dialog.teks || "").trim() || url;
        sisipHtml(`<a href="${url}"${atributTautan(url)}>${label}</a>`);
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

  /** Hapus tombol yang sedang diedit (dari dialog edit tombol). */
  function hapusTombol() {
    const el = dialog?.node;
    if (el && el.isConnected) {
      const induk = el.parentElement;
      el.remove();
      if (induk && induk.tagName === "P" && !induk.textContent.trim() && !induk.querySelector("img")) induk.remove();
      sinkronIsi();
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
          onClick={() => onSimpan?.(htmlTersimpan())}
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
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const kini = parseInt(ukuranSaatIni() || "14", 10);
                    ubahUkuranFont(Math.max(10, kini - 2));
                  }}
                  title="Perkecil ukuran font"
                  style={{ ...ikonBtn(p), padding: "0 6px", fontSize: 11, fontWeight: 700 }}>
                  A−
                </button>
                <select
                  value=""
                  onChange={(e) => ubahUkuranFont(Number(e.target.value))}
                  title="Ukuran font teks terpilih"
                  style={{
                    height: 27, borderRadius: 7, border: `1px solid ${p.border}`,
                    background: p.card, color: p.text, fontSize: 11.5, padding: "0 4px",
                  }}>
                  <option value="">Ukuran</option>
                  {[10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 48].map((px) => (
                    <option key={px} value={px}>{px} px</option>
                  ))}
                </select>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const kini = parseInt(ukuranSaatIni() || "14", 10);
                    ubahUkuranFont(Math.min(72, kini + 2));
                  }}
                  title="Perbesar ukuran font"
                  style={{ ...ikonBtn(p), padding: "0 6px", fontSize: 11, fontWeight: 700 }}>
                  A+
                </button>
              </span>
              <Sep p={p} />
              <TB p={p} title="Daftar poin" onClick={() => perintah("insertUnorderedList")}><List size={14} /></TB>
              <TB p={p} title="Daftar nomor" onClick={() => perintah("insertOrderedList")}><ListOrdered size={14} /></TB>
              <TB p={p} title="Kutipan" onClick={() => perintah("formatBlock", "<blockquote>")}><Quote size={14} /></TB>
              <TB p={p} title="Blok kode" onClick={() => perintah("formatBlock", "<pre>")}><Code size={14} /></TB>
              <TB p={p} title="Garis pemisah" onClick={() => sisipHtml("<hr />")}><Minus size={14} /></TB>
              <TB p={p} title="Sisipkan tabel 3x3" onClick={sisipTabel}><Table2 size={14} /></TB>
              <TB p={p} title="Sisipkan blok / komponen" onClick={() => setGaleriBlok(true)}><LayoutGrid size={14} /></TB>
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
              <TB p={p} title="Sisipkan tombol" onClick={() => bukaTombol()}><MousePointerClick size={14} /></TB>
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
            <div style={{ flex: 1, overflowY: "auto", background: p.surface, padding: "18px 18px 26px" }} onClickCapture={tanganiKlikEditor} onScroll={() => setTimeout(segarkanRect, 0)}>
              <div style={{
                maxWidth: 900, margin: "0 auto", background: p.card,
                border: `1px solid ${p.border}`, borderRadius: 12,
                boxShadow: "0 1px 2px rgba(18,26,51,.04), 0 8px 24px -18px rgba(18,26,51,.28)",
              }}>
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
                  minHeight: 420, padding: "26px 30px 60px", outline: "none",
                  color: p.text, fontSize: 14.5, lineHeight: 1.75,
                  width: "100%", boxSizing: "border-box",
                }}
              />
              </div>

              {gambar && (
                <>
                  <div style={{
                    position: "fixed", top: gambar.rect.top, left: gambar.rect.left,
                    width: gambar.rect.width, height: gambar.rect.height,
                    border: `2px solid ${p.accent}`, borderRadius: 6, pointerEvents: "none", zIndex: 250,
                  }} />
                  <div
                    onMouseDown={mulaiTarik}
                    title="Tarik untuk ubah ukuran"
                    style={{
                      position: "fixed",
                      top: gambar.rect.top + gambar.rect.height - 8,
                      left: gambar.rect.left + gambar.rect.width - 8,
                      width: 16, height: 16, borderRadius: 4, background: p.accent,
                      border: "2px solid #fff", cursor: "nwse-resize", zIndex: 251,
                      boxShadow: "0 1px 4px rgba(15,23,42,.35)",
                    }}
                  />
                </>
              )}
            </div>
          )}

          {mode === "tulis" && gambar && (
            <div style={{
              display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
              padding: "8px 12px", borderTop: `1px solid ${p.border}`, background: p.card,
            }}>
              <ImageIcon size={15} style={{ color: p.accent }} />
              <span style={{ fontSize: 11.5, fontWeight: 700, color: p.text }}>Ukuran gambar</span>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: p.muted }}>
                Lebar
                <input
                  type="number"
                  value={gambar.w}
                  min={24}
                  onChange={(e) => ubahLebar(e.target.value)}
                  style={{ ...input(p), width: 74, padding: "5px 7px", textAlign: "right" }}
                />
                px
              </label>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: p.muted }}>
                Tinggi
                <input
                  type="number"
                  value={gambar.h}
                  min={24}
                  onChange={(e) => ubahTinggi(e.target.value)}
                  style={{ ...input(p), width: 74, padding: "5px 7px", textAlign: "right" }}
                />
                px
              </label>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: p.muted }}>
                Caption
                <input
                  type="text"
                  value={gambar.caption || ""}
                  onChange={(e) => aturCaption(e.target.value)}
                  placeholder="Teks keterangan gambar…"
                  style={{ ...input(p), width: 200, padding: "5px 8px" }}
                />
              </label>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: p.muted }}>
                Tautan
                <input
                  type="text"
                  value={gambar.link || ""}
                  onChange={(e) => aturTautanGambar(e.target.value)}
                  placeholder="https://… atau #halaman:slug"
                  style={{ ...input(p), width: 220, padding: "5px 8px" }}
                />
              </label>

              {daftarHalaman.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const h = daftarHalaman.find((x) => x.slug === e.target.value);
                    if (h) aturTautanGambar(`#halaman:${h.slug}`);
                  }}
                  title="Tautkan gambar ke halaman"
                  style={{ ...input(p), width: 150, padding: "5px 7px" }}>
                  <option value="">Pilih halaman…</option>
                  {daftarHalaman.map((h) => (
                    <option key={h.slug} value={h.slug}>{h.title}</option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setJagaRasio((v) => !v)}
                title={jagaRasio ? "Rasio terkunci (klik untuk bebas)" : "Rasio bebas (klik untuk kunci)"}
                style={{
                  ...tombolKecil(p), display: "inline-flex", alignItems: "center", gap: 4,
                  background: jagaRasio ? p.accentSoft : p.card,
                  color: jagaRasio ? p.accent : p.text, borderColor: jagaRasio ? p.accent : p.border,
                }}>
                {jagaRasio ? <Lock size={12} /> : <Unlock size={12} />}
                {jagaRasio ? "Rasio" : "Bebas"}
              </button>

              <span style={{ display: "inline-flex", gap: 4 }}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => aturTampilan("sebaris")}
                  style={{ ...tombolKecil(p), padding: "5px 8px", fontSize: 11 }}
                  title="Biarkan gambar sebaris dengan gambar lain">
                  Sebaris
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => aturTampilan("blok")}
                  style={{ ...tombolKecil(p), padding: "5px 8px", fontSize: 11 }}
                  title="Gambar memakai baris sendiri">
                  Blok
                </button>
              </span>

              <span style={{ display: "inline-flex", gap: 4 }}>
                {[25, 50, 75, 100].map((persen) => (
                  <button
                    key={persen}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const ed = editorRef.current;
                      const lebarArea = ed ? ed.clientWidth - 60 : 700;
                      const w = Math.max(40, Math.round((lebarArea * persen) / 100));
                      if (jagaRasio && gambar.rasio) aturGambar(w, w / gambar.rasio);
                      else aturGambar(w, gambar.h);
                      if (persen <= 50) aturTampilan("sebaris");
                    }}
                    style={{ ...tombolKecil(p), padding: "5px 8px", fontSize: 11 }}>
                    {persen}%
                  </button>
                ))}
              </span>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => aturGambar(gambar.alamiW, gambar.alamiH)}
                style={{ ...tombolKecil(p), padding: "5px 8px", fontSize: 11 }}
                title="Ukuran asli gambar">
                <RotateCcw size={11} /> Asli
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={resetUkuran}
                style={{ ...tombolKecil(p), padding: "5px 8px", fontSize: 11 }}>
                <Maximize2 size={11} /> Auto
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={hapusGambar}
                style={{ ...tombolKecil(p), padding: "5px 8px", fontSize: 11, color: p.danger }}>
                <Trash2 size={11} /> Hapus
              </button>

              <span style={{ marginLeft: "auto", fontSize: 10.5, color: p.muted }}>
                Tarik sudut kanan-bawah untuk resize bebas
              </span>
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
                {(() => {
                  const gaya = form.title_style || {};
                  const rata = gaya.align || "left";
                  const warna = gaya.color || "#ffffff";
                  return (
                    <div style={{
                      position: "relative", borderRadius: 10, overflow: "hidden", marginBottom: 16,
                      background: form.cover_url
                        ? `url(${form.cover_url}) center/cover no-repeat`
                        : `linear-gradient(135deg, ${p.accent}, color-mix(in srgb, ${p.accent} 55%, #0f172a))`,
                      minHeight: 120, height: 120, display: "flex", alignItems: "flex-end",
                    }}>
                      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(15,23,42,.82) 8%, rgba(15,23,42,.28) 55%, rgba(15,23,42,.05) 100%)" }} />
                      <div style={{ position: "relative", width: "100%", padding: "11px 18px 10px", textAlign: rata }}>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,.86)", marginBottom: 6 }}>
                          {form.category || "Halaman"}
                        </div>
                        <div style={{
                          fontSize: Number(gaya.size) || 30, fontWeight: 800, color: warna,
                          display: "flex", alignItems: "center", gap: 8,
                          justifyContent: rata === "center" ? "center" : rata === "right" ? "flex-end" : "flex-start",
                          textShadow: "0 2px 12px rgba(0,0,0,.35)", lineHeight: 1.15,
                        }}>
                          <span>{form.icon || "📄"}</span> {form.title || "(tanpa judul)"}
                        </div>
                        {form.excerpt ? (
                          <div style={{ fontSize: 13, color: "rgba(255,255,255,.9)", marginTop: 6 }}>{form.excerpt}</div>
                        ) : null}
                      </div>
                    </div>
                  );
                })()}
                <IsiHalaman isi={form.content} palet={p} />
              </div>
            </div>
          )}
        </div>

        {/* panel pengaturan */}
        <aside style={{ width: 320, flex: "none", borderLeft: `1px solid ${p.border}`, background: p.card, overflowY: "auto", padding: "14px 16px", display: "grid", gap: 12, alignContent: "start" }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: p.text }}>Pengaturan halaman</div>

          <label style={label(p)}>
            Kategori (submenu)
            {(() => {
              const opsi = [...new Set([...(daftarKategori || []), form.category].filter(Boolean))];
              const pakaiBaru = kategoriBaru || (form.category && !opsi.includes(form.category));
              return (
                <>
                  <select
                    value={pakaiBaru ? "__baru" : form.category || ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "__baru") {
                        setKategoriBaru(true);
                        setForm((f) => ({ ...f, category: "" }));
                      } else {
                        setKategoriBaru(false);
                        setForm((f) => ({ ...f, category: v }));
                      }
                    }}
                    style={input(p)}>
                    <option value="">— tanpa kategori —</option>
                    {opsi.map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                    <option value="__baru">+ Kategori baru…</option>
                  </select>

                  {pakaiBaru && (
                    <input
                      autoFocus
                      value={form.category}
                      onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                      placeholder="Nama kategori baru, mis. Penyala Hub"
                      style={{ ...input(p), marginTop: 6 }}
                    />
                  )}
                  <span style={{ fontSize: 10.5, color: p.muted }}>
                    Kategori menjadi submenu di sidebar. Kategori baru otomatis dibuat saat disimpan.
                  </span>
                </>
              );
            })()}
          </label>

          <div style={label(p)}>
            Gaya judul
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select
                  value={form.title_style?.size || 30}
                  onChange={(e) => setForm((f) => ({ ...f, title_style: { ...(f.title_style || {}), size: Number(e.target.value) } }))}
                  style={{ ...input(p), width: 96 }}>
                  {[22, 26, 30, 34, 38, 42, 48, 56].map((px) => (
                    <option key={px} value={px}>{px} px</option>
                  ))}
                </select>
                <div style={{ display: "inline-flex", gap: 3 }}>
                  {[["left", "Kiri"], ["center", "Tengah"], ["right", "Kanan"]].map(([v, t]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, title_style: { ...(f.title_style || {}), align: v } }))}
                      style={{
                        ...tombolKecil(p), padding: "5px 8px", fontSize: 11,
                        background: (form.title_style?.align || "left") === v ? p.accentSoft : p.card,
                        color: (form.title_style?.align || "left") === v ? p.accent : p.text,
                      }}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                <span style={{ fontSize: 10.5, color: p.muted }}>Warna</span>
                {[["", "Auto"], ["#ffffff", "Putih"], ["#111827", "Gelap"], ["#11267d", "Brand"]].map(([w, t]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, title_style: { ...(f.title_style || {}), color: w } }))}
                    title={t}
                    style={{
                      width: 22, height: 22, borderRadius: 6, cursor: "pointer",
                      border: `1px solid ${(form.title_style?.color || "") === w ? p.accent : p.border}`,
                      background: w || `linear-gradient(135deg, ${p.text} 50%, ${p.card} 50%)`,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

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
            Tampilkan di menu sidebar
          </label>

          <div style={{ fontSize: 11, color: p.muted, lineHeight: 1.6, borderTop: `1px solid ${p.border}`, paddingTop: 10 }}>
            Jika “Tampilkan di menu sidebar” dimatikan, halaman <b>disembunyikan dari menu</b> tetapi tetap
            bisa dibuka lewat tautan langsung (mis. dari tombol atau tulisan yang diberi link).
            <br /><br />
            Mode <b>HTML</b> untuk menyunting sumber langsung, <b>Pratinjau</b> untuk melihat hasil terbit.
          </div>
        </aside>
      </div>

      {/* galeri blok siap pakai */}
      {galeriBlok && (
        <div onClick={() => setGaleriBlok(false)} style={{ position: "fixed", inset: 0, zIndex: 262, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(720px,96vw)", maxHeight: "86vh", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: p.text }}>Sisipkan blok / komponen</div>
              <button type="button" onClick={() => setGaleriBlok(false)} style={ikonBtn(p)}><X size={14} /></button>
            </div>
            <div style={{ padding: 14, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              {BLOK_SIAP.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    sisipHtml(b.html);
                    setGaleriBlok(false);
                  }}
                  style={{
                    textAlign: "left", padding: "12px 13px", borderRadius: 10,
                    border: `1px solid ${p.border}`, background: p.surface, cursor: "pointer",
                    display: "grid", gap: 4,
                  }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: p.text }}>{b.nama}</span>
                  <span style={{ fontSize: 11, color: p.muted, lineHeight: 1.5 }}>{b.ket}</span>
                </button>
              ))}
            </div>
            <div style={{ padding: "10px 16px", borderTop: `1px solid ${p.border}`, fontSize: 11, color: p.muted }}>
              Setelah disisipkan, klik teksnya untuk mengubah isi. Blok otomatis menyesuaikan lebar layar.
            </div>
          </div>
        </div>
      )}

      {/* dialog dalam aplikasi */}
      {dialog && (
        <div
          onClick={() => setDialog(null)}
          style={{ position: "fixed", inset: 0, zIndex: 260, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(460px, 96vw)", background: p.card, border: `1px solid ${p.border}`, borderRadius: 12, boxShadow: "0 24px 50px -22px rgba(15,23,42,.55)", overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${p.border}`, fontSize: 13.5, fontWeight: 800, color: p.text }}>
              {dialog.jenis === "tombol" && (dialog.node ? "Edit tombol" : "Sisipkan tombol")}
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
                  {daftarHalaman.length > 0 && (
                    <label style={label(p)}>
                      Atau tautkan ke halaman
                      <select
                        value=""
                        onChange={(e) => {
                          const h = daftarHalaman.find((x) => x.slug === e.target.value);
                          if (h) setDialog({ ...dialog, url: `#halaman:${h.slug}`, label: dialog.label === "Buka tautan" ? h.title : dialog.label });
                        }}
                        style={input(p)}>
                        <option value="">— pilih halaman —</option>
                        {daftarHalaman.map((h) => (
                          <option key={h.slug} value={h.slug}>{h.title}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}

              {dialog.jenis === "tautan" && (
                <>
                  <label style={label(p)}>
                    URL tujuan
                    <input autoFocus value={dialog.url} onChange={(e) => setDialog({ ...dialog, url: e.target.value })} style={input(p)} />
                  </label>
                  {daftarHalaman.length > 0 && (
                    <label style={label(p)}>
                      Atau pilih halaman
                      <select
                        value=""
                        onChange={(e) => {
                          const h = daftarHalaman.find((x) => x.slug === e.target.value);
                          if (h) setDialog({ ...dialog, url: `#halaman:${h.slug}`, teks: dialog.teks || h.title });
                        }}
                        style={input(p)}>
                        <option value="">— pilih halaman —</option>
                        {daftarHalaman.map((h) => (
                          <option key={h.slug} value={h.slug}>{h.title}</option>
                        ))}
                      </select>
                    </label>
                  )}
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
              {dialog.jenis === "tombol" && dialog.node && (
                <button type="button" onClick={hapusTombol}
                  style={{ ...tombolKecil(p), marginRight: "auto", color: p.danger, borderColor: p.danger }}>
                  Hapus tombol
                </button>
              )}
              <button type="button" onClick={() => setDialog(null)} style={tombolKecil(p)}>
                {dialog.jenis === "info" ? "Tutup" : "Batal"}
              </button>
              {dialog.jenis !== "info" && (
                <button type="button" onClick={terapkanDialog}
                  style={{ ...tombolKecil(p), background: p.accent, borderColor: p.accent, color: "#fff" }}>
                  {dialog.jenis === "tombol" && dialog.node ? "Simpan" : "Sisipkan"}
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
