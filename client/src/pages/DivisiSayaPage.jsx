/**
 * Halaman "Divisi Saya" (#divisi-saya):
 * Pecahan dari Dashboard OKR yang berfokus pada 1 divisi:
 * - 4 Kartu Ringkasan (Rata-rata Performa, Key Result Divisi, Tugas Bulan Ini, Achievement)
 * - Tabel Performa & Kinerja Tugas Anggota Divisi
 * - Daftar OKR Divisi (urut dari capaian terendah) + Tugas Aktif Divisi
 * - Feed Achievement khusus anggota divisi
 */
import React, { useCallback, useEffect, useState } from "react";
import { Building2, Target, CheckSquare, Trophy, Users, AlertTriangle, ExternalLink, CalendarCheck } from "lucide-react";
import { api } from "../api.js";
import { TCard, TAvatar, TProgress, TSelect, TDrawer } from "../ui/kit.jsx";
import { AchievementSection } from "../components/AchievementSection.jsx";
import { KrExtrasSection } from "../components/KrExtrasSection.jsx";
import { monitoringMeta } from "../ui/monitoring.js";
import { formatPersen } from "../lib/rupiah.js";
import { isAssignedKr as cekAssignedKr, canInteractKr, formatLeaderAssignee } from "../lib/okrRules.js";
import { showError } from "../utils/alert.js";

function fmtDateShort(iso) {
  if (!iso) return "";
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${bulan[m - 1]}`;
}

export function DivisiSayaPage({ t, currentUser, onNavigate, onOpenWorkspace }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [divisionId, setDivisionId] = useState(currentUser?.division_id || "");
  const [periodId, setPeriodId] = useState("");
  const [drawerKr, setDrawerKr] = useState(null);
  const [drawerTasks, setDrawerTasks] = useState(null); // { title, subtitle, tasks, tab }

  const isAssignedKr = (kr) => cekAssignedKr(kr, currentUser);
  const bolehInteraksiKr = (kr) => canInteractKr(kr, currentUser);

  const muat = useCallback(async (divId, perId) => {
    try {
      setLoading(true);
      const params = {};
      if (divId) params.division_id = divId;
      if (perId) params.period_id = perId;
      const res = await api.getDivisiSaya(params);
      setData(res);
      if (!divId && res?.selected_division?.id) setDivisionId(res.selected_division.id);
      if (!perId && res?.selected_period?.id) setPeriodId(res.selected_period.id);
    } catch (e) {
      showError("Gagal memuat data Divisi Saya: " + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat(divisionId, periodId);
  }, [divisionId, periodId, muat]);

  const divisions = data?.divisions || [];
  const selectedDiv = data?.selected_division || null;
  const periods = data?.periods || [];
  const selectedPeriod = data?.selected_period || null;
  const summary = data?.summary || null;
  const members = data?.members || [];
  const keyResults = data?.key_results || [];
  const activeTasks = data?.active_tasks || [];
  const allTasks = data?.all_tasks || [];

  const bukaDrawerTugas = (title, subtitle, tasksList, initialTab = "all") => {
    setDrawerTasks({
      title,
      subtitle,
      tasks: Array.isArray(tasksList) ? tasksList : [],
      tab: initialTab,
    });
  };

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", width: "100%", boxSizing: "border-box" }}>
        {/* HEADER */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: t.textMuted }}>
              <Building2 size={13} color={selectedDiv?.color || t.accent} />
              <span>{summary ? `${summary.member_count} anggota aktif` : "Divisi"}</span>
            </div>
            <h1 style={{ margin: "2px 0 0", fontSize: 22, fontWeight: 800, color: t.text, letterSpacing: "-.02em" }}>
              {selectedDiv ? `Divisi ${selectedDiv.name}` : "Divisi Saya"}
            </h1>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {divisions.length > 0 && (
              <div style={{ minWidth: 185 }}>
                <TSelect
                  t={t}
                  value={divisionId}
                  onChange={(e) => setDivisionId(e.target.value)}
                >
                  {divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.member_count})
                    </option>
                  ))}
                </TSelect>
              </div>
            )}
            {periods.length > 0 && (
              <div style={{ minWidth: 165 }}>
                <TSelect
                  t={t}
                  value={periodId}
                  onChange={(e) => setPeriodId(e.target.value)}
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </TSelect>
              </div>
            )}
          </div>
        </div>

        {/* 4 KARTU RINGKASAN */}
        {loading && !data ? (
          <div style={{ padding: 24, textAlign: "center", fontSize: 13, color: t.textMuted }}>
            Memuat ringkasan divisi…
          </div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
              <TCard t={t} padding={14}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted, display: "flex", alignItems: "center", gap: 6 }}>
                  <Users size={13} color={t.accent} /> Rata-rata Performa
                </div>
                <div style={{ fontSize: 24, fontWeight: 800, color: t.text, marginTop: 6 }}>
                  {summary?.avg_performance !== null && summary?.avg_performance !== undefined
                    ? formatPersen(summary.avg_performance)
                    : "—"}
                </div>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4 }}>
                  {summary?.assessed_count || 0} orang dinilai ·{" "}
                  <span style={{ color: "#15803D", fontWeight: 700 }}>{summary?.high_count || 0} High</span> ·{" "}
                  <span style={{ color: "#B45309", fontWeight: 700 }}>{summary?.middle_count || 0} Middle</span>
                </div>
              </TCard>

              <TCard t={t} padding={14}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted, display: "flex", alignItems: "center", gap: 6 }}>
                  <Target size={13} color={t.accent} /> Key Result Divisi
                </div>
                <div style={{ fontSize: 24, fontWeight: 800, color: t.text, marginTop: 6 }}>
                  {summary?.kr_total || 0}
                </div>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4 }}>
                  <span style={{ color: summary?.kr_problem > 0 ? "#DC2626" : t.textMuted, fontWeight: 700 }}>
                    {summary?.kr_problem || 0} problem
                  </span>{" "}
                  · <span style={{ color: "#15803D", fontWeight: 700 }}>{summary?.kr_good || 0} ≥95%</span>
                </div>
              </TCard>

              <TCard t={t} padding={14}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted, display: "flex", alignItems: "center", gap: 6 }}>
                  <CheckSquare size={13} color={t.accent} /> Tugas {selectedPeriod?.name || "Bulan Ini"}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    bukaDrawerTugas(
                      `Tugas Divisi ${selectedDiv?.name || ""}`,
                      selectedPeriod?.name || "Bulan Ini",
                      allTasks,
                      (summary?.task_done || 0) > 0 ? "done" : "all"
                    )
                  }
                  title="Klik untuk melihat detail tugas divisi"
                  style={{
                    border: 0,
                    background: "transparent",
                    padding: 0,
                    marginTop: 6,
                    fontSize: 24,
                    fontWeight: 800,
                    color: t.text,
                    cursor: "pointer",
                    fontFamily: t.font,
                    display: "inline-block",
                    textDecoration: "underline",
                    textDecorationStyle: "dotted",
                    textUnderlineOffset: 4,
                  }}
                >
                  {summary?.task_done || 0}/{summary?.task_total || 0}
                </button>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() =>
                      bukaDrawerTugas(
                        `Tugas Terlambat · ${selectedDiv?.name || ""}`,
                        selectedPeriod?.name || "Bulan Ini",
                        allTasks,
                        "overdue"
                      )
                    }
                    title="Klik untuk melihat daftar tugas terlambat"
                    style={{
                      border: 0,
                      background: "transparent",
                      padding: 0,
                      color: summary?.task_overdue > 0 ? "#DC2626" : t.textMuted,
                      fontWeight: 700,
                      fontSize: 11,
                      cursor: "pointer",
                      fontFamily: t.font,
                      textDecoration: summary?.task_overdue > 0 ? "underline" : "none",
                      textUnderlineOffset: 2,
                    }}
                  >
                    {summary?.task_overdue || 0} terlambat
                  </button>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() =>
                      bukaDrawerTugas(
                        `Tugas Aktif · ${selectedDiv?.name || ""}`,
                        selectedPeriod?.name || "Bulan Ini",
                        allTasks,
                        "active"
                      )
                    }
                    title="Klik untuk melihat daftar tugas aktif"
                    style={{
                      border: 0,
                      background: "transparent",
                      padding: 0,
                      color: t.textMuted,
                      fontWeight: 600,
                      fontSize: 11,
                      cursor: "pointer",
                      fontFamily: t.font,
                    }}
                  >
                    {activeTasks.length} aktif
                  </button>
                </div>
              </TCard>

              <TCard t={t} padding={14}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted, display: "flex", alignItems: "center", gap: 6 }}>
                  <Trophy size={13} color="#C99A0E" /> Achievement Divisi
                </div>
                <div style={{ fontSize: 24, fontWeight: 800, color: t.text, marginTop: 6 }}>
                  {summary?.achievement_month || 0}
                </div>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4 }}>
                  bulan ini · {summary?.achievement_total || 0} sepanjang waktu
                </div>
              </TCard>
            </div>

            {/* TABEL PERFORMA ANGGOTA DIVISI */}
            <TCard t={t} style={{ overflow: "hidden" }}>
              <div style={{ padding: "12px 16px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: t.text }}>
                  Performa Anggota {selectedDiv?.name || ""} ({members.length})
                </span>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>
                  {selectedPeriod?.name || ""}
                </span>
              </div>
              {members.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12.5, color: t.textMuted }}>
                  Belum ada anggota aktif di divisi ini.
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 780, fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                        <th style={{ padding: "9px 14px", fontSize: 11, fontWeight: 700, color: t.textMuted }}>NAMA</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted }}>JABATAN</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>BULAN LALU</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>NILAI</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted }}>STATUS</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "center" }}>PERINGKAT</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>TUGAS SELESAI</th>
                        <th style={{ padding: "9px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "center" }}>TERLAMBAT</th>
                        <th style={{ padding: "9px 14px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "center" }}>ACHIEVEMENT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((m) => (
                        <tr key={m.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                          <td style={{ padding: "9px 14px" }}>
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  if (m?.id) sessionStorage.setItem("nyala-open-karyawan-id", String(m.id));
                                } catch {
                                  /* ignore */
                                }
                                onNavigate?.("karyawan");
                              }}
                              style={{
                                display: "inline-flex", alignItems: "center", gap: 8,
                                border: 0, background: "transparent", padding: 0, cursor: "pointer",
                                color: t.text, fontWeight: 600, fontFamily: t.font, textAlign: "left",
                              }}
                            >
                              <TAvatar t={t} name={m.name} short={m.short} color={m.color} size={24} />
                              <span>{m.name}</span>
                            </button>
                          </td>
                          <td style={{ padding: "9px 10px", color: t.textSecondary }}>{m.jabatan}</td>
                          <td style={{ padding: "9px 10px", textAlign: "right", color: t.textMuted }}>
                            {m.prev_percent !== null ? formatPersen(m.prev_percent) : "—"}
                          </td>
                          <td style={{ padding: "9px 10px", textAlign: "right", fontWeight: 700, color: t.text }}>
                            {m.current_percent !== null ? formatPersen(m.current_percent) : "—"}
                          </td>
                          <td style={{ padding: "9px 10px" }}>
                            <span style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: 99,
                              fontSize: 10.5,
                              fontWeight: 700,
                              background: `${m.status_color || "#94A3B8"}20`,
                              color: m.status_color || t.textMuted,
                              whiteSpace: "nowrap",
                            }}>
                              {m.status_label}
                            </span>
                          </td>
                          <td style={{ padding: "9px 10px", textAlign: "center", fontWeight: 700, color: t.textSecondary }}>
                            {m.rank ? `#${m.rank}` : "—"}
                          </td>
                          <td style={{ padding: "9px 10px", textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() =>
                                bukaDrawerTugas(
                                  `Tugas · ${m.name}`,
                                  selectedPeriod?.name || "Bulan Ini",
                                  m.tasks || [],
                                  m.task_done > 0 ? "done" : "all"
                                )
                              }
                              title="Klik untuk melihat detail tugas selesai & seluruh tugas"
                              style={{
                                border: `1px solid ${t.border}`,
                                background: t.subtle,
                                color: t.text,
                                fontWeight: 700,
                                fontSize: 12,
                                padding: "2px 8px",
                                borderRadius: 99,
                                cursor: "pointer",
                                fontFamily: t.font,
                              }}
                            >
                              {m.task_done}/{m.task_total}
                            </button>
                          </td>
                          <td style={{ padding: "9px 10px", textAlign: "center" }}>
                            <button
                              type="button"
                              onClick={() =>
                                bukaDrawerTugas(
                                  `Tugas Terlambat · ${m.name}`,
                                  selectedPeriod?.name || "Bulan Ini",
                                  m.tasks || [],
                                  "overdue"
                                )
                              }
                              title="Klik untuk melihat detail tugas terlambat"
                              style={{
                                border: `1px solid ${m.task_overdue > 0 ? "rgba(220,38,38,0.35)" : t.border}`,
                                background: m.task_overdue > 0 ? "rgba(220,38,38,0.1)" : t.subtle,
                                color: m.task_overdue > 0 ? "#DC2626" : t.textMuted,
                                fontWeight: 700,
                                fontSize: 12,
                                padding: "2px 9px",
                                borderRadius: 99,
                                cursor: "pointer",
                                fontFamily: t.font,
                              }}
                            >
                              {m.task_overdue}
                            </button>
                          </td>
                          <td style={{ padding: "9px 14px", textAlign: "center", fontWeight: 700, color: m.achievement_count > 0 ? "#C99A0E" : t.textMuted }}>
                            {m.achievement_count > 0 ? m.achievement_count : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TCard>

            {/* 2 KOLOM: OKR DIVISI (URUT TERENDAH) & TUGAS AKTIF DIVISI */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 14 }}>
              {/* OKR Divisi */}
              <TCard t={t} padding={16}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>
                    OKR · urut dari capaian terendah
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate?.("okr")}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 4,
                      border: 0, background: "transparent", color: t.accent,
                      fontSize: 11.5, fontWeight: 600, cursor: "pointer",
                    }}
                  >
                    Buka OKR <ExternalLink size={11} />
                  </button>
                </div>
                {keyResults.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: t.textMuted, padding: "12px 0" }}>
                    Tidak ada Key Result divisi di bulan ini.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 380, overflowY: "auto" }}>
                    {keyResults.map((kr) => {
                      const mon = monitoringMeta(kr.monitoring);
                      return (
                        <div
                          key={kr.id}
                          onClick={() => setDrawerKr(kr)}
                          style={{
                            padding: "9px 11px",
                            borderRadius: t.radius.md,
                            background: t.subtle,
                            border: `1px solid ${t.border}`,
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>{kr.name}</div>
                              <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>
                                {formatLeaderAssignee(kr)}
                              </div>
                            </div>
                            <span style={{ fontSize: 12, fontWeight: 800, color: t.accent, flexShrink: 0 }}>
                              {kr.tidak_berlaku ? "—" : formatPersen(kr.percent_final)}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                            <div style={{ flex: 1, minWidth: 80 }}>
                              <TProgress t={t} value={kr.percent_final} height={6} />
                            </div>
                            <span style={{
                              fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 99,
                              background: `color-mix(in srgb, ${mon.warna} 14%, transparent)`,
                              color: mon.warna, whiteSpace: "nowrap",
                            }}>
                              {mon.label}
                            </span>
                            <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>
                              Init {kr.initiatives_done}/{kr.initiatives_total}
                            </span>
                            {isAssignedKr(kr) ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDrawerKr(kr);
                                }}
                                title="Buka Check-in Mingguan & Initiatives"
                                style={{
                                  display: "inline-flex", alignItems: "center", gap: 4,
                                  padding: "2px 8px", borderRadius: 99,
                                  border: `1px solid ${t.border}`,
                                  background: t.card,
                                  color: t.accent,
                                  fontSize: 10.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
                                }}
                              >
                                <CalendarCheck size={11} /> Check-in {kr.checkins_count || 0}/4
                              </button>
                            ) : (
                              <span
                                title="Check-in hanya untuk OKR yang di-assignee ke Anda"
                                style={{
                                  display: "inline-flex", alignItems: "center", gap: 4,
                                  padding: "2px 8px", borderRadius: 99,
                                  border: `1px solid ${t.border}`,
                                  background: "transparent",
                                  color: t.textMuted,
                                  fontSize: 10.5, fontWeight: 600, whiteSpace: "nowrap",
                                }}
                              >
                                <CalendarCheck size={11} /> {kr.checkins_count || 0}/4
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TCard>

              {/* Tugas Aktif Divisi */}
              <TCard t={t} padding={16}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>
                    Tugas aktif ({activeTasks.length})
                  </span>
                  {summary?.task_overdue > 0 && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: "#DC2626" }}>
                      <AlertTriangle size={12} /> {summary.task_overdue} terlambat
                    </span>
                  )}
                </div>
                {activeTasks.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: t.textMuted, padding: "12px 0" }}>
                    Tidak ada initiative atau subtugas OKR aktif di divisi ini.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 7, maxHeight: 380, overflowY: "auto" }}>
                    {activeTasks.map((task) => {
                      const matchedKr = task.kr_id ? keyResults.find((k) => k.id === task.kr_id) : null;
                      const clickable = Boolean(matchedKr || task.workspace_id);
                      return (
                        <div
                          key={task.id}
                          onClick={() => {
                            if (matchedKr) setDrawerKr(matchedKr);
                            else if (task.workspace_id) onOpenWorkspace?.(task.workspace_id);
                          }}
                          style={{
                            padding: "8px 10px",
                            borderRadius: t.radius.md,
                            background: t.subtle,
                            border: `1px solid ${task.overdue ? "rgba(220,38,38,0.35)" : t.border}`,
                            cursor: clickable ? "pointer" : "default",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                              <span style={{
                                fontSize: 9.5, fontWeight: 700, padding: "1px 6px", borderRadius: 99,
                                background: task.is_subtask ? "rgba(100,116,139,0.14)" : "rgba(59,130,246,0.14)",
                                color: task.is_subtask ? t.textSecondary : "#2563EB",
                                flexShrink: 0,
                              }}>
                                {task.is_subtask ? "↳ Subtugas" : "Initiative"}
                              </span>
                              <span style={{ fontSize: 12.5, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {task.name}
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {task.assignees.join(", ")}
                              {task.is_subtask && task.parent_name ? ` · dari ${task.parent_name}` : ""}
                              {task.kr_name ? ` · KR: ${task.kr_name}` : ""}
                            </div>
                          </div>
                          {task.due_date && (
                            <span style={{
                              fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 99,
                              background: task.overdue ? "rgba(220,38,38,0.14)" : t.card,
                              color: task.overdue ? "#DC2626" : t.textSecondary,
                              whiteSpace: "nowrap",
                            }}>
                              {fmtDateShort(task.due_date)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </TCard>
            </div>

            {/* ACHIEVEMENT DIVISI */}
            {selectedDiv?.id && (
              <AchievementSection
                t={t}
                divisionId={selectedDiv.id}
                limit={15}
                onSelectMember={(mid) => {
                  try {
                    if (mid) sessionStorage.setItem("nyala-open-karyawan-id", String(mid));
                  } catch {
                    /* ignore */
                  }
                  onNavigate?.("karyawan");
                }}
              />
            )}
          </>
        )}
      </div>

      {/* DRAWER DETAIL TUGAS (TERLAMBAT / SELESAI / AKTIF / SEMUA) */}
      <TDrawer
        t={t}
        open={Boolean(drawerTasks)}
        onClose={() => setDrawerTasks(null)}
        title={drawerTasks?.title || "Detail Tugas"}
        subtitle={drawerTasks?.subtitle}
        width={520}
      >
        {drawerTasks && (() => {
          const allList = drawerTasks.tasks || [];
          const doneList = allList.filter((x) => x.status === "done");
          const overdueList = allList.filter((x) => x.overdue);
          const activeList = allList.filter((x) => x.status !== "done");
          const tabs = [
            { id: "all", label: `Semua (${allList.length})` },
            { id: "done", label: `Selesai (${doneList.length})` },
            { id: "overdue", label: `Terlambat (${overdueList.length})` },
            { id: "active", label: `Aktif (${activeList.length})` },
          ];
          const shown =
            drawerTasks.tab === "done"
              ? doneList
              : drawerTasks.tab === "overdue"
              ? overdueList
              : drawerTasks.tab === "active"
              ? activeList
              : allList;

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {tabs.map((tb) => {
                  const aktif = drawerTasks.tab === tb.id;
                  return (
                    <button
                      key={tb.id}
                      type="button"
                      onClick={() => setDrawerTasks((p) => (p ? { ...p, tab: tb.id } : p))}
                      style={{
                        height: 30,
                        padding: "0 11px",
                        borderRadius: 99,
                        border: `1px solid ${aktif ? t.accent : t.border}`,
                        background: aktif ? t.accentSoft : t.subtle,
                        color: aktif ? t.accent : t.textSecondary,
                        fontSize: 12,
                        fontWeight: aktif ? 700 : 600,
                        cursor: "pointer",
                        fontFamily: t.font,
                      }}
                    >
                      {tb.label}
                    </button>
                  );
                })}
              </div>

              {shown.length === 0 ? (
                <div style={{ padding: "24px 12px", textAlign: "center", fontSize: 12.5, color: t.textMuted }}>
                  Tidak ada tugas pada kategori ini.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {shown.map((task) => {
                    const isDone = task.status === "done";
                    const matchedKr = task.kr_id ? keyResults.find((k) => String(k.id) === String(task.kr_id)) : null;
                    const clickable = Boolean(matchedKr || task.workspace_id);
                    return (
                      <div
                        key={task.id}
                        onClick={() => {
                          if (matchedKr) {
                            setDrawerTasks(null);
                            setDrawerKr(matchedKr);
                          } else if (task.workspace_id) {
                            setDrawerTasks(null);
                            onOpenWorkspace?.(task.workspace_id);
                          }
                        }}
                        style={{
                          padding: "10px 12px",
                          borderRadius: t.radius.md,
                          background: t.subtle,
                          border: `1px solid ${task.overdue ? "rgba(220,38,38,0.35)" : isDone ? "rgba(22,163,74,0.3)" : t.border}`,
                          cursor: clickable ? "pointer" : "default",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{
                              fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 99,
                              background: task.is_subtask ? "rgba(100,116,139,0.14)" : "rgba(59,130,246,0.14)",
                              color: task.is_subtask ? t.textSecondary : "#2563EB",
                            }}>
                              {task.is_subtask ? "↳ Subtugas" : "Initiative"}
                            </span>
                            <span style={{
                              fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 99,
                              background: isDone ? "rgba(22,163,74,0.14)" : task.overdue ? "rgba(220,38,38,0.14)" : t.accentSoft,
                              color: isDone ? "#15803D" : task.overdue ? "#DC2626" : t.accent,
                            }}>
                              {isDone ? "Selesai" : task.overdue ? "Terlambat" : "Aktif"}
                            </span>
                          </div>
                          {task.due_date && (
                            <span style={{
                              fontSize: 11, fontWeight: 700,
                              color: task.overdue ? "#DC2626" : t.textSecondary,
                              whiteSpace: "nowrap",
                            }}>
                              Tenggat {fmtDateShort(task.due_date)}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: t.text, textDecoration: isDone ? "line-through" : "none", opacity: isDone ? 0.8 : 1 }}>
                          {task.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 3, lineHeight: 1.4 }}>
                          {Array.isArray(task.assignees) && task.assignees.length > 0 ? task.assignees.join(", ") : ""}
                          {task.is_subtask && task.parent_name ? ` · dari ${task.parent_name}` : ""}
                          {task.kr_name ? ` · KR: ${task.kr_name}` : ""}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </TDrawer>

      {/* DRAWER DETAIL KR + CHECK-IN MINGGUAN + INITIATIVES */}
      <TDrawer
        t={t}
        open={Boolean(drawerKr)}
        onClose={() => setDrawerKr(null)}
        title="Detail Key Result & Check-in"
        subtitle={drawerKr?.name}
        width={520}
      >
        {drawerKr && (
          <KrExtrasSection
            t={t}
            kr={drawerKr}
            currentUser={currentUser}
            canInteract={bolehInteraksiKr(drawerKr)}
            canCheckin={isAssignedKr(drawerKr)}
            onUpdated={() => muat(divisionId, periodId)}
          />
        )}
      </TDrawer>
    </div>
  );
}

export default DivisiSayaPage;
