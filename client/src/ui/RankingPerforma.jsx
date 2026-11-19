import React, { useMemo, useState } from "react";
import { Trophy, ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react";
import { TCard, TAvatar } from "./kit.jsx";

const PER_HAL = 10;

const STATUS_TONE = {
  super: { fg: "#7C3AED", light: "#F5F0FF", dark: "rgba(167,139,250,.14)", label: "Super" },
  high: { fg: "#059669", light: "#E9FBF3", dark: "rgba(52,211,153,.13)", label: "High" },
  middle: { fg: "#2563EB", light: "#EEF0FF", dark: "rgba(139,139,255,.14)", label: "Middle" },
  low: { fg: "#D97706", light: "#FFF7E6", dark: "rgba(251,191,36,.13)", label: "Low" },
  bad: { fg: "#DC2626", light: "#FEF1F1", dark: "rgba(255,107,107,.13)", label: "Bad" },
};

const toneOf = (label) => {
  const s = String(label || "").toLowerCase();
  if (s.includes("super")) return "super";
  if (s.includes("high")) return "high";
  if (s.includes("middle")) return "middle";
  if (s.includes("low")) return "low";
  if (s.includes("bad")) return "bad";
  return null;
};

const punyaData = (r) =>
  Number(r?.performance_percent) > 0 ||
  (Array.isArray(r?.key_results) && r.key_results.some((k) => Number(k.qty_result) > 0));

/**
 * Kartu Rangking Performa yang dipakai bersama oleh dashboard modern dan
 * landing page. Satu komponen = tampilan, filter, sorting, dan pagination
 * yang selalu sama.
 */
export function RankingPerforma({
  t,
  rankings = [],
  periodLabel = "",
  title = "Rangking Performa",
  height = 380,
  sudahTersaring = false,
}) {
  const [division, setDivision] = useState("all");
  const [sortBy, setSortBy] = useState("score");
  const [sortOrder, setSortOrder] = useState("desc");
  const [page, setPage] = useState(1);

  const hasData = (r) => sudahTersaring || punyaData(r);
  const rows = useMemo(
    () => (rankings || []).filter(hasData),
    [rankings, sudahTersaring]
  );

  const divisions = useMemo(
    () => [...new Set(rows.map((r) => r.division_name).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [rows]
  );

  const visible = useMemo(() => {
    let list = rows;
    if (division !== "all") list = list.filter((r) => r.division_name === division);
    return [...list].sort((a, b) => {
      if (sortBy === "name") {
        return sortOrder === "asc"
          ? String(a.user_name || "").localeCompare(String(b.user_name || ""))
          : String(b.user_name || "").localeCompare(String(a.user_name || ""));
      }
      const av = Number(a.performance_percent || 0);
      const bv = Number(b.performance_percent || 0);
      return sortOrder === "asc" ? av - bv : bv - av;
    });
  }, [rows, division, sortBy, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PER_HAL));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visible.slice((currentPage - 1) * PER_HAL, currentPage * PER_HAL);

  const ubahDivisi = (v) => {
    setDivision(v);
    setPage(1);
  };

  const urut = (kolom) => {
    if (sortBy === kolom) setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    else {
      setSortBy(kolom);
      setSortOrder(kolom === "name" ? "asc" : "desc");
    }
    setPage(1);
  };

  const statusOf = (r) => {
    if (!hasData(r)) return { label: "Belum diisi", fg: t.textMuted, bg: t.subtle };
    const meta = STATUS_TONE[toneOf(r.status_label)];
    if (!meta) return { label: r.status_label || "-", fg: r.status_color || t.textMuted, bg: t.subtle };
    return { label: meta.label, fg: meta.fg, bg: t.mode === "dark" ? meta.dark : meta.light };
  };

  return (
    <TCard t={t} style={{ height, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 8, padding: "12px 16px",
        borderBottom: `1px solid ${t.border}`, flexShrink: 0,
      }}>
        <Trophy size={15} color={t.accent} />
        <span style={{ fontSize: 13, fontWeight: 700 }}>{title}</span>
        <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>
          {visible.length} anggota
        </span>
      </div>

      <div style={{
        display: "flex", alignItems: "center", gap: 8, padding: "6px 16px",
        borderBottom: `1px solid ${t.border}`, flexShrink: 0,
      }}>
        <select
          value={division}
          onChange={(e) => ubahDivisi(e.target.value)}
          style={{
            height: 24, maxWidth: 150, padding: "0 4px", borderRadius: t.radius.sm,
            border: `1px solid ${t.border}`, background: t.card, color: t.textSecondary,
            fontFamily: t.font, fontSize: 10,
          }}>
          <option value="all">Semua divisi</option>
          {divisions.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <span style={{ marginLeft: "auto", fontSize: 9.5, color: t.textMuted, whiteSpace: "nowrap" }}>
          {periodLabel}
        </span>
      </div>

      <div style={{
        display: "grid", gridTemplateColumns: "24px minmax(0,1fr) 44px 64px", gap: 6,
        padding: "5px 16px", borderBottom: `1px solid ${t.border}`, flexShrink: 0,
        fontSize: 9.5, fontWeight: 700, color: t.textMuted,
      }}>
        <span>#</span>
        <button
          type="button"
          onClick={() => urut("name")}
          style={{
            display: "inline-flex", alignItems: "center", gap: 2, padding: 0, border: 0,
            background: "transparent", color: "inherit", font: "inherit", cursor: "pointer",
          }}>
          Nama
          {sortBy === "name" && (sortOrder === "asc" ? <ChevronUp size={9} /> : <ChevronDown size={9} />)}
        </button>
        <button
          type="button"
          onClick={() => urut("score")}
          style={{
            display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 2,
            padding: 0, border: 0, background: "transparent", color: "inherit",
            font: "inherit", cursor: "pointer",
          }}>
          Skor
          {sortBy === "score" && (sortOrder === "asc" ? <ChevronUp size={9} /> : <ChevronDown size={9} />)}
        </button>
        <span style={{ textAlign: "right" }}>Status</span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {pageRows.length === 0 ? (
          <div style={{ padding: 16, fontSize: 11.5, color: t.textMuted }}>Belum ada data performa.</div>
        ) : (
          pageRows.map((r, idx) => {
            const pct = Number(r.performance_percent || 0);
            const st = statusOf(r);
            const nomor = (currentPage - 1) * PER_HAL + idx + 1;
            const medal = division === "all" && sortBy === "score" && sortOrder === "desc" ? nomor : null;
            return (
              <div
                key={r.user_id || r.user_name || idx}
                style={{
                  display: "grid", gridTemplateColumns: "24px minmax(0,1fr) 44px 64px", gap: 6,
                  alignItems: "center", padding: "3px 16px", minHeight: 24,
                  borderBottom: `1px solid ${t.border}`,
                }}>
                <span style={{
                  display: "grid", placeItems: "center", width: 18, height: 18, borderRadius: 5,
                  fontSize: 9, fontWeight: 800,
                  background:
                    medal === 1 ? "linear-gradient(135deg,#FDE68A,#F59E0B)"
                    : medal === 2 ? "linear-gradient(135deg,#E5E7EB,#9CA3AF)"
                    : medal === 3 ? "linear-gradient(135deg,#FED7AA,#EA580C)"
                    : t.subtle,
                  color: medal ? "#431407" : t.textMuted,
                }}>
                  {medal ?? nomor}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <TAvatar t={t} name={r.user_name || "-"} size={20} />
                  <span style={{
                    minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    fontSize: 10.5, fontWeight: 600, color: t.text,
                  }}>
                    {r.user_name || "-"}
                    <span style={{ color: t.textMuted, fontWeight: 400 }}>
                      {r.division_name ? ` · ${r.division_name}` : ""}
                    </span>
                  </span>
                </div>
                <span style={{
                  fontSize: 10.5, fontWeight: 700, textAlign: "right", whiteSpace: "nowrap",
                  color: pct > 0 ? t.text : t.textMuted,
                }}>
                  {pct.toFixed(1)}%
                </span>
                <span style={{
                  justifySelf: "end", maxWidth: 64, overflow: "hidden", textOverflow: "ellipsis",
                  whiteSpace: "nowrap", fontSize: 9, fontWeight: 700, padding: "1px 5px",
                  borderRadius: 999, color: st.fg, background: st.bg,
                  border: `1px solid ${st.fg}45`,
                }}>
                  {st.label}
                </span>
              </div>
            );
          })
        )}
      </div>

      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6,
        padding: "5px 16px", borderTop: `1px solid ${t.border}`, flexShrink: 0,
      }}>
        <span style={{ fontSize: 9.5, color: t.textMuted }}>
          {visible.length
            ? `${(currentPage - 1) * PER_HAL + 1}–${Math.min(currentPage * PER_HAL, visible.length)} dari ${visible.length}`
            : "0 anggota"}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            style={{
              width: 20, height: 20, display: "grid", placeItems: "center",
              border: `1px solid ${t.border}`, borderRadius: 5, background: t.card,
              color: t.textSecondary, cursor: currentPage <= 1 ? "default" : "pointer",
              opacity: currentPage <= 1 ? 0.4 : 1,
            }}>
            <ChevronLeft size={12} />
          </button>
          {totalPages > 1 ? (
            <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  style={{
                    minWidth: 18,
                    height: 18,
                    padding: "0 4px",
                    border: 0,
                    borderRadius: 4,
                    background: n === currentPage ? t.accent : "transparent",
                    color: n === currentPage ? t.onAccent : t.textMuted,
                    fontSize: 9,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontFamily: t.font,
                  }}>
                  {n}
                </button>
              ))}
            </div>
          ) : (
            <span style={{ fontSize: 9.5, fontWeight: 700, color: t.text }}>1/1</span>
          )}
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            style={{
              width: 20, height: 20, display: "grid", placeItems: "center",
              border: `1px solid ${t.border}`, borderRadius: 5, background: t.card,
              color: t.textSecondary, cursor: currentPage >= totalPages ? "default" : "pointer",
              opacity: currentPage >= totalPages ? 0.4 : 1,
            }}>
            <ChevronRight size={12} />
          </button>
        </div>
      </div>
    </TCard>
  );
}
