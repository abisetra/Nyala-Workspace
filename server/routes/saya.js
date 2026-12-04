/**
 * Endpoint halaman "Tugas Saya" (/api/saya) serta helper bersama untuk
 * kalender & karyawan.
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth, aksesEksternal } from "../middleware/auth.js";
import { buildPerformanceRankings } from "../services/okr-performance.js";
import { persenKR, persenKRmentah, krTidakBerlaku } from "../services/okr-tipe.js";
import { ambilPengumumanUntukUser, bolehKelolaPengumuman } from "./announcements.js";
import { URUT_PERIODE, nomorBulan } from "../lib/periode-urut.js";
import { getActiveOKRPeriod } from "../db/settings.js";
import { DateTimeWib } from "../lib/waktu-wib.js";
import { agendaService } from "../services/agenda-service.js";

const router = Router();

/** Tanggal hari ini di zona WIB (UTC+7) dalam format YYYY-MM-DD. */
export const hariIniWIB = () => DateTimeWib.todayIso();

/** Konversi epoch ms ke YYYY-MM-DD WIB. */
const epochKeTanggalWIB = (ms) => DateTimeWib.epochToDateIso(ms);

/** Tambah hari ke tanggal YYYY-MM-DD. */
const tambahHari = (isoDate, delta) => DateTimeWib.addDays(isoDate, delta);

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

/** Hitung metrik kinerja tugas per user untuk bulan periode tertentu (YYYY-MM). */
export function hitungMetrikTugasBulan(tasks, ym, todayIso, periodId = null) {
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
    // Tugas/initiative yang terikat ke periode OKR hanya dihitung pada periode OKR-nya sendiri
    // agar initiative periode lama yang dibuat di bulan berikutnya tidak bocor ke periode baru.
    const inMonth =
      periodId && t.okr_period_id
        ? String(t.okr_period_id) === String(periodId)
        : dueYm
        ? dueYm === ym
        : createdYm === ym;

    if (inMonth) {
      monthTotal += 1;
      if (isDone) monthDone += 1;
    }

    const inOntimeScope =
      periodId && t.okr_period_id
        ? String(t.okr_period_id) === String(periodId)
        : dueYm === ym;
    if (inOntimeScope && t.due_date) {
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

  // 1. Periode OKR bulanan aktif (mengikuti pengaturan periode aktif di system_settings)
  let period = null;
  if (req.query.period_id) {
    period = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(req.query.period_id);
  }
  if (!period) {
    period =
      getActiveOKRPeriod() ||
      db.prepare(`SELECT * FROM okr_periods WHERE status = 'active' ${URUT_PERIODE} LIMIT 1`).get() ||
      db.prepare(`SELECT * FROM okr_periods ${URUT_PERIODE} LIMIT 1`).get() ||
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
         ini.id AS okr_initiative_id,
         ini.kr_id AS ini_kr_id,
         kr2.name AS ini_kr_name,
         ini.description AS ini_description,
         ini.leader_id AS ini_leader_id,
         ini.qty_target AS ini_qty_target,
         ini.qty_result AS ini_qty_result,
         ini.unit AS ini_unit,
         COALESCE(w.okr_period_id, obj2.period_id) AS okr_period_id,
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
       LEFT JOIN okr_kr_initiatives ini ON ini.pm_task_id = t.id
       LEFT JOIN okr_key_results kr2 ON ini.kr_id = kr2.id
       LEFT JOIN okr_objectives obj2 ON COALESCE(kr.objective_id, kr2.objective_id) = obj2.id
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
  const pmTasks = rawTasks.map((t) => ({
    ...t,
    description: t.description || t.ini_description || "",
    leader_id: t.leader_id || t.ini_leader_id || null,
    qty_target: t.ini_qty_target ?? null,
    qty_result: t.ini_qty_result ?? null,
    unit: t.ini_unit || "",
    kr_id: t.kr_id || t.ini_kr_id || null,
    kr_name: t.kr_name || t.ini_kr_name || null,
    source: "pm",
    assignees: assigneesMap[t.id] || [],
  }));

  // 2b. Initiatives & Subtugas yang menempel langsung pada Key Result milik user
  const syncedPmIds = new Set(pmTasks.map((t) => t.id));
  const krInitRows = db
    .prepare(
      `SELECT
         i.id,
         i.kr_id,
         i.parent_id,
         i.pm_task_id,
         i.title AS name,
         i.description,
         i.status,
         i.priority,
         i.leader_id,
         i.assignee_id,
         i.start_date,
         i.due_date,
         i.qty_target,
         i.qty_result,
         i.unit,
         i.completed_at,
         i.created_by,
         i.created_at,
         i.updated_at,
         kr.name AS kr_name,
         obj.name AS objective_name,
         obj.period_id AS okr_period_id,
         pi.title AS parent_name,
         (SELECT COUNT(*) FROM okr_kr_initiatives st WHERE st.parent_id = i.id) AS subtask_total,
         (SELECT COUNT(*) FROM okr_kr_initiatives st WHERE st.parent_id = i.id AND st.status = 'done') AS subtask_done,
         m.name AS assignee_name, m.short AS assignee_short, m.color AS assignee_color
       FROM okr_kr_initiatives i
       JOIN okr_key_results kr ON i.kr_id = kr.id
       JOIN okr_objectives obj ON kr.objective_id = obj.id
       LEFT JOIN okr_kr_initiatives pi ON i.parent_id = pi.id
       LEFT JOIN members m ON i.assignee_id = m.id
       WHERE i.assignee_id = ?
          OR i.leader_id = ?
          OR (i.assignee_id IS NULL AND i.created_by = ?)
          OR EXISTS (SELECT 1 FROM okr_initiative_collaborators ic WHERE ic.initiative_id = i.id AND ic.member_id = ?)
       ORDER BY
         CASE WHEN i.status = 'done' THEN 1 ELSE 0 END ASC,
         CASE WHEN i.due_date IS NULL OR i.due_date = '' THEN 1 ELSE 0 END ASC,
         i.due_date ASC,
         i.updated_at DESC`
    )
    .all(userId, userId, userId, userId)
    .filter((r) => !r.pm_task_id || !syncedPmIds.has(r.pm_task_id))
    .map((r) => ({
      ...r,
      source: "kr_initiative",
      workspace_name: null,
      list_name: null,
      assignees: r.assignee_id
        ? [{ id: r.assignee_id, name: r.assignee_name, short: r.assignee_short, color: r.assignee_color }]
        : [],
    }));

  const tasks = [...krInitRows, ...pmTasks].sort((a, b) => {
    const ad = a.status === "done" ? 1 : 0;
    const bd = b.status === "done" ? 1 : 0;
    if (ad !== bd) return ad - bd;
    const aDue = a.due_date || "9999-12-31";
    const bDue = b.due_date || "9999-12-31";
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    return Number(b.updated_at || 0) - Number(a.updated_at || 0);
  });

  // 3. Metrik kinerja tugas sesuai periode aktif OKR (atau bulan berjalan WIB bila belum ada periode)
  const bulanPeriode = period ? nomorBulan(period.month) : 0;
  const ym = period && bulanPeriode
    ? `${period.year}-${String(bulanPeriode).padStart(2, "0")}`
    : today.slice(0, 7);
  const taskMetrics = hitungMetrikTugasBulan(tasks, ym, today, period?.id || null);

  // 4. Agenda kalender mendatang (3 hari ke depan) — lewat AgendaService (Single Source of Truth)
  const agendas = agendaService.getUpcomingForUser(req.user, 3);

  // 5. Performa OKR & Key Result pribadi pada periode aktif
  let performance = null;
  let keyResults = [];
  let activeKrs = [];
  if (period) {
    const perfData = buildPerformanceRankings(period.id, { sertakanDireksi: true });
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
          `SELECT kr_id,
                  COUNT(*) AS total,
                  SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done
           FROM okr_kr_initiatives
           WHERE kr_id IN (${ph}) AND parent_id IS NULL
           GROUP BY kr_id`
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
        tidak_berlaku: krTidakBerlaku(kr),
        initiatives_total: ini.total,
        initiatives_done: ini.done,
        checkins_count: weeks.length,
        checkins_weeks: weeks,
      };
    });
  }

  // 6. Daftar workspace & list untuk modal tambah tugas cepat + pengumuman aktif
  const workspacesLists = ambilWorkspaceDanList(req.user);
  const announcements = ambilPengumumanUntukUser(req.user, today);

  res.json({
    today,
    period,
    announcements,
    can_manage_announcements: bolehKelolaPengumuman(req.user),
    tasks,
    agendas,
    performance,
    key_results: keyResults,
    active_krs: activeKrs,
    task_metrics: taskMetrics,
    workspaces_lists: workspacesLists,
  });
});


export default router;
