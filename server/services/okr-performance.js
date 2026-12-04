/**
 * Perhitungan Rangking Performa anggota untuk satu periode OKR bulanan.
 *
 * Dipakai bersama oleh endpoint internal (/api/okr/dashboard/performance)
 * dan endpoint publik landing page (/api/public/okr-performance) supaya
 * angka keduanya tidak pernah berbeda.
 */
import { persenKR, persenKRmentah, krTidakBerlaku, krBerlaku } from "./okr-tipe.js";
import { db } from "../db/connection.js";
import { adalahDireksi, SYARAT_BUKAN_DIREKSI } from "../lib/direksi.js";

/**
 * Direksi (role 'bod' / level 'Direksi') tidak ikut klasemen, tetapi nilai
 * pribadinya tetap dihitung saat membuka profil/raport miliknya sendiri.
 */


export function buildPerformanceRankings(periodId, { userId = null, sertakanDireksi = false } = {}) {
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
       WHERE m.is_bot = 0 AND COALESCE(m.is_external, 0) = 0
         ${userId ? "" : "AND COALESCE(m.is_active, 1) = 1"}
         ${sertakanDireksi || adalahDireksi(db, userId) ? "" : `AND ${SYARAT_BUKAN_DIREKSI}`}`
    )
    .all();

  const memberMap = {};
  members.forEach((m) => {
    memberMap[m.id] = m;
  });

  const userPerformance = {};

  keyResults.forEach((kr) => {
    const assigneeIds = kr.assignee_ids ? String(kr.assignee_ids).split(",") : [];
    // KR bertarget 0 = tidak berlaku (N/A): tetap ditampilkan di raport
    // dengan tanda "—", tetapi bobot & skornya tidak dihitung.
    const tidakBerlaku = krTidakBerlaku(kr);
    // Satu sumber aturan dengan monitoring & raport (termasuk tipe waktu:
    // target hari / realisasi hari).
    const percentResult = tidakBerlaku ? 0 : persenKRmentah(kr) / 100;
    const percentFinal = tidakBerlaku ? 0 : persenKR(kr) / 100;

    const bobot = tidakBerlaku ? 0 : Number(kr.bobot) || 1;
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
        tidak_berlaku: tidakBerlaku,
      });
    });
  });

  // --- Objective: leader & assignee juga mendapat nilai objective ---
  // Nilai objective = rata-rata sederhana capaian seluruh key result-nya
  // (sama dengan angka utama di dashboard). Tidak dijumlahkan ke total skor
  // performa karena KR-nya sudah dihitung; ini informasi capaian, bukan
  // komponen ganda.
  const daftarObjective = db
    .prepare(
      `SELECT o.id, o.name, o.leader_id, o.bobot, o.qty_target, o.qty_result,
              o.tipe_okr, o.capping_point,
              (SELECT GROUP_CONCAT(a.member_id) FROM okr_objective_assignees a
                WHERE a.objective_id = o.id) AS assignee_ids
         FROM okr_objectives o
        WHERE o.period_id = ?`
    )
    .all(periodId);

  const krPerObjective = {};
  keyResults.forEach((kr) => {
    (krPerObjective[kr.objective_id] = krPerObjective[kr.objective_id] || []).push(kr);
  });

  const objectiveUntuk = (memberId) => {
    const hasil = [];
    daftarObjective.forEach((o) => {
      const assignees = o.assignee_ids ? String(o.assignee_ids).split(",") : [];
      const peran = o.leader_id === memberId ? "leader" : assignees.includes(memberId) ? "assignee" : null;
      if (!peran) return;
      const daftarKr = krPerObjective[o.id] || [];
      // Rumus Objective:
      // - result  = jumlah qty_result seluruh KR turunannya
      // - %result = rata-rata %result KR turunannya
      const sumResult = daftarKr.length
        ? Math.round(daftarKr.reduce((n, kr) => n + (Number(kr.qty_result) || 0), 0) * 100) / 100
        : Number(o.qty_result) || 0;
      const qtyTarget = Number(o.qty_target) || 0;
      // %result = rata-rata % final KR turunan yang BERLAKU (pakai tipe OKR +
      // capping, sama dengan dashboard & Master OKR). KR bertarget 0 (N/A)
      // dilewati; bila seluruh KR-nya N/A, objective ikut N/A.
      const krAktif = krBerlaku(daftarKr);
      const tidakBerlaku = daftarKr.length ? krAktif.length === 0 : krTidakBerlaku(o);
      const objPercentResult = tidakBerlaku
        ? 0
        : krAktif.length
          ? Math.round((krAktif.reduce((n, kr) => n + persenKR(kr), 0) / krAktif.length) * 100) / 100
          : persenKR(o);
      const bobot = tidakBerlaku ? 0 : Number(o.bobot) || 1;
      const monitoring = daftarKr.some((kr) => String(kr.monitoring || "").toLowerCase() === "problem")
        ? "problem"
        : "on track";
      hasil.push({
        id: o.id,
        name: o.name,
        peran,
        qty_target: qtyTarget,
        qty_result: sumResult,
        percent_result: objPercentResult,
        percent: objPercentResult,
        bobot,
        skor: Math.round((objPercentResult / 100) * bobot * 10000) / 10000,
        monitoring,
        jumlah_kr: daftarKr.length,
        tidak_berlaku: tidakBerlaku,
      });
    });
    return hasil;
  };

  // Anggota yang mengampu objective (leader/assignee) ikut dihitung bobot & skornya di raport.
  members.forEach((m) => {
    if (userId && m.id !== userId) return;
    const objectives = objectiveUntuk(m.id);
    if (!objectives.length) return;
    if (!userPerformance[m.id]) {
      userPerformance[m.id] = {
        user_id: m.id,
        user_name: m.name,
        user_short: m.short,
        user_color: m.color,
        division_name: m.division_name,
        total_bobot: 0,
        total_skor: 0,
        key_results: [],
      };
    }
    userPerformance[m.id].objectives = objectives;
    userPerformance[m.id].total_bobot += objectives.reduce((n, o) => n + o.bobot, 0);
    userPerformance[m.id].total_skor += objectives.reduce((n, o) => n + o.skor, 0);
  });

  // Pemilik KR yang juga mengampu objective (jika belum diproses di atas).
  Object.values(userPerformance).forEach((up) => {
    if (up.objectives) return;
    const objectives = objectiveUntuk(up.user_id);
    if (objectives.length) {
      up.objectives = objectives;
      up.total_bobot += objectives.reduce((n, o) => n + o.bobot, 0);
      up.total_skor += objectives.reduce((n, o) => n + o.skor, 0);
    }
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
        status_consequence: status.consequence || null,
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
