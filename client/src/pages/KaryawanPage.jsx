/**
 * Halaman "Karyawan" (#karyawan) — Klasemen Performa OKR & Kinerja Tugas Tim,
 * plus tampilan Profil Penuh Karyawan saat baris karyawan diklik.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Trophy,
  Search,
  ArrowUp,
  ArrowDown,
  Minus,
  ArrowLeft,
  Target,
  CornerDownRight,
  ListChecks,
} from "lucide-react";
import { api } from "../api.js";
import { TCard, TAvatar, TInput, TButton } from "../ui/kit.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { AchievementSection } from "../components/AchievementSection.jsx";
import { formatPersen } from "../lib/rupiah.js";
import { showError } from "../utils/alert.js";

const BULAN_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function formatTanggalSingkat(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${BULAN_ID[m - 1]}`;
}

function warnaSkor(score, statusColor) {
  if (score === null || score === undefined) return "transparent";
  if (statusColor) return statusColor;
  if (score >= 120) return "#7C3AED";
  if (score >= 95) return "#10B981";
  if (score >= 85) return "#3B82F6";
  if (score >= 60) return "#F59E0B";
  return "#DC2626";
}

/** Grafik garis SVG 12 bulan dengan garis batas threshold horizontal (60/85/95/120%). */
function GrafikPerforma12Bulan({ t, history = [] }) {
  const points = [...history].reverse(); // oldest -> newest
  const W = 760;
  const H = 210;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxScore = Math.max(
    130,
    ...points.map((p) => (p.score !== null ? Number(p.score) : 0))
  );
  const yOf = (val) => padT + plotH - (Math.min(maxScore, Math.max(0, val)) / maxScore) * plotH;
  const xOf = (i) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;

  const validPts = points
    .map((p, i) => ({ ...p, x: xOf(i), y: p.score !== null ? yOf(p.score) : null }))
    .filter((p) => p.y !== null);

  // garis rata-rata 12 bulan + tooltip saat kursor diarahkan ke titik
  const rataRata = validPts.length
    ? validPts.reduce((n, p) => n + Number(p.score || 0), 0) / validPts.length
    : null;
  const yRata = rataRata !== null ? yOf(rataRata) : null;
  const [hover, setHover] = useState(null);

  const linePath = validPts
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const guides = [60, 85, 95, 120];

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", minWidth: 460, height: "auto", display: "block" }}
      >
        {guides.map((g) => {
          const y = yOf(g);
          return (
            <g key={g}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke={t.border}
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill={t.textMuted}
              >
                {g}%
              </text>
            </g>
          );
        })}

        <line
          x1={padL}
          x2={W - padR}
          y1={padT + plotH}
          y2={padT + plotH}
          stroke={t.border}
          strokeWidth="1"
        />

        {yRata !== null && (
          <>
            <line
              x1={padL}
              x2={W - padR}
              y1={yRata}
              y2={yRata}
              stroke="#16A34A"
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            <text
              x={W - padR}
              y={yRata - 5}
              textAnchor="end"
              fontSize="10"
              fontWeight="700"
              fill="#16A34A"
            >
              {`rata-rata ${formatPersen(rataRata)}`}
            </text>
          </>
        )}

        {validPts.length > 0 && (
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={plotH}
            fill="transparent"
            onMouseMove={(e) => {
              const kotak = e.currentTarget.ownerSVGElement.getBoundingClientRect();
              const x = ((e.clientX - kotak.left) / kotak.width) * W;
              let dekat = 0;
              validPts.forEach((p, i) => {
                if (Math.abs(p.x - x) < Math.abs(validPts[dekat].x - x)) dekat = i;
              });
              setHover(dekat);
            }}
            onMouseLeave={() => setHover(null)}
          />
        )}

        {validPts.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={t.accent}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {hover !== null && validPts[hover] && (() => {
          const p = validPts[hover];
          const kiri = Math.min(Math.max(p.x - 75, padL), W - padR - 150);
          const atas = Math.max(p.y - 54, padT);
          return (
            <g pointerEvents="none">
              <line x1={p.x} x2={p.x} y1={padT} y2={padT + plotH} stroke={t.border} strokeDasharray="3 3" />
              <rect x={kiri} y={atas} width="150" height="34" rx="6" fill={t.card} stroke={t.border} />
              <text x={kiri + 75} y={atas + 14} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={t.text}>
                {p.label}
              </text>
              <text x={kiri + 75} y={atas + 27} textAnchor="middle" fontSize="10.5" fill={t.textMuted}>
                {`${formatPersen(p.score)} · ${p.status_label}`}
              </text>
            </g>
          );
        })()}

        {points.map((p, i) => {
          const x = xOf(i);
          const y = p.score !== null ? yOf(p.score) : null;
          return (
            <g key={p.period_id}>
              <text
                x={x}
                y={H - 8}
                textAnchor="middle"
                fontSize="10.5"
                fill={t.textMuted}
              >
                {p.short_label}
              </text>
              {y !== null && (
                <circle
                  cx={x}
                  cy={y}
                  r="5"
                  fill={warnaSkor(p.score, p.status_color)}
                  stroke={t.card}
                  strokeWidth="2"
                >
                  <title>{`${p.label}: ${formatPersen(p.score)} (${p.status_label})`}</title>
                </circle>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Tampilan Profil Penuh Karyawan. */
function ProfilKaryawanView({ t, memberId, initialPeriodId, onBack }) {
  const [periodId, setPeriodId] = useState(initialPeriodId || "");
  const [profil, setProfil] = useState(null);
  const [loading, setLoading] = useState(true);

  const muatProfil = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (periodId) params.period_id = periodId;
      const res = await api.getKaryawanProfil(memberId, params);
      setProfil(res);
      if (!periodId && res?.selected_period?.id) {
        setPeriodId(res.selected_period.id);
      }
    } catch (e) {
      showError("Gagal memuat profil karyawan: " + e.message);
    } finally {
      setLoading(false);
    }
  }, [memberId, periodId]);

  useEffect(() => {
    muatProfil();
  }, [muatProfil]);

  const periodOptions = useMemo(
    () =>
      (profil?.periods || []).map((p) => ({
        value: p.id,
        label: String(p.name || "").includes(String(p.year)) ? p.name : `${p.name} ${p.year}`,
      })),
    [profil?.periods]
  );

  if (loading && !profil) {
    return (
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div style={{ padding: "24px", maxWidth: 1200, margin: "0 auto", color: t.textMuted, fontSize: 13 }}>
          Memuat profil karyawan…
        </div>
      </div>
    );
  }

  if (!profil?.member) {
    return (
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div style={{ padding: "24px", maxWidth: 1200, margin: "0 auto" }}>
          <TButton t={t} size="sm" variant="default" onClick={onBack}>
            <ArrowLeft size={14} /> Kembali ke Karyawan
          </TButton>
          <div style={{ marginTop: 16, color: t.textMuted }}>Karyawan tidak ditemukan.</div>
        </div>
      </div>
    );
  }

  const { member, summary, history_12m = [], okr_items = [], total_bobot = 0, total_skor = 0, task_metrics, active_tasks = [] } = profil;
  const selLabel = profil.selected_period
    ? String(profil.selected_period.name || "").includes(String(profil.selected_period.year))
      ? profil.selected_period.name
      : `${profil.selected_period.name} ${profil.selected_period.year}`
    : "—";

  const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", width: "100%", boxSizing: "border-box" }}>
        {/* HEADER & BREADCRUMB */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: t.textMuted, marginBottom: 4 }}>
              <button
                type="button"
                onClick={onBack}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.accent,
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 12,
                }}
              >
                <ArrowLeft size={13} /> Karyawan
              </button>
              <span>·</span>
              <span>Profil</span>
            </div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: "-.02em" }}>
              {member.name}
            </h1>
          </div>

          <div style={{ minWidth: 180 }}>
            <FormDropdown
              value={periodId}
              onChange={(v) => setPeriodId(v)}
              options={periodOptions}
              placeholder="Pilih bulan"
            />
          </div>
        </div>

        {/* KARTU IDENTITAS */}
        <TCard t={t} style={{ padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <TAvatar t={t} name={member.name} size={52} />
            <div style={{ minWidth: 160 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: t.text }}>{member.short || member.name}</div>
              <div style={{ fontSize: 12, color: t.textMuted }}>{member.email || member.level || "—"}</div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, flex: 1 }}>
              <div>
                <div style={{ fontSize: 11, color: t.textMuted }}>Jabatan</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: t.text, marginTop: 2 }}>{member.jabatan || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: t.textMuted }}>Divisi</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: t.text, marginTop: 2 }}>{member.division_name || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: t.textMuted }}>Level</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: t.text, marginTop: 2 }}>{member.level || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: t.textMuted }}>VP Divisi</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: t.text, marginTop: 2 }}>{member.vp_name || "—"}</div>
              </div>
            </div>
          </div>
        </TCard>

        {/* 4 KARTU KPI RINGKASAN */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
          <TCard t={t} style={{ padding: 14 }}>
            <div style={{ fontSize: 11.5, color: t.textMuted }}>Nilai {selLabel}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 24, fontWeight: 800, color: t.text }}>
                {summary?.score_month !== null && summary?.score_month !== undefined ? formatPersen(summary.score_month) : "—"}
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 99,
                  background: `${summary?.status_month_color || "#94A3B8"}20`,
                  color: summary?.status_month_color || t.textMuted,
                }}
              >
                {summary?.status_month_label || "Belum dinilai"}
              </span>
            </div>
            {summary?.status_month_consequence && (
              <div style={{ fontSize: 11.5, fontWeight: 600, color: summary.status_month_color, marginTop: 4 }}>
                {summary.status_month_consequence}
              </div>
            )}
          </TCard>

          <TCard t={t} style={{ padding: 14 }}>
            <div style={{ fontSize: 11.5, color: t.textMuted }}>Peringkat bulan ini</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: t.text, marginTop: 6 }}>
              {summary?.rank_month ? `#${summary.rank_month}` : "—"}
            </div>
            <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
              {summary?.total_ranked_month ? `dari ${summary.total_ranked_month} karyawan dinilai` : "Belum ada penilaian"}
            </div>
          </TCard>

          <TCard t={t} style={{ padding: 14 }}>
            <div style={{ fontSize: 11.5, color: t.textMuted }}>Rata-rata 12 bulan</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 24, fontWeight: 800, color: t.text }}>
                {summary?.score_12m !== null && summary?.score_12m !== undefined ? formatPersen(summary.score_12m) : "—"}
              </span>
              {summary?.score_12m !== null && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 99,
                    background: `${summary?.status_12m_color || "#94A3B8"}20`,
                    color: summary?.status_12m_color || t.textMuted,
                  }}
                >
                  {summary?.status_12m_label}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
              dari {summary?.months_12m_count || 0} bulan bernilai
            </div>
          </TCard>

          <TCard t={t} style={{ padding: 14 }}>
            <div style={{ fontSize: 11.5, color: t.textMuted }}>Peringkat 12 bulan</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: t.text, marginTop: 6 }}>
              {summary?.rank_12m ? `#${summary.rank_12m}` : "—"}
            </div>
            <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
              {summary?.total_ranked_12m ? `dari ${summary.total_ranked_12m} karyawan` : "Belum ada penilaian"}
            </div>
          </TCard>
        </div>

        {/* GRAFIK PERFORMA 12 BULAN */}
        <TCard t={t} style={{ padding: 16 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: t.text, marginBottom: 10 }}>
            Grafik performa 12 bulan
          </div>
          {history_12m.length === 0 ? (
            <div style={{ fontSize: 12.5, color: t.textMuted }}>Belum ada data periode.</div>
          ) : (
            <GrafikPerforma12Bulan t={t} history={history_12m} />
          )}
        </TCard>

        {/* HISTORI PERFORMA */}
        <TCard t={t} style={{ overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", fontSize: 13.5, fontWeight: 700, color: t.text, borderBottom: `1px solid ${t.border}` }}>
            Histori performa
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                  <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>Bulan</th>
                  <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>Nilai</th>
                  <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>Status</th>
                  <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>Tindak lanjut</th>
                </tr>
              </thead>
              <tbody>
                {history_12m.filter((h) => h.score !== null).length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 16, color: t.textMuted, fontSize: 12.5 }}>
                      Belum ada histori penilaian performa.
                    </td>
                  </tr>
                ) : (
                  history_12m
                    .filter((h) => h.score !== null)
                    .map((h) => (
                      <tr key={h.period_id} style={{ borderBottom: `1px solid ${t.border}` }}>
                        <td style={{ padding: "9px 16px", fontWeight: 600, color: t.text }}>
                          {h.label} {h.is_current && <span style={{ fontSize: 11, color: t.accent }}>(berjalan)</span>}
                        </td>
                        <td style={{ padding: "9px 16px", textAlign: "right", fontWeight: 700, color: t.text }}>
                          {formatPersen(h.score)}
                        </td>
                        <td style={{ padding: "9px 16px" }}>
                          <span
                            style={{
                              padding: "2px 9px",
                              borderRadius: 99,
                              fontSize: 11.5,
                              fontWeight: 700,
                              background: `${h.status_color}20`,
                              color: h.status_color,
                            }}
                          >
                            {h.status_label}
                          </span>
                        </td>
                        <td style={{ padding: "9px 16px", color: t.textSecondary }}>
                          {h.consequence || "—"}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </TCard>

        {/* ACHIEVEMENT KARYAWAN */}
        <AchievementSection t={t} memberId={memberId} limit={30} />

        {/* RINCIAN OKR BULAN TERPILIH */}
        <TCard t={t} style={{ overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", fontSize: 13.5, fontWeight: 700, color: t.text, borderBottom: `1px solid ${t.border}` }}>
            OKR · {selLabel}
          </div>
          {okr_items.length === 0 ? (
            <div style={{ padding: 16, fontSize: 12.5, color: t.textMuted }}>
              Tidak ada OKR untuk bulan ini.
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                    <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted }}>Key Result</th>
                    <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "center", width: 80 }}>Bobot</th>
                    <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right", width: 100 }}>% Final</th>
                    <th style={{ padding: "9px 16px", fontSize: 11.5, fontWeight: 700, color: t.textMuted, textAlign: "right", width: 100 }}>Skor</th>
                  </tr>
                </thead>
                <tbody>
                  {okr_items.map((kr) => (
                    <tr key={kr.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                      <td style={{ padding: "9px 16px", fontWeight: 600, color: t.text }}>
                        {kr.name}
                        {kr.is_leader && (
                          <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, color: t.accent }}>
                            Leader
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "9px 16px", textAlign: "center", color: t.textSecondary }}>{kr.tidak_berlaku ? "—" : kr.bobot}</td>
                      <td style={{ padding: "9px 16px", textAlign: "right", fontWeight: 600, color: kr.tidak_berlaku ? t.textMuted : t.text }} title={kr.tidak_berlaku ? "Target 0: tidak berlaku periode ini, tidak dihitung" : undefined}>
                        {kr.tidak_berlaku ? "—" : formatPersen(kr.percent_final)}
                      </td>
                      <td style={{ padding: "9px 16px", textAlign: "right", fontWeight: 700, color: kr.tidak_berlaku ? t.textMuted : t.text }}>
                        {kr.tidak_berlaku ? "—" : formatPersen(kr.skor)}
                      </td>
                    </tr>
                  ))}
                  <tr style={{ background: t.subtle, fontWeight: 800 }}>
                    <td style={{ padding: "10px 16px", color: t.text }}>Total</td>
                    <td style={{ padding: "10px 16px", textAlign: "center", color: t.text }}>{total_bobot}</td>
                    <td style={{ padding: "10px 16px", textAlign: "right", color: t.accent }}>
                      {summary?.score_month !== null ? formatPersen(summary.score_month) : "—"}
                    </td>
                    <td style={{ padding: "10px 16px", textAlign: "right", color: t.text }}>
                      {formatPersen(total_skor)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </TCard>

        {/* TUGAS & INITIATIVE BULAN TERPILIH */}
        <TCard t={t} style={{ padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Tugas & Initiative · {selLabel}</span>
            <span style={{ fontSize: 11.5, color: t.textMuted }}>
              {active_tasks.length} aktif ({task_metrics?.active_subtasks_count || 0} subtugas) · {task_metrics?.overdue_count || 0} terlambat · {task_metrics?.month_done || 0} selesai
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 11.5, color: t.textMuted }}>Penyelesaian tugas</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: t.text, marginTop: 2 }}>
                {String(task_metrics?.completion_rate || 0).replace(".", ",")}%
              </div>
              <div style={{ height: 6, borderRadius: 99, background: t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB", overflow: "hidden", margin: "6px 0" }}>
                <div style={{ width: `${Math.min(100, task_metrics?.completion_rate || 0)}%`, height: "100%", background: "#16A34A", borderRadius: 99 }} />
              </div>
              <div style={{ fontSize: 11, color: t.textMuted }}>
                {task_metrics?.month_done || 0} dari {task_metrics?.month_total || 0} tugas selesai
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: t.textMuted }}>Ketepatan waktu</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: t.text, marginTop: 2 }}>
                {String(task_metrics?.ontime_rate || 0).replace(".", ",")}%
              </div>
              <div style={{ height: 6, borderRadius: 99, background: t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB", overflow: "hidden", margin: "6px 0" }}>
                <div style={{ width: `${Math.min(100, task_metrics?.ontime_rate || 0)}%`, height: "100%", background: "#2F5BEA", borderRadius: 99 }} />
              </div>
              <div style={{ fontSize: 11, color: t.textMuted }}>
                {task_metrics?.ontime_done || 0} dari {task_metrics?.ontime_eligible || 0} bertenggat tepat waktu
              </div>
            </div>
          </div>

          {active_tasks.length === 0 ? (
            <div style={{ fontSize: 12.5, color: t.textMuted, paddingTop: 8, borderTop: `1px solid ${t.border}` }}>
              Tidak ada tugas atau initiative aktif.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", borderTop: `1px solid ${t.border}` }}>
              {active_tasks.slice(0, 15).map((item) => {
                const overdue = item.due_date && item.due_date < today;
                const subTotal = Number(item.subtask_total || 0);
                const subDone = Number(item.subtask_done || 0);
                return (
                  <div
                    key={`${item.source}-${item.id}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "9px 0",
                      borderBottom: `1px solid ${t.border}`,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: t.text }}>{item.name}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2, fontSize: 11, color: t.textMuted }}>
                        {item.kr_name && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: t.accent, fontWeight: 600 }}>
                            <Target size={10} /> KR · {item.kr_name}
                          </span>
                        )}
                        {item.workspace_name && <span>{item.workspace_name}</span>}
                        {subTotal > 0 && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <ListChecks size={10} /> {subDone}/{subTotal} subtugas
                          </span>
                        )}
                        {item.parent_name && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <CornerDownRight size={10} /> subtugas dari {item.parent_name}
                          </span>
                        )}
                      </div>
                    </div>
                    {item.due_date && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: 99,
                          background: overdue ? "#FEE2E2" : t.subtle,
                          color: overdue ? "#DC2626" : t.textSecondary,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {overdue ? "Lewat · " : ""}{formatTanggalSingkat(item.due_date)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TCard>
      </div>
    </div>
  );
}

export function KaryawanPage({ t, currentUser }) {
  const [selectedMemberId, setSelectedMemberId] = useState(() => {
    try {
      const target = sessionStorage.getItem("nyala-open-karyawan-id");
      if (target) {
        sessionStorage.removeItem("nyala-open-karyawan-id");
        return target;
      }
    } catch {
      /* ignore */
    }
    return null;
  });

  useEffect(() => {
    const onOpenKaryawan = (e) => {
      const mid = e?.detail?.memberId;
      if (!mid) return;
      try {
        sessionStorage.removeItem("nyala-open-karyawan-id");
      } catch {
        /* ignore */
      }
      setSelectedMemberId(String(mid));
    };
    window.addEventListener("nyala:open-karyawan", onOpenKaryawan);
    return () => window.removeEventListener("nyala:open-karyawan", onOpenKaryawan);
  }, []);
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

  if (selectedMemberId) {
    return (
      <ProfilKaryawanView
        t={t}
        memberId={selectedMemberId}
        initialPeriodId={periodId}
        onBack={() => setSelectedMemberId(null)}
      />
    );
  }

  const selectedLabel = data?.selected_period
    ? String(data.selected_period.name || "").includes(String(data.selected_period.year))
      ? data.selected_period.name
      : `${data.selected_period.name} ${data.selected_period.year}`
    : "—";

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", width: "100%", boxSizing: "border-box" }}>
        {/* HEADER */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Trophy size={20} color={t.accent} />
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: "-.02em" }}>
                Karyawan
              </h1>
            </div>
            <div style={{ fontSize: 12.5, color: t.textMuted, marginTop: 3 }}>
              {data?.total_assessed ?? 0} karyawan dinilai ·{" "}
              {mode === "12m" ? `rerata 12 bulan terakhir hingga ${selectedLabel}` : `klasemen ${selectedLabel}`} · klik karyawan untuk lihat profil penuh
            </div>
          </div>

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
                  rows.map((r) => {
                    const isMe = String(r.user_id) === String(currentUser?.id);
                    const mainScore = mode === "12m" ? r.score_12m : r.score_month;
                    const statusLabel = mode === "12m" ? r.status_12m_label : r.status_month_label;
                    const statusColor = mode === "12m" ? r.status_12m_color : r.status_month_color;
                    const displayRank = mode === "12m" ? r.pos_12m : r.pos_month;
                    const altRank = mode === "12m" ? r.pos_month : r.pos_12m;

                    return (
                      <tr
                        key={r.user_id}
                        onClick={() => setSelectedMemberId(r.user_id)}
                        style={{
                          borderBottom: `1px solid ${t.border}`,
                          background: isMe ? t.accentSoft : "transparent",
                          cursor: "pointer",
                        }}
                        onMouseEnter={(e) => !isMe && (e.currentTarget.style.background = t.subtle)}
                        onMouseLeave={(e) => !isMe && (e.currentTarget.style.background = "transparent")}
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
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 99, background: t.accent, color: "#fff" }}>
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
