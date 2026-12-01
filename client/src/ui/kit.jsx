/**
 * Komponen dasar "tampilan baru" — dibangun dari nol (bukan memakai komponen
 * Nyala yang ada), mengikuti rasa Ant Design 5:
 * kontrol 40px, radius 12, border #e3e8f0, font Roboto, shadow lembut.
 */
import React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { avatarColor } from "./tokens.js";
import { inisialNama, ukuranInisial } from "../lib/inisial.js";
import { DatePicker } from "../components/DatePicker.jsx";

/* ------------------------------------------------------------------ tombol */
export function TButton({ t, variant = "default", size = "md", icon, children, ...rest }) {
  const sizes = {
    sm: { height: 32, padding: "0 12px", fontSize: 12.5, radius: t.radius.sm },
    md: { height: 40, padding: "0 16px", fontSize: 14, radius: t.radius.md },
  }[size];

  const styles = {
    default: {
      background: t.card,
      border: `1px solid ${t.border}`,
      color: t.text,
    },
    primary: {
      background: t.accent,
      border: `1px solid ${t.accent}`,
      color: t.onAccent,
      boxShadow: `0 6px 16px -8px ${t.accent}aa`,
    },
    soft: {
      background: t.accentSoft,
      border: `1px solid ${t.accentSoft}`,
      color: t.accent,
    },
    ghost: {
      background: "transparent",
      border: "1px solid transparent",
      color: t.textSecondary,
    },
    danger: {
      background: t.dangerSoft,
      border: `1px solid ${t.dangerSoft}`,
      color: t.danger,
    },
  }[variant];

  return (
    <button
      {...rest}
      className={`nyala-btn nyala-btn-${variant} ${rest.className || ""}`.trim()}
      data-component="TButton"
      style={{
        // `sizes` memuat `radius` (bukan properti CSS), jadi dipetakan ke
        // borderRadius. Sebelumnya `...sizes` membuat tombol tampil kotak.
        height: sizes.height,
        padding: sizes.padding,
        fontSize: sizes.fontSize,
        borderRadius: sizes.radius,
        ...styles,
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        fontFamily: t.font,
        fontWeight: 600,
        cursor: rest.disabled ? "not-allowed" : "pointer",
        opacity: rest.disabled ? 0.55 : 1,
        transition: "background .15s, border-color .15s, color .15s",
        ...(rest.style || {}),
      }}>
      {icon}
      {children}
    </button>
  );
}

export function TIconButton({ t, title, children, active, ...rest }) {
  return (
    <button
      {...rest}
      className={`nyala-icon-btn ${rest.className || ""}`.trim()}
      data-component="TIconButton"
      title={title}
      style={{
        width: 36,
        height: 36,
        display: "grid",
        placeItems: "center",
        borderRadius: t.radius.sm,
        border: `1px solid ${active ? t.accent : t.border}`,
        background: active ? t.accentSoft : t.card,
        color: active ? t.accent : t.textMuted,
        cursor: "pointer",
        ...(rest.style || {}),
      }}>
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------- kartu */
export function TCard({ t, children, style, padding = 0, className = "" }) {
  return (
    <div
      className={`nyala-card ${className}`.trim()}
      data-component="TCard"
      style={{
        background: t.card,
        border: `1px solid ${t.border}`,
        borderRadius: t.radius.lg,
        boxShadow: t.shadow.card,
        overflow: "hidden",
        padding,
        ...style,
      }}>
      {children}
    </div>
  );
}

/** Kartu statistik dengan lingkaran dekoratif khas design system ini. */
export function TStatCard({ t, label, value, suffix, foot, icon, className = "" }) {
  return (
    <div
      className={`nyala-stat-card ${className}`.trim()}
      data-component="TStatCard"
      style={{
        position: "relative",
        overflow: "hidden",
        minHeight: 138,
        padding: "18px 18px 0",
        background: t.card,
        border: `1px solid ${t.border}`,
        borderRadius: t.radius.lg,
        boxShadow: t.shadow.card,
        display: "flex",
        flexDirection: "column",
      }}>
      <span
        aria-hidden
        style={{
          position: "absolute",
          top: -18,
          right: -18,
          width: 104,
          height: 104,
          borderRadius: "50%",
          background: t.primary100,
          display: "grid",
          placeItems: "center",
          color: t.accent,
        }}>
        {icon}
      </span>
      <div style={{ minHeight: 88, paddingRight: 88 }}>
        <div style={{ fontSize: 14, color: t.textSecondary }}>{label}</div>
        <div
          style={{
            marginTop: 6,
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: "-.02em",
            lineHeight: 1.1,
            color: t.text,
          }}>
          {value}
          {suffix ? (
            <span style={{ fontSize: 18, fontWeight: 600, color: t.textSecondary, marginLeft: 3 }}>
              {suffix}
            </span>
          ) : null}
        </div>
      </div>
      <div
        style={{
          marginTop: "auto",
          borderTop: `1px solid ${t.border}`,
          padding: "10px 0 12px",
          fontSize: 12,
          color: t.textSecondary,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}>
        {foot}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- tag */
export function TTag({ t, tone = "neutral", children, style }) {
  const map = {
    neutral: { bg: t.gray100, fg: t.textSecondary },
    brand: { bg: t.accentSoft, fg: t.accent },
    success: { bg: t.successSoft, fg: t.success },
    danger: { bg: t.dangerSoft, fg: t.danger },
    warning: { bg: "#fff6e9", fg: "#a8620d" },
    rose: { bg: t.secondary100, fg: t.secondary700 },
  }[tone] || { bg: t.gray100, fg: t.textSecondary };

  return (
    <span
      className={`nyala-tag nyala-tag-${tone}`}
      data-component="TTag"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: t.radius.pill,
        background: map.bg,
        color: map.fg,
        fontSize: 11,
        fontWeight: 700,
        whiteSpace: "nowrap",
        ...style,
      }}>
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------- tabs */
export function TTabs({ t, items, value, onChange }) {
  return (
    <div className="nyala-tabs" data-component="TTabs" style={{ display: "flex", gap: 2, borderBottom: `1px solid ${t.border}` }}>
      {items.map((item) => {
        const on = item.id === value;
        return (
          <button
            key={item.id}
            onClick={() => onChange(item.id)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 12px 11px",
              marginBottom: -1,
              background: "transparent",
              border: 0,
              borderBottom: `2px solid ${on ? t.accent : "transparent"}`,
              color: on ? t.accent : t.textSecondary,
              fontFamily: t.font,
              fontSize: 14,
              fontWeight: on ? 700 : 500,
              cursor: "pointer",
            }}>
            {item.label}
            {item.count !== undefined && (
              <span
                style={{
                  padding: "1px 7px",
                  borderRadius: t.radius.pill,
                  background: on ? t.accentSoft : t.gray100,
                  color: on ? t.accent : t.textMuted,
                  fontSize: 11,
                  fontWeight: 700,
                }}>
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ avatar */
export function TAvatar({ t, name, size = 28, title }) {
  const c = avatarColor(name || "");
  const huruf = inisialNama(title || name);
  return (
    <span
      className="nyala-avatar"
      data-component="TAvatar"
      role="img"
      aria-label={title || name || "Avatar"}
      title={title || name || "Avatar"}
      style={{
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "50%",
        background: c.bg,
        color: c.fg,
        fontSize: ukuranInisial(size),
        fontWeight: 700,
        lineHeight: 1,
        userSelect: "none",
        boxShadow: `inset 0 0 0 1.5px ${t.card}`,
      }}>
      {huruf}
    </span>
  );
}

/**
 * Avatar assignee (tanpa teks). Klik untuk melihat daftar lengkap.
 * Popover dirender lewat portal ke <body> dengan posisi fixed supaya tidak
 * terpotong oleh kontainer yang punya overflow (kartu/tabel yang bisa scroll).
 */
export function TAvatarList({ t, names = [], size = 22, max = 3, emptyText = "tanpa assignee" }) {
  const [pos, setPos] = React.useState(null); // { left, top, naik }
  const ref = React.useRef(null);
  const popRef = React.useRef(null);

  const tutup = React.useCallback(() => setPos(null), []);

  const bukaPopover = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const lebar = 210;
    const tinggiPerkiraan = Math.min(240, 34 + names.length * 26);
    const ruangBawah = window.innerHeight - r.bottom;
    const naik = ruangBawah < tinggiPerkiraan + 12 && r.top > tinggiPerkiraan + 12;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - lebar - 8);
    setPos({
      left,
      top: naik ? r.top - 6 : r.bottom + 6,
      naik,
      lebar,
    });
  };

  React.useEffect(() => {
    if (!pos) return undefined;
    const onDown = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (popRef.current?.contains(e.target)) return;
      tutup();
    };
    const onKey = (e) => {
      if (e.key === "Escape") tutup();
    };
    // Gulir di dalam daftar assignee tidak menutup popup.
    const onScroll = (e) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      tutup();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", tutup);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", tutup);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [pos, tutup]);

  if (!names.length) {
    return <span style={{ fontSize: 10.5, color: t.textMuted }}>{emptyText}</span>;
  }

  const tampil = names.slice(0, max);
  const sisa = names.length - tampil.length;

  return (
    <span ref={ref} className="nyala-avatar-list" data-component="TAvatarList" style={{ position: "relative", display: "inline-flex" }}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (pos) tutup();
          else bukaPopover();
        }}
        title={`${names.length} assignee — klik untuk lihat daftar`}
        style={{
          display: "inline-flex", alignItems: "center", background: "transparent",
          border: 0, padding: 0, cursor: "pointer",
        }}>
        {tampil.map((n, i) => (
          <span
            key={`${n}-${i}`}
            style={{
              marginLeft: i === 0 ? 0 : -6, display: "inline-flex",
              borderRadius: "50%", boxShadow: `0 0 0 2px ${t.card}`,
            }}>
            <TAvatar t={t} name={n} size={size} />
          </span>
        ))}
        {sisa > 0 && (
          <span style={{
            marginLeft: -6, width: size, height: size, borderRadius: "50%",
            background: t.gray100, color: t.textSecondary, display: "grid", placeItems: "center",
            fontSize: Math.max(9, Math.round(size * 0.4)), fontWeight: 700,
            boxShadow: `0 0 0 2px ${t.card}`,
          }}>
            +{sisa}
          </span>
        )}
      </button>

      {pos && createPortal(
        <div
          ref={popRef}
          style={{
            position: "fixed",
            left: pos.left,
            top: pos.naik ? undefined : pos.top,
            bottom: pos.naik ? window.innerHeight - pos.top : undefined,
            width: pos.lebar,
            maxHeight: 260,
            overflowY: "auto",
            overscrollBehavior: "contain",
            zIndex: 300,
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: t.radius.md,
            boxShadow: t.shadow.pop,
            padding: 8,
            fontFamily: t.font,
          }}>
          <div style={{
            padding: "2px 4px 6px", fontSize: 10, fontWeight: 700, letterSpacing: ".04em",
            textTransform: "uppercase", color: t.textMuted,
          }}>
            {names.length} assignee
          </div>
          {names.map((n, i) => (
            <div key={`${n}-${i}`} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px" }}>
              <TAvatar t={t} name={n} size={20} />
              <span style={{
                fontSize: 12, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>
                {n}
              </span>
            </div>
          ))}
        </div>,
        document.body
      )}
    </span>
  );
}

export function TAvatarStack({ t, names = [], max = 3, size = 24 }) {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <span className="nyala-avatar-stack" data-component="TAvatarStack" style={{ display: "inline-flex", alignItems: "center" }}>
      {shown.map((n, i) => (
        <span key={`${n}-${i}`} style={{ marginLeft: i === 0 ? 0 : -7, display: "inline-flex" }}>
          <TAvatar t={t} name={n} size={size} />
        </span>
      ))}
      {rest > 0 && (
        <span
          style={{
            marginLeft: -7,
            width: size,
            height: size,
            borderRadius: "50%",
            background: t.gray100,
            color: t.textSecondary,
            display: "grid",
            placeItems: "center",
            fontSize: 10,
            fontWeight: 700,
            border: `2px solid ${t.card}`,
          }}>
          +{rest}
        </span>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- progress */
export function TProgress({ t, value = 0, width = 90, height = 6, color }) {
  return (
    <span
      className="nyala-progress"
      data-component="TProgress"
      style={{
        display: "block",
        width,
        height,
        borderRadius: t.radius.pill,
        background: t.gray200,
        overflow: "hidden",
      }}>
      <span
        style={{
          display: "block",
          height: "100%",
          width: `${Math.min(100, Math.max(0, value))}%`,
          background: color || t.accent,
          borderRadius: t.radius.pill,
        }}
      />
    </span>
  );
}

/* ------------------------------------------------------------------ drawer */
export function TDrawer({ t, open, onClose, title, subtitle, children, footer, width = 460, zIndex = 80 }) {
  if (!open) return null;
  return (
    <div className="nyala-drawer-backdrop" data-component="TDrawer" style={{ position: "fixed", inset: 0, zIndex, display: "flex" }}>
      <div
        onClick={onClose}
        style={{ position: "absolute", inset: 0, background: "rgba(10,17,48,.42)" }}
      />
      <aside
        className="nyala-drawer"
        style={{
          position: "relative",
          marginLeft: "auto",
          width: "100%",
          maxWidth: width,
          height: "100%",
          background: t.card,
          borderLeft: `1px solid ${t.border}`,
          boxShadow: t.shadow.pop,
          display: "flex",
          flexDirection: "column",
          fontFamily: t.font,
          animation: "slide-in .2s ease-out",
        }}>
        <header
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: "16px 18px 14px",
            borderBottom: `1px solid ${t.border}`,
          }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: t.text, letterSpacing: "-.01em" }}>
              {title}
            </div>
            {subtitle && (
              <div style={{ marginTop: 3, fontSize: 12, color: t.textMuted }}>{subtitle}</div>
            )}
          </div>
          <TIconButton t={t} onClick={onClose} title="Tutup">
            <X size={16} />
          </TIconButton>
        </header>
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px" }}>{children}</div>
        {footer && (
          <div style={{ borderTop: `1px solid ${t.border}`, padding: "12px 18px" }}>{footer}</div>
        )}
      </aside>
      <style>{`@keyframes slide-in{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}

/* ------------------------------------------------------------------ inputs */
export function TInput({ t, label, style, ...rest }) {
  if (rest.type === "date") {
    const { type, value, onChange, placeholder, disabled, min, max, title } = rest;
    return (
      <div style={{ display: "block" }}>
        {label && (
          <span
            style={{
              display: "block",
              marginBottom: 6,
              fontSize: 12,
              fontWeight: 600,
              color: t.textSecondary,
            }}>
            {label}
          </span>
        )}
        <DatePicker
          value={value ?? ""}
          onChange={(iso) => onChange?.({ target: { value: iso } })}
          placeholder={placeholder || "dd/mm/yyyy"}
          disabled={disabled}
          min={min}
          max={max}
          title={title}
          style={{
            height: 40,
            padding: "0 12px",
            borderRadius: t.radius.md,
            border: `1px solid ${t.border}`,
            background: t.subtle,
            color: t.text,
            fontSize: 13.5,
            ...style,
          }}
        />
      </div>
    );
  }

  return (
    <label className="nyala-input-field" data-component="TInput" style={{ display: "block" }}>
      {label && (
        <span
          style={{
            display: "block",
            marginBottom: 6,
            fontSize: 12,
            fontWeight: 600,
            color: t.textSecondary,
          }}>
          {label}
        </span>
      )}
      <input
        {...rest}
        className={`nyala-input ${rest.className || ""}`.trim()}
        style={{
          width: "100%",
          height: 40,
          padding: "0 12px",
          borderRadius: t.radius.md,
          border: `1px solid ${t.border}`,
          background: t.subtle,
          color: t.text,
          fontSize: 13.5,
          fontFamily: t.font,
          outline: "none",
          ...style,
        }}
      />
    </label>
  );
}


export function TEmpty({ t, title, hint }) {
  return (
    <div className="nyala-empty" data-component="TEmpty" style={{ padding: "26px 18px", textAlign: "center" }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: t.text }}>{title}</div>
      {hint && <div style={{ marginTop: 4, fontSize: 12, color: t.textMuted }}>{hint}</div>}
    </div>
  );
}

/* ----------------------------------------------------------- error boundary */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("[ui] render error:", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: "monospace", fontSize: 12, color: "#d81b15" }}>
          <b>Render error:</b> {String(this.state.error?.message || this.state.error)}
          <pre style={{ marginTop: 8, whiteSpace: "pre-wrap", color: "#5f6a7f" }}>
            {String(this.state.error?.stack || "").split("\n").slice(0, 6).join("\n")}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ------------------------------------------------------- textarea & select */
export function TTextarea({ t, label, rows = 3, style, ...rest }) {
  return (
    <label className="nyala-textarea-field" data-component="TTextarea" style={{ display: "block" }}>
      {label && (
        <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
          {label}
        </span>
      )}
      <textarea
        {...rest}
        className={`nyala-textarea ${rest.className || ""}`.trim()}
        rows={rows}
        style={{
          width: "100%",
          padding: "10px 12px",
          borderRadius: t.radius.md,
          border: `1px solid ${t.border}`,
          background: t.subtle,
          color: t.text,
          fontSize: 13,
          fontFamily: t.font,
          outline: "none",
          resize: "vertical",
          lineHeight: 1.55,
          ...style,
        }}
      />
    </label>
  );
}

/* ------------------------- TNumberInput (angka) ---------------------------- */
/**
 * Input angka untuk panel/drawer: boleh dikosongkan saat mengetik, mendukung
 * koma sebagai desimal, roda mouse tidak mengubah nilai, fokus memilih semua
 * isi, panah atas/bawah menaikkan nilai, dan Enter menjalankan aksi simpan.
 */
export function TNumberInput({ t, label, value, onChange, min, max, izinkanMinus = false, step = 1, suffix, onEnter, hint, ...rest }) {
  const bolehMinus = izinkanMinus || (typeof min === "number" && min < 0);
  const batasBawah = min ?? (izinkanMinus ? -Infinity : 0);
  const setengahJadi = (t) => /^-?\.?$/.test(t);
  const keTeks = (v) => (v === "" || v === null || v === undefined ? "" : String(v));
  const [teks, setTeks] = React.useState(keTeks(value));

  React.useEffect(() => {
    const luar = keTeks(value);
    if (luar === teks) return;
    if (luar === "" && setengahJadi(teks)) return;
    setTeks(luar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <label className="nyala-number-field" data-component="TNumberInput" style={{ display: "block" }}>
      {label && (
        <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
          {label}
        </span>
      )}
      <span style={{ position: "relative", display: "block" }}>
        <input
          type="text"
          className={`nyala-number-input ${rest.className || ""}`.trim()}
          inputMode="decimal"
          autoComplete="off"
          value={teks}
          onFocus={(e) => e.target.select()}
          onWheel={(e) => e.currentTarget.blur()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onEnter) onEnter();
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const naik = e.key === "ArrowUp";
              const kini = Number(teks.replace(",", ".")) || 0;
              let baru = naik ? kini + step : Math.max(min ?? 0, kini - step);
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
          style={{
            width: "100%",
            height: 40,
            padding: suffix ? "0 40px 0 12px" : "0 12px",
            borderRadius: t.radius.md,
            border: `1px solid ${t.border}`,
            background: t.subtle,
            color: t.text,
            fontSize: 13.5,
            fontFamily: t.font,
            outline: "none",
            textAlign: "right",
            fontVariantNumeric: "tabular-nums",
          }}
          {...rest}
        />
        {suffix && (
          <span style={{
            position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
            fontSize: 11.5, color: t.textMuted, pointerEvents: "none",
          }}>
            {suffix}
          </span>
        )}
      </span>
      {hint && <span style={{ display: "block", marginTop: 4, fontSize: 11, color: t.textMuted }}>{hint}</span>}
    </label>
  );
}

export function TSelect({ t, label, children, style, ...rest }) {
  return (
    <label className="nyala-select-field" data-component="TSelect" style={{ display: "block" }}>
      {label && (
        <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
          {label}
        </span>
      )}
      <select
        {...rest}
        className={`nyala-select ${rest.className || ""}`.trim()}
        style={{
          width: "100%",
          height: 40,
          padding: "0 10px",
          borderRadius: t.radius.md,
          border: `1px solid ${t.border}`,
          background: t.subtle,
          color: t.text,
          fontSize: 13,
          fontFamily: t.font,
          outline: "none",
          ...style,
        }}>
        {children}
      </select>
    </label>
  );
}
