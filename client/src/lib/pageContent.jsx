import React from "react";
import { Markdown } from "./markdown.jsx";

/*
 * Sanitasi HTML isi halaman berbasis daftar izin (allowlist).
 * Pasangan di server: server/lib/sanitasi-html.js. Kalau editor mendapat blok
 * baru (tag/atribut baru), tambahkan di KEDUA tempat.
 */
const TAG_DIIZINKAN = new Set([
  "P", "DIV", "SPAN", "BR", "HR",
  "H1", "H2", "H3", "H4", "H5", "H6",
  "STRONG", "B", "EM", "I", "U", "S", "STRIKE", "DEL", "INS", "MARK", "SMALL", "SUB", "SUP", "CODE", "PRE", "KBD",
  "BLOCKQUOTE", "ASIDE", "SECTION", "ARTICLE", "HEADER", "FOOTER",
  "UL", "OL", "LI", "DL", "DT", "DD",
  "A", "IMG", "FIGURE", "FIGCAPTION", "VIDEO", "IFRAME",
  "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD", "CAPTION", "COLGROUP", "COL",
  "DETAILS", "SUMMARY",
]);

// Tag yang dibuang beserta isinya; tag tak dikenal lain hanya "dibuka"
// (isinya dipertahankan sebagai teks/elemen yang diizinkan).
const TAG_BUANG_ISI = new Set([
  "SCRIPT", "STYLE", "LINK", "META", "BASE", "TITLE", "TEMPLATE", "NOSCRIPT",
  "OBJECT", "EMBED", "APPLET", "FRAME", "FRAMESET", "SVG", "MATH",
  "FORM", "INPUT", "BUTTON", "SELECT", "OPTION", "TEXTAREA",
]);

const ATRIBUT_UMUM = ["class", "style", "dir", "id", "title", "align"];
const ATRIBUT_PER_TAG = {
  A: ["href", "target", "rel", "name"],
  IMG: ["src", "alt", "width", "height", "loading"],
  VIDEO: ["src", "controls", "width", "height", "poster"],
  IFRAME: ["src", "width", "height", "frameborder", "allowfullscreen", "allow"],
  TD: ["colspan", "rowspan"],
  TH: ["colspan", "rowspan", "scope"],
  COL: ["span"],
  OL: ["start", "type"],
  DETAILS: ["open"],
};
const ATRIBUT_URL = new Set(["href", "src", "poster"]);
const HOST_IFRAME = new Set(["www.youtube.com", "youtube.com", "www.youtube-nocookie.com", "player.vimeo.com"]);
const POLA_STYLE_BERBAHAYA = /expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/i;

function urlAman(nilai, tag) {
  // Buang spasi & karakter kontrol yang bisa menyamarkan skema ("jav\tascript:").
  const v = String(nilai || "").replace(/[\u0000-\u0020\u007f-\u009f]/g, "").toLowerCase();
  if (!/^[a-z][a-z0-9+.-]*:/.test(v)) return !v.startsWith("//"); // relatif: /api, #halaman:slug
  if (/^(https?:|mailto:|tel:)/.test(v)) return true;
  return tag === "IMG" && /^data:image\/(png|jpe?g|gif|webp);/.test(v);
}

function iframeAman(src) {
  try {
    const u = new URL(src);
    return u.protocol === "https:" && HOST_IFRAME.has(u.hostname);
  } catch {
    return false;
  }
}

function bersihkanElemen(el) {
  for (const anak of [...el.children]) {
    const tag = anak.tagName.toUpperCase();
    if (TAG_BUANG_ISI.has(tag) || (tag === "IFRAME" && !iframeAman(anak.getAttribute("src")))) {
      anak.remove();
      continue;
    }
    if (!TAG_DIIZINKAN.has(tag)) {
      bersihkanElemen(anak);
      anak.replaceWith(...anak.childNodes);
      continue;
    }
    const boleh = new Set([...ATRIBUT_UMUM, ...(ATRIBUT_PER_TAG[tag] || [])]);
    for (const a of [...anak.attributes]) {
      const nama = a.name.toLowerCase();
      const diizinkan = boleh.has(nama) || nama.startsWith("data-");
      if (!diizinkan || nama.startsWith("on")) anak.removeAttribute(a.name);
      else if (ATRIBUT_URL.has(nama) && !urlAman(a.value, tag)) anak.removeAttribute(a.name);
      else if (nama === "style" && POLA_STYLE_BERBAHAYA.test(a.value)) anak.removeAttribute(a.name);
    }
    bersihkanElemen(anak);
  }
}

/** Buang tag/atribut di luar daftar izin sebelum HTML ditampilkan atau diedit. */
export function bersihkanHtml(html) {
  try {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    bersihkanElemen(doc.body);
    // Tautan ke halaman internal (mis. #halaman:slug / #page:slug) harus
    // berpindah di tab yang sama, bukan membuka tab baru.
    doc.body.querySelectorAll("a[href]").forEach((a) => {
      if (String(a.getAttribute("href") || "").trim().startsWith("#")) {
        a.removeAttribute("target");
        a.removeAttribute("rel");
      }
    });
    return doc.body.innerHTML;
  } catch {
    return "";
  }
}

export const htmlDariTeks = (teks) => {
  const t = String(teks || "").trim();
  if (!t) return "";
  return /<[a-z][\s\S]*>/i.test(t) ? t : "";
};

/** Isi halaman: HTML (dari editor kaya) atau Markdown (halaman lama). */
export function IsiHalaman({ isi, palet: p }) {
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
