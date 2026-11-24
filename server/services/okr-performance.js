/**
 * Perhitungan Rangking Performa anggota untuk satu periode OKR bulanan.
 *
 * Dipakai bersama oleh endpoint internal (/api/okr/dashboard/performance)
 * dan endpoint publik landing page (/api/public/okr-performance) supaya
 * angka keduanya tidak pernah berbeda.
 */
import { persenKR, persenKRmentah } from "./okr-tipe.js";
import { db } from "../db/connection.js";

export function buildPerformanceRankings(periodId, { userId = null } = {}) {
  if (!periodId) {
    return {
      rankings: [],
      average: 0,
      period_id: null,
      total_users: 0,
      status_distribution: {},
    };
  }

  const keyResults = db
    .prepare(
      `SELECT
         kr.*,
         obj.owner_id as objective_owner_id,
         GROUP_CONCAT(DISTINCT a.member_id) as assignee_ids
       FROM okr_key_results kr
       JOIN okr_objectives obj ON kr.objective_id = obj.id
       LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
       WHERE obj.period_id = ?
       GROUP BY kr.id`
    )
    .all(periodId);

  const members = db
    .prepare(
      `SELECT m.id, m.name, m.short, m.color, m.division_id, d.name as division_name
       FROM members m
       LEFT JOIN divisions d ON m.division_id = d.id
       WHERE m.is_bot = 0 AND COALESCE(m.is_external, 0) = 0`
    )
    .all();

  const memberMap = {};
  members.forEach((m) => {
    memberMap[m.id] = m;
  });

  const userPerformance = {};

  keyResults.forEach((kr) => {
    const assigneeIds = kr.assignee_ids ? String(kr.assignee_ids).split(",") : [];
    // Satu sumber aturan dengan monitoring & raport (termasuk tipe waktu:
    // target hari / realisasi hari).
    const percentResult = persenKRmentah(kr) / 100;
    const percentFinal = persenKR(kr) / 100;

    const bobot = Number(kr.bobot) || 1;
    const totalSkor = percentFinal * bobot;

    assigneeIds.forEach((assigneeId) => {
      if (!assigneeId) return;
      if (userId && assigneeId !== userId) return;

      const member = memberMap[assigneeId];
      if (!member) return;

      if (!userPerformance[assigneeId]) {
        userPerformance[assigneeId] = {
          user_id: assigneeId,
          user_name: member.name,
          user_short: member.short,
          user_color: member.color,
          division_name: member.division_name,
          total_bobot: 0,
          total_skor: 0,
          key_results: [],
        };
      }

      userPerformance[assigneeId].total_bobot += bobot;
      userPerformance[assigneeId].total_skor += totalSkor;
      userPerformance[assigneeId].key_results.push({
        ...kr,
        percent_result: percentResult * 100,
        percent_final: percentFinal * 100,
        total_skor: totalSkor,
      });
    });
  });

  const thresholds = db
    .prepare("SELECT * FROM performance_thresholds ORDER BY min_percent")
    .all();

  const rankings = Object.values(userPerformance)
    .map((up) => {
      const performancePercent =
        up.total_bobot > 0 ? (up.total_skor / up.total_bobot) * 100 : 0;

      let status = thresholds[0];
      for (const t of thresholds) {
        if (performancePercent >= t.min_percent && performancePercent <= t.max_percent) {
          status = t;
          break;
        }
      }

      return {
        ...up,
        performance_percent: performancePercent,
        status: status.status,
        status_label: status.label,
        status_color: status.color,
      };
    })
    .sort((a, b) => b.performance_percent - a.performance_percent);

  const average = rankings.length
    ? rankings.reduce((sum, r) => sum + r.performance_percent, 0) / rankings.length
    : 0;

  const statusDistribution = {};
  thresholds.forEach((t) => {
    statusDistribution[t.status] = {
      label: t.label,
      color: t.color,
      count: 0,
    };
  });
  rankings.forEach((r) => {
    if (statusDistribution[r.status]) statusDistribution[r.status].count += 1;
  });

  return {
    rankings,
    average,
    period_id: periodId,
    total_users: rankings.length,
    status_distribution: statusDistribution,
  };
}

/** Filter anggota yang benar-benar punya progres (untuk tampilan publik). */
export function punyaProgres(r) {
  return (
    Number(r?.performance_percent) > 0 ||
    (Array.isArray(r?.key_results) &&
      r.key_results.some((k) => Number(k.qty_result) > 0))
  );
}
