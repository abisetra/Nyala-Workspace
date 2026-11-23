/**
 * Sanitasi HTML isi halaman (Page Control) di sisi server.
 *
 * Daftar izin (allowlist), bukan daftar larangan: tag/atribut yang tidak ada
 * di sini dibuang. Daftarnya disusun dari keluaran editor (PageEditor.jsx) dan
 * isi halaman yang sudah tersimpan, jadi konten lama tidak berubah tampilan.
 *
 * Pasangan di klien: client/src/lib/pageContent.jsx (bersihkanHtml). Kalau
 * editor mendapat blok baru (tag/atribut baru), tambahkan di KEDUA tempat.
 */
import sanitizeHtml from "sanitize-html";

const TAG_DIIZINKAN = [
  "p", "div", "span", "br", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "b", "em", "i", "u", "s", "strike", "del", "ins", "mark", "small", "sub", "sup", "code", "pre", "kbd",
  "blockquote", "aside", "section", "article", "header", "footer",
  "ul", "ol", "li", "dl", "dt", "dd",
  "a", "img", "figure", "figcaption", "video", "iframe",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "details", "summary",
];

const ATRIBUT_UMUM = ["class", "style", "dir", "id", "title", "align", "data-*"];

const ATRIBUT_DIIZINKAN = {
  "*": ATRIBUT_UMUM,
  a: [...ATRIBUT_UMUM, "href", "target", "rel", "name"],
  img: [...ATRIBUT_UMUM, "src", "alt", "width", "height", "loading"],
  video: [...ATRIBUT_UMUM, "src", "controls", "width", "height", "poster"],
  iframe: [...ATRIBUT_UMUM, "src", "width", "height", "frameborder", "allowfullscreen", "allow"],
  td: [...ATRIBUT_UMUM, "colspan", "rowspan"],
  th: [...ATRIBUT_UMUM, "colspan", "rowspan", "scope"],
  col: [...ATRIBUT_UMUM, "span"],
  ol: [...ATRIBUT_UMUM, "start", "type"],
  details: [...ATRIBUT_UMUM, "open"],
};

/** Embed video yang dibuat editor: YouTube & Vimeo saja. */
const HOST_IFRAME = ["www.youtube.com", "youtube.com", "www.youtube-nocookie.com", "player.vimeo.com"];

const OPSI = {
  allowedTags: TAG_DIIZINKAN,
  allowedAttributes: ATRIBUT_DIIZINKAN,
  // URL relatif (/api/..., #halaman:slug, /panduan/...) tetap diizinkan.
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["http", "https", "data"] },
  allowProtocolRelative: false,
  allowedIframeHostnames: HOST_IFRAME,
  allowIframeRelativeUrls: false,
  // Isi tag berbahaya dibuang seluruhnya, bukan hanya pembungkusnya.
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "template", "title", "svg", "math"],
  disallowedTagsMode: "discard",
  transformTags: {
    img: (tagName, attribs) => {
      // data: hanya untuk gambar raster, bukan data:image/svg+xml.
      if (attribs.src && /^data:/i.test(attribs.src) && !/^data:image\/(png|jpe?g|gif|webp);/i.test(attribs.src)) {
        const { src, ...sisa } = attribs;
        return { tagName, attribs: sisa };
      }
      return { tagName, attribs };
    },
  },
};

const POLA_STYLE_BERBAHAYA = /expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/i;

/** HTML yang aman ditampilkan. null/undefined dikembalikan apa adanya. */
export function sanitasiHtml(html) {
  if (html === null || html === undefined) return html;
  const hasil = sanitizeHtml(String(html), OPSI);
  // sanitize-html tidak memeriksa isi atribut style; buang yang berbahaya.
  return hasil.replace(/\sstyle="([^"]*)"/gi, (cocok, isi) =>
    POLA_STYLE_BERBAHAYA.test(isi.replace(/&#x?[0-9a-f]+;?/gi, "")) ? "" : cocok
  );
}
