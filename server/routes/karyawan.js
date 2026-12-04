/**
 * Endpoint halaman "Karyawan" (/api/karyawan) & profil penuh karyawan.
 * Mengagregasi klasemen performa OKR (bulanan & rerata 12 bulan),
 * perubahan peringkat (±), sparkline 5 bulan terakhir, dan kinerja tugas PM.
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { buildPerformanceRankings } from "../services/okr-performance.js";
import { hariIniWIB, hitungMetrikTugasBulan } from "./saya.js";
import { URUT_PERIODE, nomorBulan } from "../lib/periode-urut.js";
import { getActiveOKRPeriod } from "../db/settings.js";
import { adalahDireksi, SYARAT_BUKAN_DIREKSI } from "../lib/direksi.js";

const router = Router();

// ============================================================
// GET /api/karyawan — Klasemen Performa & Kinerja Tugas Tim
// ============================================================
router.get("/api/karyawan", requireAuth, (req, res) => {
  const today = hariIniWIB();
  const mode = req.query.mode === "12m" ? "12m" : "month";
  const divisionId = req.query.division_id && req.query.division_id !== "all" ? String(req.query.division_id) : null;

  const periods = db
    .prepare(`SELECT * FROM okr_periods WHERE COALESCE(is_hidden, 0) = 0 ${URUT_PERIODE}`)
    .all();

  let selectedPeriod = null;
  if (req.query.period_id) {
    selectedPeriod = periods.find((p) => p.id === req.query.period_id) || null;
  }
  if (!selectedPeriod) {
    const aktif = getActiveOKRPeriod();
    selectedPeriod =
      (aktif && periods.find((p) => p.id === aktif.id)) ||
      periods.find((p) => p.status === "active") ||
      periods[0] ||
      null;
  }

  const divisions = db
    .prepare("SELECT id, name, color FROM divisions ORDER BY name ASC")
    .all();

  if (!selectedPeriod) {
    return res.json({
      selected_period: null,
      periods,
      divisions,
      mode,
      total_assessed: 0,
      rows: [],
    });
  }

  // Urutkan periode kronologis untuk jendela 5 bulan & 12 bulan sampai selectedPeriod
  const selIdx = periods.findIndex((p) => p.id === selectedPeriod.id);
  const window12 = periods.slice(selIdx, selIdx + 12); // newest first
  const window5 = [...window12.slice(0, 5)].reverse(); // oldest -> newest (untuk sparkline)
  const prevPeriod = window12[1] || null;

  // Hitung ranking untuk setiap periode dalam jendela 12 bulan
  const perfByPeriod = {};
  for (const p of window12) {
    const resP = buildPerformanceRankings(p.id);
    const map = {};
    (resP.rankings || []).forEach((r, idx) => {
      map[r.user_id] = { ...r, rank: idx + 1 };
    });
    perfByPeriod[p.id] = { map, list: resP.rankings || [] };
  }

  // Ambil seluruh anggota aktif internal (non-bot, non-external)
  const members = db
    .prepare(
      `SELECT m.id, m.name, m.short, m.init, m.color, m.division_id, m.level, m.jabatan,
              d.name AS division_name
       FROM members m
       LEFT JOIN divisions d ON m.division_id = d.id
       WHERE m.is_bot = 0
         AND COALESCE(m.is_external, 0) = 0
         AND COALESCE(m.is_active, 1) = 1
         -- direksi tidak ikut klasemen (flag level Direksi, bukan divisi)
         AND ${SYARAT_BUKAN_DIREKSI}
       ORDER BY m.name ASC`
    )
    .all();

  // Threshold performa untuk status rata-rata 12 bulan
  const thresholds = db
    .prepare("SELECT * FROM performance_thresholds ORDER BY min_percent ASC")
    .all();
  const statusUntukPersen = (pct) => {
    for (const th of thresholds) {
      if (pct >= th.min_percent && pct <= th.max_percent) {
        return { label: th.label, color: th.color, consequence: th.consequence || null };
      }
    }
    return { label: "Belum dinilai", color: "#94A3B8", consequence: null };
  };

  // Metrik tugas PM per anggota untuk bulan selectedPeriod
  const ym = `${selectedPeriod.year}-${String(nomorBulan(selectedPeriod.month) || Number(today.slice(5, 7))).padStart(2, "0")}`;
  const allTasks = db
    .prepare(
      `SELECT t.id, t.status, t.due_date, t.completed_at, t.created_at,
              t.leader_id, t.assignee_id,
              GROUP_CONCAT(DISTINCT ta.member_id) AS extra_assignees
       FROM pm_tasks t
       JOIN pm_workspaces w ON t.workspace_id = w.id
       LEFT JOIN task_assignees ta ON ta.task_id = t.id
       WHERE (w.status = 'active' OR w.status IS NULL)
       GROUP BY t.id`
    )
    .all();

  const tasksByMember = {};
  for (const t of allTasks) {
    const set = new Set();
    if (t.leader_id) set.add(t.leader_id);
    if (t.assignee_id) set.add(t.assignee_id);
    if (t.extra_assignees) {
      String(t.extra_assignees)
        .split(",")
        .filter(Boolean)
        .forEach((id) => set.add(id));
    }
    for (const mid of set) {
      (tasksByMember[mid] = tasksByMember[mid] || []).push(t);
    }
  }

  const currMap = perfByPeriod[selectedPeriod.id]?.map || {};
  const prevMap = prevPeriod ? perfByPeriod[prevPeriod.id]?.map || {} : {};

  // Susun baris per anggota
  const allRows = members.map((m) => {
    const curr = currMap[m.id] || null;
    const prev = prevMap[m.id] || null;

    const scores12 = [];
    for (const p of window12) {
      const entry = perfByPeriod[p.id]?.map?.[m.id];
      if (entry && entry.key_results && entry.key_results.length > 0) {
        scores12.push(Number(entry.performance_percent || 0));
      }
    }
    const avg12 = scores12.length
      ? Math.round((scores12.reduce((a, b) => a + b, 0) / scores12.length) * 100) / 100
      : null;

    const spark5 = window5.map((p) => {
      const entry = perfByPeriod[p.id]?.map?.[m.id];
      const hasKr = entry && entry.key_results && entry.key_results.length > 0;
      return {
        period_id: p.id,
        label: p.name,
        score: hasKr ? Math.round(Number(entry.performance_percent || 0) * 100) / 100 : null,
        status_label: hasKr ? entry.status_label : null,
        status_color: hasKr ? entry.status_color : null,
      };
    });

    const tm = hitungMetrikTugasBulan(tasksByMember[m.id] || [], ym, today);
    const hasCurr = !!(curr && curr.key_results && curr.key_results.length > 0);
    const currScore = hasCurr ? Math.round(Number(curr.performance_percent || 0) * 100) / 100 : null;
    const prevHas = !!(prev && prev.key_results && prev.key_results.length > 0);
    const prevScore = prevHas ? Math.round(Number(prev.performance_percent || 0) * 100) / 100 : null;
    const st12 = avg12 !== null ? statusUntukPersen(avg12) : { label: "Belum dinilai", color: "#94A3B8" };

    return {
      user_id: m.id,
      name: m.name,
      short: m.short,
      init: m.init,
      color: m.color,
      level: m.level,
      jabatan: m.jabatan,
      division_id: m.division_id,
      division_name: m.division_name || "Tanpa Divisi",
      has_curr: hasCurr,
      score_month: currScore,
      status_month_label: hasCurr ? curr.status_label : "Belum dinilai",
      status_month_color: hasCurr ? curr.status_color : "#94A3B8",
      score_prev: prevScore,
      score_12m: avg12,
      months_12m_count: scores12.length,
      status_12m_label: st12.label,
      status_12m_color: st12.color,
      kr_count: curr?.key_results?.length || 0,
      sparkline_5: spark5,
      task_metrics: tm,
    };
  });

  // Hitung peringkat bulan ini & peringkat 12 bulan secara global (sebelum filter divisi)
  const sortedMonth = [...allRows]
    .filter((r) => r.has_curr)
    .sort((a, b) => (b.score_month ?? -1) - (a.score_month ?? -1) || a.name.localeCompare(b.name));
  const rankMonthMap = {};
  sortedMonth.forEach((r, i) => {
    rankMonthMap[r.user_id] = i + 1;
  });

  const sortedPrev = [...allRows]
    .filter((r) => r.score_prev !== null)
    .sort((a, b) => (b.score_prev ?? -1) - (a.score_prev ?? -1) || a.name.localeCompare(b.name));
  const rankPrevMap = {};
  sortedPrev.forEach((r, i) => {
    rankPrevMap[r.user_id] = i + 1;
  });

  const sorted12m = [...allRows]
    .filter((r) => r.score_12m !== null)
    .sort((a, b) => (b.score_12m ?? -1) - (a.score_12m ?? -1) || a.name.localeCompare(b.name));
  const rank12mMap = {};
  sorted12m.forEach((r, i) => {
    rank12mMap[r.user_id] = i + 1;
  });

  let rows = allRows.map((r) => {
    const posMonth = rankMonthMap[r.user_id] || null;
    const posPrev = rankPrevMap[r.user_id] || null;
    const pos12m = rank12mMap[r.user_id] || null;
    return {
      ...r,
      pos_month: posMonth,
      pos_12m: pos12m,
      delta_rank: posMonth && posPrev ? posPrev - posMonth : null,
    };
  });

  if (divisionId) {
    rows = rows.filter((r) => r.division_id === divisionId);
  }

  rows.sort((a, b) => {
    if (mode === "12m") {
      if (a.score_12m === null && b.score_12m === null) return a.name.localeCompare(b.name);
      if (a.score_12m === null) return 1;
      if (b.score_12m === null) return -1;
      return b.score_12m - a.score_12m || a.name.localeCompare(b.name);
    }
    if (!a.has_curr && !b.has_curr) return a.name.localeCompare(b.name);
    if (!a.has_curr) return 1;
    if (!b.has_curr) return -1;
    return (b.score_month ?? 0) - (a.score_month ?? 0) || a.name.localeCompare(b.name);
  });

  const totalAssessed = rows.filter((r) => (mode === "12m" ? r.score_12m !== null : r.has_curr)).length;

  res.json({
    selected_period: selectedPeriod,
    prev_period: prevPeriod,
    periods,
    divisions,
    mode,
    total_assessed: totalAssessed,
    rows,
  });
});

// ============================================================
// GET /api/karyawan/:id — Profil Penuh Karyawan
// ============================================================
router.get("/api/karyawan/:id", requireAuth, (req, res) => {
  const memberId = String(req.params.id);
  const today = hariIniWIB();

  const member = db
    .prepare(
      `SELECT m.id, m.name, m.short, m.init, m.color, m.division_id, m.level, m.role, m.jabatan, m.email,
              d.name AS division_name,
              COALESCE(
                vp.name,
                (SELECT mv.name FROM members mv
                 WHERE mv.division_id = m.division_id
                   AND mv.id != m.id
                   AND (LOWER(COALESCE(mv.role, '')) = 'vp' OR LOWER(COALESCE(mv.level, '')) = 'vice president')
                   AND mv.is_bot = 0
                   AND COALESCE(mv.is_active, 1) = 1
                 ORDER BY mv.name ASC
                 LIMIT 1)
              ) AS vp_name
       FROM members m
       LEFT JOIN divisions d ON m.division_id = d.id
       LEFT JOIN members vp ON d.vp_member_id = vp.id
       WHERE m.id = ? AND m.is_bot = 0 AND COALESCE(m.is_external, 0) = 0`
    )
    .get(memberId);

  if (!member) {
    return res.status(404).json({ error: "Karyawan tidak ditemukan" });
  }

  const periods = db
    .prepare(`SELECT * FROM okr_periods WHERE COALESCE(is_hidden, 0) = 0 ${URUT_PERIODE}`)
    .all();

  let selectedPeriod = null;
  if (req.query.period_id) {
    selectedPeriod = periods.find((p) => p.id === req.query.period_id) || null;
  }
  if (!selectedPeriod) {
    const aktif = getActiveOKRPeriod();
    selectedPeriod =
      (aktif && periods.find((p) => p.id === aktif.id)) ||
      periods.find((p) => p.status === "active") ||
      periods[0] ||
      null;
  }

  const thresholds = db
    .prepare("SELECT * FROM performance_thresholds ORDER BY min_percent ASC")
    .all();
  const statusUntukPersen = (pct) => {
    for (const th of thresholds) {
      if (pct >= th.min_percent && pct <= th.max_percent) {
        return { label: th.label, color: th.color, consequence: th.consequence || null };
      }
    }
    return { label: "Belum dinilai", color: "#94A3B8", consequence: null };
  };

  if (!selectedPeriod) {
    return res.json({
      member,
      selected_period: null,
      periods,
      thresholds,
      summary: null,
      history_12m: [],
      okr_items: [],
      total_bobot: 0,
      total_skor: 0,
      task_metrics: hitungMetrikTugasBulan([], today.slice(0, 7), today),
      active_tasks: [],
    });
  }

  const selIdx = periods.findIndex((p) => p.id === selectedPeriod.id);
  const window12 = periods.slice(selIdx, selIdx + 12); // newest -> oldest

  // Direksi tidak ikut klasemen: nilainya tetap dihitung untuk profilnya
  // sendiri, tetapi peringkat tidak ditampilkan (tidak punya posisi).
  const dilihatDireksi = adalahDireksi(db, memberId);

  // Hitung ranking untuk seluruh jendela 12 bulan
  const perfByPeriod = {};
  const member12mTotals = {}; // memberId -> { sum, count }
  for (const p of window12) {
    // Profil direksi tetap dihitung skornya, tetapi tidak diberi peringkat.
    const resP = buildPerformanceRankings(p.id, { sertakanDireksi: dilihatDireksi });
    const assessed = (resP.rankings || [])
      .filter((r) => Array.isArray(r.key_results) && r.key_results.length > 0)
      .sort((a, b) => Number(b.performance_percent || 0) - Number(a.performance_percent || 0));

    const map = {};
    assessed.forEach((r, idx) => {
      map[r.user_id] = { ...r, rank: idx + 1 };
      const acc = (member12mTotals[r.user_id] = member12mTotals[r.user_id] || { sum: 0, count: 0 });
      acc.sum += Number(r.performance_percent || 0);
      acc.count += 1;
    });
    perfByPeriod[p.id] = { map, total: assessed.length };
  }

  const sorted12m = Object.entries(member12mTotals)
    .map(([uid, v]) => ({ uid, avg: v.sum / v.count, count: v.count }))
    .sort((a, b) => b.avg - a.avg);
  const rank12Idx = sorted12m.findIndex((x) => x.uid === memberId);
  const my12 = rank12Idx >= 0 ? sorted12m[rank12Idx] : null;
  const avg12 = my12 ? Math.round(my12.avg * 100) / 100 : null;
  const st12 = avg12 !== null ? statusUntukPersen(avg12) : { label: "Belum dinilai", color: "#94A3B8", consequence: null };

  const currBucket = perfByPeriod[selectedPeriod.id] || { map: {}, total: 0 };
  const myCurr = currBucket.map[memberId] || null;
  const scoreMonth = myCurr ? Math.round(Number(myCurr.performance_percent || 0) * 100) / 100 : null;

  const history12m = window12.map((p, idx) => {
    const entry = perfByPeriod[p.id]?.map?.[memberId] || null;
    const score = entry ? Math.round(Number(entry.performance_percent || 0) * 100) / 100 : null;
    return {
      period_id: p.id,
      label: String(p.name || "").includes(String(p.year)) ? p.name : `${p.name} ${p.year}`,
      short_label: String(p.name || "").split(" ")[0].slice(0, 3),
      month: p.month,
      year: p.year,
      is_current: idx === 0 && p.status === "active",
      score,
      status_label: entry ? entry.status_label : "Belum dinilai",
      status_color: entry ? entry.status_color : "#94A3B8",
      consequence: entry ? entry.status_consequence || null : null,
    };
  });

  // Rincian OKR bulan terpilih (Key Result + Objective yang diampu)
  const okrItems = [
    ...(myCurr?.objectives || []).map((o) => ({
      id: `obj-${o.id}`,
      name: `${o.name} (Objective)`,
      // Objective N/A ber-bobot 0 dari server; jangan diganti 1 oleh `|| 1`.
      bobot: o.tidak_berlaku ? 0 : Number(o.bobot || 1),
      percent_final: Math.round(Number(o.percent || 0) * 100) / 100,
      skor: Math.round(Number(o.skor || 0) * 10000) / 100,
      monitoring: null,
      is_leader: o.peran === "leader",
      is_objective: true,
      tidak_berlaku: !!o.tidak_berlaku,
    })),
    ...(myCurr?.key_results || []).map((kr) => ({
      id: kr.id,
      name: kr.name,
      bobot: Number(kr.bobot || 1),
      percent_final: Math.round(Number(kr.percent_final || 0) * 100) / 100,
      skor: Math.round(Number(kr.total_skor || 0) * 10000) / 100,
      monitoring: kr.monitoring,
      is_leader: kr.leader_id === memberId,
      is_objective: false,
      tidak_berlaku: !!kr.tidak_berlaku,
    })),
  ];
  const totalBobot = myCurr ? Number(myCurr.total_bobot || 0) : 0;
  const totalSkor = myCurr ? Math.round(Number(myCurr.total_skor || 0) * 10000) / 100 : 0;

  // Tugas PM + Initiatives KR milik karyawan
  const ym = `${selectedPeriod.year}-${String(nomorBulan(selectedPeriod.month) || Number(today.slice(5, 7))).padStart(2, "0")}`;
  const pmRows = db
    .prepare(
      `SELECT DISTINCT t.*,
         w.name AS workspace_name, w.color AS workspace_color,
         l.name AS list_name,
         pt.name AS parent_name,
         (SELECT COUNT(*) FROM pm_tasks st WHERE st.parent_id = t.id) AS subtask_total,
         (SELECT COUNT(*) FROM pm_tasks st WHERE st.parent_id = t.id AND st.status = 'done') AS subtask_done
       FROM pm_tasks t
       JOIN pm_workspaces w ON t.workspace_id = w.id
       LEFT JOIN pm_lists l ON t.list_id = l.id
       LEFT JOIN pm_tasks pt ON t.parent_id = pt.id
       LEFT JOIN task_assignees ta ON ta.task_id = t.id
       WHERE (w.status = 'active' OR w.status IS NULL)
         AND (t.leader_id = ? OR t.assignee_id = ? OR ta.member_id = ?)`
    )
    .all(memberId, memberId, memberId)
    .map((r) => ({ ...r, source: "pm" }));

  const syncedPmIds = new Set(pmRows.map((t) => t.id));
  const initRows = db
    .prepare(
      `SELECT
         i.id, i.kr_id, i.parent_id, i.pm_task_id, i.title AS name, i.description, i.status, i.priority,
         i.start_date, i.due_date, i.completed_at, i.created_at, i.updated_at,
         kr.name AS kr_name,
         pi.title AS parent_name,
         (SELECT COUNT(*) FROM okr_kr_initiatives st WHERE st.parent_id = i.id) AS subtask_total,
         (SELECT COUNT(*) FROM okr_kr_initiatives st WHERE st.parent_id = i.id AND st.status = 'done') AS subtask_done
       FROM okr_kr_initiatives i
       JOIN okr_key_results kr ON i.kr_id = kr.id
       LEFT JOIN okr_kr_initiatives pi ON i.parent_id = pi.id
       WHERE i.assignee_id = ?
          OR (i.assignee_id IS NULL AND i.created_by = ?)
          OR EXISTS (SELECT 1 FROM okr_initiative_collaborators ic WHERE ic.initiative_id = i.id AND ic.member_id = ?)`
    )
    .all(memberId, memberId, memberId)
    .filter((r) => !r.pm_task_id || !syncedPmIds.has(r.pm_task_id))
    .map((r) => ({ ...r, source: "kr_initiative" }));

  const allMemberTasks = [...initRows, ...pmRows];
  const taskMetrics = hitungMetrikTugasBulan(allMemberTasks, ym, today);
  const activeTasks = allMemberTasks
    .filter((t) => t.status !== "done")
    .sort((a, b) => (a.due_date || "9999-12-31").localeCompare(b.due_date || "9999-12-31"));
  const overdueCount = activeTasks.filter((t) => t.due_date && t.due_date < today).length;
  const activeSubtasksCount = activeTasks.filter((t) => Boolean(t.parent_id)).length;

  res.json({
    member,
    selected_period: selectedPeriod,
    periods,
    thresholds,
    summary: {
      score_month: scoreMonth,
      status_month_label: myCurr ? myCurr.status_label : "Belum dinilai",
      status_month_color: myCurr ? myCurr.status_color : "#94A3B8",
      status_month_consequence: myCurr ? myCurr.status_consequence || null : null,
      rank_month: dilihatDireksi ? null : myCurr ? myCurr.rank : null,
      total_ranked_month: dilihatDireksi ? null : currBucket.total,
      score_12m: avg12,
      months_12m_count: my12 ? my12.count : 0,
      status_12m_label: st12.label,
      status_12m_color: st12.color,
      rank_12m: dilihatDireksi ? null : rank12Idx >= 0 ? rank12Idx + 1 : null,
      total_ranked_12m: dilihatDireksi ? null : sorted12m.length,
    },
    history_12m: history12m,
    okr_items: okrItems,
    total_bobot: totalBobot,
    total_skor: totalSkor,
    task_metrics: {
      ...taskMetrics,
      overdue_count: overdueCount,
      active_subtasks_count: activeSubtasksCount,
    },
    active_tasks: activeTasks,
  });
});

export default router;
