/**
 * Modal "Achievement baru" — membuat postingan pengakuan / apresiasi capaian kerja.
 * Setelah diposting, tampil di Dashboard & Profil penerima, serta otomatis diumumkan
 * ke semua karyawan di Tugas Saya sampai masing-masing menekan "Dibaca".
 */
import React, { useEffect, useMemo, useState } from "react";
import { X, Trophy, Users, Building2, Globe } from "lucide-react";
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

  const [targetMode, setTargetMode] = useState("members"); // "members" | "division" | "all"
  const [selectedDivIds, setSelectedDivIds] = useState([]);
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

  const toggleDivisi = (divId) => {
    const sid = String(divId);
    setSelectedDivIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };

  const resolvedRecipientIds = useMemo(() => {
    if (targetMode === "all") return members.map((m) => String(m.id));
    if (targetMode === "division") {
      return members
        .filter((m) => selectedDivIds.includes(String(m.division_id)))
        .map((m) => String(m.id));
    }
    return recipientIds;
  }, [targetMode, members, selectedDivIds, recipientIds]);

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
    if (resolvedRecipientIds.length === 0) return showError("Pilih minimal satu penerima achievement");
    try {
      setBusy(true);
      await api.createAchievement({
        title: title.trim(),
        description: description.trim(),
        achieved_date: achievedDate || hariIniIso(),
        recipient_ids: resolvedRecipientIds,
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
            <Trophy size={17} color="#D97706" />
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

          {/* Untuk siapa — seragam dengan AgendaModal & PengumumanModal (Cari Nama | Per Divisi | Semua) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
                Untuk siapa ({resolvedRecipientIds.length} orang)
              </label>
              {targetMode !== "all" && resolvedRecipientIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDivIds([]);
                    setRecipientIds([]);
                  }}
                  style={{ border: 0, background: "transparent", color: t.danger, fontSize: 11.5, fontWeight: 600, cursor: "pointer" }}
                >
                  Kosongkan
                </button>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {[
                { id: "members", label: "Cari Nama", icon: Users },
                { id: "division", label: "Per Divisi", icon: Building2 },
                { id: "all", label: "Semua", icon: Globe },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = targetMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTargetMode(opt.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "8px 10px",
                      borderRadius: t.radius.md,
                      border: `1px solid ${active ? t.accent : t.border}`,
                      background: active ? t.accentSoft : t.subtle,
                      color: active ? t.accent : t.textSecondary,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Icon size={13} /> {opt.label}
                  </button>
                );
              })}
            </div>

            {targetMode === "all" && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: t.radius.md,
                  border: `1px solid ${t.border}`,
                  background: t.subtle,
                  fontSize: 12,
                  color: t.textSecondary,
                }}
              >
                Memberikan apresiasi kepada seluruh <strong>{members.length} anggota aktif</strong>.
              </div>
            )}

            {targetMode === "division" && (
              <div>
                <div style={{ fontSize: 11.5, color: t.textMuted, marginBottom: 6 }}>
                  Pilih divisi ({selectedDivIds.length} divisi · {resolvedRecipientIds.length} orang):
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 6,
                    padding: 10,
                    borderRadius: t.radius.md,
                    border: `1px solid ${t.border}`,
                    background: t.subtle,
                  }}
                >
                  {divisions.map((d) => {
                    const chosen = selectedDivIds.includes(String(d.id));
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleDivisi(d.id)}
                        style={{
                          padding: "5px 11px",
                          borderRadius: 99,
                          fontSize: 12,
                          fontWeight: chosen ? 700 : 500,
                          border: `1px solid ${chosen ? t.accent : t.border}`,
                          background: chosen ? t.accentSoft : t.card,
                          color: chosen ? t.accent : t.text,
                          cursor: "pointer",
                        }}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {targetMode === "members" && (
              <div>
                <TInput
                  t={t}
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari nama karyawan..."
                  style={{ marginBottom: 8 }}
                />
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: 6,
                    maxHeight: 170,
                    overflowY: "auto",
                    padding: 8,
                    borderRadius: t.radius.md,
                    border: `1px solid ${t.border}`,
                    background: t.subtle,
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
            )}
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
