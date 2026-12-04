/**
 * Endpoint halaman "Divisi Saya" (/api/divisi-saya):
 * Pecahan dari Dashboard OKR yang berfokus pada 1 divisi:
 * - Ringkasan 4 kartu (Rata-rata performa, Key Result, Tugas bulan ini, Achievement)
 * - Tabel performa & kinerja tugas per anggota aktif divisi
 * - Daftar Key Result anggota divisi (urut dari capaian terendah)
 * - Daftar Tugas aktif anggota divisi
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { buildPerformanceRankings } from "../services/okr-performance.js";
import { persenKR, krTidakBerlaku } from "../services/okr-tipe.js";
import { hariIniWIB, hitungMetrikTugasBulan } from "./saya.js";
import { URUT_PERIODE, nomorBulan } from "../lib/periode-urut.js";
import { getActiveOKRPeriod } from "../db/settings.js";
import { memberService } from "../services/member-service.js";

const router = Router();

router.get("/api/divisi-saya", requireAuth, (req, res) => {
  const today = hariIniWIB();

  const divisions = memberService.getDivisionsWithActiveCounts();

  const reqDivId = req.query.division_id ? String(req.query.division_id) : "";
  const selectedDivision =
    divisions.find((d) => String(d.id) === reqDivId) ||
    divisions.find((d) => String(d.id) === String(req.user?.division_id || "")) ||
    divisions[0] ||
    null;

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

  if (!selectedDivision) {
    return res.json({
      divisions,
      selected_division: null,
      periods,
      selected_period: selectedPeriod,
      summary: null,
      members: [],
      key_results: [],
      active_tasks: [],
    });
  }

  // Anggota aktif internal pada divisi terpilih (via MemberService)
  const divMembers = memberService.getActiveInternalForDivision(selectedDivision.id);

  const memberIds = divMembers.map((m) => String(m.id));
  const memberSet = new Set(memberIds);

  // Performa bulan terpilih & bulan sebelumnya
  const selIdx = selectedPeriod ? periods.findIndex((p) => p.id === selectedPeriod.id) : -1;
  const prevPeriod = selIdx >= 0 ? periods[selIdx + 1] || null : null;

  // Skor menyertakan Direksi agar nilai performa Direksi tetap tampil di Divisi Saya,
  // sementara peringkat (#rank) tetap mengikuti klasemen non-Direksi agar konsisten
  // dengan Leaderboard Karyawan & Profil Karyawan.
  const curPerf = selectedPeriod
    ? buildPerformanceRankings(selectedPeriod.id, { sertakanDireksi: true })
    : { rankings: [] };
  const curRankPerf = selectedPeriod
    ? buildPerformanceRankings(selectedPeriod.id, { sertakanDireksi: false })
    : { rankings: [] };
  const prevPerf = prevPeriod
    ? buildPerformanceRankings(prevPeriod.id, { sertakanDireksi: true })
    : { rankings: [] };

  const rankMap = {};
  (curRankPerf.rankings || []).forEach((r, idx) => {
    rankMap[String(r.user_id)] = idx + 1;
  });
  const curMap = {};
  (curPerf.rankings || []).forEach((r) => {
    curMap[String(r.user_id)] = { ...r, rank: rankMap[String(r.user_id)] || null };
  });
  const prevMap = {};
  (prevPerf.rankings || []).forEach((r) => {
    prevMap[String(r.user_id)] = r;
  });

  // Achievement count per member (total & bulan periode)
  const bulanNum = selectedPeriod ? nomorBulan(selectedPeriod.month) : Number(today.slice(5, 7));
  const ym = selectedPeriod
    ? `${selectedPeriod.year}-${String(bulanNum || 1).padStart(2, "0")}`
    : today.slice(0, 7);

  const achAllByMember = {};
  let achMonthUnique = new Set();
  let achAllUnique = new Set();

  if (memberIds.length > 0) {
    const ph = memberIds.map(() => "?").join(",");
    const achRows = db
      .prepare(
        `SELECT ar.member_id, a.id AS ach_id, a.achieved_date
         FROM achievement_recipients ar
         JOIN achievements a ON a.id = ar.achievement_id
         WHERE ar.member_id IN (${ph})`
      )
      .all(...memberIds);

    for (const r of achRows) {
      const mid = String(r.member_id);
      achAllByMember[mid] = (achAllByMember[mid] || 0) + 1;
      achAllUnique.add(r.ach_id);
      if (String(r.achieved_date || "").startsWith(ym)) {
        achMonthUnique.add(r.ach_id);
      }
    }
  }

  // Tugas yang terhubung langsung ke OKR (Initiative & Subtugas dari okr_kr_initiatives,
  // ditambah pm_tasks yang memiliki kr_id pada periode terpilih — tidak termasuk tugas workspace biasa)
  const tasksByMember = {};
  const divActiveTasks = [];
  const divAllTasksUnique = [];
  const memberNameMap = Object.fromEntries(divMembers.map((m) => [String(m.id), m.short || m.name]));
  const syncedPmIds = new Set();

  if (memberIds.length > 0) {
    const periodClause = selectedPeriod ? "WHERE obj.period_id = ?" : "";
    const periodParams = selectedPeriod ? [selectedPeriod.id] : [];

    // 1. Initiatives & Subtugas langsung di okr_kr_initiatives
    const krInits = db
      .prepare(
        `SELECT i.id, i.kr_id, i.parent_id, i.pm_task_id, i.title AS name,
                i.status, i.due_date, i.completed_at, i.created_at,
                i.assignee_id, i.created_by,
                kr.name AS kr_name, obj.name AS objective_name,
                pi.title AS parent_name,
                pt.workspace_id, w.name AS workspace_name, l.name AS list_name,
                GROUP_CONCAT(DISTINCT ic.member_id) AS collab_ids,
                GROUP_CONCAT(DISTINCT ta.member_id) AS pm_extra_assignees
         FROM okr_kr_initiatives i
         JOIN okr_key_results kr ON i.kr_id = kr.id
         JOIN okr_objectives obj ON kr.objective_id = obj.id
         LEFT JOIN okr_kr_initiatives pi ON i.parent_id = pi.id
         LEFT JOIN okr_initiative_collaborators ic ON ic.initiative_id = i.id
         LEFT JOIN pm_tasks pt ON pt.id = i.pm_task_id
         LEFT JOIN pm_workspaces w ON pt.workspace_id = w.id
         LEFT JOIN pm_lists l ON pt.list_id = l.id
         LEFT JOIN task_assignees ta ON ta.task_id = pt.id
         ${periodClause}
         GROUP BY i.id`
      )
      .all(...periodParams);

    for (const row of krInits) {
      if (row.pm_task_id) syncedPmIds.add(String(row.pm_task_id));

      const involved = new Set();
      if (row.assignee_id) involved.add(String(row.assignee_id));
      if (row.collab_ids) {
        String(row.collab_ids).split(",").filter(Boolean).forEach((id) => involved.add(String(id)));
      }
      if (row.pm_extra_assignees) {
        String(row.pm_extra_assignees).split(",").filter(Boolean).forEach((id) => involved.add(String(id)));
      }
      if (involved.size === 0 && row.created_by) {
        involved.add(String(row.created_by));
      }

      const matching = [...involved].filter((id) => memberSet.has(id));
      if (matching.length === 0) continue;

      const item = {
        id: `init:${row.id}`,
        initiative_id: row.id,
        kr_id: row.kr_id,
        kr_name: row.kr_name,
        objective_name: row.objective_name,
        is_subtask: Boolean(row.parent_id),
        parent_name: row.parent_name || null,
        name: row.name,
        status: row.status,
        due_date: row.due_date,
        completed_at: row.completed_at,
        created_at: row.created_at,
        okr_period_id: selectedPeriod?.id || null,
        workspace_id: row.workspace_id || null,
        workspace_name: row.workspace_name || null,
        list_name: row.list_name || null,
        assignees: matching.map((id) => memberNameMap[id]).filter(Boolean),
        overdue: Boolean(row.status !== "done" && row.due_date && row.due_date < today),
      };

      divAllTasksUnique.push(item);
      for (const mid of matching) {
        (tasksByMember[mid] ||= []).push(item);
      }
      if (row.status !== "done") {
        divActiveTasks.push(item);
      }
    }

    // 2. pm_tasks yang terhubung langsung ke Key Result (kr_id IS NOT NULL) & belum disinkronkan dari okr_kr_initiatives
    const krLinkedPmTasks = db
      .prepare(
        `SELECT t.id, t.name, t.status, t.due_date, t.completed_at, t.created_at,
                t.leader_id, t.assignee_id, t.workspace_id, t.list_id, t.parent_id, t.kr_id,
                kr.name AS kr_name, obj.name AS objective_name,
                pt.name AS parent_name,
                w.name AS workspace_name, l.name AS list_name,
                GROUP_CONCAT(DISTINCT ta.member_id) AS extra_assignees
         FROM pm_tasks t
         JOIN pm_workspaces w ON t.workspace_id = w.id
         JOIN okr_key_results kr ON t.kr_id = kr.id
         JOIN okr_objectives obj ON kr.objective_id = obj.id
         LEFT JOIN pm_tasks pt ON t.parent_id = pt.id
         LEFT JOIN pm_lists l ON t.list_id = l.id
         LEFT JOIN task_assignees ta ON ta.task_id = t.id
         WHERE (w.status = 'active' OR w.status IS NULL)
           ${selectedPeriod ? "AND obj.period_id = ?" : ""}
         GROUP BY t.id`
      )
      .all(...periodParams);

    for (const t of krLinkedPmTasks) {
      if (syncedPmIds.has(String(t.id))) continue;

      const involved = new Set();
      if (t.leader_id) involved.add(String(t.leader_id));
      if (t.assignee_id) involved.add(String(t.assignee_id));
      if (t.extra_assignees) {
        String(t.extra_assignees).split(",").filter(Boolean).forEach((id) => involved.add(String(id)));
      }
      const matching = [...involved].filter((id) => memberSet.has(id));
      if (matching.length === 0) continue;

      const item = {
        id: t.id,
        kr_id: t.kr_id,
        kr_name: t.kr_name,
        objective_name: t.objective_name,
        is_subtask: Boolean(t.parent_id),
        parent_name: t.parent_name || null,
        name: t.name,
        status: t.status,
        due_date: t.due_date,
        completed_at: t.completed_at,
        created_at: t.created_at,
        okr_period_id: selectedPeriod?.id || null,
        workspace_id: t.workspace_id,
        workspace_name: t.workspace_name,
        list_name: t.list_name,
        assignees: matching.map((id) => memberNameMap[id]).filter(Boolean),
        overdue: Boolean(t.status !== "done" && t.due_date && t.due_date < today),
      };

      divAllTasksUnique.push(item);
      for (const mid of matching) {
        (tasksByMember[mid] ||= []).push(item);
      }
      if (t.status !== "done") {
        divActiveTasks.push(item);
      }
    }
  }

  divActiveTasks.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    return String(a.due_date || "9999-12-31").localeCompare(String(b.due_date || "9999-12-31"));
  });

  // Susun tabel anggota divisi
  let sumPerf = 0;
  let assessedCount = 0;
  let highCount = 0;
  let middleCount = 0;
  let lowCount = 0;

  const memberRows = divMembers.map((m) => {
    const mid = String(m.id);
    const cp = curMap[mid] || null;
    const pp = prevMap[mid] || null;
    const mt = hitungMetrikTugasBulan(tasksByMember[mid] || [], ym, today, selectedPeriod?.id || null);
    const overdueCount = (tasksByMember[mid] || []).filter(
      (t) => t.status !== "done" && t.due_date && t.due_date < today
    ).length;

    const hasCur = Boolean(cp && ((cp.key_results?.length || 0) > 0 || Number(cp.performance_percent) > 0));
    const hasPrev = Boolean(pp && ((pp.key_results?.length || 0) > 0 || Number(pp.performance_percent) > 0));

    if (hasCur) {
      sumPerf += Number(cp.performance_percent || 0);
      assessedCount += 1;
      const lbl = String(cp.status_label || "").toLowerCase();
      if (lbl.includes("high")) highCount += 1;
      else if (lbl.includes("middle") || lbl.includes("good") || lbl.includes("cukup")) middleCount += 1;
      else lowCount += 1;
    }

    return {
      id: m.id,
      name: m.name,
      short: m.short,
      init: m.init,
      color: m.color,
      jabatan: m.jabatan || m.level || "—",
      level: m.level,
      prev_percent: hasPrev ? Math.round(Number(pp.performance_percent || 0) * 100) / 100 : null,
      current_percent: hasCur ? Math.round(Number(cp.performance_percent || 0) * 100) / 100 : null,
      status_label: hasCur ? cp.status_label : "Belum dinilai",
      status_color: hasCur ? cp.status_color : "#94A3B8",
      rank: hasCur ? cp.rank : null,
      task_done: mt.month_done,
      task_total: mt.month_total,
      task_completion_rate: mt.completion_rate,
      task_ontime_rate: mt.ontime_rate,
      task_overdue: overdueCount,
      tasks: tasksByMember[mid] || [],
      achievement_count: achAllByMember[mid] || 0,
    };
  });

  memberRows.sort((a, b) => (b.current_percent ?? -1) - (a.current_percent ?? -1));

  // Key Results milik anggota divisi pada periode terpilih (urut dari capaian terendah)
  let keyResults = [];
  if (selectedPeriod && memberIds.length > 0) {
    const rawKrs = db
      .prepare(
        `SELECT kr.*,
           obj.name AS objective_name,
           ld.name AS leader_name, ld.short AS leader_short,
           GROUP_CONCAT(DISTINCT ka.member_id) AS assignee_ids,
           GROUP_CONCAT(DISTINCT am.short) AS assignee_shorts,
           (SELECT COUNT(*) FROM okr_kr_initiatives ki WHERE ki.kr_id = kr.id AND ki.parent_id IS NULL) AS initiatives_total,
           (SELECT COUNT(*) FROM okr_kr_initiatives ki WHERE ki.kr_id = kr.id AND ki.parent_id IS NULL AND ki.status = 'done') AS initiatives_done,
           (SELECT COUNT(*) FROM okr_kr_checkins ck WHERE ck.kr_id = kr.id) AS checkins_count
         FROM okr_key_results kr
         JOIN okr_objectives obj ON kr.objective_id = obj.id
         LEFT JOIN members ld ON kr.leader_id = ld.id
         LEFT JOIN okr_kr_assignees ka ON ka.kr_id = kr.id
         LEFT JOIN members am ON ka.member_id = am.id
         WHERE obj.period_id = ?
         GROUP BY kr.id`
      )
      .all(selectedPeriod.id);

    keyResults = rawKrs
      .filter((kr) => {
        if (kr.leader_id && memberSet.has(String(kr.leader_id))) return true;
        const aIds = String(kr.assignee_ids || "").split(",").filter(Boolean);
        return aIds.some((id) => memberSet.has(String(id)));
      })
      .map((kr) => {
        const pct = Math.round(persenKR(kr) * 100) / 100;
        return {
          id: kr.id,
          name: kr.name,
          objective_name: kr.objective_name,
          leader_id: kr.leader_id || null,
          leader_name: kr.leader_short || kr.leader_name || null,
          assignee_ids: kr.assignee_ids || "",
          assignee_names: kr.assignee_shorts || "",
          qty_target: kr.qty_target,
          qty_result: kr.qty_result,
          monitoring: kr.monitoring || "on track",
          percent_final: pct,
          tidak_berlaku: krTidakBerlaku(kr),
          initiatives_total: Number(kr.initiatives_total || 0),
          initiatives_done: Number(kr.initiatives_done || 0),
          checkins_count: Number(kr.checkins_count || 0),
        };
      })
      // Urut dari capaian terendah; KR N/A (target 0) di paling bawah, bukan
      // dianggap "terendah".
      .sort((a, b) => Number(a.tidak_berlaku) - Number(b.tidak_berlaku) || a.percent_final - b.percent_final);
  }

  const divTaskMetrics = hitungMetrikTugasBulan(divAllTasksUnique, ym, today, selectedPeriod?.id || null);
  const krProblem = keyResults.filter((k) => String(k.monitoring || "").toLowerCase() === "problem").length;
  const krGood = keyResults.filter((k) => k.percent_final >= 95).length;

  res.json({
    divisions,
    selected_division: selectedDivision,
    periods,
    selected_period: selectedPeriod,
    summary: {
      member_count: divMembers.length,
      avg_performance: assessedCount > 0 ? Math.round((sumPerf / assessedCount) * 100) / 100 : null,
      assessed_count: assessedCount,
      high_count: highCount,
      middle_count: middleCount,
      low_count: lowCount,
      kr_total: keyResults.length,
      kr_problem: krProblem,
      kr_good: krGood,
      task_done: divTaskMetrics.month_done,
      task_total: divTaskMetrics.month_total,
      task_overdue: divActiveTasks.filter((t) => t.overdue).length,
      achievement_month: achMonthUnique.size,
      achievement_total: achAllUnique.size,
    },
    members: memberRows,
    key_results: keyResults,
    active_tasks: divActiveTasks.slice(0, 50),
    all_tasks: divAllTasksUnique,
  });
});

export default router;
