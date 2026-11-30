// OKR Performance System Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireAdmin, requireAdminOrHr, requireAdminOrHrOrPermission, requireHrOrHelpdesk, requireOKRMonthlyEdit, requireOKRManage, requireOKRResultEdit, restructureStatus, requirePermission } from "../middleware/auth.js";
import { kirimRaportPeriode } from "../services/okr-raport.js";
import { resolveActivePeriod, buildActiveDashboard, buildTrend } from "../services/okr-dashboard.js";
import { buildPerformanceRankings, punyaProgres } from "../services/okr-performance.js";

/**
 * Simpan daftar assignee objective (ganti total). `assignee_ids` undefined =
 * jangan diubah; array kosong = kosongkan.
 */
function simpanAssigneeObjective(objectiveId, assigneeIds) {
  if (!Array.isArray(assigneeIds)) return;
  const idAnggota = [...new Set(assigneeIds.filter(Boolean))];
  db.prepare("DELETE FROM okr_objective_assignees WHERE objective_id = ?").run(objectiveId);
  const tambah = db.prepare(
    "INSERT OR IGNORE INTO okr_objective_assignees (objective_id, member_id) VALUES (?, ?)"
  );
  idAnggota.forEach((memberId) => tambah.run(objectiveId, memberId));
}
import { normalisasiKR, persenKR, persenKRmentah } from "../services/okr-tipe.js";
import { createNotification } from "./notifications.js";
import { recordLog } from "../db/activity.js";

const MONTHS_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli",
  "Agustus","September","Oktober","November","Desember"];

// Terima nomor (1-12) atau nama bulan Indonesia.
function monthIndexOf(value) {
  if (typeof value === "number" && value >= 1 && value <= 12) return value;
  const i = MONTHS_ID.indexOf(String(value || "").trim());
  return i >= 0 ? i + 1 : 0;
}

function monthRange(year, monthIndex) {
  const start = `${year}-${String(monthIndex).padStart(2, "0")}-01`;
  const lastDay = new Date(year, monthIndex, 0).getDate();
  return { start, due: `${year}-${String(monthIndex).padStart(2, "0")}-${lastDay}` };
}

const router = Router();

// ---- Kunci periode yang sudah lewat ----
// Periode dianggap terkunci bila tanggal selesainya sudah lewat dan belum
// dibuka paksa. Hanya Helpdesk yang boleh membuka.
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function isLocked(row) {
  if (!row) return false;
  if (Number(row.is_unlocked) === 1) return false;
  return String(row.due_date || "") < todayISO();
}

function isSuperAdmin(user) {
  // Helpdesk adalah kasta tertinggi (satu-satunya level "admin").
  if (!user) return false;
  return !!(user.is_admin || user.role === "helpdesk");
}

/** Revenue tahunan = jumlah revenue seluruh bulan di tahun itu. */
function syncYearlyRevenue(yearlyPeriodId) {
  if (!yearlyPeriodId) return;
  db.prepare(
    `UPDATE okr_yearly_periods
     SET revenue_target = (SELECT COALESCE(SUM(revenue_target), 0)
                           FROM okr_periods WHERE yearly_period_id = ?),
         revenue_actual = (SELECT COALESCE(SUM(revenue_actual), 0)
                           FROM okr_periods WHERE yearly_period_id = ?)
     WHERE id = ?`
  ).run(yearlyPeriodId, yearlyPeriodId, yearlyPeriodId);
}

// ============================================================
// OKR PERIODS
// ============================================================

router.get("/api/okr/periods", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    // Urut berdasarkan start_date, bukan nama bulan (TEXT) yang urutannya
    // alfabetis dan salah (Agustus < Juli < September).
    const periods = db.prepare(`
      SELECT p.*, y.id AS yearly_id, y.name AS yearly_name, y.year AS yearly_year
      FROM okr_periods p
      LEFT JOIN okr_yearly_periods y ON y.id = p.yearly_period_id
      ORDER BY p.year DESC, p.start_date DESC
    `).all();
    res.json(periods.map((p) => ({ ...p, is_locked: isLocked(p) })));
  });

  // Hierarki: tiap periode tahunan berisi periode bulanan miliknya.
  router.get("/api/okr/periods/grouped", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    const yearly = db.prepare("SELECT * FROM okr_yearly_periods ORDER BY year DESC").all();
    const months = db.prepare("SELECT * FROM okr_periods ORDER BY start_date DESC").all();

    const perInduk = new Map();
    const tanpaInduk = [];
    for (const m of months) {
      if (m.yearly_period_id) {
        if (!perInduk.has(m.yearly_period_id)) perInduk.set(m.yearly_period_id, []);
        perInduk.get(m.yearly_period_id).push(m);
      } else {
        tanpaInduk.push(m);
      }
    }

    const groups = yearly.map((y) => {
      const bulan = (perInduk.get(y.id) || []).map((m) => ({ ...m, is_locked: isLocked(m) }));
      // Revenue tahunan selalu hasil penjumlahan revenue bulanan.
      const totalRevenue = bulan.reduce((t, m) => t + (Number(m.revenue_target) || 0), 0);
      const totalAktual = bulan.reduce((t, m) => t + (Number(m.revenue_actual) || 0), 0);
      return {
        ...y,
        revenue_target: totalRevenue,
        revenue_actual: totalAktual,
        revenue_bulanan_total: totalRevenue,
        jumlah_bulan: bulan.length,
        is_locked: isLocked(y),
        months: bulan,
      };
    });

    // Jaga-jaga: periode bulanan yang belum tersambung tetap tampil.
    const yatimPerYear = new Map();
    for (const m of tanpaInduk) {
      if (!yatimPerYear.has(m.year)) yatimPerYear.set(m.year, []);
      yatimPerYear.get(m.year).push(m);
    }
    for (const [year, list] of yatimPerYear) {
      groups.push({
        id: null,
        name: `OKR Tahunan ${year}`,
        year,
        status: "active",
        revenue_target: list.reduce((t, m) => t + (Number(m.revenue_target) || 0), 0),
        revenue_actual: list.reduce((t, m) => t + (Number(m.revenue_actual) || 0), 0),
        months: list.map((m) => ({ ...m, is_locked: isLocked(m) })),
        is_locked: false,
        orphan: true,
      });
    }

    res.json(groups);
  });

  /**
  /**
   * GET /api/public/okr-summary
   * Ringkasan dashboard untuk halaman publik (tanpa login). Memakai service
   * yang sama dengan dashboard internal, jadi angkanya selalu identik dengan
   * periode OKR yang sedang aktif.
   */
  router.get("/api/public/okr-summary", (req, res) => {
    try {
      res.json(buildActiveDashboard());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /**
   * GET /api/public/okr-performance
   * Rangking performa periode aktif untuk landing page. Hanya memuat nama,
   * divisi, skor, dan status — tanpa data KR per anggota.
   */
  router.get("/api/public/okr-performance", (req, res) => {
    try {
      const period = resolveActivePeriod();
      if (!period) return res.json({ period: null, average: 0, rankings: [] });

      const hasil = buildPerformanceRankings(period.id);
      const rankings = hasil.rankings
        .filter(punyaProgres)
        .map((r) => ({
          user_name: r.user_name,
          user_short: r.user_short,
          user_color: r.user_color,
          division_name: r.division_name,
          performance_percent: r.performance_percent,
          status_label: r.status_label,
          status_color: r.status_color,
        }));

      res.json({
        period: {
          id: period.id,
          name: period.name,
          month: period.month,
          year: period.year,
        },
        average: hasil.average,
        rankings,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Tren rata-rata progres — memakai service yang sama dengan landing publik
  // supaya angka di dashboard internal dan halaman publik selalu identik.
  router.get("/api/okr/trend", requireAuth, requirePermission("monitoring", "view"), (req, res) => {
    const batas = Math.min(12, Math.max(2, Number(req.query.batas) || 6));
    res.json({ trend: buildTrend(batas) });
  });

  router.get("/api/okr/periods/active", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    res.json(resolveActivePeriod() || null);
  });

  // Check if currently in restructure period
  router.get("/api/okr/periods/restructure-status", requireAuth, (req, res) => {
    const period = db.prepare(`
      SELECT * FROM okr_periods
      WHERE status = 'active'
      ORDER BY year DESC, month DESC
      LIMIT 1
    `).get();

    res.json({ ...restructureStatus(), period: period || null });
  });

  router.post("/api/okr/periods", requireAdminOrHrOrPermission("okr_monthly", "edit"), (req, res) => {
    const { name, month, year, start_date, due_date, yearly_period_id } = req.body || {};

    // Tahun periode bulanan SELALU mengikuti periode tahunan induknya.
    let induk = null;
    if (yearly_period_id) {
      induk = db.prepare("SELECT * FROM okr_yearly_periods WHERE id = ?").get(yearly_period_id);
      if (!induk) return res.status(400).json({ error: "Periode tahunan tidak ditemukan" });
    } else if (year) {
      induk = db.prepare("SELECT * FROM okr_yearly_periods WHERE year = ?").get(year);
      if (!induk) {
        return res.status(400).json({
          error: `Belum ada Periode Tahunan ${year}. Buat periode tahunannya dulu.`,
        });
      }
    } else {
      return res.status(400).json({ error: "Pilih periode tahunan induk" });
    }

    const mi = monthIndexOf(month);
    if (!mi) return res.status(400).json({ error: "Bulan tidak valid" });

    const tahun = induk.year;
    if (db.prepare("SELECT id FROM okr_periods WHERE year = ? AND month = ?").get(tahun, MONTHS_ID[mi - 1])) {
      return res.status(409).json({ error: `${MONTHS_ID[mi - 1]} ${tahun} sudah ada` });
    }

    const range = monthRange(tahun, mi);
    const id = "period_" + Date.now();
    db.prepare(`
      INSERT INTO okr_periods
        (id, name, month, year, start_date, due_date, status, created_at, yearly_period_id)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      id,
      name || `${MONTHS_ID[mi - 1]} ${tahun}`,
      MONTHS_ID[mi - 1],
      tahun,
      start_date || range.start,
      due_date || range.due,
      Date.now(),
      induk.id
    );

    res.json({ id, yearly_period_id: induk.id, year: tahun });
  });

  router.patch("/api/okr/periods/:id", requireAdminOrHrOrPermission("okr_monthly", "edit"), (req, res) => {
    const periode = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(req.params.id);
    if (!periode) return res.status(404).json({ error: "Periode tidak ditemukan" });

    // Periode yang sudah lewat terkunci: hanya Helpdesk yang boleh mengubah.
    const mintaBuka = req.body?.is_unlocked !== undefined;
    if ((isLocked(periode) || mintaBuka) && !isSuperAdmin(req.user)) {
      return res.status(403).json({
        error: "Periode ini sudah terlewati dan terkunci. Hanya Helpdesk yang bisa membukanya.",
      });
    }

    const { status, is_hidden, revenue_target, revenue_actual, restructure_start_date, restructure_end_date, is_unlocked } = req.body;
    const updates = [];
    const values = [];

    if (status !== undefined) {
      updates.push("status = ?");
      values.push(status);
      if (status === "closed") {
        updates.push("closed_at = ?");
        values.push(Date.now());
      }
    }

    if (is_hidden !== undefined) {
      updates.push("is_hidden = ?");
      values.push(is_hidden ? 1 : 0);
    }

    if (revenue_target !== undefined) {
      updates.push("revenue_target = ?");
      values.push(parseFloat(revenue_target) || 0);
    }

    if (revenue_actual !== undefined) {
      updates.push("revenue_actual = ?");
      values.push(parseFloat(revenue_actual) || 0);
    }

    if (restructure_start_date !== undefined) {
      updates.push("restructure_start_date = ?");
      values.push(restructure_start_date);
    }

    if (restructure_end_date !== undefined) {
      updates.push("restructure_end_date = ?");
      values.push(restructure_end_date);
    }

    if (is_unlocked !== undefined) {
      updates.push("is_unlocked = ?");
      values.push(is_unlocked ? 1 : 0);
      updates.push("unlocked_by = ?");
      values.push(is_unlocked ? req.user.id : null);
      updates.push("unlocked_at = ?");
      values.push(is_unlocked ? Date.now() : null);
    }

    if (updates.length > 0) {
      values.push(req.params.id);
      db.prepare(`UPDATE okr_periods SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

    // Revenue tahunan induk selalu = jumlah revenue bulanan.
    if (revenue_target !== undefined) syncYearlyRevenue(periode.yearly_period_id);

    res.json({ success: true });
  });

  // Endpoint khusus angka revenue (target & realisasi) satu periode.
  // Dipisah supaya jelas dan tidak tercampur field periode lain.
  router.patch(
    "/api/okr/periods/:id/revenue",
    requireAdminOrHrOrPermission("okr_monthly", "edit"),
    (req, res) => {
      const periode = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(req.params.id);
      if (!periode) return res.status(404).json({ error: "Periode tidak ditemukan" });
      if (isLocked(periode) && !isSuperAdmin(req.user)) {
        return res.status(403).json({
          error: "Periode ini sudah terlewati dan terkunci. Hanya Helpdesk yang bisa mengubah.",
        });
      }

      const target = req.body?.revenue_target;
      const aktual = req.body?.revenue_actual;
      if (target === undefined && aktual === undefined) {
        return res.status(400).json({ error: "Tidak ada angka revenue yang dikirim" });
      }

      const bidang = [];
      const nilai = [];
      if (target !== undefined) {
        bidang.push("revenue_target = ?");
        nilai.push(Math.max(0, parseFloat(target) || 0));
      }
      if (aktual !== undefined) {
        bidang.push("revenue_actual = ?");
        nilai.push(parseFloat(aktual) || 0);
      }
      nilai.push(req.params.id);
      db.prepare(`UPDATE okr_periods SET ${bidang.join(", ")} WHERE id = ?`).run(...nilai);
      syncYearlyRevenue(periode.yearly_period_id);

      const sesudah = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(req.params.id);
      res.json({
        success: true,
        revenue_target: Number(sesudah.revenue_target) || 0,
        revenue_actual: Number(sesudah.revenue_actual) || 0,
      });
    }
  );

  // ============================================================
  // OKR OBJECTIVES
  // ============================================================

  router.get("/api/okr/objectives", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    const { period_id } = req.query;

    let query = `
      SELECT o.*,
        m.name as owner_name, m.short as owner_short, m.color as owner_color,
        lm.name as leader_name, lm.short as leader_short, lm.color as leader_color,
        (SELECT GROUP_CONCAT(a.member_id) FROM okr_objective_assignees a WHERE a.objective_id = o.id) as assignee_ids
      FROM okr_objectives o
      LEFT JOIN members m ON o.owner_id = m.id
      LEFT JOIN members lm ON o.leader_id = lm.id
    `;

    const params = [];
    if (period_id) {
      query += " WHERE o.period_id = ?";
      params.push(period_id);
    }

    query += " ORDER BY o.created_at DESC";

    const objectives = db.prepare(query).all(...params).map((o) => ({
      ...o,
      assignee_ids: o.assignee_ids ? String(o.assignee_ids).split(",") : [],
      assignees: o.assignee_ids
        ? db
            .prepare(
              `SELECT m.id, m.name, m.short, m.color FROM okr_objective_assignees a
                 JOIN members m ON m.id = a.member_id
                WHERE a.objective_id = ? ORDER BY m.name`
            )
            .all(o.id)
        : [],
    }));
    res.json(objectives);
  });

  router.post("/api/okr/objectives", requireOKRMonthlyEdit, (req, res) => {
    const { name, description, owner_id, period_id, leader_id, assignee_ids, bobot, qty_target, qty_result, tipe_okr, capping_point } = req.body;
    const id = "obj_" + Date.now() + Math.random().toString(36).slice(2, 6);
    const now = Date.now();

    db.transaction(() => {
      db.prepare(`
        INSERT INTO okr_objectives
          (id, name, description, owner_id, leader_id, period_id, created_at,
           bobot, qty_target, qty_result, tipe_okr, capping_point)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, name, description || null, owner_id || null, leader_id || null, period_id || null, now,
        Number(bobot) || 1, Number(qty_target) || 0, Number(qty_result) || 0,
        tipe_okr || "Kuantitas", capping_point || "unlimited"
      );
      simpanAssigneeObjective(id, assignee_ids);
    })();

    res.json({ id });
  });

  router.patch("/api/okr/objectives/:id", requireOKRManage, (req, res) => {
    const { name, description, owner_id, leader_id, assignee_ids, bobot, qty_target, qty_result, tipe_okr, capping_point } = req.body;
    const updates = [];
    const values = [];

    if (name !== undefined) { updates.push("name = ?"); values.push(name); }
    if (description !== undefined) { updates.push("description = ?"); values.push(description); }
    if (owner_id !== undefined) { updates.push("owner_id = ?"); values.push(owner_id); }
    if (leader_id !== undefined) { updates.push("leader_id = ?"); values.push(leader_id || null); }
    if (bobot !== undefined) { updates.push("bobot = ?"); values.push(Number(bobot) || 1); }
    if (qty_target !== undefined) { updates.push("qty_target = ?"); values.push(Number(qty_target) || 0); }
    if (qty_result !== undefined) { updates.push("qty_result = ?"); values.push(Number(qty_result) || 0); }
    if (tipe_okr !== undefined) { updates.push("tipe_okr = ?"); values.push(tipe_okr); }
    if (capping_point !== undefined) { updates.push("capping_point = ?"); values.push(capping_point); }

    db.transaction(() => {
      if (updates.length > 0) {
        values.push(req.params.id);
        db.prepare(`UPDATE okr_objectives SET ${updates.join(", ")} WHERE id = ?`).run(...values);
      }
      if (assignee_ids !== undefined) simpanAssigneeObjective(req.params.id, assignee_ids);
    })();

    res.json({ success: true });
  });

  router.delete("/api/okr/objectives/:id", requireOKRMonthlyEdit, (req, res) => {
    db.prepare("DELETE FROM okr_objectives WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // ============================================================
  // OKR KEY RESULTS
  // ============================================================

  router.get("/api/okr/key-results", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    const { objective_id, period_id, assignee_id, user_id } = req.query;

    let query = `
      SELECT kr.*,
        obj.name as objective_name, obj.period_id,
        leader.name as leader_name, leader.short as leader_short, leader.color as leader_color,
        GROUP_CONCAT(DISTINCT a.member_id) as assignee_ids,
        GROUP_CONCAT(DISTINCT m.name) as assignee_names,
        GROUP_CONCAT(DISTINCT m.short) as assignee_shorts,
        GROUP_CONCAT(DISTINCT m.color) as assignee_colors
      FROM okr_key_results kr
      LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
      LEFT JOIN members leader ON kr.leader_id = leader.id
      LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
      LEFT JOIN members m ON a.member_id = m.id
    `;

    const conditions = [];
    const params = [];

    if (objective_id) {
      conditions.push("kr.objective_id = ?");
      params.push(objective_id);
    }

    if (period_id) {
      conditions.push("obj.period_id = ?");
      params.push(period_id);
    }

    // Support both assignee_id and user_id parameters
    if (assignee_id || user_id) {
      conditions.push("a.member_id = ?");
      params.push(assignee_id || user_id);
    }

    if (conditions.length > 0) {
      query += " WHERE " + conditions.join(" AND ");
    }

    query += " GROUP BY kr.id ORDER BY kr.created_at";

    const keyResults = db.prepare(query).all(...params).map(kr => {
      const assigneeIds = kr.assignee_ids ? kr.assignee_ids.split(',') : [];
      const assigneeNames = kr.assignee_names ? kr.assignee_names.split(',') : [];
      const assigneeShorts = kr.assignee_shorts ? kr.assignee_shorts.split(',') : [];
      const assigneeColors = kr.assignee_colors ? kr.assignee_colors.split(',') : [];

      return {
        ...kr,
        assignee_ids: assigneeIds,
        assignees: assigneeIds.map((id, i) => ({
          id,
          name: assigneeNames[i] || '',
          short: assigneeShorts[i] || '',
          color: assigneeColors[i] || '#888'
        })),
        // Legacy fields
        assignee_id: assigneeIds[0] || null,
        assignee_name: assigneeNames[0] || null,
        assignee_short: assigneeShorts[0] || null,
        assignee_color: assigneeColors[0] || null
      };
    });

    res.json(keyResults);
  });

  // Get my assigned key results
  router.get("/api/okr/key-results/my-assigned", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    const userId = req.user.id;

    const keyResults = db.prepare(`
      SELECT kr.*,
        o.name as objective_name,
        p.name as period_name, p.month, p.year,
        l.name as leader_name, l.short as leader_short, l.color as leader_color,
        GROUP_CONCAT(DISTINCT a.id) as assignee_ids,
        GROUP_CONCAT(DISTINCT a.name) as assignee_names,
        GROUP_CONCAT(DISTINCT a.short) as assignee_shorts,
        GROUP_CONCAT(DISTINCT a.color) as assignee_colors
      FROM okr_key_results kr
      LEFT JOIN okr_objectives o ON kr.objective_id = o.id
      LEFT JOIN okr_periods p ON o.period_id = p.id
      LEFT JOIN members l ON kr.leader_id = l.id
      LEFT JOIN okr_kr_assignees ka ON kr.id = ka.kr_id
      LEFT JOIN members a ON ka.member_id = a.id
      WHERE ka.member_id = ?
      GROUP BY kr.id
      ORDER BY kr.created_at DESC
    `).all(userId).map(kr => {
      const assigneeIds = kr.assignee_ids ? kr.assignee_ids.split(',') : [];
      const assigneeNames = kr.assignee_names ? kr.assignee_names.split(',') : [];
      const assigneeShorts = kr.assignee_shorts ? kr.assignee_shorts.split(',') : [];
      const assigneeColors = kr.assignee_colors ? kr.assignee_colors.split(',') : [];

      return {
        ...kr,
        assignee_ids: assigneeIds,
        assignees: assigneeIds.map((id, i) => ({
          id,
          name: assigneeNames[i] || '',
          short: assigneeShorts[i] || '',
          color: assigneeColors[i] || '#888'
        }))
      };
    });

    res.json(keyResults);
  });

  router.post("/api/okr/key-results", requireOKRManage, (req, res) => {
    req.body = normalisasiKR(req.body);
    const {
      objective_id, name, leader_id, assignee_id, assignee_ids, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_target_w2, qty_result, monitoring,
      approval_status, restructure_approval, catatan, note, capping_point,
      checklist, durasi_hari
    } = req.body;

    console.log("[CREATE KR] assignee_ids received:", assignee_ids, "Type:", typeof assignee_ids, "IsArray:", Array.isArray(assignee_ids));

    const id = "kr_" + Date.now() + Math.random().toString(36).slice(2, 6);
    const now = Date.now();

    db.prepare(`
      INSERT INTO okr_key_results (
        id, objective_id, name, leader_id, assignee_id, start_date, due_date,
        bobot, tipe_okr, qty_target, qty_target_w2, qty_result, monitoring,
        approval_status, restructure_approval, catatan, note, capping_point,
        checklist, durasi_hari, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, objective_id, name,
      leader_id || null, assignee_id || null,
      start_date || null, due_date || null,
      bobot || 1, tipe_okr || "Kuantitas",
      qty_target || 0, qty_target_w2 || 0, qty_result || 0,
      monitoring || "kick off",
      approval_status || "diajukan",
      restructure_approval || null,
      catatan || null, note || null,
      capping_point || "unlimited",
      checklist ? (typeof checklist === "string" ? checklist : JSON.stringify(checklist)) : null,
      Number(durasi_hari) || 0,
      now
    );

    // Insert assignees into join table and send notifications
    const assigneeList = Array.isArray(assignee_ids) ? assignee_ids : (assignee_id ? [assignee_id] : []);
    console.log("[CREATE KR] assigneeList to insert:", assigneeList);

    if (assigneeList.length > 0) {
      const insertAssignee = db.prepare("INSERT OR IGNORE INTO okr_kr_assignees (kr_id, member_id) VALUES (?, ?)");
      assigneeList.forEach((memberId, index) => {
        console.log("[CREATE KR] Inserting assignee", index, ":", memberId);
        insertAssignee.run(id, memberId);

        // Send notification to assignee
        if (memberId && req.user && memberId !== req.user.id) {
          const objective = db.prepare("SELECT name FROM okr_objectives WHERE id = ?").get(objective_id);
          createNotification(
            memberId,
            'okr_assigned',
            'Key Result Baru Ditugaskan',
            `Anda ditugaskan ke Key Result "${name}" dalam Objective "${objective?.name || 'Unknown'}"`,
            `okr:${id}`
          );
        }
      });
    }

    res.json({ id });
  });

  router.patch("/api/okr/key-results/:id", requireOKRResultEdit, (req, res) => {
    const allowedFields = [
      "name", "leader_id", "assignee_id", "start_date", "due_date",
      "bobot", "tipe_okr", "qty_target", "qty_target_w2", "qty_result",
      "monitoring", "approval_status", "restructure_approval", "catatan", "note", "capping_point",
      "checklist", "durasi_hari"
    ];

    // Get KR info for logging
    const kr = db.prepare(`
      SELECT kr.name, obj.name as objective_name
      FROM okr_key_results kr
      LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
      WHERE kr.id = ?
    `).get(req.params.id);

    // Get old assignees before update
    const oldAssignees = db.prepare(`
      SELECT member_id FROM okr_kr_assignees WHERE kr_id = ?
    `).all(req.params.id).map(a => a.member_id);

    const updates = [];
    const values = [];

    // Ambil data terkini untuk validasi tipe (dipakai walau tipe tidak diubah).
    const kini = db.prepare("SELECT * FROM okr_key_results WHERE id = ?").get(req.params.id) || {};
    const tipeKini = String(kini.tipe_okr || "").toLowerCase();

    // Tipe 1 Atau 0: target maksimal 1 dan hasil hanya 0/1.
    if (req.body.tipe_okr === undefined && (tipeKini === "1 atau 0" || tipeKini === "biner")) {
      if (req.body.qty_target !== undefined) req.body.qty_target = 1;
      if (req.body.qty_result !== undefined) req.body.qty_result = Number(req.body.qty_result) >= 1 ? 1 : 0;
    }

    // Bila tipe ikut diubah, normalisasi target/hasil/capping sesuai tipe.
    if (req.body.tipe_okr !== undefined) {
      const gabungan = normalisasiKR({ ...kini, ...req.body });
      req.body.tipe_okr = gabungan.tipe_okr;
      req.body.capping_point = gabungan.capping_point;
      if (req.body.qty_target === undefined) req.body.qty_target = gabungan.qty_target;
      if (req.body.qty_result === undefined) req.body.qty_result = gabungan.qty_result;
    }

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        let nilai = req.body[field];
        // checklist disimpan sebagai JSON string
        if (field === "checklist" && nilai !== null && typeof nilai !== "string") {
          nilai = JSON.stringify(nilai);
        }
        values.push(nilai);
      }
    });


  // Restrukturisasi: perubahan struktur OKR saat jendela restrukturisasi
  // ditandai "restructured" agar bisa diaudit setelahnya.
  const BIDANG_STRUKTUR = [
    "name", "leader_id", "assignee_id", "assignee_ids", "start_date", "due_date",
    "bobot", "tipe_okr", "qty_target", "capping_point", "checklist", "durasi_hari"
  ];
  const ubahStruktur = BIDANG_STRUKTUR.some((f) => req.body[f] !== undefined);
  const sudahDitandai =
    req.body.restructure_approval !== undefined || !!kini.restructure_approval;
  if (ubahStruktur && !sudahDitandai && restructureStatus().isRestructurePeriod) {
    updates.push("restructure_approval = ?");
    values.push("restructured");
  }

    if (updates.length > 0) {
      values.push(req.params.id);
      db.prepare(`UPDATE okr_key_results SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

    // Update assignees in join table
    if (req.body.assignee_ids !== undefined) {
      db.prepare("DELETE FROM okr_kr_assignees WHERE kr_id = ?").run(req.params.id);

      const assigneeList = req.body.assignee_ids || [];
      if (assigneeList.length > 0) {
        const insertAssignee = db.prepare("INSERT OR IGNORE INTO okr_kr_assignees (kr_id, member_id) VALUES (?, ?)");
        assigneeList.forEach(memberId => {
          insertAssignee.run(req.params.id, memberId);

          // Send notification to newly added assignees only
          if (memberId && req.user && memberId !== req.user.id && !oldAssignees.includes(memberId)) {
            createNotification(
              memberId,
              'okr_assigned',
              'Key Result Baru Ditugaskan',
              `Anda ditugaskan ke Key Result "${kr.name}" dalam Objective "${kr.objective_name || 'Unknown'}"`,
              `okr:${req.params.id}`
            );
          }
        });
      }
    }

    // Log activity
    if (updates.length > 0 || req.body.assignee_ids !== undefined) {
      recordLog({
        actorId: req.user.id,
        action: "update",
        entityType: "okr_monthly",
        entityId: req.params.id,
        entityName: kr?.name || "Key Result",
        summary: `Mengubah Key Result Bulanan: ${kr?.name || "Unknown"}`
      });
    }

    res.json({ success: true });
  });

  router.delete("/api/okr/key-results/:id", requireOKRManage, (req, res) => {
    db.prepare("DELETE FROM okr_key_results WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // ============================================================
  // DASHBOARD - PERFORMANCE METRICS
  // ============================================================

  // Kirim raport OKR ke seluruh anggota yang terdaftar pada periode (HR/helpdesk).
  router.post("/api/okr/raport/kirim", requireAuth, requireAdminOrHrOrPermission("raport_okr", "send"), async (req, res) => {
    try {
      const hasil = await kirimRaportPeriode({
        periodeId: req.body?.period_id,
        pengirim: req.user,
        anggotaId: req.body?.member_id || null,
        cookieHeader: req.headers.cookie || "",
      });
      recordLog({
        actorId: req.user.id,
        action: "create",
        entityType: "okr_raport",
        entityId: hasil.periode?.id || "",
        entityName: `Raport ${hasil.periode?.nama || ""}`,
        summary: `Mengirim raport OKR ke ${hasil.total} anggota (${hasil.dilewati.length} dilewati)`,
      });
      res.json(hasil);
    } catch (e) {
      console.error("[raport] gagal kirim:", e);
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  router.get("/api/okr/dashboard/performance", requireAuth, requirePermission("monitoring", "view"), (req, res) => {
    const { period_id, user_id } = req.query;
    if (!period_id) return res.status(400).json({ error: "period_id required" });
    res.json(buildPerformanceRankings(period_id, { userId: user_id || null }));
  });

  // ============================================================
  // PERFORMANCE THRESHOLDS
  // ============================================================

  router.get("/api/okr/thresholds", requireAuth, requirePermission("monitoring", "view"), (req, res) => {
    const thresholds = db.prepare(`
      SELECT * FROM performance_thresholds
      ORDER BY min_percent
    `).all();
    res.json(thresholds);
  });

  router.patch("/api/okr/thresholds/:id", requirePermission("settings", "edit"), (req, res) => {
    const { min_percent, max_percent, label, consequence } = req.body;
    const updates = [];
    const values = [];

    if (min_percent !== undefined) { updates.push("min_percent = ?"); values.push(min_percent); }
    if (max_percent !== undefined) { updates.push("max_percent = ?"); values.push(max_percent); }
    if (label !== undefined) { updates.push("label = ?"); values.push(label); }
    if (consequence !== undefined) { updates.push("consequence = ?"); values.push(consequence || null); }

    if (updates.length > 0) {
      values.push(req.params.id);
      db.prepare(`UPDATE performance_thresholds SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

    res.json({ success: true });
  });

  // ============================================================
  // KEY RESULT DETAIL: CHECK-IN MINGGUAN (M1–M4) & INITIATIVES
  // ============================================================

  router.get("/api/okr/key-results/:id/detail", requireAuth, (req, res) => {
    const kr = db.prepare(`
      SELECT kr.*,
        obj.name AS objective_name,
        obj.period_id AS period_id,
        p.name AS period_name,
        p.year AS period_year
      FROM okr_key_results kr
      JOIN okr_objectives obj ON kr.objective_id = obj.id
      LEFT JOIN okr_periods p ON obj.period_id = p.id
      WHERE kr.id = ?
    `).get(req.params.id);

    if (!kr) return res.status(404).json({ error: "Key Result tidak ditemukan" });

    const checkins = db.prepare(`
      SELECT c.*, m.name AS updated_by_name, m.short AS updated_by_short, m.color AS updated_by_color
      FROM okr_kr_checkins c
      LEFT JOIN members m ON c.updated_by = m.id
      WHERE c.kr_id = ?
      ORDER BY c.week ASC
    `).all(kr.id);

    const initiatives = db.prepare(`
      SELECT t.*,
        l.name AS list_name,
        w.name AS workspace_name,
        w.color AS workspace_color,
        m.name AS assignee_name, m.short AS assignee_short
      FROM pm_tasks t
      JOIN pm_workspaces w ON t.workspace_id = w.id
      LEFT JOIN pm_lists l ON t.list_id = l.id
      LEFT JOIN members m ON t.assignee_id = m.id
      WHERE t.kr_id = ?
        AND (w.status = 'active' OR w.status IS NULL)
      ORDER BY
        CASE WHEN t.status = 'done' THEN 1 ELSE 0 END ASC,
        COALESCE(t.due_date, '9999-12-31') ASC,
        t.created_at DESC
    `).all(kr.id);

    res.json({
      kr: {
        ...kr,
        percent_result: Math.round(persenKRmentah(kr) * 100) / 100,
        percent_final: Math.round(persenKR(kr) * 100) / 100,
      },
      checkins,
      initiatives,
    });
  });

  router.post("/api/okr/key-results/:id/checkins", requireOKRResultEdit, (req, res) => {
    const kr = db.prepare("SELECT * FROM okr_key_results WHERE id = ?").get(req.params.id);
    if (!kr) return res.status(404).json({ error: "Key Result tidak ditemukan" });

    const week = parseInt(req.body?.week, 10);
    if (![1, 2, 3, 4].includes(week)) {
      return res.status(400).json({ error: "Minggu check-in harus 1, 2, 3, atau 4 (M1–M4)" });
    }

    const qtyResult = Number(req.body?.qty_result);
    if (!Number.isFinite(qtyResult)) {
      return res.status(400).json({ error: "Nilai realisasi (qty_result) tidak valid" });
    }

    const monitoring = String(req.body?.monitoring || kr.monitoring || "on track").trim();
    const note = req.body?.note !== undefined ? String(req.body.note || "").trim() : "";
    const now = Date.now();
    const cid = `ck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    db.transaction(() => {
      db.prepare(`
        INSERT INTO okr_kr_checkins (id, kr_id, week, qty_result, monitoring, note, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(kr_id, week) DO UPDATE SET
          qty_result = excluded.qty_result,
          monitoring = excluded.monitoring,
          note = excluded.note,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `).run(cid, kr.id, week, qtyResult, monitoring, note || null, req.user.id, now);

      // Sinkronkan nilai terkini KR agar monitoring & raport selalu terbaru
      db.prepare(`
        UPDATE okr_key_results
        SET qty_result = ?, monitoring = ?, note = COALESCE(?, note)
        WHERE id = ?
      `).run(qtyResult, monitoring, note || null, kr.id);
    })();

    recordLog({
      actorId: req.user.id,
      action: "update",
      entityType: "key_result",
      entityId: kr.id,
      entityName: kr.name,
      summary: `Check-in M${week} KR "${kr.name}": result=${qtyResult}, status=${monitoring}`,
    });

    const updatedKr = db.prepare("SELECT * FROM okr_key_results WHERE id = ?").get(kr.id);
    const checkins = db.prepare(`
      SELECT c.*, m.name AS updated_by_name, m.short AS updated_by_short, m.color AS updated_by_color
      FROM okr_kr_checkins c
      LEFT JOIN members m ON c.updated_by = m.id
      WHERE c.kr_id = ?
      ORDER BY c.week ASC
    `).all(kr.id);

    res.json({
      kr: {
        ...updatedKr,
        percent_result: Math.round(persenKRmentah(updatedKr) * 100) / 100,
        percent_final: Math.round(persenKR(updatedKr) * 100) / 100,
      },
      checkins,
    });
  });

  // ============================================================
  // 3-MONTH PERFORMANCE HISTORY
  // ============================================================

  router.get("/api/okr/dashboard/history", requireAuth, requirePermission("monitoring", "view"), (req, res) => {
    const { user_id } = req.query;

    // Get last 3 periods (ordered by date)
    const periods = db.prepare(`
      SELECT * FROM okr_periods
      ORDER BY year DESC, created_at DESC
      LIMIT 3
    `).all();

    const history = [];

    for (const period of periods) {
      // Get all key results for this period and user
      let query = `
        SELECT kr.*, m.name as assignee_name
        FROM okr_key_results kr
        LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
        LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
        LEFT JOIN members m ON a.member_id = m.id
        WHERE obj.period_id = ?
      `;
      const params = [period.id];

      if (user_id) {
        query += ` AND a.member_id = ?`;
        params.push(user_id);
      }

      const krs = db.prepare(query).all(...params);

      // Calculate performance for this period
      // Track KRs we've already processed to avoid double-counting when multiple assignees exist
      const processedKRs = new Set();
      const userScores = {};

      krs.forEach(row => {
        if (!row.assignee_name) return;

        // Get member_id from the join (stored in 'a.member_id' which becomes available in the row)
        // We need to query with GROUP_CONCAT instead to get proper aggregation
        const assigneeId = row.id; // This needs fixing - the join returns wrong structure
      });

      // Actually, let's rewrite this query to use GROUP_CONCAT like the other endpoints
      const krsGrouped = db.prepare(`
        SELECT kr.*,
          GROUP_CONCAT(DISTINCT a.member_id) as assignee_ids,
          GROUP_CONCAT(DISTINCT m.name) as assignee_names
        FROM okr_key_results kr
        LEFT JOIN okr_objectives obj ON kr.objective_id = obj.id
        LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
        LEFT JOIN members m ON a.member_id = m.id
        WHERE obj.period_id = ?
        GROUP BY kr.id
      `).all(period.id);

      krsGrouped.forEach(kr => {
        const assigneeIds = kr.assignee_ids ? kr.assignee_ids.split(',') : [];
        const assigneeNames = kr.assignee_names ? kr.assignee_names.split(',') : [];

        // Calculate score once per KR
        const percentResult = persenKRmentah(kr) / 100;
        const percentFinal = persenKR(kr) / 100;
        const score = percentFinal * kr.bobot;

        // Apply score to each assignee
        assigneeIds.forEach((assigneeId, i) => {
          if (!assigneeId) return;

          // Filter by user_id if specified
          if (user_id && assigneeId !== user_id) return;

          if (!userScores[assigneeId]) {
            userScores[assigneeId] = { total: 0, totalBobot: 0, name: assigneeNames[i] || '' };
          }

          userScores[assigneeId].total += score;
          userScores[assigneeId].totalBobot += kr.bobot;
        });
      });

      // Calculate average for the period
      const performances = Object.values(userScores).map(u =>
        u.totalBobot > 0 ? (u.total / u.totalBobot) * 100 : 0
      );
      const average = performances.length > 0
        ? performances.reduce((a, b) => a + b, 0) / performances.length
        : 0;

      history.push({
        period_id: period.id,
        period_name: period.name,
        month: period.month,
        year: period.year,
        average_percent: average,
      });
    }

    res.json(history);
  });

export default router;
