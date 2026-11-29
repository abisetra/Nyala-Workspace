import React from "react";
import { C } from "../constants.js";
import { ukuranInisial } from "../lib/inisial.js";

// Warna teks otomatis: inisial harus tetap terbaca di atas warna avatar apa pun
// (putih di atas kuning/amber kontrasnya jatuh ke ~1.9).
function readableOn(hex) {
  const h = String(hex || "").replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (full.length < 6) return "#FFFFFF";
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.62 ? "#12151C" : "#FFFFFF";
}

/**
 * Inisial yang konsisten di seluruh aplikasi.
 * Urutan: `init` dari database -> huruf awal nama -> dua huruf pertama `short`.
 */
export function initialsOf(user) {
  if (!user) return "??";
  const dariDb = String(user.init || "").trim();
  if (dariDb) return dariDb.slice(0, 2).toUpperCase();

  const nama = String(user.name || "").trim();
  if (nama) {
    const kata = nama.split(/\s+/).filter(Boolean);
    if (kata.length >= 2) {
      return (kata[0][0] + kata[1][0]).toUpperCase();
    }
    return kata[0].slice(0, 2).toUpperCase();
  }

  const singkat = String(user.short || "").trim();
  if (singkat) return singkat.slice(0, 2).toUpperCase();
  return "??";
}

export function Avatar({ user, size = 36 }) {
  if (!user) return null;

  const bg = user.color || C.slate;
  const fg = readableOn(bg);
  const huruf = initialsOf(user);

  return (
    <span
      className="nyala-avatar"
      data-component="Avatar"
      role="img"
      aria-label={user.name || "Avatar"}
      title={user.name || "Avatar"}
      style={{
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "50%",
        background: bg,
        color: fg,
        fontSize: ukuranInisial(size),
        fontWeight: 700,
        letterSpacing: ".01em",
        lineHeight: 1,
        userSelect: "none",
        boxShadow: "inset 0 0 0 1.5px var(--c-card)",
      }}>
      {huruf}
    </span>
  );
}
