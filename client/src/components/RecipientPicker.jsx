/**
 * RecipientPicker — Komponen pemilih penerima 3-tab terpusat (Semua | Per Divisi | Cari Nama).
 * Dipakai bersama oleh AgendaModal, AchievementModal, dan PengumumanModal agar tampilan,
 * kotak centang (anti-hilang pada nama panjang), dan sinkronisasi lintas tab 100% seragam.
 */
import React, { useMemo, useState } from "react";
import { Globe, Building2, Users, Check } from "lucide-react";
import { TInput, TAvatar } from "../ui/kit.jsx";

export function RecipientPicker({
  t,
  label = "Penerima",
  members = [],
  divisions = [],
  mode = "members", // "all" | "division" | "members"
  onModeChange,
  selectedMemberIds = [],
  onMemberIdsChange,
  selectedDivisionIds = [],
  onDivisionIdsChange,
  divisionMode = "members", // "members" (Agenda/Achievement) | "ids" (Pengumuman)
  tabOrder = ["all", "division", "members"],
  allDescription = "",
  disabled = false,
}) {
  const [cari, setCari] = useState("");

  const tabsMeta = {
    all: { id: "all", label: "Semua", icon: Globe },
    division: { id: "division", label: "Per Divisi", icon: Building2 },
    members: { id: "members", label: "Cari Nama", icon: Users },
  };

  const tabs = tabOrder.map((k) => tabsMeta[k]).filter(Boolean);

  const selectedCount = useMemo(() => {
    if (mode === "all") return members.length;
    if (divisionMode === "ids" && mode === "division") return selectedDivisionIds.length;
    return selectedMemberIds.length;
  }, [mode, divisionMode, members.length, selectedDivisionIds.length, selectedMemberIds.length]);

  const countUnit = divisionMode === "ids" && mode === "division" ? "divisi" : "orang";

  const anggotaTersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const list = !q
      ? members
      : members.filter(
          (m) =>
            (m.name || "").toLowerCase().includes(q) ||
            (m.short || "").toLowerCase().includes(q) ||
            (m.division_name || "").toLowerCase().includes(q)
        );
    if (selectedMemberIds.length === 0) return list;
    const selectedSet = new Set(selectedMemberIds);
    return [...list].sort((a, b) => {
      const aSel = selectedSet.has(String(a.id)) ? 0 : 1;
      const bSel = selectedSet.has(String(b.id)) ? 0 : 1;
      return aSel - bSel;
    });
  }, [members, cari, selectedMemberIds]);

  const handleModeChange = (nextMode) => {
    if (disabled) return;
    if (
      divisionMode === "members" &&
      mode === "all" &&
      nextMode !== "all" &&
      selectedMemberIds.length === 0 &&
      members.length > 0
    ) {
      onMemberIdsChange?.(members.map((m) => String(m.id)));
    }
    onModeChange?.(nextMode);
  };

  const toggleMember = (id) => {
    if (disabled) return;
    const sid = String(id);
    const next = selectedMemberIds.includes(sid)
      ? selectedMemberIds.filter((x) => x !== sid)
      : [...selectedMemberIds, sid];
    onMemberIdsChange?.(next);
  };

  const toggleDivision = (divId) => {
    if (disabled) return;
    const sid = String(divId);

    if (divisionMode === "ids") {
      const next = selectedDivisionIds.includes(sid)
        ? selectedDivisionIds.filter((x) => x !== sid)
        : [...selectedDivisionIds, sid];
      onDivisionIdsChange?.(next);
      return;
    }

    const divMemberIds = members
      .filter((m) => m.division_id && String(m.division_id) === sid)
      .map((m) => String(m.id));
    if (divMemberIds.length === 0) return;

    const set = new Set(selectedMemberIds);
    const allSelected = divMemberIds.every((id) => set.has(id));
    if (allSelected) {
      divMemberIds.forEach((id) => set.delete(id));
    } else {
      divMemberIds.forEach((id) => set.add(id));
    }
    onMemberIdsChange?.([...set]);
  };

  const kosongkan = () => {
    if (disabled) return;
    onDivisionIdsChange?.([]);
    onMemberIdsChange?.([]);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <label style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
          {label} ({selectedCount} {countUnit})
        </label>
        {!disabled && mode !== "all" && selectedCount > 0 && (
          <button
            type="button"
            onClick={kosongkan}
            style={{
              border: 0,
              background: "transparent",
              color: t.danger,
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Kosongkan
          </button>
        )}
      </div>

      {!disabled && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${tabs.length}, 1fr)`, gap: 6 }}>
            {tabs.map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleModeChange(opt.id)}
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
                    fontFamily: t.font,
                  }}
                >
                  <Icon size={13} /> {opt.label}
                </button>
              );
            })}
          </div>

          {mode === "all" && (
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
              {allDescription ? (
                allDescription
              ) : (
                <>
                  Memilih seluruh <strong>{members.length} anggota aktif</strong>.
                </>
              )}
            </div>
          )}

          {mode === "division" && (
            <div>
              <div style={{ fontSize: 11.5, color: t.textMuted, marginBottom: 6 }}>
                Pilih divisi ({selectedCount} {countUnit} terpilih):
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
                  if (divisionMode === "ids") {
                    const chosen = selectedDivisionIds.includes(String(d.id));
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleDivision(d.id)}
                        style={{
                          padding: "5px 11px",
                          borderRadius: 99,
                          fontSize: 12,
                          fontWeight: chosen ? 700 : 500,
                          border: `1px solid ${chosen ? t.accent : t.border}`,
                          background: chosen ? t.accentSoft : t.card,
                          color: chosen ? t.accent : t.text,
                          cursor: "pointer",
                          fontFamily: t.font,
                        }}
                      >
                        {d.name}
                      </button>
                    );
                  }

                  const divMems = members.filter((m) => m.division_id && String(m.division_id) === String(d.id));
                  const pickedCount = divMems.filter((m) => selectedMemberIds.includes(String(m.id))).length;
                  const chosen = divMems.length > 0 && pickedCount === divMems.length;
                  const partial = pickedCount > 0 && pickedCount < divMems.length;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => toggleDivision(d.id)}
                      style={{
                        padding: "5px 11px",
                        borderRadius: 99,
                        fontSize: 12,
                        fontWeight: chosen || partial ? 700 : 500,
                        border: `1px solid ${chosen || partial ? t.accent : t.border}`,
                        background: chosen ? t.accentSoft : t.card,
                        color: chosen || partial ? t.accent : t.text,
                        cursor: "pointer",
                        fontFamily: t.font,
                      }}
                    >
                      {d.name}
                      {divMems.length > 0 && (
                        <span style={{ opacity: 0.75, marginLeft: 4, fontSize: 11 }}>
                          ({pickedCount}/{divMems.length})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === "members" && (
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
                {anggotaTersaring.map((m) => {
                  const checked = selectedMemberIds.includes(String(m.id));
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMember(m.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        minWidth: 0,
                        width: "100%",
                        padding: "6px 8px",
                        borderRadius: t.radius.sm,
                        border: `1px solid ${checked ? t.accent : t.border}`,
                        background: checked ? t.accentSoft : t.card,
                        cursor: "pointer",
                        fontSize: 12,
                        color: t.text,
                        fontFamily: t.font,
                        textAlign: "left",
                      }}
                    >
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 4,
                          flexShrink: 0,
                          display: "grid",
                          placeItems: "center",
                          border: `1.5px solid ${checked ? t.accent : t.borderStrong || t.border}`,
                          background: checked ? t.accent : t.card,
                          color: "#fff",
                        }}
                      >
                        {checked && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span style={{ flexShrink: 0, display: "inline-flex" }}>
                        <TAvatar t={t} name={m.name} size={20} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
