import React, { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { C } from "../constants.js";
import { ukuranInisial } from "../lib/inisial.js";

// ============================================================================
// Primitif UI Nyala Workspace
// Semua komponen memakai kelas .ui-* dari index.css (berbasis CSS variable),
// jadi otomatis ikut tema terang/gelap.
// API ekspor dipertahankan agar 14 halaman lama tetap jalan tanpa diubah.
// ============================================================================

/* ---------------------------------- Avatar --------------------------------- */
/* ---------------------------------- Avatar --------------------------------- */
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
 * Tanpa ini, komponen yang menerima objek user tanpa `init` (mis. hasil join
 * percakapan) menampilkan "HE" sementara di tempat lain "HD".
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

  // Inisial nama di dalam lingkaran berwarna (bukan ikon siluet).
  return (
    <span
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

/* ---------------------------------- Badge ---------------------------------- */
export function Badge({ children, color, small }) {
  const base = color || C.mute;
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold ${
        small ? "px-2 py-0.5 text-[10.5px]" : "px-2.5 py-1 text-[11.5px]"
      }`}
      style={{ background: base + "1A", color: base }}>
      {children}
    </span>
  );
}

/* ---------------------------------- Card ----------------------------------- */
export function Card({ children, className = "", style = {}, padded = true }) {
  return (
    <div className={`ui-card ${padded ? "ui-card-pad" : ""} ${className}`} style={style}>
      {children}
    </div>
  );
}

/* --------------------------------- Button ---------------------------------- */
export function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  icon,
  small,
  className = "",
  type = "button",
  title,
  style,
}) {
  const variants = {
    primary: "ui-btn-primary",
    secondary: "ui-btn-secondary",
    ghost: "ui-btn-ghost",
    danger: "ui-btn-danger",
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={style}
      className={`ui-btn ${variants[variant] || variants.primary} ${
        small ? "ui-btn-sm" : ""
      } ${className}`}>
      {icon}
      {children}
    </button>
  );
}

/* --------------------------------- Modal ----------------------------------- */
/**
 * Panel kanan (drawer) — dipakai untuk form di halaman pengaturan supaya
 * seragam dengan panel kanan pada tampilan workspace.
 */
export function Drawer({ children, onClose, title, subtitle, width = 520 }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in"
      style={{ background: "rgba(9,12,18,.42)" }}
      onMouseDown={onClose}>
      <div
        className="ml-auto flex h-full w-full flex-col animate-slide-left border-l shadow-pop"
        style={{
          maxWidth: width,
          background: C.card,
          borderColor: C.line,
        }}
        onMouseDown={(e) => e.stopPropagation()}>
        <div
          className="flex items-start justify-between gap-3 px-5 py-4"
          style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
              {title}
            </div>
            {subtitle && (
              <div className="mt-0.5 truncate text-[11.5px]" style={{ color: C.mute }}>
                {subtitle}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            className="grid h-7 w-7 flex-none place-items-center rounded-lg transition-colors"
            style={{ color: C.mute, background: C.paper }}
            title="Tutup (Esc)">
            <X size={15} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function Modal({ children, onClose, title, wide }) {
  // Tutup dengan Escape — perilaku standar dialog.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center p-4"
      style={{ background: "rgba(9,12,18,.52)", backdropFilter: "blur(3px)" }}
      onMouseDown={onClose}>
      <div
        className={`w-full animate-slide-up rounded-card border shadow-pop ${
          wide ? "max-w-4xl" : "max-w-lg"
        }`}
        style={{
          background: C.card,
          borderColor: C.line,
          maxHeight: "calc(100vh - 64px)",
          display: "flex",
          flexDirection: "column",
        }}
        onMouseDown={(e) => e.stopPropagation()}>
        {title && (
          <div
            className="flex items-center justify-between gap-3 px-5 py-4"
            style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
              {title}
            </div>
            <button
              onClick={onClose}
              className="grid h-7 w-7 place-items-center rounded-lg transition-colors"
              style={{ color: C.mute, background: C.paper }}
              title="Tutup (Esc)">
              <X size={15} />
            </button>
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/* --------------------------------- Input ----------------------------------- */
export function Input({
  value,
  onChange,
  placeholder,
  type = "text",
  disabled,
  label,
  className = "",
  ...rest
}) {
  const input = (
    <input
      type={type}
      value={value ?? ""}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className={`ui-input ${className}`}
      {...rest}
    />
  );

  if (!label) return input;

  return (
    <div>
      <label className="ui-label">{label}</label>
      {input}
    </div>
  );
}

/* --------------------------------- Select ---------------------------------- */
export function Select({ value, onChange, options, placeholder, label, className = "", ...rest }) {
  const select = (
    <select
      value={value ?? ""}
      onChange={(e) => onChange?.(e.target.value)}
      className={`ui-input ${className}`}
      {...rest}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );

  if (!label) return select;

  return (
    <div>
      <label className="ui-label">{label}</label>
      {select}
    </div>
  );
}

/* ----------------------------- Tambahan baru ------------------------------ */

/* ------------------------------- NumberInput ------------------------------- */
/**
 * Input angka yang nyaman dipakai:
 * - boleh dikosongkan saat mengetik (tidak langsung berubah jadi 0),
 * - menerima koma maupun titik sebagai desimal,
 * - roda mouse tidak mengubah nilai tanpa sengaja,
 * - fokus langsung memilih seluruh isi agar mudah diganti,
 * - nilai dikirim sebagai number (atau "" bila kosong).
 */
export function NumberInput({
  value,
  onChange,
  placeholder,
  disabled,
  label,
  min,
  max,
  izinkanMinus = false,
  step = "any",
  align = "right",
  className = "",
  onEnter,
  ...rest
}) {
  const keTeks = (v) => (v === "" || v === null || v === undefined ? "" : String(v));
  // Minus otomatis boleh bila batas bawahnya negatif, walau prop izinkanMinus
  // tidak dikirim (mis. field hasil yang boleh minus untuk koreksi).
  const bolehMinus = izinkanMinus || (typeof min === "number" && min < 0);
  const batasBawah = min ?? (izinkanMinus ? -Infinity : 0);
  const [teks, setTeks] = React.useState(keTeks(value));

  // Tanda minus / titik yang baru diketik belum jadi angka; teks tidak boleh
  // ditimpa dulu supaya pengguna bisa menulis "-25" dari awal.
  const setengahJadi = (t) => /^-?\.?$/.test(t);

  // Sinkronkan bila nilai dari luar berubah (mis. saat drawer dibuka).
  React.useEffect(() => {
    const luar = keTeks(value);
    if (luar === teks) return;
    if (luar === "" && setengahJadi(teks)) return;
    setTeks(luar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const input = (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={teks}
      disabled={disabled}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onWheel={(e) => e.currentTarget.blur()}
      onKeyDown={(e) => {
        if (e.key === "Enter" && onEnter) onEnter();
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          // panah atas/bawah menaikkan/menurunkan nilai satu langkah
          e.preventDefault();
          const naik = e.key === "ArrowUp";
          const kini = Number(teks.replace(",", ".")) || 0;
          const langkah = step === "any" ? 1 : Number(step) || 1;
          let baru = naik ? kini + langkah : Math.max(batasBawah, kini - langkah);
          if (max !== undefined && baru > max) baru = max;
          setTeks(String(baru));
          onChange?.(baru);
        }
      }}
      onChange={(e) => {
        const v = e.target.value.replace(",", ".");
        const pola = bolehMinus ? /^-?[0-9]*[.]?[0-9]*$/ : /^[0-9]*[.]?[0-9]*$/;
        if (v !== "" && !pola.test(v)) return;
        setTeks(v);
        // "-" / "." belum angka: jangan kirim NaN ke induk.
        const angka = Number(v);
        onChange?.(v === "" || !Number.isFinite(angka) ? "" : angka);
      }}
      onBlur={() => {
        if (teks === "" || teks === "." || teks === "-" || teks === "-.") {
          setTeks("");
          onChange?.("");
          return;
        }
        let n = Number(teks);
        if (!Number.isFinite(n)) n = batasBawah === -Infinity ? 0 : batasBawah;
        if (batasBawah !== -Infinity && n < batasBawah) n = batasBawah;
        if (max !== undefined && n > max) n = max;
        setTeks(String(n));
        onChange?.(n);
      }}
      className={`ui-input ${className}`}
      style={{ textAlign: align, fontVariantNumeric: "tabular-nums" }}
      {...rest}
    />
  );

  if (!label) return input;

  return (
    <div>
      <label className="ui-label">{label}</label>
      {input}
    </div>
  );
}

/** Tombol ikon persegi (topbar, aksi tabel). */
export function IconButton({ children, onClick, title, active, badge }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`relative grid h-[34px] w-[34px] place-items-center rounded-ui border transition-colors ${
        active ? "border-transparent" : ""
      }`}
      style={{
        background: active ? C.paper : C.card,
        borderColor: active ? C.flame + "44" : C.line,
        color: active ? C.flame : C.text,
      }}>
      {children}
      {badge > 0 && (
        <span
          className="absolute -right-1 -top-1 grid h-4 min-w-[16px] place-items-center rounded-full px-1 text-[9px] font-bold text-white"
          style={{ background: C.red, boxShadow: `0 0 0 2px ${C.card}` }}>
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

/** Segmented control (periode: Bulanan/Tahunan). */
export function Segmented({ value, onChange, options }) {
  return (
    <div
      className="flex items-center rounded-ui border p-[2px]"
      style={{ background: C.paper, borderColor: C.line }}>
      {options.map((opt) => {
        const on = opt.value === value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange?.(opt.value)}
            className="rounded-[7px] px-2.5 py-[5px] text-[11.5px] font-semibold transition-all"
            style={
              on
                ? { background: C.card, color: C.text, boxShadow: "var(--sd-1)" }
                : { color: C.mute }
            }>
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Badge status dengan titik (Super/High/Middle/Low). */
const STATUS_TONE = {
  super: { color: "#7C3AED", bg: "#F5F0FF", darkBg: "rgba(167,139,250,.14)" },
  high: { color: "#059669", bg: "#E9FBF3", darkBg: "rgba(52,211,153,.13)" },
  middle: { color: "#2563EB", bg: "#EEF0FF", darkBg: "rgba(139,139,255,.14)" },
  low: { color: "#D97706", bg: "#FFF7E6", darkBg: "rgba(251,191,36,.13)" },
  bad: { color: "#DC2626", bg: "#FEF1F1", darkBg: "rgba(255,107,107,.13)" },
  neutral: { color: "#667085", bg: "#F2F4F7", darkBg: "rgba(147,160,178,.14)" },
};

export function StatusBadge({ tone = "neutral", children }) {
  const t = STATUS_TONE[tone] || STATUS_TONE.neutral;
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return (
    <span
      className="ui-badge"
      style={{ color: t.color, background: isDark ? t.darkBg : t.bg }}>
      {children}
    </span>
  );
}

/** Empty state ringkas. */
export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && (
        <div
          className="mb-3 grid h-11 w-11 place-items-center rounded-xl"
          style={{ background: C.paper, color: C.mute }}>
          {icon}
        </div>
      )}
      <div className="text-[13px] font-bold" style={{ color: C.text }}>
        {title}
      </div>
      {description && (
        <p className="mt-1 max-w-xs text-[11.5px] leading-relaxed" style={{ color: C.mute }}>
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Wrapper skeleton untuk state loading. */
export function Skeleton({ h = 12, w = "100%", radius = 6, className = "" }) {
  return (
    <div
      className={`animate-pulse ${className}`}
      style={{ height: h, width: w, borderRadius: radius, background: C.paper }}
    />
  );
}

/* --------------------------- Konteks bantu label --------------------------- */
export const FormLabelContext = createContext(null);
export function useFormLabel() {
  return useContext(FormLabelContext);
}

/* ------------------------------ AssigneeStack ------------------------------ */
/**
 * Tumpukan avatar assignee seperti tampilan modern. Popover daftar nama
 * dirender lewat portal (position: fixed) agar tidak terpotong oleh tabel,
 * kartu, atau kontainer ber-overflow.
 */
export function AssigneeStack({ names = [], colors = [], max = 3, size = 22, empty = "—" }) {
  const [posisi, setPosisi] = useState(null);
  const tombolRef = React.useRef(null);
  const popRef = React.useRef(null);
  const daftar = (names || []).filter(Boolean);

  useEffect(() => {
    if (!posisi) return;
    const tutup = () => setPosisi(null);
    const onKey = (e) => {
      if (e.key === "Escape") tutup();
    };
    // Gulir di dalam daftar assignee tidak boleh menutup popup — dulu
    // event scroll dari elemen popup ikut tertangkap dan langsung menutup.
    const onScroll = (e) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      tutup();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", tutup);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", tutup);
      window.removeEventListener("keydown", onKey);
    };
  }, [posisi]);

  if (!daftar.length) {
    return <span style={{ fontSize: 11.5, color: C.mute }}>{empty}</span>;
  }

  const buka = () => {
    const r = tombolRef.current?.getBoundingClientRect();
    if (!r) return;
    const lebar = 200;
    const tinggiPerkiraan = Math.min(220, 34 + daftar.length * 26);
    const ruangBawah = window.innerHeight - r.bottom;
    const atas = ruangBawah < tinggiPerkiraan + 16 ? Math.max(8, r.top - tinggiPerkiraan - 6) : r.bottom + 6;
    const kiri = Math.min(Math.max(8, r.left), window.innerWidth - lebar - 8);
    setPosisi({ top: atas, left: kiri, lebar });
  };

  const tampil = daftar.slice(0, max);
  const sisa = daftar.length - tampil.length;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", paddingLeft: 2 }}>
      <button
        ref={tombolRef}
        onClick={(e) => {
          e.stopPropagation();
          if (posisi) setPosisi(null);
          else buka();
        }}
        title={daftar.join(", ")}
        style={{
          display: "inline-flex", alignItems: "center", background: "transparent",
          border: 0, padding: 0, cursor: "pointer", overflow: "visible",
        }}>
        {tampil.map((nama, i) => (
          <span
            key={nama + i}
            style={{
              marginLeft: i === 0 ? 0 : -7,
              display: "inline-flex",
              zIndex: tampil.length - i,
            }}>
            <Avatar user={{ name: nama, color: colors[i] || C.flame }} size={size} />
          </span>
        ))}
        {sisa > 0 && (
          <span
            style={{
              width: size, height: size, borderRadius: 999, marginLeft: -7,
              display: "grid", placeItems: "center",
              background: C.surface3, color: C.text,
              fontSize: size <= 22 ? 9 : 10, fontWeight: 700,
              border: `2px solid ${C.card}`,
            }}>
            +{sisa}
          </span>
        )}
      </button>

      {posisi &&
        createPortal(
          <>
            <span
              onClick={() => setPosisi(null)}
              style={{ position: "fixed", inset: 0, zIndex: 90 }}
            />
            <div
              ref={popRef}
              style={{
                position: "fixed", top: posisi.top, left: posisi.left, width: posisi.lebar,
                zIndex: 91, maxHeight: 220, overflowY: "auto", overscrollBehavior: "contain",
                background: C.card, border: `1px solid ${C.line}`, borderRadius: 10,
                boxShadow: "0 16px 34px -14px rgba(15,23,42,.45)", padding: 6,
              }}>
              {daftar.map((nama, i) => (
                <div
                  key={nama + i}
                  style={{
                    display: "flex", alignItems: "center", gap: 8, padding: "5px 6px",
                    borderRadius: 7, fontSize: 12, color: C.text,
                  }}>
                  <Avatar user={{ name: nama, color: colors[i] || C.flame }} size={20} />
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {nama}
                  </span>
                </div>
              ))}
            </div>
          </>,
          document.body
        )}
    </span>
  );
}

