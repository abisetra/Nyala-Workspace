/**
 * MentionInput — input komentar dengan autocomplete @mention anggota tim.
 * Ketik "@" untuk memunculkan daftar anggota (via portal agar tidak terpotong drawer/card).
 * Mendukung navigasi keyboard (ArrowUp/ArrowDown/Enter/Tab/Escape) dan klik mouse.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TAvatar } from "../ui/kit.jsx";

function findMentionTrigger(text, cursorPos) {
  const before = String(text || "").slice(0, cursorPos);
  const m = /(?:^|[\s(\[{"'])@([^\s@]{0,40})$/.exec(before);
  if (!m) return null;
  const query = m[1] || "";
  const atIndex = before.length - query.length - 1;
  return { query, atIndex, endIndex: cursorPos };
}

export function MentionInput({
  t,
  value = "",
  onChange,
  onSubmit,
  members = [],
  placeholder = "Tulis komentar… ketik @ untuk mention",
  style,
  inputHeight = 38,
}) {
  const inputRef = useRef(null);
  const popupRef = useRef(null);
  const [trigger, setTrigger] = useState(null); // { query, atIndex, endIndex }
  const [activeIdx, setActiveIdx] = useState(0);
  const [popupPos, setPopupPos] = useState(null);

  const filtered = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query.trim().toLowerCase();
    const list = (members || []).filter((m) => !m.is_bot && Number(m.is_active ?? 1) !== 0);
    if (!q) return list.slice(0, 8);
    return list
      .filter((m) => {
        const name = String(m.name || "").toLowerCase();
        const short = String(m.short || "").toLowerCase();
        return name.includes(q) || short.includes(q);
      })
      .slice(0, 8);
  }, [trigger, members]);

  useEffect(() => {
    setActiveIdx(0);
  }, [trigger?.query]);

  useLayoutEffect(() => {
    if (!trigger || filtered.length === 0 || !inputRef.current) {
      setPopupPos(null);
      return;
    }
    const update = () => {
      if (!inputRef.current) return;
      const rect = inputRef.current.getBoundingClientRect();
      const popupW = Math.min(300, Math.max(220, rect.width));
      const estH = Math.min(260, filtered.length * 42 + 28);
      const spaceAbove = rect.top;
      const placeAbove = spaceAbove > estH + 12 || window.innerHeight - rect.bottom < estH + 12;
      const top = placeAbove ? Math.max(8, rect.top - estH - 6) : Math.min(window.innerHeight - estH - 8, rect.bottom + 6);
      const left = Math.max(8, Math.min(window.innerWidth - popupW - 8, rect.left));
      setPopupPos({ top, left, width: popupW });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [trigger, filtered.length]);

  useEffect(() => {
    if (!trigger) return;
    const onDocDown = (e) => {
      if (inputRef.current?.contains(e.target) || popupRef.current?.contains(e.target)) return;
      setTrigger(null);
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [trigger]);

  const handleChange = (e) => {
    const nextVal = e.target.value;
    const pos = e.target.selectionStart ?? nextVal.length;
    onChange?.(nextVal);
    setTrigger(findMentionTrigger(nextVal, pos));
  };

  const selectMember = (member) => {
    if (!trigger || !member) return;
    const label = String(member.short || member.name || "").trim();
    const before = String(value || "").slice(0, trigger.atIndex);
    const after = String(value || "").slice(trigger.endIndex);
    const inserted = `@${label} `;
    const nextVal = `${before}${inserted}${after}`;
    onChange?.(nextVal);
    setTrigger(null);
    const nextPos = before.length + inserted.length;
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleKeyDown = (e) => {
    if (trigger && filtered.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % filtered.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        selectMember(filtered[activeIdx] || filtered[0]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setTrigger(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSubmit?.();
    }
  };

  const border = t?.border || "#E2E8F0";
  const subtle = t?.subtle || "#F8FAFC";
  const card = t?.card || "#FFFFFF";
  const text = t?.text || "#0F172A";
  const textMuted = t?.textMuted || "#64748B";
  const accentSoft = t?.accentSoft || "rgba(37,99,235,0.1)";
  const radiusMd = t?.radius?.md ?? 10;
  const radiusSm = t?.radius?.sm ?? 7;

  return (
    <>
      <input
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onClick={(e) => {
          const pos = e.target.selectionStart ?? value.length;
          setTrigger(findMentionTrigger(value, pos));
        }}
        placeholder={placeholder}
        style={{
          flex: 1,
          minWidth: 0,
          height: inputHeight,
          padding: "0 12px",
          borderRadius: radiusMd,
          border: `1px solid ${border}`,
          background: subtle,
          color: text,
          fontSize: 12.5,
          fontFamily: t?.font,
          outline: "none",
          ...style,
        }}
      />
      {trigger && filtered.length > 0 && popupPos && createPortal(
        <div
          ref={popupRef}
          style={{
            position: "fixed",
            top: popupPos.top,
            left: popupPos.left,
            width: popupPos.width,
            maxHeight: 260,
            overflowY: "auto",
            background: card,
            border: `1px solid ${border}`,
            borderRadius: radiusMd,
            boxShadow: t?.shadow?.pop || "0 12px 32px rgba(15,23,42,0.18)",
            zIndex: 10050,
            padding: 4,
            fontFamily: t?.font,
          }}
        >
          <div style={{ padding: "4px 8px 5px", fontSize: 10.5, fontWeight: 700, color: textMuted, textTransform: "uppercase", letterSpacing: ".03em" }}>
            Mention anggota
          </div>
          {filtered.map((m, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={m.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectMember(m);
                }}
                onMouseEnter={() => setActiveIdx(idx)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 8px",
                  border: 0,
                  borderRadius: radiusSm,
                  background: active ? accentSoft : "transparent",
                  color: text,
                  cursor: "pointer",
                  textAlign: "left",
                  fontFamily: t?.font,
                }}
              >
                <TAvatar t={t} name={m.name} short={m.short} color={m.color} size={24} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {m.name}
                  </div>
                  {m.short && m.short !== m.name && (
                    <div style={{ fontSize: 10.5, color: textMuted }}>@{m.short}</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}

export default MentionInput;
