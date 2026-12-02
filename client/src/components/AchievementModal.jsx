/**
 * Modal "Achievement baru" — membuat postingan pengakuan / apresiasi capaian kerja.
 * Setelah diposting, tampil di Dashboard & Profil penerima, serta otomatis diumumkan
 * ke semua karyawan di Tugas Saya sampai masing-masing menekan "Dibaca".
 */
import React, { useEffect, useMemo, useState } from "react";
import { X, Trophy, Users, Building2, Globe, Check } from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { RecipientPicker } from "./RecipientPicker.jsx";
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
    const divMemberIds = members
      .filter((m) => m.division_id && String(m.division_id) === sid)
      .map((m) => String(m.id));
    if (divMemberIds.length === 0) return;

    setRecipientIds((prev) => {
      const set = new Set(prev);
      const allSelected = divMemberIds.every((id) => set.has(id));
      if (allSelected) {
        divMemberIds.forEach((id) => set.delete(id));
      } else {
        divMemberIds.forEach((id) => set.add(id));
      }
      return [...set];
    });
  };

  const resolvedRecipientIds = useMemo(() => {
    if (targetMode === "all") return members.map((m) => String(m.id));
    return recipientIds;
  }, [targetMode, members, recipientIds]);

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

          {/* Untuk siapa — komponen terpusat RecipientPicker */}
          <RecipientPicker
            t={t}
            label="Untuk siapa *"
            members={members}
            divisions={divisions}
            mode={targetMode}
            onModeChange={setTargetMode}
            selectedMemberIds={recipientIds}
            onMemberIdsChange={setRecipientIds}
            divisionMode="members"
            tabOrder={["members", "division", "all"]}
            allDescription={`Memberikan apresiasi kepada seluruh ${members.length} anggota aktif.`}
          />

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
