/**
 * Endpoint halaman "Tugas Saya" (/api/saya) dan "Karyawan" (/api/karyawan).
 * Mengagregasi tugas PM lintas workspace, agenda kalender, Key Result aktif,
 * dan peringkat performa OKR bulanan / 12 bulan.
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth, aksesEksternal } from "../middleware/auth.js";
import { buildPerformanceRankings } from "../services/okr-performance.js";
import { persenKR, persenKRmentah } from "../services/okr-tipe.js";

const router = Router();

/** Tanggal hari ini di zona WIB (UTC+7) dalam format YYYY-MM-DD. */
function hariIniWIB() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

/** Konversi epoch ms ke YYYY-MM-DD WIB. */
function epochKeTanggalWIB(ms) {
  if (!ms) return null;
  return new Date(Number(ms) + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Tambah hari ke tanggal YYYY-MM-DD. */
function tambahHari(isoDate, delta) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Ambil daftar workspace aktif + list yang dapat diakses user (untuk modal + Tugas baru). */
export function ambilWorkspaceDanList(user) {
  const filterAkses = aksesEksternal(user)
    ? "(w.owner_id = ? OR wm.member_id IS NOT NULL)"
    : "(w.owner_id = ? OR wm.member_id IS NOT NULL OR COALESCE(w.is_private, 0) = 0)";

  const workspaces = db
    .prepare(
      `SELECT w.id, w.name, w.color, w.icon
       FROM pm_workspaces w
       LEFT JOIN pm_workspace_members wm ON w.id = wm.workspace_id AND wm.member_id = ?
       WHERE ${filterAkses}
         AND (w.status = 'active' OR w.status IS NULL)
       ORDER BY w.name ASC`
    )
    .all(user.id, user.id);

  if (!workspaces.length) return [];

  const wsIds = workspaces.map((w) => w.id);
  const placeholders = wsIds.map(() => "?").join(",");
  const lists = db
    .prepare(
      `SELECT l.id, l.workspace_id, l.name, l.color, c.name as category_name
       FROM pm_lists l
       LEFT JOIN pm_categories c ON l.category_id = c.id
       WHERE l.workspace_id IN (${placeholders})
       ORDER BY l.position ASC, l.name ASC`
    )
    .all(...wsIds);

  const byWs = {};
  lists.forEach((l) => {
    (byWs[l.workspace_id] = byWs[l.workspace_id] || []).push(l);
  });

  return workspaces.map((w) => ({
    ...w,
    lists: byWs[w.id] || [],
  }));
}

/** Hitung metrik kinerja tugas per user untuk bulan tertentu (YYYY-MM). */
function hitungMetrikTugasBulan(tasks, ym, todayIso) {
  const tujuhHariLaluMs = Date.now() - 7 * 86400 * 1000;
  let monthTotal = 0;
  let monthDone = 0;
  let ontimeEligible = 0;
  let ontimeDone = 0;
  let doneLast7Days = 0;
  let activeCount = 0;

  for (const t of tasks) {
    const isDone = t.status === "done";
    if (!isDone) activeCount += 1;

    if (isDone && t.completed_at && Number(t.completed_at) >= tujuhHariLaluMs) {
      doneLast7Days += 1;
    }

    const dueYm = t.due_date ? String(t.due_date).slice(0, 7) : null;
    const createdYm = epochKeTanggalWIB(t.created_at)?.slice(0, 7) || null;
    const inMonth = dueYm ? dueYm === ym : createdYm === ym;

    if (inMonth) {
      monthTotal += 1;
      if (isDone) monthDone += 1;
    }

    if (dueYm === ym && t.due_date) {
      const sudahLewat = t.due_date < todayIso;
      if (isDone || sudahLewat) {
        ontimeEligible += 1;
        if (isDone) {
          const selesaiTgl = epochKeTanggalWIB(t.completed_at) || todayIso;
          if (selesaiTgl <= t.due_date) ontimeDone += 1;
        }
      }
    }
  }

  return {
    month_total: monthTotal,
    month_done: monthDone,
    completion_rate: monthTotal > 0 ? Math.round((monthDone / monthTotal) * 1000) / 10 : 0,
    ontime_eligible: ontimeEligible,
    ontime_done: ontimeDone,
    ontime_rate: ontimeEligible > 0 ? Math.round((ontimeDone / ontimeEligible) * 1000) / 10 : 0,
    done_last_7_days: doneLast7Days,
    active_count: activeCount,
  };
}

// ============================================================
// GET /api/saya — Dashboard pribadi "Tugas Saya"
// ============================================================
router.get("/api/saya", requireAuth, (req, res) => {
  const userId = req.user.id;
  const today = hariIniWIB();
  const batasAgenda = tambahHari(today, 14);

  // 1. Periode OKR bulanan aktif (atau terbaru)
  let period = null;
  if (req.query.period_id) {
    period = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(req.query.period_id);
  }
  if (!period) {
    period =
      db.prepare("SELECT * FROM okr_periods WHERE status = 'active' ORDER BY year DESC, month DESC LIMIT 1").get() ||
      db.prepare("SELECT * FROM okr_periods ORDER BY year DESC, month DESC LIMIT 1").get() ||
      null;
  }

  // 2. Semua tugas PM milik user (leader / assignee utama / multi-assignee) di workspace aktif
  const rawTasks = db
    .prepare(
      `SELECT DISTINCT
         t.*,
         l.name AS list_name,
         c.name AS category_name,
         w.name AS workspace_name,
         w.color AS workspace_color,
         w.icon AS workspace_icon,
         kr.name AS kr_name,
         pt.name AS parent_name,
         (SELECT COUNT(*) FROM pm_tasks st WHERE st.parent_id = t.id) AS subtask_total,
         (SELECT COUNT(*) FROM pm_tasks st WHERE st.parent_id = t.id AND st.status = 'done') AS subtask_done,
         m1.name AS leader_name, m1.short AS leader_short, m1.color AS leader_color,
         m2.name AS assignee_name, m2.short AS assignee_short, m2.color AS assignee_color
       FROM pm_tasks t
       JOIN pm_workspaces w ON t.workspace_id = w.id
       LEFT JOIN pm_lists l ON t.list_id = l.id
       LEFT JOIN pm_categories c ON l.category_id = c.id
       LEFT JOIN okr_key_results kr ON t.kr_id = kr.id
       LEFT JOIN pm_tasks pt ON t.parent_id = pt.id
       LEFT JOIN members m1 ON t.leader_id = m1.id
       LEFT JOIN members m2 ON t.assignee_id = m2.id
       LEFT JOIN task_assignees ta ON ta.task_id = t.id
       WHERE (w.status = 'active' OR w.status IS NULL)
         AND (t.leader_id = ? OR t.assignee_id = ? OR ta.member_id = ?)
       ORDER BY
         CASE WHEN t.status = 'done' THEN 1 ELSE 0 END ASC,
         CASE WHEN t.due_date IS NULL OR t.due_date = '' THEN 1 ELSE 0 END ASC,
         t.due_date ASC,
         t.updated_at DESC`
    )
    .all(userId, userId, userId);

  // Lengkapi daftar assignees per task
  const taskIds = rawTasks.map((t) => t.id);
  const assigneesMap = {};
  if (taskIds.length) {
    const ph = taskIds.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT ta.task_id, m.id, m.name, m.short, m.init, m.color
         FROM task_assignees ta
         JOIN members m ON ta.member_id = m.id
         WHERE ta.task_id IN (${ph})`
      )
      .all(...taskIds);
    for (const r of rows) {
      (assigneesMap[r.task_id] = assigneesMap[r.task_id] || []).push({
        id: r.id,
        name: r.name,
        short: r.short,
        init: r.init,
        color: r.color,
      });
    }
  }
  const tasks = rawTasks.map((t) => ({ ...t, assignees: assigneesMap[t.id] || [] }));

  // 3. Metrik kinerja tugas bulan ini (mengikuti bulan periode aktif jika ada, atau bulan ini WIB)
  const ym = period
    ? `${period.year}-${String(period.month).padStart(2, "0")}`
    : today.slice(0, 7);
  const taskMetrics = hitungMetrikTugasBulan(tasks, ym, today);

  // 4. Agenda kalender hari ini & 14 hari ke depan (termasuk agenda multi-hari yang sedang berlangsung)
  const rawAgendas = db
    .prepare(
      `SELECT DISTINCT a.*,
         m.name AS creator_name, m.short AS creator_short, m.color AS creator_color
       FROM calendar_agendas a
       LEFT JOIN members m ON a.created_by = m.id
       LEFT JOIN calendar_agenda_participants p ON p.agenda_id = a.id
       WHERE COALESCE(a.end_date, a.start_date) >= ?
         AND a.start_date <= ?
         AND (a.created_by = ? OR a.scope = 'all' OR p.member_id = ?)
       ORDER BY a.start_date ASC, COALESCE(a.start_time, '99:99') ASC, a.created_at ASC`
    )
    .all(today, batasAgenda, userId, userId);

  const agendaIds = rawAgendas.map((a) => a.id);
  const partMap = {};
  if (agendaIds.length) {
    const ph = agendaIds.map(() => "?").join(",");
    const parts = db
      .prepare(
        `SELECT p.agenda_id, m.id, m.name, m.short, m.init, m.color
         FROM calendar_agenda_participants p
         JOIN members m ON p.member_id = m.id
         WHERE p.agenda_id IN (${ph})`
      )
      .all(...agendaIds);
    for (const r of parts) {
      (partMap[r.agenda_id] = partMap[r.agenda_id] || []).push({
        id: r.id,
        name: r.name,
        short: r.short,
        init: r.init,
        color: r.color,
      });
    }
  }
  const isAdmin = !!(req.user.is_admin || req.user.role === "helpdesk");
  const agendas = rawAgendas.map((a) => ({
    ...a,
    participants: partMap[a.id] || [],
    can_edit: isAdmin || a.created_by === userId,
  }));

  // 5. Performa OKR & Key Result pribadi pada periode aktif
  let performance = null;
  let keyResults = [];
  let activeKrs = [];
  if (period) {
    const perfData = buildPerformanceRankings(period.id);
    const rankedWithData = (perfData.rankings || []).filter(
      (r) =>
        Number(r.performance_percent) > 0 ||
        (Array.isArray(r.key_results) && r.key_results.some((k) => Number(k.qty_result) > 0))
    );
    const myRankIdx = rankedWithData.findIndex((r) => r.user_id === userId);
    const myRow = (perfData.rankings || []).find((r) => r.user_id === userId) || null;

    performance = {
      period_id: period.id,
      period_name: period.name,
      month: period.month,
      year: period.year,
      performance_percent: myRow ? Number(myRow.performance_percent || 0) : 0,
      status_label: myRow?.status_label || "Belum dinilai",
      status_color: myRow?.status_color || "#94A3B8",
      status_consequence: myRow?.status_consequence || null,
      total_bobot: myRow ? Number(myRow.total_bobot || 0) : 0,
      total_skor: myRow ? Number(myRow.total_skor || 0) : 0,
      rank: myRankIdx >= 0 ? myRankIdx + 1 : null,
      total_ranked: rankedWithData.length,
    };

    // Daftar semua KR di periode aktif (untuk dropdown tautan KR pada Tugas)
    activeKrs = db
      .prepare(
        `SELECT kr.id, kr.name, obj.name AS objective_name
         FROM okr_key_results kr
         JOIN okr_objectives obj ON kr.objective_id = obj.id
         WHERE obj.period_id = ?
         ORDER BY obj.name ASC, kr.name ASC`
      )
      .all(period.id);

    // Ambil semua KR di periode aktif tempat user adalah leader ATAU assignee
    const krRows = db
      .prepare(
        `SELECT DISTINCT
           kr.*,
           obj.name AS objective_name,
           obj.id AS objective_id
         FROM okr_key_results kr
         JOIN okr_objectives obj ON kr.objective_id = obj.id
         LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
         WHERE obj.period_id = ?
           AND (kr.leader_id = ? OR kr.assignee_id = ? OR a.member_id = ?)
         ORDER BY
           CASE WHEN LOWER(COALESCE(kr.monitoring, '')) = 'problem' THEN 0 ELSE 1 END ASC,
           kr.bobot DESC,
           kr.name ASC`
      )
      .all(period.id, userId, userId, userId);

    const krIds = krRows.map((k) => k.id);
    const initMap = {};
    const ckMap = {};
    if (krIds.length) {
      const ph = krIds.map(() => "?").join(",");
      const initRows = db
        .prepare(
          `SELECT t.kr_id,
                  COUNT(*) AS total,
                  SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done
           FROM pm_tasks t
           JOIN pm_workspaces w ON t.workspace_id = w.id
           WHERE t.kr_id IN (${ph})
             AND (w.status = 'active' OR w.status IS NULL)
           GROUP BY t.kr_id`
        )
        .all(...krIds);
      for (const r of initRows) initMap[r.kr_id] = { total: Number(r.total || 0), done: Number(r.done || 0) };

      const ckRows = db
        .prepare(
          `SELECT kr_id, week FROM okr_kr_checkins WHERE kr_id IN (${ph}) ORDER BY week ASC`
        )
        .all(...krIds);
      for (const r of ckRows) {
        (ckMap[r.kr_id] = ckMap[r.kr_id] || []).push(Number(r.week));
      }
    }

    keyResults = krRows.map((kr) => {
      const ini = initMap[kr.id] || { total: 0, done: 0 };
      const weeks = ckMap[kr.id] || [];
      return {
        ...kr,
        is_leader: kr.leader_id === userId,
        percent_result: Math.round(persenKRmentah(kr) * 100) / 100,
        percent_final: Math.round(persenKR(kr) * 100) / 100,
        initiatives_total: ini.total,
        initiatives_done: ini.done,
        checkins_count: weeks.length,
        checkins_weeks: weeks,
      };
    });
  }

  // 6. Daftar workspace & list untuk modal tambah tugas cepat
  const workspacesLists = ambilWorkspaceDanList(req.user);

  res.json({
    today,
    period,
    tasks,
    agendas,
    performance,
    key_results: keyResults,
    active_krs: activeKrs,
    task_metrics: taskMetrics,
    workspaces_lists: workspacesLists,
  });
});

// ============================================================
// GET /api/karyawan — Klasemen Performa & Kinerja Tugas Tim
// ============================================================
router.get("/api/karyawan", requireAuth, (req, res) => {
  const today = hariIniWIB();
  const mode = req.query.mode === "12m" ? "12m" : "month";
  const divisionId = req.query.division_id && req.query.division_id !== "all" ? String(req.query.division_id) : null;

  const periods = db
    .prepare("SELECT * FROM okr_periods ORDER BY year DESC, month DESC")
    .all();

  let selectedPeriod = null;
  if (req.query.period_id) {
    selectedPeriod = periods.find((p) => p.id === req.query.period_id) || null;
  }
  if (!selectedPeriod) {
    selectedPeriod = periods.find((p) => p.status === "active") || periods[0] || null;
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

  // Urutkan periode kronologis (lama -> baru) untuk jendela 5 bulan & 12 bulan sampai selectedPeriod
  const selIdx = periods.findIndex((p) => p.id === selectedPeriod.id);
  const window12 = periods.slice(selIdx, selIdx + 12); // newest first
  const window5 = [...window12.slice(0, 5)].reverse(); // oldest -> newest (untuk sparkline)
  const prevPeriod = window12[1] || null;

  // Hitung ranking untuk setiap periode dalam jendela 12 bulan (SQLite lokal sangat cepat)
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
        return { label: th.label, color: th.color };
      }
    }
    return { label: "Belum dinilai", color: "#94A3B8" };
  };

  // Metrik tugas PM per anggota untuk bulan selectedPeriod
  const ym = `${selectedPeriod.year}-${String(selectedPeriod.month).padStart(2, "0")}`;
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

    // Rata-rata 12 bulan (hanya bulan di mana anggota punya KR / dinilai)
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

  // Urutkan sesuai mode aktif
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

export default router;
