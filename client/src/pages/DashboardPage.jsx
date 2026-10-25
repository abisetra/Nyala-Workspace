import React, { useState, useEffect } from "react";
import { Trophy, TrendingUp, PieChart, Target } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Avatar, Badge } from "../components/UI.jsx";
import { api } from "../api.js";

export function DashboardPage({ currentUser }) {
  const [activePeriod, setActivePeriod] = useState(null);
  const [performance, setPerformance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("all"); // "all" or "self"
  const [keyResults, setKeyResults] = useState([]);
  const [sortBy, setSortBy] = useState("name"); // "name", "score", "progress"
  const [sortOrder, setSortOrder] = useState("asc"); // "asc" or "desc"
  const [history, setHistory] = useState([]);

  useEffect(() => {
    loadData();
  }, [viewMode, currentUser]);

  async function loadData() {
    setLoading(true);
    try {
      // Get active period from settings
      const period = await api.getActiveOKRPeriod();

      if (!period) {
        setActivePeriod(null);
        setLoading(false);
        return;
      }

      setActivePeriod(period);

      if (period) {
        const params = { period_id: period.id };
        if (viewMode === "self" && currentUser) {
          params.user_id = currentUser.id;
        }

        const [perf, krs, hist] = await Promise.all([
          api.getDashboardPerformance(params),
          api.getKeyResults(params),
          api.getHistory(viewMode === "self" && currentUser ? { user_id: currentUser.id } : {}),
        ]);

        setPerformance(perf);
        setKeyResults(krs);
        setHistory(hist);
      }
    } catch (e) {
      console.error("Failed to load dashboard:", e);
    }
    setLoading(false);
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Memuat dashboard...
      </div>
    );
  }

  if (!activePeriod) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Tidak ada periode OKR aktif. Hubungi admin untuk membuat periode baru.
      </div>
    );
  }

  const rankings = performance?.rankings || [];
  const average = performance?.average || 0;
  const statusDist = performance?.status_distribution || {};

  // Sort key results
  const sortedKeyResults = [...keyResults].sort((a, b) => {
    let aVal, bVal;

    if (sortBy === "name") {
      aVal = a.assignee_name || "";
      bVal = b.assignee_name || "";
      return sortOrder === "asc" ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    } else if (sortBy === "score") {
      const aPercent = a.qty_target > 0 ? (a.qty_result / a.qty_target) * 100 : 0;
      const bPercent = b.qty_target > 0 ? (b.qty_result / b.qty_target) * 100 : 0;
      let aFinal = aPercent;
      let bFinal = bPercent;

      // Apply capping based on capping_point field
      if (a.capping_point === "Cap 100%" && aPercent > 100) aFinal = 100;
      else if (a.capping_point === "Cap 125%" && aPercent > 125) aFinal = 125;
      else if (a.capping_point === "Cap 150%" && aPercent > 150) aFinal = 150;
      else if (a.capping_point === "Cap 200%" && aPercent > 200) aFinal = 200;
      else if (a.tipe_okr === "1 Atau 0") aFinal = a.qty_result >= a.qty_target ? 100 : 0;

      if (b.capping_point === "Cap 100%" && bPercent > 100) bFinal = 100;
      else if (b.capping_point === "Cap 125%" && bPercent > 125) bFinal = 125;
      else if (b.capping_point === "Cap 150%" && bPercent > 150) bFinal = 150;
      else if (b.capping_point === "Cap 200%" && bPercent > 200) bFinal = 200;
      else if (b.tipe_okr === "1 Atau 0") bFinal = b.qty_result >= b.qty_target ? 100 : 0;

      const aScore = (Math.min(aPercent, aFinal) / 100) * a.bobot;
      const bScore = (Math.min(bPercent, bFinal) / 100) * b.bobot;
      return sortOrder === "asc" ? aScore - bScore : bScore - aScore;
    } else if (sortBy === "progress") {
      const aProgress = a.qty_target > 0 ? (a.qty_result / a.qty_target) * 100 : 0;
      const bProgress = b.qty_target > 0 ? (b.qty_result / b.qty_target) * 100 : 0;
      return sortOrder === "asc" ? aProgress - bProgress : bProgress - aProgress;
    }
    return 0;
  });

  // Calculate total score for detail table
  const totalScore = sortedKeyResults.reduce((sum, kr) => {
    const percentResult = kr.qty_target > 0 ? (kr.qty_result / kr.qty_target) : 0;
    let percentFinal = percentResult;

    // Apply capping based on capping_point field
    if (kr.capping_point === "Cap 100%" && percentResult > 1) percentFinal = 1;
    else if (kr.capping_point === "Cap 125%" && percentResult > 1.25) percentFinal = 1.25;
    else if (kr.capping_point === "Cap 150%" && percentResult > 1.5) percentFinal = 1.5;
    else if (kr.capping_point === "Cap 200%" && percentResult > 2) percentFinal = 2;
    else if (kr.tipe_okr === "1 Atau 0") percentFinal = kr.qty_result >= kr.qty_target ? 1 : 0;

    const totalSkor = Math.min(percentResult, percentFinal) * kr.bobot;
    return sum + totalSkor;
  }, 0);

  function handleSort(column) {
    if (sortBy === column) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortOrder("desc");
    }
  }

  return (
    <div className="flex-1 overflow-y-auto pb-10" style={{ background: C.paper, fontFamily: FONT_B }}>
      {/* Header */}
      <div className="sticky top-0 z-10 px-8 py-6" style={{ background: C.paper, borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold tracking-widest" style={{ color: C.mute }}>
              DASHBOARD OKR
            </div>
            <h1 className="mt-1 text-2xl font-bold" style={{ color: C.text }}>
              Leaderboard Performa {activePeriod.name}
            </h1>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setViewMode("all")}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                viewMode === "all" ? "text-white" : ""
              }`}
              style={
                viewMode === "all"
                  ? { background: C.flame }
                  : { background: C.card, border: `1px solid ${C.line}`, color: C.mute }
              }>
              Semua OKR
            </button>
            <button
              onClick={() => setViewMode("self")}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                viewMode === "self" ? "text-white" : ""
              }`}
              style={
                viewMode === "self"
                  ? { background: C.flame }
                  : { background: C.card, border: `1px solid ${C.line}`, color: C.mute }
              }>
              OKR Saya
            </button>
          </div>
        </div>
      </div>

      <div className="px-8 py-6 space-y-6">
        {/* Progress Performa Bulanan */}
        <Card>
          <div className="mb-4 text-sm font-semibold" style={{ color: C.mute }}>
            Progress Performa Bulanan
          </div>
          <div className="grid grid-cols-4 gap-4">
            <div>
              <div className="text-xs" style={{ color: C.mute }}>Status</div>
              <div className="mt-1 font-semibold" style={{ color: C.green }}>
                {activePeriod.status === "active" ? "Berlaku" : "Ditutup"}
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: C.mute }}>Penutupan</div>
              <div className="mt-1 font-semibold" style={{ color: C.text }}>
                {activePeriod.due_date || "-"}
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: C.mute }}>Bulan</div>
              <div className="mt-1 font-semibold" style={{ color: C.text }}>
                {activePeriod.month}
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: C.mute }}>Tahun</div>
              <div className="mt-1 font-semibold" style={{ color: C.text }}>
                {activePeriod.year}
              </div>
            </div>
          </div>
        </Card>

        {/* Rangking Performa */}
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Trophy size={18} style={{ color: C.flame }} />
            <div className="text-lg font-bold" style={{ color: C.text }}>
              Rangking Performa
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
              <thead>
                <tr style={{ background: C.paper }}>
                  <th className="px-4 py-3 text-left text-xs font-semibold" style={{ color: C.mute }}>
                    #
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold" style={{ color: C.mute }}>
                    Nama Lengkap
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold" style={{ color: C.mute }}>
                    Nilai (%)
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold" style={{ color: C.mute }}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {rankings.map((r, idx) => (
                  <tr key={r.user_id} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-4 py-3 text-sm font-semibold" style={{ color: C.text }}>
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar user={{ name: r.user_name, short: r.user_short, color: r.user_color, init: r.user_short?.slice(0, 2).toUpperCase() }} size={32} />
                        <div>
                          <div className="text-sm font-semibold" style={{ color: C.text }}>
                            {r.user_name}
                          </div>
                          {r.division_name && (
                            <div className="text-xs" style={{ color: C.mute }}>
                              {r.division_name}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold" style={{ color: C.text }}>
                      {r.performance_percent.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3">
                      <Badge color={r.status_color} small>
                        {r.status_label}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Card Metrics */}
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <div className="flex items-center gap-3">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ background: C.blue + "1A" }}>
                <TrendingUp size={24} style={{ color: C.blue }} />
              </div>
              <div>
                <div className="text-xs" style={{ color: C.mute }}>Rerata Performa</div>
                <div className="text-2xl font-bold" style={{ color: C.text }}>
                  {average.toFixed(2)}%
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-3">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ background: C.green + "1A" }}>
                <div className="text-xl font-bold" style={{ color: C.green }}>Rp</div>
              </div>
              <div>
                <div className="text-xs" style={{ color: C.mute }}>Revenue Bulan Ini</div>
                <div className="text-2xl font-bold" style={{ color: C.text }}>
                  {activePeriod.revenue_target
                    ? `${(activePeriod.revenue_target / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} Jt`
                    : '-'
                  }
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <div>
              <div className="mb-3 flex items-center gap-2">
                <PieChart size={16} style={{ color: C.mute }} />
                <div className="text-xs font-semibold" style={{ color: C.mute }}>
                  Sebaran Status
                </div>
              </div>

              {/* Pie Chart SVG */}
              <div className="flex items-center gap-4">
                <svg width="120" height="120" viewBox="0 0 120 120" className="flex-shrink-0">
                  {(() => {
                    const total = Object.values(statusDist).reduce((sum, v) => sum + v.count, 0);
                    if (total === 0) return <circle cx="60" cy="60" r="50" fill={C.line} />;

                    let currentAngle = -90; // Start from top
                    const radius = 50;
                    const centerX = 60;
                    const centerY = 60;

                    return Object.entries(statusDist).map(([key, val]) => {
                      if (val.count === 0) return null;

                      const percentage = val.count / total;
                      const angleSize = percentage * 360;
                      const startAngle = currentAngle;
                      const endAngle = currentAngle + angleSize;

                      // Convert to radians
                      const startRad = (startAngle * Math.PI) / 180;
                      const endRad = (endAngle * Math.PI) / 180;

                      // Calculate arc path
                      const x1 = centerX + radius * Math.cos(startRad);
                      const y1 = centerY + radius * Math.sin(startRad);
                      const x2 = centerX + radius * Math.cos(endRad);
                      const y2 = centerY + radius * Math.sin(endRad);

                      const largeArc = angleSize > 180 ? 1 : 0;

                      const pathData = [
                        `M ${centerX} ${centerY}`,
                        `L ${x1} ${y1}`,
                        `A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`,
                        'Z'
                      ].join(' ');

                      currentAngle = endAngle;

                      return (
                        <path
                          key={key}
                          d={pathData}
                          fill={val.color}
                          stroke="white"
                          strokeWidth="2"
                        />
                      );
                    });
                  })()}
                </svg>

                {/* Legend */}
                <div className="flex-1 space-y-1.5">
                  {Object.entries(statusDist).map(([key, val]) => (
                    <div key={key} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div
                          className="h-3 w-3 rounded-sm"
                          style={{ background: val.color }}
                        />
                        <span style={{ color: C.text }}>{val.label}</span>
                      </div>
                      <span className="font-bold" style={{ color: C.text }}>{val.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Detail OKR Table */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target size={18} style={{ color: C.flame }} />
              <div className="text-lg font-bold" style={{ color: C.text }}>Detail OKR</div>
            </div>
            <div className="flex gap-2 text-xs">
              <button
                onClick={() => handleSort("name")}
                className="rounded px-3 py-1.5 font-semibold transition-colors"
                style={sortBy === "name" ? { background: C.flame, color: "#fff" } : { background: C.card, color: C.mute }}>
                Sort: Nama {sortBy === "name" && (sortOrder === "asc" ? "↑" : "↓")}
              </button>
              <button
                onClick={() => handleSort("progress")}
                className="rounded px-3 py-1.5 font-semibold transition-colors"
                style={sortBy === "progress" ? { background: C.flame, color: "#fff" } : { background: C.card, color: C.mute }}>
                Sort: Progress {sortBy === "progress" && (sortOrder === "asc" ? "↑" : "↓")}
              </button>
              <button
                onClick={() => handleSort("score")}
                className="rounded px-3 py-1.5 font-semibold transition-colors"
                style={sortBy === "score" ? { background: C.flame, color: "#fff" } : { background: C.card, color: C.mute }}>
                Sort: Skor {sortBy === "score" && (sortOrder === "asc" ? "↑" : "↓")}
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
              <thead>
                <tr style={{ background: C.paper }}>
                  <th className="px-3 py-2 text-left font-semibold" style={{ color: C.mute }}>Nama</th>
                  <th className="px-3 py-2 text-left font-semibold" style={{ color: C.mute }}>Objective</th>
                  <th className="px-3 py-2 text-left font-semibold" style={{ color: C.mute }}>Key Result</th>
                  <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>QTY Result</th>
                  <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>Bobot</th>
                  <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>QTY Target</th>
                  <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>% Result</th>
                  <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>% Final</th>
                  <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>Total Skor (%)</th>
                </tr>
              </thead>
              <tbody>
                {sortedKeyResults.map((kr) => {
                  const percentResult = kr.qty_target > 0 ? (kr.qty_result / kr.qty_target) * 100 : 0;
                  let percentFinal = percentResult;

                  // Apply capping based on capping_point field
                  if (kr.capping_point === "Cap 100%" && percentResult > 100) percentFinal = 100;
                  else if (kr.capping_point === "Cap 125%" && percentResult > 125) percentFinal = 125;
                  else if (kr.capping_point === "Cap 150%" && percentResult > 150) percentFinal = 150;
                  else if (kr.capping_point === "Cap 200%" && percentResult > 200) percentFinal = 200;
                  else if (kr.tipe_okr === "1 Atau 0") percentFinal = kr.qty_result >= kr.qty_target ? 100 : 0;

                  const totalSkor = (Math.min(percentResult, percentFinal) / 100) * kr.bobot;

                  return (
                    <tr key={kr.id} style={{ borderTop: `1px solid ${C.line}` }}>
                      <td className="px-3 py-2" style={{ color: C.text }}>{kr.assignee_name || "-"}</td>
                      <td className="px-3 py-2" style={{ color: C.text }}>{kr.objective_name || "-"}</td>
                      <td className="px-3 py-2" style={{ color: C.text }}>{kr.name}</td>
                      <td className="px-3 py-2 text-right font-semibold" style={{ color: C.text }}>{kr.qty_result}</td>
                      <td className="px-3 py-2 text-right font-semibold" style={{ color: C.text }}>{kr.bobot}</td>
                      <td className="px-3 py-2 text-right font-semibold" style={{ color: C.text }}>{kr.qty_target}</td>
                      <td className="px-3 py-2 text-right font-semibold" style={{ color: C.text }}>{percentResult.toFixed(2)}%</td>
                      <td className="px-3 py-2 text-right font-semibold" style={{ color: C.text }}>{percentFinal.toFixed(2)}%</td>
                      <td className="px-3 py-2 text-right font-bold" style={{ color: C.flame }}>{totalSkor.toFixed(2)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Grand Total */}
          <div className="mt-4 pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
            <div className="text-right text-lg font-bold" style={{ color: C.text }}>
              Grand Total: <span style={{ color: C.flame }}>{totalScore.toFixed(2)}%</span>
            </div>
          </div>
        </Card>

        {/* Performa 3 Bulan Terakhir */}
        <Card>
          <div className="mb-3 text-sm font-semibold" style={{ color: C.mute }}>
            Performa 3 Bulan Terakhir
          </div>
          {history.length > 0 ? (
            <div className="space-y-2 text-sm">
              {history.map((h) => (
                <div key={h.period_id} className="flex justify-between">
                  <span style={{ color: C.text }}>{h.period_name}:</span>
                  <span className="font-bold" style={{ color: C.text }}>
                    {h.average_percent.toFixed(2)}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm" style={{ color: C.mute }}>
              Tidak ada data historis tersedia
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
