import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { C } from "../constants.js";

const NAMA_BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const NAMA_HARI = ["Sn", "Sl", "Rb", "Km", "Jm", "Sb", "Mg"];

/** Parse YYYY-MM-DD -> { y, m (0-11), d } atau null. */
function parseIso(iso) {
  if (!iso || typeof iso !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
  return { y, m: mo, d };
}

/** Format { y, m (0-11), d } -> YYYY-MM-DD. */
function keIso(y, m, d) {
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Format YYYY-MM-DD -> dd/mm/yyyy. */
export function formatDdMmYyyy(iso) {
  const p = parseIso(iso);
  if (!p) return "";
  return `${String(p.d).padStart(2, "0")}/${String(p.m + 1).padStart(2, "0")}/${String(p.y).padStart(4, "0")}`;
}

function hariIniIso() {
  const now = new Date();
  return keIso(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * DatePicker global Nyala Workspace:
 * - Tampilan selalu berformat dd/mm/yyyy (nilai internal & callback tetap ISO YYYY-MM-DD).
 * - Klik di mana saja pada kolom langsung membuka kalender.
 * - Popover dirender lewat Portal agar tidak terpotong modal atau kontainer overflow.
 */
export function DatePicker({
  value = "",
  onChange,
  placeholder = "dd/mm/yyyy",
  label,
  disabled = false,
  min,
  max,
  title,
  className = "",
  style = {},
  clearable = true,
}) {
  const [buka, setBuka] = useState(false);
  const triggerRef = useRef(null);
  const popupRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const parsed = useMemo(() => parseIso(value), [value]);
  const todayIso = useMemo(() => hariIniIso(), []);
  const todayParsed = useMemo(() => parseIso(todayIso), [todayIso]);

  const [viewYear, setViewYear] = useState(() => parsed?.y ?? todayParsed.y);
  const [viewMonth, setViewMonth] = useState(() => parsed?.m ?? todayParsed.m);

  useEffect(() => {
    if (buka) {
      const base = parseIso(value) || parseIso(hariIniIso());
      setViewYear(base.y);
      setViewMonth(base.m);
    }
  }, [buka, value]);

  // Hitung posisi popover agar selalu masuk viewport
  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popupW = 286;
    const popupH = 332;
    let top = rect.bottom + 6;
    if (top + popupH > window.innerHeight - 12 && rect.top - popupH - 6 > 12) {
      top = rect.top - popupH - 6;
    }
    let left = rect.left;
    if (left + popupW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popupW - 12);
    }
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (!buka) return undefined;
    updatePos();
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [buka]);

  useEffect(() => {
    if (!buka) return undefined;
    const myId = Symbol("datepicker");
    window.dispatchEvent(new CustomEvent("nyala:dropdown-open", { detail: myId }));
    const onKlikLuar = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (popupRef.current?.contains(e.target)) return;
      setBuka(false);
    };
    const onEsc = (e) => {
      if (e.key === "Escape") setBuka(false);
    };
    const onBukaLain = (e) => {
      if (e.detail !== myId) setBuka(false);
    };
    document.addEventListener("mousedown", onKlikLuar, true);
    document.addEventListener("keydown", onEsc);
    window.addEventListener("nyala:dropdown-open", onBukaLain);
    return () => {
      document.removeEventListener("mousedown", onKlikLuar, true);
      document.removeEventListener("keydown", onEsc);
      window.removeEventListener("nyala:dropdown-open", onBukaLain);
    };
  }, [buka]);

  // Susun sel kalender (Senin - Minggu, 6 minggu = 42 sel)
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    // Konversi getDay() (0=Min..6=Sab) ke offset Senin (0=Sen..6=Min)
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const out = [];

    for (let i = startOffset - 1; i >= 0; i -= 1) {
      const d = prevMonthDays - i;
      const dt = new Date(viewYear, viewMonth - 1, d);
      out.push({
        iso: keIso(dt.getFullYear(), dt.getMonth(), dt.getDate()),
        day: d,
        inMonth: false,
        weekend: dt.getDay() === 0 || dt.getDay() === 6,
      });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dt = new Date(viewYear, viewMonth, d);
      out.push({
        iso: keIso(viewYear, viewMonth, d),
        day: d,
        inMonth: true,
        weekend: dt.getDay() === 0 || dt.getDay() === 6,
      });
    }
    let nextDay = 1;
    while (out.length < 42) {
      const dt = new Date(viewYear, viewMonth + 1, nextDay);
      out.push({
        iso: keIso(dt.getFullYear(), dt.getMonth(), dt.getDate()),
        day: nextDay,
        inMonth: false,
        weekend: dt.getDay() === 0 || dt.getDay() === 6,
      });
      nextDay += 1;
    }
    return out;
  }, [viewYear, viewMonth]);

  function geserBulan(delta) {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }

  function pilihTanggal(iso) {
    if (min && iso < min) return;
    if (max && iso > max) return;
    onChange?.(iso);
    setBuka(false);
  }

  const tahunOpsi = useMemo(() => {
    const base = todayParsed.y;
    const list = [];
    for (let y = base - 5; y <= base + 5; y += 1) list.push(y);
    if (viewYear && !list.includes(viewYear)) list.push(viewYear);
    return list.sort((a, b) => a - b);
  }, [todayParsed.y, viewYear]);

  const tampilan = formatDdMmYyyy(value);

  const kontrol = (
    <div ref={triggerRef} className="nyala-datepicker relative" data-component="DatePicker" style={{ width: style.width || "100%" }}>
      <button
        type="button"
        disabled={disabled}
        title={title}
        onClick={() => !disabled && setBuka((v) => !v)}
        className={`nyala-datepicker-trigger ui-input flex w-full cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        style={{
          ...style,
          width: "100%",
          background: buka ? C.card : style.background,
        }}>
        <span
          className="truncate font-mono text-[12.5px] tabular-nums"
          style={{ color: tampilan ? C.text : C.mute }}>
          {tampilan || placeholder}
        </span>
        <span className="flex flex-none items-center gap-1">
          {clearable && tampilan && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              title="Hapus tanggal"
              onClick={(e) => {
                e.stopPropagation();
                onChange?.("");
              }}
              className="rounded p-0.5 hover:opacity-75"
              style={{ color: C.mute }}>
              <X size={12} />
            </span>
          )}
          <Calendar size={14} style={{ color: C.mute }} />
        </span>
      </button>

      {buka &&
        createPortal(
          <div
            ref={popupRef}
            className="nyala-datepicker-popover fixed z-[9999] w-[286px] rounded-xl border p-3 shadow-xl"
            data-component="DatePickerPopover"
            style={{
              top: pos.top,
              left: pos.left,
              background: C.card,
              borderColor: C.line,
              color: C.text,
            }}>
            {/* Navigasi Bulan & Tahun */}
            <div className="mb-2.5 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => geserBulan(-1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border transition-opacity hover:opacity-80"
                style={{ borderColor: C.line, background: C.paper, color: C.text }}
                title="Bulan sebelumnya">
                <ChevronLeft size={14} />
              </button>

              <div className="flex items-center gap-1">
                <select
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="rounded-md border px-1.5 py-1 text-xs font-semibold outline-none"
                  style={{ background: C.paper, borderColor: C.line, color: C.text }}>
                  {NAMA_BULAN.map((nama, idx) => (
                    <option key={nama} value={idx}>
                      {nama}
                    </option>
                  ))}
                </select>
                <select
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded-md border px-1.5 py-1 text-xs font-semibold outline-none"
                  style={{ background: C.paper, borderColor: C.line, color: C.text }}>
                  {tahunOpsi.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => geserBulan(1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border transition-opacity hover:opacity-80"
                style={{ borderColor: C.line, background: C.paper, color: C.text }}
                title="Bulan berikutnya">
                <ChevronRight size={14} />
              </button>
            </div>

            {/* Header Hari */}
            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold">
              {NAMA_HARI.map((h, i) => (
                <div key={h} className="py-1" style={{ color: i >= 5 ? "#B45309" : C.mute }}>
                  {h}
                </div>
              ))}
            </div>

            {/* Grid Tanggal */}
            <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
              {cells.map((cell) => {
                const terpilih = value === cell.iso;
                const hariIni = todayIso === cell.iso;
                const dinonaktifkan = (min && cell.iso < min) || (max && cell.iso > max);
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={dinonaktifkan}
                    onClick={() => pilihTanggal(cell.iso)}
                    className="flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-30"
                    style={{
                      background: terpilih ? C.flame : hariIni ? C.paper : "transparent",
                      color: terpilih
                        ? "#FFFFFF"
                        : !cell.inMonth
                        ? C.mute
                        : cell.weekend
                        ? "#B45309"
                        : C.text,
                      opacity: !cell.inMonth && !terpilih ? 0.45 : 1,
                      fontWeight: terpilih || hariIni ? 700 : 500,
                      boxShadow: hariIni && !terpilih ? `inset 0 0 0 1px ${C.flame}` : "none",
                    }}>
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer Aksi Cepat */}
            <div
              className="mt-2.5 flex items-center justify-between border-t pt-2 text-xs"
              style={{ borderColor: C.line }}>
              <button
                type="button"
                onClick={() => pilihTanggal(todayIso)}
                disabled={(min && todayIso < min) || (max && todayIso > max)}
                className="font-semibold hover:underline disabled:opacity-40"
                style={{ color: C.flame }}>
                Hari ini
              </button>
              {clearable && value ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange?.("");
                    setBuka(false);
                  }}
                  className="hover:underline"
                  style={{ color: C.mute }}>
                  Hapus
                </button>
              ) : (
                <span className="text-[11px]" style={{ color: C.mute }}>
                  dd/mm/yyyy
                </span>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );

  if (!label) return kontrol;

  return (
    <div>
      <label className="ui-label">{label}</label>
      {kontrol}
    </div>
  );
}
