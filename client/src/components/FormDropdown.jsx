import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, Search, X } from "lucide-react";
import { C } from "../constants.js";
import { Avatar } from "./Avatar.jsx";

/**
 * Dropdown custom bersama (mendukung pencarian, avatar karyawan, sub-label, dan
 * rendering via Portal agar tidak terpotong di dalam modal atau kontainer scroll).
 */
export function FormDropdown({
  label,
  value,
  onChange,
  options = [],
  placeholder = "Pilih…",
  searchable = false,
  disabled = false,
  helper,
  style = {},
  className = "",
}) {
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState("");
  const [fokusIdx, setFokusIdx] = useState(0);
  const idRef = useRef(Symbol("dropdown"));
  const triggerRef = useRef(null);
  const popupRef = useRef(null);
  const listRef = useRef(null);
  const inputCariRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 220 });

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, 200);
    const maxH = searchable ? 300 : 250;
    let top = rect.bottom + 5;
    if (top + maxH > window.innerHeight - 12 && rect.top - maxH - 5 > 12) {
      top = rect.top - maxH - 5;
    }
    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
    }
    setPos({ top, left, width });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buka]);

  useEffect(() => {
    if (!buka) return undefined;
    window.dispatchEvent(new CustomEvent("nyala:dropdown-open", { detail: idRef.current }));

    const onKlikLuar = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (popupRef.current?.contains(e.target)) return;
      setBuka(false);
      setCari("");
    };
    const onEsc = (e) => {
      if (e.key === "Escape") {
        setBuka(false);
        setCari("");
      }
    };
    const onBukaLain = (e) => {
      if (e.detail !== idRef.current) {
        setBuka(false);
        setCari("");
      }
    };
    // Pakai capture phase agar stopPropagation() di dalam Modal/Drawer tidak memblokir penutupan.
    document.addEventListener("mousedown", onKlikLuar, true);
    document.addEventListener("keydown", onEsc);
    window.addEventListener("nyala:dropdown-open", onBukaLain);
    return () => {
      document.removeEventListener("mousedown", onKlikLuar, true);
      document.removeEventListener("keydown", onEsc);
      window.removeEventListener("nyala:dropdown-open", onBukaLain);
    };
  }, [buka]);

  useEffect(() => {
    if (buka && searchable) {
      setTimeout(() => inputCariRef.current?.focus(), 0);
    }
  }, [buka, searchable]);

  const terpilih = options.find((o) => String(o.value) === String(value ?? "")) || null;
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        (o.label || "").toLowerCase().includes(q) ||
        (o.sub || "").toLowerCase().includes(q)
    );
  }, [options, cari]);

  useEffect(() => {
    if (!buka) return;
    const idxAktif = tampil.findIndex((o) => String(o.value) === String(value ?? ""));
    setFokusIdx(idxAktif >= 0 ? idxAktif : 0);
  }, [buka, cari, tampil.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!buka) return undefined;
    const onKey = (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFokusIdx((i) => (tampil.length ? (i + 1) % tampil.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFokusIdx((i) => (tampil.length ? (i - 1 + tampil.length) % tampil.length : 0));
      } else if (e.key === "Enter") {
        const opt = tampil[fokusIdx];
        if (opt) {
          e.preventDefault();
          onChange?.(opt.value);
          setBuka(false);
          setCari("");
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [buka, tampil, fokusIdx, onChange]);

  useEffect(() => {
    if (!buka || !listRef.current) return;
    const el = listRef.current.children[fokusIdx];
    if (el?.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [buka, fokusIdx]);

  const kontrol = (
    <div ref={triggerRef} className="nyala-dropdown relative" data-component="FormDropdown" style={{ width: style.width || "100%", minWidth: style.minWidth }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setBuka((v) => !v)}
        className={`nyala-dropdown-trigger ui-input flex w-full cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        style={{
          minHeight: style.height || 38,
          ...style,
          width: "100%",
          background: buka ? C.card : style.background,
        }}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {terpilih?.user && <Avatar user={terpilih.user} size={22} />}
          <span
            className="truncate"
            style={{ color: terpilih ? C.text : C.mute, fontWeight: terpilih ? 500 : 400 }}>
            {terpilih ? terpilih.label : placeholder}
          </span>
        </div>
        <ChevronDown
          size={15}
          className="flex-none transition-transform"
          style={{ color: C.mute, transform: buka ? "rotate(180deg)" : "none" }}
        />
      </button>

      {buka &&
        createPortal(
          <div
            ref={popupRef}
            className="nyala-dropdown-menu fixed z-[9999] overflow-hidden rounded-xl border shadow-xl"
            data-component="FormDropdownMenu"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              background: C.card,
              borderColor: C.line,
            }}>
            {searchable && (
              <div className="border-b p-2" style={{ borderColor: C.line, background: C.paper }}>
                <div className="relative">
                  <Search
                    size={13}
                    style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: C.mute }}
                  />
                  <input
                    ref={inputCariRef}
                    type="text"
                    value={cari}
                    onChange={(e) => setCari(e.target.value)}
                    placeholder="Ketik untuk mencari…"
                    className="ui-input w-full pl-7 pr-7 text-xs"
                    style={{ paddingTop: 6, paddingBottom: 6 }}
                  />
                  {cari && (
                    <button
                      type="button"
                      onClick={() => setCari("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2"
                      style={{ color: C.mute }}>
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div ref={listRef} className="max-h-60 overflow-y-auto py-1">
              {tampil.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs" style={{ color: C.mute }}>
                  Tidak ditemukan hasil untuk “{cari}”.
                </div>
              ) : (
                tampil.map((opt, idx) => {
                  const aktif = String(opt.value) === String(value ?? "");
                  const disorot = idx === fokusIdx;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onMouseEnter={() => setFokusIdx(idx)}
                      onClick={() => {
                        onChange?.(opt.value);
                        setBuka(false);
                        setCari("");
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors"
                      style={{
                        background: disorot || aktif ? C.paper : "transparent",
                        color: C.text,
                      }}>
                      <div className="flex min-w-0 items-center gap-2.5">
                        {opt.user && <Avatar user={opt.user} size={26} />}
                        <div className="min-w-0">
                          <div className="truncate font-medium" style={{ color: C.text }}>
                            {opt.label}
                          </div>
                          {opt.sub && (
                            <div className="truncate text-[11px]" style={{ color: C.mute }}>
                              {opt.sub}
                            </div>
                          )}
                        </div>
                      </div>
                      {aktif && <Check size={14} className="flex-none" style={{ color: C.flame }} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}

      {helper && (
        <div className="mt-1 text-[11px]" style={{ color: C.mute }}>
          {helper}
        </div>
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
