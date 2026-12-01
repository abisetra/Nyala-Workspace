/**
 * Modal "Achievement baru" — membuat postingan pengakuan / apresiasi capaian kerja.
 * Setelah diposting, tampil di Dashboard & Profil penerima, serta otomatis diumumkan
 * ke semua karyawan di Tugas Saya sampai masing-masing menekan "Dibaca".
 */
import React, { useEffect, useMemo, useState } from "react";
import { X, Award, Search, Users } from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea, TAvatar } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { showError, showSuccess } from "../utils/alert.js";

function hariIniIso() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

export function AchievementModal({
  t,
  defaultRecipientIds = [],
  onClose,
  onSaved,
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [achievedDate, setAchievedDate] = useState(() => hariIniIso());
  const [recipientIds, setRecipientIds] = useState(() =>
    Array.isArray(defaultRecipientIds) ? defaultRecipientIds.filter(Boolean).map(String) : []
  );

  const [members, setMembers] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [cari, setCari] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let batal = false;
    Promise.all([
      api.members().catch(() => []),
      api.getDivisions().catch(() => []),
    ]).then(([mems, divs]) => {
      if (batal) return;
      const list = Array.isArray(mems) ? mems : mems?.members || [];
      setMembers(
        list.filter(
          (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && Number(m.is_external ?? 0) === 0
        )
      );
      setDivisions(Array.isArray(divs) ? divs : divs?.divisions || []);
    });
    return () => {
      batal = true;
    };
  }, []);

  const toggle = (id) => {
    const sid = String(id);
    setRecipientIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };

  const pilihDivisi = (divId) => {
    const ids = members.filter((m) => String(m.division_id) === String(divId)).map((m) => String(m.id));
    setRecipientIds((prev) => [...new Set([...prev, ...ids])]);
  };

  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        (m.name || "").toLowerCase().includes(q) ||
        (m.short || "").toLowerCase().includes(q) ||
        (m.division_name || "").toLowerCase().includes(q)
    );
  }, [members, cari]);

  async function simpan(e) {
    e.preventDefault();
    if (!title.trim()) return showError("Judul capaian wajib diisi");
    if (!description.trim()) return showError("Deskripsi capaian wajib diisi");
    if (recipientIds.length === 0) return showError("Pilih minimal satu penerima achievement");
    try {
      setBusy(true);
      await api.createAchievement({
        title: title.trim(),
        description: description.trim(),
        achieved_date: achievedDate || hariIniIso(),
        recipient_ids: recipientIds,
      });
      showSuccess("Achievement berhasil diposting");
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Gagal memposting achievement");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 85,
        background: "rgba(15, 23, 42, 0.48)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 580,
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          background: t.card,
          borderRadius: t.radius.lg,
          border: `1px solid ${t.border}`,
          boxShadow: t.shadow.pop,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: `1px solid ${t.border}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Award size={17} color="#D97706" />
            <span style={{ fontSize: 15, fontWeight: 700, color: t.text }}>Achievement baru</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={simpan}
          style={{
            padding: 18,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Judul capaian *
            </label>
            <TInput
              t={t}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul capaian, misalnya Closing 12 sekolah dalam sebulan"
              required
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Deskripsi capaian *
            </label>
            <TTextarea
              t={t}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ceritakan capaiannya: apa yang dicapai, dampaknya, dan siapa yang terlibat"
              required
            />
          </div>

          <div style={{ maxWidth: 220 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Tanggal capaian
            </label>
            <DatePicker value={achievedDate} onChange={(v) => setAchievedDate(v)} />
          </div>

          {/* Untuk siapa */}
          <div
            style={{
              padding: 12,
              borderRadius: t.radius.md,
              background: t.subtle,
              border: `1px solid ${t.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: t.text }}>
                <Users size={13} /> Untuk siapa ({recipientIds.length} orang dipilih)
              </span>
              {recipientIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRecipientIds([])}
                  style={{ border: 0, background: "transparent", color: t.danger, fontSize: 11.5, fontWeight: 600, cursor: "pointer" }}
                >
                  Kosongkan
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  height: 30,
                  padding: "0 8px",
                  borderRadius: t.radius.sm,
                  border: `1px solid ${t.border}`,
                  background: t.card,
                  flex: "1 1 160px",
                }}
              >
                <Search size={12} color={t.textMuted} />
                <input
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari nama..."
                  style={{ border: 0, background: "transparent", color: t.text, fontSize: 12, outline: "none", width: "100%" }}
                />
              </div>
              {divisions.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => pilihDivisi(d.id)}
                  style={{
                    height: 28,
                    padding: "0 9px",
                    borderRadius: 99,
                    border: `1px solid ${t.border}`,
                    background: t.card,
                    color: t.textSecondary,
                    fontSize: 11.5,
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  + {d.name}
                </button>
              ))}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
                gap: 6,
                maxHeight: 170,
                overflowY: "auto",
              }}
            >
              {tersaring.map((m) => {
                const checked = recipientIds.includes(String(m.id));
                return (
                  <label
                    key={m.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: t.radius.sm,
                      border: `1px solid ${checked ? t.accent : t.border}`,
                      background: checked ? t.accentSoft : t.card,
                      cursor: "pointer",
                      fontSize: 12,
                      color: t.text,
                    }}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggle(m.id)} />
                    <TAvatar t={t} name={m.name} size={20} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {m.name}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div
            style={{
              fontSize: 11.5,
              color: t.textMuted,
              padding: "8px 10px",
              borderRadius: t.radius.sm,
              background: t.subtle,
              lineHeight: 1.5,
            }}
          >
            Setelah diposting, achievement tampil di <strong>Dashboard</strong> dan <strong>Profil</strong> penerimanya, lalu diumumkan ke semua karyawan di <strong>Tugas Saya</strong> sampai masing-masing menekan <em>Dibaca</em>.
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              paddingTop: 10,
              borderTop: `1px solid ${t.border}`,
            }}
          >
            <TButton t={t} type="button" size="sm" variant="default" onClick={onClose} disabled={busy}>
              Batal
            </TButton>
            <TButton t={t} type="submit" size="sm" variant="primary" disabled={busy} style={{ boxShadow: "none" }}>
              {busy ? "Memposting..." : "Posting"}
            </TButton>
          </div>
        </form>
      </div>
    </div>
  );
}
