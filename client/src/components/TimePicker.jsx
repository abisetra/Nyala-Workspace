/**
 * TimePicker — Pemilih jam modern & cepat (24 jam WIB) dengan:
 * - Preset jam kerja cepat (08:00 – 17:00)
 * - Dua kolom gulir Jam (00–23) & Menit (00–55 kelipatan 5) dengan auto-scroll ke pilihan aktif
 * - Dukungan tema terang/gelap penuh + tutup otomatis saat klik di luar atau Escape
 */
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, ChevronDown } from "lucide-react";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const PRESETS = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00"];

function parseTime(val) {
  const m = String(val || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return { hh: "09", mm: "00" };
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return {
    hh: String(h).padStart(2, "0"),
    mm: String(min).padStart(2, "0"),
  };
}

export function TimePicker({
  t,
  value = "09:00",
  onChange,
  disabled = false,
  placeholder = "Pilih jam",
  suffix = "WIB",
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 260 });
  const triggerRef = useRef(null);
  const popRef = useRef(null);
  const hourListRef = useRef(null);
  const minListRef = useRef(null);

  const isDark = t?.mode === "dark";
  const { hh, mm } = parseTime(value);

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const popW = 264;
    const popH = 310;
    const spaceBelow = window.innerHeight - r.bottom;
    const top = spaceBelow >= popH || spaceBelow >= r.top ? r.bottom + 6 : Math.max(8, r.top - popH - 6);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - popW - 8);
    setPos({ top, left, width: popW });
  };

  useEffect(() => {
    if (!open) return undefined;
    updatePos();
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = () => updatePos();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  // Auto-scroll kolom jam & menit ke nilai aktif saat popover dibuka
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      hourListRef.current?.querySelector(`[data-hour="${hh}"]`)?.scrollIntoView({ block: "center" });
      const nearestMin = String(Math.round(Number(mm) / 5) * 5 % 60).padStart(2, "0");
      minListRef.current?.querySelector(`[data-min="${nearestMin}"]`)?.scrollIntoView({ block: "center" });
    }, 20);
    return () => clearTimeout(timer);
  }, [open, hh, mm]);

  const setHour = (nextH) => onChange?.(`${nextH}:${mm}`);
  const setMinute = (nextM) => onChange?.(`${hh}:${nextM}`);
  const pickPreset = (p) => {
    onChange?.(p);
    setOpen(false);
  };

  const bgCard = t?.card || (isDark ? "#0F172A" : "#FFFFFF");
  const bgSubtle = t?.subtle || (isDark ? "#1E293B" : "#F8FAFC");
  const borderCol = t?.border || (isDark ? "#334155" : "#E2E8F0");
  const accent = t?.accent || "#2F5BEA";
  const accentSoft = t?.accentSoft || "rgba(47,91,234,0.12)";
  const textCol = t?.text || (isDark ? "#F8FAFC" : "#0F172A");
  const textMuted = t?.textMuted || (isDark ? "#94A3B8" : "#64748B");

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        style={{
          width: "100%",
          height: 36,
          padding: "0 10px",
          borderRadius: t?.radius?.sm || 8,
          border: `1px solid ${open ? accent : borderCol}`,
          boxShadow: open ? `0 0 0 3px ${accentSoft}` : "none",
          background: disabled ? bgSubtle : bgCard,
          color: value ? textCol : textMuted,
          fontSize: 13,
          fontWeight: 600,
          fontFamily: t?.font || "inherit",
          fontVariantNumeric: "tabular-nums",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.65 : 1,
          transition: "border-color .15s, box-shadow .15s",
          boxSizing: "border-box",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
          <Clock size={14} color={open ? accent : textMuted} />
          <span>{value ? `${hh}:${mm}` : placeholder}</span>
          {value && suffix && (
            <span style={{ fontSize: 10.5, fontWeight: 700, color: textMuted, letterSpacing: "0.02em" }}>
              {suffix}
            </span>
          )}
        </span>
        <ChevronDown
          size={14}
          color={textMuted}
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: pos.width,
              zIndex: 9999,
              borderRadius: 12,
              background: bgCard,
              border: `1px solid ${borderCol}`,
              boxShadow: isDark
                ? "0 18px 42px rgba(0,0,0,0.55)"
                : "0 16px 38px rgba(15,23,42,0.16), 0 2px 6px rgba(15,23,42,0.06)",
              overflow: "hidden",
              fontFamily: t?.font || "inherit",
            }}
          >
            {/* Header display */}
            <div
              style={{
                padding: "10px 12px",
                background: bgSubtle,
                borderBottom: `1px solid ${borderCol}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <span
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: accent,
                    fontVariantNumeric: "tabular-nums",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {hh}:{mm}
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: textMuted }}>{suffix}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{
                  border: 0,
                  borderRadius: 6,
                  padding: "4px 10px",
                  background: accent,
                  color: "#fff",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                Selesai
              </button>
            </div>

            {/* Quick preset chips */}
            <div
              style={{
                padding: "8px 10px",
                borderBottom: `1px solid ${borderCol}`,
                display: "flex",
                flexWrap: "wrap",
                gap: 4,
              }}
            >
              {PRESETS.map((p) => {
                const active = `${hh}:${mm}` === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => pickPreset(p)}
                    style={{
                      padding: "3px 7px",
                      borderRadius: 99,
                      border: `1px solid ${active ? accent : borderCol}`,
                      background: active ? accentSoft : "transparent",
                      color: active ? accent : textMuted,
                      fontSize: 11,
                      fontWeight: active ? 700 : 600,
                      fontVariantNumeric: "tabular-nums",
                      cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            {/* 2-Column Hour & Minute Selector */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", height: 176 }}>
              <div style={{ display: "flex", flexDirection: "column", borderRight: `1px solid ${borderCol}`, minHeight: 0 }}>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: textMuted,
                    textAlign: "center",
                    padding: "5px 0",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    borderBottom: `1px solid ${borderCol}`,
                  }}
                >
                  Jam
                </div>
                <div ref={hourListRef} style={{ flex: 1, overflowY: "auto", padding: 6, display: "flex", flexDirection: "column", gap: 2 }}>
                  {HOURS.map((hItem) => {
                    const active = hItem === hh;
                    return (
                      <button
                        key={hItem}
                        type="button"
                        data-hour={hItem}
                        onClick={() => setHour(hItem)}
                        style={{
                          padding: "5px 0",
                          borderRadius: 7,
                          border: 0,
                          background: active ? accent : "transparent",
                          color: active ? "#fff" : textCol,
                          fontSize: 12.5,
                          fontWeight: active ? 700 : 500,
                          fontVariantNumeric: "tabular-nums",
                          cursor: "pointer",
                          fontFamily: "inherit",
                        }}
                      >
                        {hItem}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: textMuted,
                    textAlign: "center",
                    padding: "5px 0",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    borderBottom: `1px solid ${borderCol}`,
                  }}
                >
                  Menit
                </div>
                <div ref={minListRef} style={{ flex: 1, overflowY: "auto", padding: 6, display: "flex", flexDirection: "column", gap: 2 }}>
                  {MINUTES.map((mItem) => {
                    const active = mItem === mm;
                    return (
                      <button
                        key={mItem}
                        type="button"
                        data-min={mItem}
                        onClick={() => setMinute(mItem)}
                        style={{
                          padding: "5px 0",
                          borderRadius: 7,
                          border: 0,
                          background: active ? accent : "transparent",
                          color: active ? "#fff" : textCol,
                          fontSize: 12.5,
                          fontWeight: active ? 700 : 500,
                          fontVariantNumeric: "tabular-nums",
                          cursor: "pointer",
                          fontFamily: "inherit",
                        }}
                      >
                        {mItem}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export default TimePicker;
