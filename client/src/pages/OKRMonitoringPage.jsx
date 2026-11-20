import React, { useState, useEffect } from "react";
import { showError } from "../utils/alert.js";
import { Target, ChevronDown, ChevronUp, Edit2, X, Save, Award, Inbox, Info } from "lucide-react";
import { C } from "../constants.js";
import { Avatar, EmptyState, Skeleton } from "../components/UI.jsx";
import { api } from "../api.js";
import { ambilTujuan, hapusTujuan, KUNCI_KR } from "../lib/notif.js";
import { persenKr } from "../ui/monitoring.js";

// ============================================================================
// Monitoring OKR — tampilan mengikuti design/mockups/6-master-okr.html
// Logika data (filter KR milik user, kapping, skor berbobot) tidak diubah.
// ============================================================================

const MONITORING_META = {
  "kick off": { label: "Kick Off", tone: "info" },
  "on track": { label: "On Track", tone: "ok" },
  problem: { label: "Problem", tone: "warn" },
  tertinggal: { label: "Tertinggal", tone: "bad" },
};

function toneColors(tone) {
  const map = {
    info: { fg: "#2563EB", light: "#EEF0FF", dark: "rgba(139,139,255,.14)" },
    ok: { fg: "#059669", light: "#E9FBF3", dark: "rgba(52,211,153,.13)" },
    warn: { fg: "#D97706", light: "#FFF7E6", dark: "rgba(251,191,36,.13)" },
    bad: { fg: "#DC2626", light: "#FEF1F1", dark: "rgba(255,107,107,.13)" },
    neutral: { fg: "#667085", light: "#F2F4F7", dark: "rgba(147,160,178,.14)" },
  };
  const t = map[tone] || map.neutral;
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return { fg: t.fg, bg: isDark ? t.dark : t.light };
}

export function OKRMonitoringPage({ currentUser }) {
  const [view, setView] = useState("monthly"); // monthly | yearly
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [objectives, setObjectives] = useState([]);
  const [allKRs, setAllKRs] = useState([]);
  // Lingkup tampilan: "semua" (default, sama dengan tampilan modern) atau "saya".
  const [lingkup, setLingkup] = useState("semua");
  const [loading, setLoading] = useState(true);
  const [expandedObjectives, setExpandedObjectives] = useState({});
  const [editingKR, setEditingKR] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [thresholds, setThresholds] = useState([]);
  const [sorotKr, setSorotKr] = useState(null);

  // Notifikasi OKR menyimpan id KR: buka objective-nya, gulir, lalu sorot.
  useEffect(() => {
    const id = ambilTujuan(KUNCI_KR);
    if (!id || !allKRs.length) return;
    const kr = allKRs.find((k) => String(k.id) === String(id));
    if (!kr) return;
    hapusTujuan(KUNCI_KR);
    setExpandedObjectives((prev) => ({ ...prev, [kr.objective_id]: true }));
    setSorotKr(id);
    const gulir = setTimeout(() => {
      document.getElementById("kr-" + id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 400);
    const hapus = setTimeout(() => setSorotKr(null), 5000);
    return () => {
      clearTimeout(gulir);
      clearTimeout(hapus);
    };
  }, [allKRs]);

  useEffect(() => {
    loadThresholds();
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  async function loadThresholds() {
    try {
      const data = await api.getThresholds();
      setThresholds(data);
    } catch (e) {
      console.error("Failed to load thresholds:", e);
    }
  }

  async function loadData() {
    setLoading(true);
    try {
      const activePeriod = await api.getActiveOKRPeriod();

      if (view === "monthly") {
        const periodsData = await api.getPeriods();
        setPeriods(periodsData);
        const periodToUse = activePeriod || periodsData[0];
        if (periodToUse) {
          setSelectedPeriod(periodToUse);
          await loadPeriodData(periodToUse.id, "monthly");
        }
      } else {
        const periodsData = await api.getYearlyPeriods();
        setPeriods(periodsData);
        const active = periodsData.find((p) => p.status === "active") || periodsData[0];
        if (active) {
          setSelectedPeriod(active);
          await loadPeriodData(active.id, "yearly");
        }
      }
    } catch (e) {
      console.error("Failed to load data:", e);
    }
    setLoading(false);
  }

  async function loadPeriodData(periodId, type) {
    try {
      let objData, krData;
      if (type === "monthly") {
        [objData, krData] = await Promise.all([
          api.getObjectives({ period_id: periodId }),
          api.getKeyResults({ period_id: periodId }),
        ]);
      } else {
        [objData, krData] = await Promise.all([
          api.getYearlyObjectives({ period_id: periodId }),
          api.getYearlyKeyResults({ period_id: periodId }),
        ]);
      }

      setObjectives(objData);
      // Semua KR disimpan; penyaringan "OKR saya" dilakukan saat render agar
      // perilakunya sama dengan tampilan modern (default: semua OKR).
      setAllKRs(krData);

      const expanded = {};
      krData.forEach((kr) => {
        expanded[kr.objective_id] = true;
      });
      setExpandedObjectives(expanded);
    } catch (e) {
      console.error("Failed to load period data:", e);
    }
  }

  /** KR milik pengguna: sebagai leader atau assignee. */
  const krMilikSaya = (kr) => {
    const uid = String(currentUser?.id || "");
    if (!uid) return false;
    if (String(kr.leader_id || "") === uid) return true;
    let assignees = kr.assignee_ids;
    if (typeof assignees === "string") {
      try {
        assignees = JSON.parse(assignees);
      } catch {
        assignees = String(assignees).split(",");
      }
    }
    return Array.isArray(assignees) && assignees.map((x) => String(x).trim()).includes(uid);
  };

  const keyResults = React.useMemo(
    () => (lingkup === "saya" ? allKRs.filter(krMilikSaya) : allKRs),
    [allKRs, lingkup, currentUser?.id]
  );

  function calculateTotals() {
    let totalBobot = 0;
    let totalQtyTarget = 0;
    let totalQtyResult = 0;
    let totalSkorBerbobot = 0;
    let totalProgressFinal = 0;
    let countKRs = 0;

    keyResults.forEach((kr) => {
      // Aturan sama dengan OKR Monitoring modern (ui/monitoring.js).
      const progressFinal = persenKr(kr);
      const progress = progressFinal;

      const skorBerbobot = (progressFinal / 100) * kr.bobot;

      totalBobot += kr.bobot;
      totalQtyTarget += kr.qty_target;
      totalQtyResult += kr.qty_result;
      totalSkorBerbobot += skorBerbobot;
      totalProgressFinal += progressFinal;
      countKRs++;
    });

    const percentResult = countKRs > 0 ? totalProgressFinal / countKRs : 0;
    const totalNilai = totalBobot > 0 ? (totalSkorBerbobot / totalBobot) * 100 : 0;

    return {
      totalBobot,
      totalQtyTarget,
      totalQtyResult,
      percentResult,
      totalSkorBerbobot,
      totalNilai,
    };
  }

  function getPerformanceCategory(totalNilai) {
    if (thresholds.length === 0) {
      if (totalNilai >= 95) return { label: "High Performer", color: C.green };
      if (totalNilai >= 85) return { label: "Middle Performer", color: C.blue };
      if (totalNilai >= 60) return { label: "Low Performer", color: C.yellow };
      return { label: "Bad Performer", color: C.red };
    }
    for (const threshold of thresholds) {
      if (totalNilai >= threshold.min_percent && totalNilai <= threshold.max_percent) {
        return { label: threshold.label, color: threshold.color };
      }
    }
    return { label: "Bad Performer", color: C.red };
  }

  function getMonitoringColor(status) {
    const colors = {
      "kick off": C.blue,
      "on track": C.green,
      problem: C.yellow,
      tertinggal: C.red,
    };
    return colors[status?.toLowerCase()] || C.mute;
  }

  function toggleObjective(objId) {
    setExpandedObjectives((prev) => ({ ...prev, [objId]: !prev[objId] }));
  }

  function getKRsForObjective(objId) {
    return keyResults.filter((kr) => kr.objective_id === objId);
  }

  function startEditKR(kr) {
    setEditingKR(kr.id);
    // Halaman ini hanya boleh mengubah nilai hasil/item dan catatan.
    setEditForm({
      qty_result: kr.qty_result || 0,
      catatan: kr.catatan || "",
    });
  }

  function cancelEdit() {
    setEditingKR(null);
    setEditForm({});
  }

  async function saveKR(krId) {
    try {
      const updateFn = view === "monthly" ? api.updateKeyResult : api.updateYearlyKeyResult;
      await updateFn(krId, editForm);
      await loadPeriodData(selectedPeriod.id, view);
      setEditingKR(null);
      setEditForm({});
    } catch (e) {
      showError("Gagal update Key Result: " + e.message);
    }
  }

  /* --------------------------------- states -------------------------------- */

  if (loading) {
    return (
      <div className="h-full overflow-y-auto px-6 py-5">
        <Skeleton h={26} w={280} />
        <div className="mt-2">
          <Skeleton h={12} w={200} />
        </div>
        <div className="ui-card mt-5" style={{ padding: 16, height: 92 }} />
        <div className="mt-3 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ui-card" style={{ padding: 16, height: 64 }} />
          ))}
        </div>
      </div>
    );
  }

  if (!selectedPeriod) {
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="ui-card w-full max-w-md">
          <EmptyState
            icon={<Target size={20} />}
            title={`Belum ada periode ${view === "monthly" ? "bulanan" : "tahunan"}`}
            description="Periode OKR belum dibuat. Hubungi admin untuk membuat periode baru."
          />
        </div>
      </div>
    );
  }

  const totals = calculateTotals();
  const performance = getPerformanceCategory(totals.totalNilai);
  const hasData = keyResults.some((kr) => Number(kr.qty_result) > 0);
  const perfTone = hasData ? toneColors("neutral") : toneColors("neutral");

  const objectivesWithKRs = objectives
    .map((obj) => ({ ...obj, krs: getKRsForObjective(obj.id) }))
    .filter((obj) => obj.krs.length > 0);

  const summaryItems = [
    { label: "Bobot", value: totals.totalBobot.toFixed(1) },
    { label: "Qty Target", value: totals.totalQtyTarget.toLocaleString("id-ID") },
    { label: "Qty Result", value: totals.totalQtyResult.toLocaleString("id-ID"), accent: C.flame },
    { label: "% Result", value: `${totals.percentResult.toFixed(1)}%`, accent: C.flame },
    { label: "Skor Berbobot", value: totals.totalSkorBerbobot.toFixed(2) },
  ];

  return (
    <div className="h-full overflow-y-auto bg-canvas">
      <div className="px-6 py-5">
        {/* ------------------------------ HEADER ----------------------------- */}
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h1
              className="text-[25px] font-extrabold leading-tight tracking-tight"
              style={{ color: C.text }}>
              Monitoring OKR
            </h1>
            <div className="mt-1.5 flex items-center gap-2.5 text-[12.5px]" style={{ color: C.mute }}>
              <span>
                {currentUser.name} · <b style={{ color: C.text }}>@{currentUser.short}</b>
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[10.5px] font-bold"
                style={
                  hasData
                    ? { background: performance.color + "18", color: performance.color }
                    : toneColors("neutral")
                }>
                <Award size={10} />
                {hasData ? performance.label : "Belum diisi"}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* lingkup: semua OKR / OKR saya (sama dengan tampilan modern) */}
            <div
              className="flex items-center rounded-ui border p-[2px]"
              style={{ background: C.paper, borderColor: C.line }}>
              {[
                { id: "saya", label: "OKR Saya" },
                { id: "semua", label: "Semua OKR" },
              ].map((opt) => {
                const on = lingkup === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setLingkup(opt.id)}
                    className="rounded-[7px] px-2.5 py-[5px] text-[11.5px] font-semibold transition-all"
                    style={
                      on
                        ? { background: C.card, color: C.text, boxShadow: "var(--sd-1)" }
                        : { color: C.mute }
                    }>
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center rounded-ui border p-[2px]"
              style={{ background: C.paper, borderColor: C.line }}>
              {[
                { id: "monthly", label: "Bulanan" },
                { id: "yearly", label: "Tahunan" },
              ].map((opt) => {
                const on = view === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setView(opt.id)}
                    className="rounded-[7px] px-2.5 py-[5px] text-[11.5px] font-semibold transition-all"
                    style={
                      on
                        ? { background: C.card, color: C.text, boxShadow: "var(--sd-1)" }
                        : { color: C.mute }
                    }>
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <select
              value={selectedPeriod?.id || ""}
              onChange={(e) => {
                const period = periods.find((p) => p.id === e.target.value);
                setSelectedPeriod(period);
                if (period) loadPeriodData(period.id, view);
              }}
              className="ui-input"
              style={{ width: 186, padding: "7px 10px", fontWeight: 600 }}>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.status === "active" ? " (aktif)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* --------------------------- RINGKASAN ---------------------------- */}
        <div
          className="ui-card mb-3 grid grid-cols-6 items-center gap-0"
          style={{ padding: "14px 4px" }}>
          {summaryItems.map((item, i) => (
            <div
              key={item.label}
              className="px-4"
              style={{ borderLeft: i === 0 ? "none" : `1px solid ${C.line}` }}>
              <div
                className="text-[9.5px] font-bold uppercase tracking-wide"
                style={{ color: C.mute }}>
                {item.label}
              </div>
              <div
                className="num mt-1 text-[17px] font-extrabold leading-none tracking-tight"
                style={{ color: item.accent || C.text }}>
                {item.value}
              </div>
            </div>
          ))}
          <div className="px-4" style={{ borderLeft: `1px solid ${C.line}` }}>
            <div
              className="text-[9.5px] font-bold uppercase tracking-wide"
              style={{ color: C.mute }}>
              Total Nilai
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span
                className="num text-[19px] font-extrabold leading-none tracking-tight"
                style={{ color: hasData ? performance.color : C.mute }}>
                {hasData ? `${totals.totalNilai.toFixed(1)}%` : "—"}
              </span>
              {!hasData && (
                <span className="text-[9.5px] font-semibold" style={{ color: C.mute }}>
                  belum diisi
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Penjelasan bila belum ada progress */}
        {!hasData && keyResults.length > 0 && (
          <div
            className="mb-3 flex items-start gap-2.5 rounded-ui border px-3.5 py-2.5"
            style={{ background: C.blue + "12", borderColor: C.blue + "33" }}>
            <Info size={14} style={{ color: C.blue, marginTop: 1, flexShrink: 0 }} />
            <div className="text-[11.5px] leading-relaxed" style={{ color: C.text }}>
              Belum ada Qty Result yang diisi pada periode ini. Nilai 0% berarti{" "}
              <b>belum ada data</b>, bukan penilaian gagal.
            </div>
          </div>
        )}

        {/* ---------------------------- OBJECTIVES --------------------------- */}
        {objectivesWithKRs.length === 0 ? (
          <div className="ui-card">
            <EmptyState
              icon={<Inbox size={20} />}
              title="Belum ada Key Result untuk Anda"
              description={lingkup === "saya" ? "Anda belum ditunjuk sebagai leader atau assignee pada periode ini. Pilih “Semua OKR” untuk melihat keseluruhan." : "Belum ada key result pada periode ini."}
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            {objectivesWithKRs.map((obj, objIdx) => {
              const isExpanded = expandedObjectives[obj.id];
              const objKRs = obj.krs;
              const objHasData = objKRs.some((kr) => Number(kr.qty_result) > 0);

              return (
                <div key={obj.id} className="ui-card overflow-hidden">
                  {/* Objective header */}
                  <button
                    onClick={() => toggleObjective(obj.id)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors"
                    style={{ borderBottom: isExpanded ? `1px solid ${C.line}` : "none" }}>
                    <span
                      className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-[6px] text-[9.5px] font-extrabold"
                      style={{ background: C.flame + "16", color: C.flame }}>
                      O{objIdx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-[12.5px] font-bold tracking-tight"
                        style={{ color: C.text }}>
                        {obj.name}
                      </div>
                      {obj.description && (
                        <div className="mt-0.5 truncate text-[10.5px]" style={{ color: C.mute }}>
                          {obj.description}
                        </div>
                      )}
                    </div>
                    <span
                      className="shrink-0 rounded-full px-2 py-[2px] text-[9.5px] font-bold"
                      style={{ background: C.paper, color: C.mute }}>
                      {objKRs.length} KR
                    </span>
                    {hasData && !objHasData && (
                      <span
                        className="shrink-0 rounded-full px-2 py-[2px] text-[9.5px] font-bold"
                        style={toneColors("neutral")}>
                        belum diisi
                      </span>
                    )}
                    <span className="shrink-0" style={{ color: C.mute }}>
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </span>
                  </button>

                  {/* KR table */}
                  {isExpanded && (
                    <div className="overflow-x-auto">
                      <table>
                        <thead>
                          <tr>
                            <th className="ui-th">Key Result</th>
                            <th className="ui-th" style={{ width: 62, textAlign: "center" }}>
                              Bobot
                            </th>
                            <th className="ui-th" style={{ width: 92 }}>Tipe</th>
                            <th className="ui-th" style={{ width: 168 }}>Progress</th>
                            <th className="ui-th" style={{ width: 104 }}>Leader</th>
                            <th className="ui-th" style={{ width: 112 }}>Monitoring</th>
                            <th className="ui-th" style={{ width: 76, textAlign: "center" }}>
                              Aksi
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {objKRs.map((kr) => {
                            // Aturan sama dengan tampilan modern (ui/monitoring.js).
                            const progressFinal = persenKr(kr);
                            const progress = progressFinal;

                            const skorBerbobot = (progressFinal / 100) * kr.bobot;
                            const isEditing = editingKR === kr.id;
                            // Admin/helpdesk/HR boleh mengubah semua KR; lainnya hanya leader.
                            // Hanya admin/helpdesk/HR yang boleh mengedit seluruh KR;
                            // selain itu hanya KR yang dia pimpin sebagai leader.
                            const bolehSemuaKr =
                              !!currentUser?.is_admin ||
                              currentUser?.role === "helpdesk" ||
                              Number(currentUser?.is_hr) === 1;
                            const canEdit =
                              bolehSemuaKr || String(kr.leader_id) === String(currentUser?.id);
                            const empty = Number(kr.qty_result) === 0;
                            const monitorTone =
                              MONITORING_META[(kr.monitoring || "kick off").toLowerCase()]?.tone ||
                              "neutral";
                            const mColors = toneColors(monitorTone);
                            const barColor = empty
                              ? C.line
                              : progressFinal >= 100
                              ? C.green
                              : progressFinal >= 50
                              ? C.flame
                              : C.yellow;

                            return (
                              <tr
                                key={kr.id}
                                id={"kr-" + kr.id}
                                className="ui-row"
                                style={
                                  String(sorotKr) === String(kr.id)
                                    ? { background: C.surface2, boxShadow: `inset 3px 0 0 ${C.flame}` }
                                    : undefined
                                }>
                                <td className="ui-td">
                                  <div className="flex items-start gap-2">
                                    <span
                                      className="mt-[6px] h-[5px] w-[5px] shrink-0 rounded-full"
                                      style={{ background: C.line }}
                                    />
                                    <span
                                      className="text-[12px] font-medium leading-snug"
                                      style={{ color: C.text }}>
                                      {kr.name}
                                    </span>
                                  </div>
                                </td>
                                <td className="ui-td" style={{ textAlign: "center" }}>
                                  <span
                                    className="num inline-grid h-[22px] w-[24px] place-items-center rounded-[6px] text-[10.5px] font-extrabold"
                                    style={
                                      kr.bobot >= 5
                                        ? { background: C.purple + "18", color: C.purple }
                                        : { background: C.paper, color: C.mute }
                                    }>
                                    {kr.bobot}
                                  </span>
                                </td>
                                <td className="ui-td">
                                  <span
                                    className="rounded-[5px] px-1.5 py-[2px] text-[9.5px] font-bold"
                                    style={{ background: C.paper, color: C.mute }}>
                                    {kr.tipe_okr || "—"}
                                  </span>
                                </td>
                                <td className="ui-td">
                                  <div className="flex items-center gap-2">
                                    <div
                                      className="relative h-[7px] w-full overflow-visible rounded-full"
                                      style={{ background: isDarkTrack() }}>
                                      <i
                                        className="block h-full rounded-full"
                                        style={{
                                          width: `${Math.min(100, progressFinal)}%`,
                                          background: barColor,
                                        }}
                                      />
                                      <span
                                        className="absolute -bottom-[3px] -top-[3px] w-[2px] rounded-sm"
                                        style={{ left: "100%", background: C.mute, opacity: 0.6 }}
                                      />
                                    </div>
                                    <em
                                      className="num shrink-0 text-[10.5px] font-bold not-italic"
                                      style={{
                                        color: empty ? C.mute : C.text,
                                        minWidth: 38,
                                        textAlign: "right",
                                      }}>
                                      {empty ? "—" : `${progressFinal.toFixed(1)}%`}
                                    </em>
                                  </div>
                                  <div
                                    className="num mt-1 text-[9.5px] font-medium"
                                    style={{ color: C.mute }}>
                                    {Number(kr.qty_result).toLocaleString("id-ID")} /{" "}
                                    {Number(kr.qty_target).toLocaleString("id-ID")} · skor{" "}
                                    {skorBerbobot.toFixed(2)}
                                  </div>
                                </td>
                                <td className="ui-td">
                                  <div className="flex items-center gap-1.5">
                                    <Avatar
                                      user={{
                                        name: kr.leader_name,
                                        short: kr.leader_short,
                                        color: kr.leader_color,
                                      }}
                                      size={22}
                                    />
                                    <span className="text-[11px]" style={{ color: C.text }}>
                                      {kr.leader_short || "-"}
                                    </span>
                                  </div>
                                </td>
                                <td className="ui-td">
                                  <>
                                      <span
                                        className="inline-flex items-center gap-1.5 rounded-full px-2 py-[3px] text-[10px] font-bold capitalize"
                                        style={{ ...mColors, boxShadow: `inset 0 0 0 1px ${mColors.fg}40` }}>
                                        <span
                                          className="h-[5px] w-[5px] rounded-full"
                                          style={{ background: mColors.fg }}
                                        />
                                        {kr.monitoring || "kick off"}
                                      </span>
                                      {kr.restructure_approval === "restructured" && (
                                        <span
                                          title="Diubah saat periode restrukturisasi"
                                          className="ml-1 rounded-full px-1.5 py-[1px] text-[9px] font-bold"
                                          style={{ background: "#D9770618", color: "#B45309" }}>
                                          Restructured
                                        </span>
                                      )}
                                  </>
                                </td>
                                <td className="ui-td" style={{ textAlign: "center" }}>
                                  {canEdit ? (
                                    isEditing ? (
                                      <div className="flex items-center justify-center gap-1">
                                        <button
                                          onClick={() => saveKR(kr.id)}
                                          className="grid h-6 w-6 place-items-center rounded-md"
                                          style={{ background: C.green + "18", color: C.green }}
                                          title="Simpan">
                                          <Save size={12} />
                                        </button>
                                        <button
                                          onClick={cancelEdit}
                                          className="grid h-6 w-6 place-items-center rounded-md"
                                          style={{ background: C.red + "18", color: C.red }}
                                          title="Batal">
                                          <X size={12} />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        onClick={() => startEditKR(kr)}
                                        className="grid h-6 w-6 place-items-center rounded-md"
                                        style={{ background: C.flame + "18", color: C.flame }}
                                        title="Edit Qty Result">
                                        <Edit2 size={12} />
                                      </button>
                                    )
                                  ) : (
                                    <span className="text-[11px]" style={{ color: C.mute }}>
                                      —
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>

                      {/* Input qty result saat mengedit — di baris terpisah agar tabel tetap rapi */}
                      {objKRs.some((kr) => editingKR === kr.id) && (
                        <div
                          className="flex items-center gap-2 px-4 py-2.5 text-[11.5px]"
                          style={{ background: C.flame + "0A", borderTop: `1px solid ${C.line}` }}>
                          <span className="font-semibold" style={{ color: C.text }}>
                            Qty Result baru:
                          </span>
                          <input
                            type="number"
                            value={editForm.qty_result}
                            onChange={(e) =>
                              setEditForm({ ...editForm, qty_result: Number(e.target.value) })
                            }
                            onKeyDown={(e) => { if (e.key === "Enter") saveKR(editingKR); }}
                            className="ui-input num"
                            style={{ width: 120, padding: "5px 8px", textAlign: "right" }}
                            autoFocus
                          />
                          <input
                            type="text"
                            value={editForm.catatan || ""}
                            onChange={(e) => setEditForm({ ...editForm, catatan: e.target.value })}
                            onKeyDown={(e) => { if (e.key === "Enter") saveKR(editingKR); }}
                            placeholder="Catatan / kendala…"
                            className="ui-input"
                            style={{ flex: 1, minWidth: 160, padding: "5px 8px" }}
                          />
                          <span style={{ color: C.mute }}>
                            untuk {objKRs.find((k) => k.id === editingKR)?.name?.slice(0, 60)}…
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Grand total */}
            <div
              className="ui-card flex items-center justify-between gap-4 px-4 py-3"
              style={{ background: C.flame + "08" }}>
              <div className="text-[11.5px] font-extrabold uppercase tracking-wide" style={{ color: C.text }}>
                Grand Total
              </div>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                {[
                  { label: "Bobot", value: totals.totalBobot.toFixed(1), color: C.text },
                  { label: "Target", value: totals.totalQtyTarget.toLocaleString("id-ID"), color: C.text },
                  { label: "Result", value: totals.totalQtyResult.toLocaleString("id-ID"), color: C.flame },
                  { label: "% Result", value: `${totals.percentResult.toFixed(1)}%`, color: C.flame },
                  { label: "Skor", value: totals.totalSkorBerbobot.toFixed(2), color: C.text },
                  {
                    label: "Total Nilai",
                    value: hasData ? `${totals.totalNilai.toFixed(1)}%` : "—",
                    color: hasData ? performance.color : C.mute,
                    big: true,
                  },
                ].map((it) => (
                  <div key={it.label} className="flex flex-col">
                    <span
                      className="text-[9px] font-bold uppercase tracking-wide"
                      style={{ color: C.mute }}>
                      {it.label}
                    </span>
                    <span
                      className={`num font-extrabold leading-tight ${
                        it.big ? "text-[15px]" : "text-[12.5px]"
                      }`}
                      style={{ color: it.color }}>
                      {it.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function isDarkTrack() {
  return document.documentElement.getAttribute("data-theme") === "dark"
    ? "rgba(255,255,255,.10)"
    : "#E9ECF2";
}
