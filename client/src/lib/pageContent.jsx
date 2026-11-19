import React from "react";
import { Markdown } from "./markdown.jsx";

/** Buang script/style dan atribut berbahaya sebelum HTML ditampilkan. */
export function bersihkanHtml(html) {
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
