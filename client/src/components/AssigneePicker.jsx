/**
 * Pemilih Assignee (multi-pilih & dapat dicari) bergaya seragam dengan dropdown
 * menu lain di Nyala Workspace. Tidak lagi memisahkan Assignee vs Kolaborator:
 * seluruh anggota yang ditugaskan dipilih dalam satu daftar Assignee yang rapi.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, Users, X } from "lucide-react";
import { TAvatar } from "../ui/kit.jsx";

export function AssigneePicker({
  t,
  members = [],
  value = [],
  onChange,
  disabled = false,
  placeholder = "Pilih Assignee…",
  compact = false,
  highlight = false,
  currentUserId = null,
  single = false,
  prefix = "",
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef(null);
  const popupRef = useRef(null);
  const inputRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 240 });

  const selectedIds = useMemo(
    () => [...new Set((Array.isArray(value) ? value : value ? [value] : []).map(String).filter(Boolean))],
    [value]
  );

  const memberMap = useMemo(() => {
    const map = {};
    for (const m of members) map[String(m.id)] = m;
    return map;
  }, [members]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? members
      : members.filter((m) => {
          const hay = `${m.name || ""} ${m.short || ""} ${m.division_name || ""}`.toLowerCase();
          return hay.includes(q);
        });
    if (selectedIds.length === 0) return list;
    const selectedSet = new Set(selectedIds);
    return [...list].sort((a, b) => {
      const aSel = selectedSet.has(String(a.id)) ? 0 : 1;
      const bSel = selectedSet.has(String(b.id)) ? 0 : 1;
      return aSel - bSel;
    });
  }, [members, query, selectedIds]);

  const updatePos = () => {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, compact ? 240 : 220);
    const estH = 300;
    let top = rect.bottom + 4;
    if (top + estH > window.innerHeight - 12 && rect.top - estH - 4 > 12) {
      top = rect.top - estH - 4;
    }
    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
    }
    setPos({ top, left, width });
  };

  useLayoutEffect(() => {
    if (open) updatePos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, compact]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (
        wrapRef.current &&
        !wrapRef.current.contains(e.target) &&
        (!popupRef.current || !popupRef.current.contains(e.target))
      ) {
        setOpen(false);
        setQuery("");
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    const onScrollOrResize = () => updatePos();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function toggle(id) {
    const sid = String(id);
    if (single) {
      const next = selectedIds.includes(sid) ? [] : [sid];
      onChange?.(next[0] || "");
      setOpen(false);
      setQuery("");
      return;
    }
    const next = selectedIds.includes(sid)
      ? selectedIds.filter((x) => x !== sid)
      : [...selectedIds, sid];
    onChange?.(next);
  }

  function remove(id, e) {
    e?.stopPropagation?.();
    if (single) {
      onChange?.("");
      return;
    }
    onChange?.(selectedIds.filter((x) => x !== String(id)));
  }

  const selectedMembers = selectedIds.map((id) => memberMap[id]).filter(Boolean);

  const isFilterActive = highlight && selectedMembers.length > 0;

  return (
    <div ref={wrapRef} style={{ position: "relative", width: compact ? "auto" : "100%", minWidth: highlight ? 158 : compact ? 135 : 0 }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        style={{
          width: "100%",
          minHeight: highlight ? 36 : compact ? 28 : 32,
          padding: highlight ? "6px 11px" : compact ? "2px 8px" : "4px 8px",
          borderRadius: highlight ? t.radius.md : t.radius.sm,
          border: `1.5px solid ${open || isFilterActive ? t.accent : highlight ? (t.borderStrong || t.border) : t.border}`,
          background: isFilterActive ? t.accentSoft : t.card,
          color: isFilterActive ? t.accent : highlight ? t.text : selectedMembers.length ? t.text : t.textMuted,
          fontSize: highlight ? 12.5 : compact ? 11 : 12,
          fontWeight: highlight ? 600 : undefined,
          boxShadow: highlight ? (t.shadow?.card || "0 1px 2px rgba(15,23,42,.06)") : "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          cursor: disabled ? "default" : "pointer",
          textAlign: "left",
          fontFamily: t.font,
          opacity: disabled ? 0.65 : 1,
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", minWidth: 0, flex: 1 }}>
          {selectedMembers.length === 0 ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: highlight ? t.text : t.textMuted }}>
              <Users size={highlight ? 13 : compact ? 11 : 12} color={highlight ? t.accent : undefined} />
              <span>{placeholder}</span>
            </span>
          ) : compact ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>
              {highlight && <Users size={13} color={t.accent} style={{ flexShrink: 0 }} />}
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {prefix ? `${prefix}: ` : ""}
                {selectedMembers.length === 1
                  ? selectedMembers[0].short || selectedMembers[0].name
                  : `${selectedMembers[0].short || selectedMembers[0].name} +${selectedMembers.length - 1}`}
              </span>
            </span>
          ) : (
            selectedMembers.map((m) => (
              <span
                key={m.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "1px 6px 1px 4px",
                  borderRadius: 99,
                  background: t.accentSoft,
                  color: t.accent,
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                <TAvatar t={t} name={m.name} short={m.short} color={m.color} size={15} />
                <span>{m.short || m.name}</span>
                {!disabled && (
                  <span
                    role="button"
                    tabIndex={-1}
                    onClick={(e) => remove(m.id, e)}
                    style={{ display: "inline-flex", cursor: "pointer", opacity: 0.75 }}
                    title={`Hapus ${m.name}`}
                  >
                    <X size={10} />
                  </span>
                )}
              </span>
            ))
          )}
        </span>
        <ChevronDown
          size={compact ? 11 : 13}
          style={{
            flexShrink: 0,
            color: t.textMuted,
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform .15s",
          }}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: pos.width,
              zIndex: 9999,
              background: t.card,
              border: `1px solid ${t.border}`,
              borderRadius: t.radius.md,
              boxShadow: t.shadow?.pop || "0 10px 28px rgba(15,23,42,.18)",
              overflow: "hidden",
            }}
          >
          <div style={{ padding: 6, borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", gap: 6 }}>
            <Search size={12} color={t.textMuted} style={{ flexShrink: 0 }} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama atau divisi…"
              style={{
                flex: 1,
                minWidth: 0,
                border: 0,
                outline: "none",
                background: "transparent",
                color: t.text,
                fontSize: 12,
                fontFamily: t.font,
              }}
            />
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => onChange?.(single ? "" : [])}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.textMuted,
                  fontSize: 10.5,
                  cursor: "pointer",
                  padding: "0 2px",
                }}
              >
                Reset
              </button>
            )}
          </div>

          <div style={{ maxHeight: 210, overflowY: "auto", padding: 4, display: "flex", flexDirection: "column", gap: 2 }}>
            {filtered.length === 0 ? (
              <div style={{ padding: "10px 8px", fontSize: 11.5, color: t.textMuted, textAlign: "center" }}>
                Tidak ada anggota ditemukan
              </div>
            ) : (
              filtered.map((m) => {
                const checked = selectedIds.includes(String(m.id));
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggle(m.id)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: t.radius.sm,
                      border: 0,
                      background: checked ? t.accentSoft : "transparent",
                      color: t.text,
                      cursor: "pointer",
                      textAlign: "left",
                      fontFamily: t.font,
                    }}
                  >
                    <span
                      style={{
                        width: 15,
                        height: 15,
                        borderRadius: 4,
                        border: `1.5px solid ${checked ? t.accent : t.borderStrong || t.border}`,
                        background: checked ? t.accent : t.card,
                        color: "#fff",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {checked && <Check size={10} strokeWidth={3} />}
                    </span>
                    <TAvatar t={t} name={m.name} short={m.short} color={m.color} size={20} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 12, fontWeight: checked ? 700 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.name}
                      </span>
                      {m.division_name && (
                        <span style={{ display: "block", fontSize: 10, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {m.division_name}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div
            style={{
              padding: "6px 8px",
              borderTop: `1px solid ${t.border}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
              background: t.subtle,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {currentUserId && (
                <button
                  type="button"
                  onClick={() => toggle(currentUserId)}
                  style={{
                    border: `1px solid ${selectedIds.includes(String(currentUserId)) ? t.accent : t.border}`,
                    background: selectedIds.includes(String(currentUserId)) ? t.accentSoft : t.card,
                    color: selectedIds.includes(String(currentUserId)) ? t.accent : t.textSecondary,
                    borderRadius: 99,
                    padding: "2px 8px",
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {selectedIds.includes(String(currentUserId)) ? "✓ Saya" : "+ Saya"}
                </button>
              )}
              <span style={{ fontSize: 10.5, color: t.textMuted }}>
                {selectedIds.length} dipilih
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setQuery("");
              }}
              style={{
                border: 0,
                background: t.accent,
                color: "#fff",
                borderRadius: 6,
                padding: "3px 10px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Selesai
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default AssigneePicker;
