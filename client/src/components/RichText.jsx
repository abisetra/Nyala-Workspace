/**
 * RichText — merender teks komentar/catatan dengan:
 * 1. Auto-detect URL (http://, https://, www.) menjadi tautan yang bisa diklik langsung.
 * 2. Highlight @mention (cocok dengan daftar anggota atau pola @Nama).
 */
import React, { useMemo } from "react";

const URL_RE = /(https?:\/\/[^\s<>"')\]}]+|www\.[^\s<>"')\]}]+)/gi;

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanTrailingPunct(url) {
  let clean = url;
  let trail = "";
  while (/[.,!?;:]$/.test(clean)) {
    trail = clean.slice(-1) + trail;
    clean = clean.slice(0, -1);
  }
  return { clean, trail };
}

export function RichText({ text, members = [], t }) {
  const str = String(text ?? "");

  const mentionRe = useMemo(() => {
    const tokens = [];
    const seen = new Set();
    for (const m of members || []) {
      for (const raw of [m?.name, m?.short]) {
        const val = String(raw || "").trim();
        if (val && !seen.has(val.toLowerCase())) {
          seen.add(val.toLowerCase());
          tokens.push(val);
        }
      }
    }
    if (!tokens.length) return /@([A-Za-z0-9._-]{2,})/g;
    tokens.sort((a, b) => b.length - a.length);
    return new RegExp(`@(?:${tokens.map(escapeRegex).join("|")})(?=$|[\\s.,!?;:)\\]}"'])`, "gi");
  }, [members]);

  if (!str) return null;

  // Langkah 1: pecah teks berdasarkan URL terlebih dahulu
  const parts = [];
  let lastIndex = 0;
  let match;
  const urlRe = new RegExp(URL_RE.source, "gi");
  while ((match = urlRe.exec(str)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "text", value: str.slice(lastIndex, match.index) });
    }
    const { clean, trail } = cleanTrailingPunct(match[0]);
    const href = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    parts.push({ type: "link", value: clean, href });
    if (trail) parts.push({ type: "text", value: trail });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < str.length) {
    parts.push({ type: "text", value: str.slice(lastIndex) });
  }

  // Langkah 2: pada segmen teks biasa, sorot @mention
  const accent = t?.accent || "#2563EB";
  const accentSoft = t?.accentSoft || "rgba(37, 99, 235, 0.12)";

  const renderTextWithMentions = (segment, keyPrefix) => {
    const nodes = [];
    let idx = 0;
    let m;
    const re = new RegExp(mentionRe.source, "gi");
    while ((m = re.exec(segment)) !== null) {
      // Pastikan @ berada di awal atau didahului spasi/tanda buka
      const prevChar = m.index > 0 ? segment[m.index - 1] : "";
      if (prevChar && !/[\s(\[{"']/.test(prevChar)) {
        continue;
      }
      if (m.index > idx) {
        nodes.push(<React.Fragment key={`${keyPrefix}-t-${idx}`}>{segment.slice(idx, m.index)}</React.Fragment>);
      }
      nodes.push(
        <span
          key={`${keyPrefix}-m-${m.index}`}
          style={{
            display: "inline-block",
            padding: "0 5px",
            borderRadius: 5,
            background: accentSoft,
            color: accent,
            fontWeight: 700,
          }}
        >
          {m[0]}
        </span>
      );
      idx = m.index + m[0].length;
    }
    if (idx < segment.length) {
      nodes.push(<React.Fragment key={`${keyPrefix}-e-${idx}`}>{segment.slice(idx)}</React.Fragment>);
    }
    return nodes;
  };

  return (
    <>
      {parts.map((p, i) => {
        if (p.type === "link") {
          return (
            <a
              key={`lnk-${i}`}
              href={p.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              style={{
                color: accent,
                textDecoration: "underline",
                textUnderlineOffset: 2,
                wordBreak: "break-all",
                fontWeight: 600,
              }}
            >
              {p.value}
            </a>
          );
        }
        return <React.Fragment key={`seg-${i}`}>{renderTextWithMentions(p.value, `seg-${i}`)}</React.Fragment>;
      })}
    </>
  );
}

export default RichText;
