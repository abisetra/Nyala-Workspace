import React from "react";

/**
 * Renderer markdown ringan (tanpa dependensi) untuk halaman Page Control.
 * Mendukung: heading (#, ##, ###), bullet (-, *), daftar bernomor, kutipan (>),
 * blok kode (```), garis pemisah (---), **tebal**, *miring*, `kode`,
 * [teks](tautan), dan ![alt](gambar).
 */
function inline(teks, kunci) {
  const hasil = [];
  const pola =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\))/g;
  let sisa = teks;
  let m;
  let i = 0;
  while ((m = pola.exec(teks)) !== null) {
    if (m.index > 0) hasil.push(teks.slice(0, m.index));
    const t = m[0];
    const key = `${kunci}-${i++}`;
    if (t.startsWith("**")) hasil.push(<strong key={key}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) hasil.push(<code key={key} style={{ background: "rgba(127,138,158,.16)", padding: "1px 5px", borderRadius: 5, fontSize: ".92em" }}>{t.slice(1, -1)}</code>);
    else if (t.startsWith("![")) {
      const cap = t.slice(2, t.indexOf("]"));
      const url = t.slice(t.indexOf("(") + 1, -1);
      hasil.push(<img key={key} src={url} alt={cap} style={{ maxWidth: "100%", borderRadius: 10, margin: "10px 0" }} />);
    } else if (t.startsWith("[")) {
      const label = t.slice(1, t.indexOf("]"));
      const url = t.slice(t.indexOf("(") + 1, -1);
      hasil.push(<a key={key} href={url} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>{label}</a>);
    } else if (t.startsWith("*")) hasil.push(<em key={key}>{t.slice(1, -1)}</em>);
    else hasil.push(t);
    sisa = teks.slice(m.index + t.length);
    teks = sisa;
    pola.lastIndex = 0;
  }
  if (teks) hasil.push(teks);
  return hasil;
}

export function Markdown({ teks, warna = {}, ukuran = 14.5 }) {
  const baris = String(teks || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  let kunci = 0;

  while (i < baris.length) {
    const b = baris[i];

    if (!b.trim()) {
      i += 1;
      continue;
    }

    // blok kode
    if (b.trim().startsWith("```")) {
      const isi = [];
      i += 1;
      while (i < baris.length && !baris[i].trim().startsWith("```")) {
        isi.push(baris[i]);
        i += 1;
      }
      i += 1;
      out.push(
        <pre key={`b${kunci++}`} style={{ background: "rgba(127,138,158,.14)", padding: "12px 14px", borderRadius: 10, overflowX: "auto", fontSize: 12.5, lineHeight: 1.6, margin: "12px 0" }}>
          <code>{isi.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // garis pemisah
    if (/^---+$/.test(b.trim())) {
      out.push(<hr key={`b${kunci++}`} style={{ border: 0, borderTop: `1px solid ${warna.border || "#e3e8f0"}`, margin: "20px 0" }} />);
      i += 1;
      continue;
    }

    // heading
    const h = b.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      const skala = level === 1 ? 25 : level === 2 ? 19 : 16;
      out.push(
        <div key={`b${kunci++}`} style={{ fontSize: skala, fontWeight: 800, lineHeight: 1.3, margin: level === 1 ? "26px 0 10px" : "20px 0 8px", letterSpacing: "-.01em", color: warna.text }}>
          {inline(h[2], `h${kunci}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // kutipan
    if (b.trim().startsWith(">")) {
      const isi = [];
      while (i < baris.length && baris[i].trim().startsWith(">")) {
        isi.push(baris[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      out.push(
        <blockquote key={`b${kunci++}`} style={{ margin: "14px 0", padding: "10px 14px", borderLeft: `3px solid ${warna.accent || "#11267d"}`, background: "rgba(127,138,158,.08)", borderRadius: "0 8px 8px 0", color: warna.muted }}>
          {inline(isi.join(" "), `q${kunci}`)}
        </blockquote>
      );
      continue;
    }

    // daftar bullet / bernomor
    if (/^\s*([-*]|\d+\.)\s+/.test(b)) {
      const bernomor = /^\s*\d+\.\s+/.test(b);
      const item = [];
      while (i < baris.length && /^\s*([-*]|\d+\.)\s+/.test(baris[i])) {
        item.push(baris[i].replace(/^\s*([-*]|\d+\.)\s+/, ""));
        i += 1;
      }
      const Tag = bernomor ? "ol" : "ul";
      out.push(
        <Tag key={`b${kunci++}`} style={{ margin: "10px 0", paddingLeft: 22, display: "grid", gap: 5 }}>
          {item.map((t, n) => (
            <li key={n} style={{ lineHeight: 1.65 }}>{inline(t, `l${kunci}-${n}`)}</li>
          ))}
        </Tag>
      );
      continue;
    }

    // paragraf
    const para = [];
    while (i < baris.length && baris[i].trim() && !/^(#{1,3}\s|>\s*|```|---+$|\s*([-*]|\d+\.)\s+)/.test(baris[i])) {
      para.push(baris[i]);
      i += 1;
    }
    out.push(
      <p key={`b${kunci++}`} style={{ margin: "10px 0", lineHeight: 1.75, fontSize: ukuran, color: warna.text }}>
        {inline(para.join(" "), `p${kunci}`)}
      </p>
    );
  }

  return <div>{out}</div>;
}

export default Markdown;
