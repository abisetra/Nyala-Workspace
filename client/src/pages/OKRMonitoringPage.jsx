import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { Target, Calendar, TrendingUp, Award, ChevronDown, ChevronUp, Edit2, X, Save } from "lucide-react";
import { C, FONT_B, FONT_D } from "../constants.js";
import { Card, Avatar, Button } from "../components/UI.jsx";
import { api } from "../api.js";

export function OKRMonitoringPage({ currentUser }) {
  const [view, setView] = useState("monthly"); // monthly | yearly
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [objectives, setObjectives] = useState([]);
  const [keyResults, setKeyResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedObjectives, setExpandedObjectives] = useState({});
  const [editingKR, setEditingKR] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [thresholds, setThresholds] = useState([]);

  useEffect(() => {
    loadThresholds();
    loadData();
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
      // Get active period from settings
      const activePeriod = await api.getActiveOKRPeriod();

      if (view === "monthly") {
        const periodsData = await api.getPeriods();
        setPeriods(periodsData);

        // Use the active period from settings, or fallback to first period
        const periodToUse = activePeriod || periodsData[0];

        if (periodToUse) {
          setSelectedPeriod(periodToUse);
          await loadPeriodData(periodToUse.id, 'monthly');
        }
      } else {
        const periodsData = await api.getYearlyPeriods();
        setPeriods(periodsData);
        const activePeriod = periodsData.find(p => p.status === 'active') || periodsData[0];
        if (activePeriod) {
          setSelectedPeriod(activePeriod);
          await loadPeriodData(activePeriod.id, 'yearly');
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
      if (type === 'monthly') {
        [objData, krData] = await Promise.all([
          api.getObjectives({ period_id: periodId }),
          api.getKeyResults({ period_id: periodId })
        ]);
      } else {
        [objData, krData] = await Promise.all([
          api.getYearlyObjectives({ period_id: periodId }),
          api.getYearlyKeyResults({ period_id: periodId })
        ]);
      }

      // Filter only KRs assigned to current user OR where current user is leader
      const myKRs = krData.filter(kr => {
        // Check if user is leader
        if (kr.leader_id === currentUser.id) return true;

        // Check if user is in assignees
        if (!kr.assignee_ids) return false;
        try {
          const assignees = typeof kr.assignee_ids === 'string'
            ? JSON.parse(kr.assignee_ids)
            : kr.assignee_ids;
          return Array.isArray(assignees) && assignees.includes(currentUser.id);
        } catch {
          return false;
        }
      });

      setObjectives(objData);
      setKeyResults(myKRs);

      // Auto-expand all objectives that have my KRs
      const expanded = {};
      myKRs.forEach(kr => {
        expanded[kr.objective_id] = true;
      });
      setExpandedObjectives(expanded);
    } catch (e) {
      console.error("Failed to load period data:", e);
    }
  }

  function calculateTotals() {
    let totalBobot = 0;
    let totalQtyTarget = 0;
    let totalQtyResult = 0;
    let totalSkorBerbobot = 0;
    let totalProgressFinal = 0;
    let countKRs = 0;

    keyResults.forEach(kr => {
      const progress = kr.qty_target > 0 ? (kr.qty_result / kr.qty_target) * 100 : 0;
      let progressFinal = progress;

      // Apply capping based on capping_point
      if (kr.capping_point === "Cap 100%" && progress > 100) progressFinal = 100;
      else if (kr.capping_point === "Cap 125%" && progress > 125) progressFinal = 125;
      else if (kr.capping_point === "Cap 150%" && progress > 150) progressFinal = 150;
      else if (kr.capping_point === "Cap 200%" && progress > 200) progressFinal = 200;
      else if (kr.tipe_okr === "1 Atau 0") progressFinal = kr.qty_result >= kr.qty_target ? 100 : 0;

      const skorBerbobot = (progressFinal / 100) * kr.bobot;

      totalBobot += kr.bobot;
      totalQtyTarget += kr.qty_target;
      totalQtyResult += kr.qty_result;
      totalSkorBerbobot += skorBerbobot;
      totalProgressFinal += progressFinal;
      countKRs++;
    });

    // percentResult should be average of capped progress, not raw calculation
    const percentResult = countKRs > 0 ? totalProgressFinal / countKRs : 0;
    const totalNilai = totalBobot > 0 ? (totalSkorBerbobot / totalBobot) * 100 : 0;

    return {
      totalBobot,
      totalQtyTarget,
      totalQtyResult,
      percentResult,
      totalSkorBerbobot,
      totalNilai
    };
  }

  function getPerformanceCategory(totalNilai) {
    if (thresholds.length === 0) {
      // Fallback to hardcoded values if thresholds not loaded yet
      if (totalNilai >= 95) return { label: "High Performer", color: C.green };
      if (totalNilai >= 85) return { label: "Middle Performer", color: C.blue };
      if (totalNilai >= 60) return { label: "Low Performer", color: C.yellow };
      return { label: "Bad Performer", color: C.red };
    }

    // Use thresholds from database
    for (const threshold of thresholds) {
      if (totalNilai >= threshold.min_percent && totalNilai <= threshold.max_percent) {
        return { label: threshold.label, color: threshold.color };
      }
    }

    // Default fallback
    return { label: "Bad Performer", color: C.red };
  }

  function getMonitoringColor(status) {
    const colors = {
      'kick off': C.blue,
      'on track': C.green,
      'problem': C.yellow,
      'tertinggal': C.red
    };
    return colors[status?.toLowerCase()] || C.mute;
  }

  function toggleObjective(objId) {
    setExpandedObjectives(prev => ({ ...prev, [objId]: !prev[objId] }));
  }

  function getKRsForObjective(objId) {
    return keyResults.filter(kr => kr.objective_id === objId);
  }

  function startEditKR(kr) {
    setEditingKR(kr.id);
    setEditForm({
      qty_result: kr.qty_result || 0,
      monitoring: kr.monitoring || 'kick off'
    });
  }

  function cancelEdit() {
    setEditingKR(null);
    setEditForm({});
  }

  async function saveKR(krId) {
    try {
      const updateFn = view === 'monthly' ? api.updateKeyResult : api.updateYearlyKeyResult;
      await updateFn(krId, editForm);

      // Reload data
      await loadPeriodData(selectedPeriod.id, view);
      setEditingKR(null);
      setEditForm({});
    } catch (e) {
      showError("Gagal update Key Result: " + e.message);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper }}>
        <div className="text-sm" style={{ color: C.mute }}>Memuat...</div>
      </div>
    );
  }

  if (!selectedPeriod) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper }}>
        <div className="text-center">
          <Target size={48} style={{ color: C.mute, margin: "0 auto 16px" }} />
          <div className="text-lg font-bold mb-2" style={{ color: C.text }}>
            Belum Ada Periode OKR
          </div>
          <div className="text-sm" style={{ color: C.mute }}>
            Periode {view === 'monthly' ? 'bulanan' : 'tahunan'} belum dibuat
          </div>
        </div>
      </div>
    );
  }

  const totals = calculateTotals();
  const performance = getPerformanceCategory(totals.totalNilai);

  // Group objectives with their KRs
  const objectivesWithKRs = objectives
    .map(obj => ({
      ...obj,
      krs: getKRsForObjective(obj.id)
    }))
    .filter(obj => obj.krs.length > 0);

  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ background: C.paper }}>
      {/* Header */}
      <div className="shrink-0 px-8 py-6" style={{ borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <Target size={20} style={{ color: C.flame }} />
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
                MONITORING OKR PRIBADI
              </span>
            </div>
            <h1 className="text-2xl font-bold mb-2" style={{ color: C.text, fontFamily: FONT_D }}>
              {currentUser.name}
            </h1>
            <div className="flex items-center gap-3">
              <div className="text-sm" style={{ color: C.mute }}>
                @{currentUser.short}
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                style={{ background: performance.color + "15", color: performance.color }}>
                <Award size={12} />
                {performance.label}
              </div>
            </div>
          </div>
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-4 mb-4">
          <div className="flex gap-2">
            <button
              onClick={() => setView("monthly")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                view === "monthly" ? "" : ""
              }`}
              style={view === "monthly"
                ? { background: C.flame + "15", color: C.flame }
                : { background: C.paper, border: `1px solid ${C.line}`, color: C.mute }
              }>
              OKR Bulanan
            </button>
            <button
              onClick={() => setView("yearly")}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                view === "yearly" ? "" : ""
              }`}
              style={view === "yearly"
                ? { background: C.flame + "15", color: C.flame }
                : { background: C.paper, border: `1px solid ${C.line}`, color: C.mute }
              }>
              OKR Tahunan
            </button>
          </div>

          <select
            value={selectedPeriod?.id || ""}
            onChange={(e) => {
              const period = periods.find(p => p.id === e.target.value);
              setSelectedPeriod(period);
              if (period) loadPeriodData(period.id, view);
            }}
            className="px-3 py-2 rounded-lg text-sm font-medium"
            style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}>
            {periods.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} {p.status === 'active' ? '⭐' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-6 gap-3">
          <Card className="p-3">
            <div className="text-xs font-semibold mb-1" style={{ color: C.mute }}>Total Bobot</div>
            <div className="text-lg font-bold" style={{ color: C.text }}>{totals.totalBobot.toFixed(1)}</div>
          </Card>
          <Card className="p-3">
            <div className="text-xs font-semibold mb-1" style={{ color: C.mute }}>Qty Target</div>
            <div className="text-lg font-bold" style={{ color: C.text }}>{totals.totalQtyTarget.toLocaleString()}</div>
          </Card>
          <Card className="p-3">
            <div className="text-xs font-semibold mb-1" style={{ color: C.mute }}>Qty Result</div>
            <div className="text-lg font-bold" style={{ color: C.flame }}>{totals.totalQtyResult.toLocaleString()}</div>
          </Card>
          <Card className="p-3">
            <div className="text-xs font-semibold mb-1" style={{ color: C.mute }}>% Result</div>
            <div className="text-lg font-bold" style={{ color: C.flame }}>{totals.percentResult.toFixed(1)}%</div>
          </Card>
          <Card className="p-3">
            <div className="text-xs font-semibold mb-1" style={{ color: C.mute }}>Skor Berbobot</div>
            <div className="text-lg font-bold" style={{ color: C.text }}>{totals.totalSkorBerbobot.toFixed(2)}</div>
          </Card>
          <Card className="p-3">
            <div className="text-xs font-semibold mb-1" style={{ color: C.mute }}>Total Nilai</div>
            <div className="text-xl font-bold" style={{ color: performance.color }}>{totals.totalNilai.toFixed(1)}%</div>
          </Card>
        </div>
      </div>

      {/* OKR Table */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {objectivesWithKRs.length === 0 ? (
          <Card className="p-8 text-center">
            <Target size={48} style={{ color: C.mute, margin: "0 auto 16px" }} />
            <div className="text-sm font-semibold mb-2" style={{ color: C.text }}>
              Belum Ada Key Result yang Ditugaskan
            </div>
            <div className="text-xs" style={{ color: C.mute }}>
              Anda belum memiliki Key Result untuk periode ini
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {objectivesWithKRs.map((obj) => {
              const isExpanded = expandedObjectives[obj.id];
              const objKRs = obj.krs;

              return (
                <Card key={obj.id}>
                  {/* Objective Header */}
                  <div
                    className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50"
                    onClick={() => toggleObjective(obj.id)}
                    style={{ borderBottom: isExpanded ? `1px solid ${C.line}` : 'none' }}>
                    <div className="flex items-center gap-3">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      <div>
                        <div className="font-bold text-base" style={{ color: C.text }}>
                          {obj.name}
                        </div>
                        {obj.description && (
                          <div className="text-xs mt-0.5" style={{ color: C.mute }}>
                            {obj.description}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-xs font-semibold px-3 py-1 rounded-full"
                      style={{ background: C.flame + "10", color: C.flame }}>
                      {objKRs.length} KR
                    </div>
                  </div>

                  {/* KRs Table */}
                  {isExpanded && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr style={{ background: C.paper, borderBottom: `1px solid ${C.line}` }}>
                            <th className="px-3 py-2 text-left font-semibold" style={{ color: C.mute }}>Key Result</th>
                            <th className="px-3 py-2 text-left font-semibold" style={{ color: C.mute }}>Leader</th>
                            <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>Bobot</th>
                            <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>Qty Target</th>
                            <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>Qty Result</th>
                            <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>% Result</th>
                            <th className="px-3 py-2 text-right font-semibold" style={{ color: C.mute }}>Skor Berbobot</th>
                            <th className="px-3 py-2 text-center font-semibold" style={{ color: C.mute }}>Monitoring</th>
                            <th className="px-3 py-2 text-center font-semibold" style={{ color: C.mute }}>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {objKRs.map(kr => {
                            const progress = kr.qty_target > 0 ? (kr.qty_result / kr.qty_target) * 100 : 0;
                            let progressFinal = progress;

                            // Apply capping based on capping_point
                            if (kr.capping_point === "Cap 100%" && progress > 100) progressFinal = 100;
                            else if (kr.capping_point === "Cap 125%" && progress > 125) progressFinal = 125;
                            else if (kr.capping_point === "Cap 150%" && progress > 150) progressFinal = 150;
                            else if (kr.capping_point === "Cap 200%" && progress > 200) progressFinal = 200;
                            else if (kr.tipe_okr === "1 Atau 0") progressFinal = kr.qty_result >= kr.qty_target ? 100 : 0;

                            const skorBerbobot = (progressFinal / 100) * kr.bobot;
                            const isEditing = editingKR === kr.id;

                            return (
                              <tr key={kr.id} style={{ borderTop: `1px solid ${C.line}` }}>
                                <td className="px-3 py-3 font-medium" style={{ color: C.text }}>{kr.name}</td>
                                <td className="px-3 py-3">
                                  <div className="flex items-center gap-1.5">
                                    <Avatar user={{
                                      name: kr.leader_name,
                                      short: kr.leader_short,
                                      color: kr.leader_color
                                    }} size={20} />
                                    <span className="text-xs">{kr.leader_short}</span>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right font-semibold">{kr.bobot}</td>
                                <td className="px-3 py-3 text-right">{kr.qty_target.toLocaleString()}</td>
                                <td className="px-3 py-3 text-right font-bold" style={{ color: C.flame }}>
                                  {isEditing ? (
                                    <input
                                      type="number"
                                      value={editForm.qty_result}
                                      onChange={(e) => setEditForm({ ...editForm, qty_result: Number(e.target.value) })}
                                      className="w-24 px-2 py-1 text-right rounded text-xs"
                                      style={{ border: `1px solid ${C.line}`, background: C.card }}
                                    />
                                  ) : (
                                    kr.qty_result.toLocaleString()
                                  )}
                                </td>
                                <td className="px-3 py-3 text-right font-semibold">
                                  <span style={{
                                    color: progressFinal >= 100 ? C.green : progressFinal >= 50 ? C.yellow : C.red
                                  }}>
                                    {progressFinal.toFixed(1)}%
                                  </span>
                                </td>
                                <td className="px-3 py-3 text-right font-bold" style={{ color: C.text }}>
                                  {skorBerbobot.toFixed(2)}
                                </td>
                                <td className="px-3 py-3 text-center">
                                  {isEditing ? (
                                    <select
                                      value={editForm.monitoring}
                                      onChange={(e) => setEditForm({ ...editForm, monitoring: e.target.value })}
                                      className="px-2 py-1 rounded text-xs font-semibold uppercase"
                                      style={{ border: `1px solid ${C.line}`, background: C.card, color: C.text }}>
                                      <option value="kick off">Kick Off</option>
                                      <option value="on track">On Track</option>
                                      <option value="problem">Problem</option>
                                      <option value="tertinggal">Tertinggal</option>
                                    </select>
                                  ) : (
                                    <span
                                      className="inline-block px-2 py-1 rounded text-xs font-semibold uppercase"
                                      style={{
                                        background: getMonitoringColor(kr.monitoring) + "15",
                                        color: getMonitoringColor(kr.monitoring)
                                      }}>
                                      {kr.monitoring || 'kick off'}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-3 text-center">
                                  {/* Only show edit button if current user is the leader */}
                                  {kr.leader_id === currentUser.id ? (
                                    isEditing ? (
                                      <div className="flex items-center justify-center gap-1">
                                        <button
                                          onClick={() => saveKR(kr.id)}
                                          className="p-1 rounded hover:bg-green-100 transition-colors"
                                          style={{ color: C.green }}
                                          title="Simpan">
                                          <Save size={14} />
                                        </button>
                                        <button
                                          onClick={cancelEdit}
                                          className="p-1 rounded hover:bg-red-100 transition-colors"
                                          style={{ color: C.red }}
                                          title="Batal">
                                          <X size={14} />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        onClick={() => startEditKR(kr)}
                                        className="p-1 rounded hover:bg-gray-100 transition-colors"
                                        style={{ color: C.flame }}
                                        title="Edit Result">
                                        <Edit2 size={14} />
                                      </button>
                                    )
                                  ) : (
                                    <span className="text-xs" style={{ color: C.mute }}>-</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              );
            })}

            {/* Grand Total */}
            <Card className="p-4" style={{ background: C.flame + "08" }}>
              <div className="flex items-center justify-between">
                <div className="text-base font-bold" style={{ color: C.text }}>
                  GRAND TOTAL
                </div>
                <div className="flex items-center gap-6 text-sm">
                  <div>
                    <span style={{ color: C.mute }}>Bobot: </span>
                    <span className="font-bold" style={{ color: C.text }}>{totals.totalBobot.toFixed(1)}</span>
                  </div>
                  <div>
                    <span style={{ color: C.mute }}>Target: </span>
                    <span className="font-bold" style={{ color: C.text }}>{totals.totalQtyTarget.toLocaleString()}</span>
                  </div>
                  <div>
                    <span style={{ color: C.mute }}>Result: </span>
                    <span className="font-bold" style={{ color: C.flame }}>{totals.totalQtyResult.toLocaleString()}</span>
                  </div>
                  <div>
                    <span style={{ color: C.mute }}>% Result: </span>
                    <span className="font-bold" style={{ color: C.flame }}>{totals.percentResult.toFixed(1)}%</span>
                  </div>
                  <div>
                    <span style={{ color: C.mute }}>Skor: </span>
                    <span className="font-bold" style={{ color: C.text }}>{totals.totalSkorBerbobot.toFixed(2)}</span>
                  </div>
                  <div>
                    <span style={{ color: C.mute }}>Total Nilai: </span>
                    <span className="text-lg font-bold" style={{ color: performance.color }}>
                      {totals.totalNilai.toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
