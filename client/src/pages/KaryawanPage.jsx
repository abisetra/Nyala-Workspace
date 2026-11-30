/**
 * Halaman "Karyawan" (#karyawan) — Klasemen Performa OKR & Kinerja Tugas Tim.
 * Mendukung mode "Bulan ini" vs "12 bulan", filter divisi & periode,
 * perubahan peringkat (±), sparkline 5 bulan terakhir, dan metrik tugas.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Trophy, Search, ArrowUp, ArrowDown, Minus } from "lucide-react";
import { api } from "../api.js";
import { TCard, TAvatar, TInput } from "../ui/kit.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { formatPersen } from "../lib/rupiah.js";
import { showError } from "../utils/alert.js";

function warnaSkor(score, statusColor) {
  if (score === null || score === undefined) return "transparent";
  if (statusColor) return statusColor;
  if (score >= 120) return "#7C3AED";
  if (score >= 95) return "#10B981";
  if (score >= 85) return "#3B82F6";
  if (score >= 60) return "#F59E0B";
  return "#DC2626";
}

export function KaryawanPage({ t, currentUser }) {
  const [mode, setMode] = useState("month"); // "month" | "12m"
  const [periodId, setPeriodId] = useState("");
  const [divisionId, setDivisionId] = useState("all");
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const muat = useCallback(async () => {
    try {
      setLoading(true);
      const params = { mode };
      if (periodId) params.period_id = periodId;
      if (divisionId && divisionId !== "all") params.division_id = divisionId;
      const res = await api.getKaryawan(params);
      setData(res);
      if (!periodId && res?.selected_period?.id) {
        setPeriodId(res.selected_period.id);
      }
    } catch (e) {
      showError("Gagal memuat data karyawan: " + e.message);
    } finally {
      setLoading(false);
    }
  }, [mode, periodId, divisionId]);

  useEffect(() => {
    muat();
  }, [muat]);

  const rows = useMemo(() => {
    const list = data?.rows || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        String(r.name || "").toLowerCase().includes(q) ||
        String(r.division_name || "").toLowerCase().includes(q) ||
        String(r.jabatan || "").toLowerCase().includes(q)
    );
  }, [data?.rows, search]);

  const periodOptions = useMemo(
    () =>
      (data?.periods || []).map((p) => ({
        value: p.id,
        label: String(p.name || "").includes(String(p.year)) ? p.name : `${p.name} ${p.year}`,
      })),
    [data?.periods]
  );

  const divisionOptions = useMemo(
    () => [
      { value: "all", label: "Semua divisi" },
      ...(data?.divisions || []).map((d) => ({ value: d.id, label: d.name })),
    ],
    [data?.divisions]
  );

  const selectedLabel = data?.selected_period
    ? String(data.selected_period.name || "").includes(String(data.selected_period.year))
      ? data.selected_period.name
      : `${data.selected_period.name} ${data.selected_period.year}`
    : "—";

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", maxWidth: 1360, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
      {/* HEADER */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Trophy size={20} color={t.accent} />
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: t.text, letterSpacing: "-0.02em" }}>
              Karyawan
            </h1>
          </div>
          <div style={{ fontSize: 12.5, color: t.textMuted, marginTop: 3 }}>
            {data?.total_assessed ?? 0} karyawan dinilai ·{" "}
            {mode === "12m" ? `rerata 12 bulan terakhir hingga ${selectedLabel}` : `klasemen ${selectedLabel}`}
          </div>
        </div>

        {/* TOGGLE BULAN INI / 12 BULAN */}
        <div
          style={{
            display: "inline-flex",
            padding: 3,
            gap: 2,
            borderRadius: t.radius.md,
            background: t.subtle,
            border: `1px solid ${t.border}`,
          }}
        >
          {[
            { id: "month", label: "Bulan ini" },
            { id: "12m", label: "12 bulan" },
          ].map((opt) => {
            const on = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                style={{
                  height: 30,
                  padding: "0 14px",
                  border: 0,
                  borderRadius: t.radius.sm,
                  cursor: "pointer",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: on ? t.card : "transparent",
                  color: on ? t.accent : t.textSecondary,
                  boxShadow: on ? t.shadow.card : "none",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* FILTER BAR */}
      <TCard t={t} style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 200px", minWidth: 180 }}>
          <Search
            size={14}
            color={t.textMuted}
            style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
          />
          <TInput
            t={t}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, divisi, atau jabatan…"
            style={{ paddingLeft: 32 }}
          />
        </div>
        <div style={{ minWidth: 180 }}>
          <FormDropdown
            value={divisionId}
            onChange={(v) => setDivisionId(v)}
            options={divisionOptions}
            placeholder="Semua divisi"
          />
        </div>
        <div style={{ minWidth: 170 }}>
          <FormDropdown
            value={periodId}
            onChange={(v) => setPeriodId(v)}
            options={periodOptions}
            placeholder="Pilih periode"
          />
        </div>
      </TCard>

      {/* TABEL KLASEMEN */}
      <TCard t={t} style={{ overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, width: 42 }}>#</th>
                <th style={{ padding: "10px 8px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, width: 46 }}>±</th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>Karyawan</th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>Status</th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>
                  {mode === "12m" ? "Rerata 12 bln" : "Nilai"}
                </th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>
                  Bulan lalu
                </th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "center" }}>
                  {mode === "12m" ? "Pos. bln ini" : "Pos. 12 bln"}
                </th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>
                  5 bulan terakhir
                </th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>
                  Tugas selesai
                </th>
                <th style={{ padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>
                  Tepat waktu
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={10} style={{ padding: 24, textAlign: "center", color: t.textMuted }}>
                    Memuat klasemen karyawan…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ padding: 24, textAlign: "center", color: t.textMuted }}>
                    Tidak ada data karyawan ditemukan.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const isMe = String(r.user_id) === String(currentUser?.id);
                  const mainScore = mode === "12m" ? r.score_12m : r.score_month;
                  const statusLabel = mode === "12m" ? r.status_12m_label : r.status_month_label;
                  const statusColor = mode === "12m" ? r.status_12m_color : r.status_month_color;
                  const displayRank = mode === "12m" ? r.pos_12m : r.pos_month;
                  const altRank = mode === "12m" ? r.pos_month : r.pos_12m;

                  return (
                    <tr
                      key={r.user_id}
                      style={{
                        borderBottom: `1px solid ${t.border}`,
                        background: isMe ? t.accentSoft : "transparent",
                      }}
                    >
                      <td style={{ padding: "10px 12px", fontWeight: 700, color: displayRank && displayRank <= 3 ? t.accent : t.textMuted }}>
                        {displayRank ? displayRank : "—"}
                      </td>
                      <td style={{ padding: "10px 8px", fontSize: 11.5, fontWeight: 700 }}>
                        {r.delta_rank > 0 ? (
                          <span style={{ color: "#16A34A", display: "inline-flex", alignItems: "center", gap: 1 }}>
                            <ArrowUp size={12} /> {r.delta_rank}
                          </span>
                        ) : r.delta_rank < 0 ? (
                          <span style={{ color: "#DC2626", display: "inline-flex", alignItems: "center", gap: 1 }}>
                            <ArrowDown size={12} /> {Math.abs(r.delta_rank)}
                          </span>
                        ) : (
                          <span style={{ color: t.textMuted }}>
                            <Minus size={12} />
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <TAvatar t={t} name={r.name} size={30} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, color: t.text, display: "flex", alignItems: "center", gap: 6 }}>
                              <span>{r.name}</span>
                              {isMe && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: "1px 6px",
                                    borderRadius: 99,
                                    background: t.accent,
                                    color: "#fff",
                                  }}
                                >
                                  Anda
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: t.textMuted }}>
                              {r.division_name}
                              {r.jabatan ? ` · ${r.jabatan}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 9px",
                            borderRadius: 99,
                            fontSize: 11.5,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            background: `${statusColor}20`,
                            color: statusColor,
                          }}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 800, color: t.text }}>
                        {mainScore !== null ? formatPersen(mainScore) : "—"}
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right", color: t.textSecondary }}>
                        {r.score_prev !== null ? formatPersen(r.score_prev) : "—"}
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "center", fontWeight: 600, color: t.textSecondary }}>
                        {altRank ? `#${altRank}` : "—"}
                      </td>
                      <td style={{ padding: "10px 12px" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {(r.sparkline_5 || []).map((sp) => (
                            <span
                              key={sp.period_id}
                              title={`${sp.label}: ${sp.score !== null ? formatPersen(sp.score) : "Belum dinilai"}`}
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: 3,
                                background: sp.score !== null ? warnaSkor(sp.score, sp.status_color) : t.subtle,
                                border: `1px solid ${sp.score !== null ? "transparent" : t.border}`,
                                display: "inline-block",
                              }}
                            />
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right", color: t.textSecondary }}>
                        {r.task_metrics?.month_total > 0 ? (
                          <div>
                            <div style={{ fontWeight: 700, color: t.text }}>
                              {String(r.task_metrics.completion_rate).replace(".", ",")}%
                            </div>
                            <div style={{ fontSize: 11, color: t.textMuted }}>
                              {r.task_metrics.month_done}/{r.task_metrics.month_total}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: t.textMuted }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: "10px 12px", textAlign: "right", color: t.textSecondary }}>
                        {r.task_metrics?.ontime_eligible > 0 ? (
                          <span style={{ fontWeight: 700, color: t.text }}>
                            {String(r.task_metrics.ontime_rate).replace(".", ",")}%
                          </span>
                        ) : (
                          <span style={{ color: t.textMuted }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </TCard>
    </div>
    </div>
  );
}
