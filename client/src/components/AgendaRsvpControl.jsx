/**
 * AgendaRsvpControl — Komponen tombol & indikator RSVP Agenda terpusat.
 * Dipakai bersama oleh AgendaPage dan TugasSayaPage agar tombol Hadir / Tidak,
 * status terkunci (Hadir / Tidak hadir / Tidak merespon), dan input alasan inline konsisten.
 */
import React from "react";
import { Check, XCircle, Lock } from "lucide-react";
import { TButton } from "../ui/kit.jsx";

export function AgendaRsvpControl({
  t,
  agenda,
  isLocked = false,
  busy = false,
  compact = false,
  onAttend,
  onToggleDecline,
}) {
  const isDark = t.mode === "dark";
  const myStatus = agenda?.my_rsvp?.status || null;
  const alreadyResponded = myStatus === "attending" || myStatus === "declined";
  const h = compact ? 26 : 28;
  const px = compact ? "0 9px" : "0 10px";
  const fs = compact ? 11.5 : 12;
  const iconSz = compact ? 11 : 12;

  if (isLocked || alreadyResponded) {
    return (
      <span
        title={
          myStatus === "attending"
            ? isLocked
              ? "Tercatat hadir (agenda sudah berakhir)"
              : "Konfirmasi hadir sudah tercatat dan terkunci"
            : myStatus === "declined"
              ? isLocked
                ? "Tercatat tidak hadir (agenda sudah berakhir)"
                : "Konfirmasi tidak hadir sudah tercatat dan terkunci"
              : "Anda tidak memberikan konfirmasi hadir/tidak hadir sebelum agenda berakhir"
        }
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          height: 26,
          padding: "0 9px",
          borderRadius: t.radius.sm,
          border: `1px solid ${
            myStatus === "attending"
              ? isDark ? "rgba(34,197,94,0.35)" : "#BBF7D0"
              : myStatus === "declined"
                ? isDark ? "rgba(239,68,68,0.35)" : "#FECACA"
                : t.border
          }`,
          background:
            myStatus === "attending"
              ? isDark ? "rgba(34,197,94,0.12)" : "#F0FDF4"
              : myStatus === "declined"
                ? isDark ? "rgba(239,68,68,0.12)" : "#FEF2F2"
                : isDark ? "rgba(148,163,184,0.14)" : "#E2E8F0",
          color:
            myStatus === "attending"
              ? isDark ? "#86EFAC" : "#15803D"
              : myStatus === "declined"
                ? isDark ? "#FCA5A5" : "#B91C1C"
                : isDark ? "#94A3B8" : "#64748B",
          fontSize: 11.5,
          fontWeight: 600,
          flexShrink: 0,
        }}
      >
        <Lock size={11} />
        {myStatus === "attending"
          ? "Hadir"
          : myStatus === "declined"
            ? "Tidak hadir"
            : agenda?.my_rsvp
              ? "Tidak merespon"
              : "Selesai"}
      </span>
    );
  }

  if (!agenda?.can_rsvp) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{ display: "flex", alignItems: "center", gap: compact ? 5 : 6, flexShrink: 0 }}
    >
      <button
        type="button"
        disabled={busy}
        onClick={onAttend}
        style={{
          height: h,
          padding: px,
          borderRadius: t.radius.sm,
          border: `1px solid ${myStatus === "attending" ? "#15803D" : isDark ? "rgba(34,197,94,0.45)" : "#86EFAC"}`,
          background: myStatus === "attending" ? "#16A34A" : isDark ? "rgba(34,197,94,0.16)" : "#DCFCE7",
          color: myStatus === "attending" ? "#fff" : isDark ? "#86EFAC" : "#15803D",
          fontSize: fs,
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          cursor: "pointer",
        }}
      >
        <Check size={iconSz} /> Hadir
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onToggleDecline}
        style={{
          height: h,
          padding: px,
          borderRadius: t.radius.sm,
          border: `1px solid ${myStatus === "declined" ? "#B91C1C" : isDark ? "rgba(239,68,68,0.45)" : "#FCA5A5"}`,
          background: myStatus === "declined" ? "#DC2626" : isDark ? "rgba(239,68,68,0.16)" : "#FEE2E2",
          color: myStatus === "declined" ? "#fff" : isDark ? "#FCA5A5" : "#B91C1C",
          fontSize: fs,
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          cursor: "pointer",
        }}
      >
        <XCircle size={iconSz} /> Tidak
      </button>
    </div>
  );
}

export function AgendaDeclineInline({ t, value, onChange, busy = false, onSubmit, style = {} }) {
  return (
    <div
      style={{
        padding: "8px 10px",
        borderRadius: t.radius.sm,
        background: t.subtle,
        border: `1px solid ${t.border}`,
        display: "flex",
        gap: 8,
        alignItems: "center",
        ...style,
      }}
    >
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Alasan tidak hadir (opsional)..."
        style={{
          flex: 1,
          height: 28,
          padding: "0 8px",
          borderRadius: 6,
          border: `1px solid ${t.border}`,
          background: t.card,
          color: t.text,
          fontSize: 12,
          outline: "none",
        }}
      />
      <TButton t={t} size="sm" variant="danger" disabled={busy} onClick={onSubmit}>
        Konfirmasi Tidak Hadir
      </TButton>
    </div>
  );
}
