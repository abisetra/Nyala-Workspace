// OKR Performance System Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireAdmin, requireOKRMonthlyEdit, requireOKRManage, requireOKRResultEdit, restructureStatus, requirePermission } from "../middleware/auth.js";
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
                           FROM okr_periods WHERE yearly_period_id = ?)
     WHERE id = ?`
  ).run(yearlyPeriodId, yearlyPeriodId);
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
      return {
        ...y,
        revenue_target: totalRevenue,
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
   * Ringkasan agregat untuk halaman landing (tanpa login, tanpa data pribadi:
   * tidak ada nama anggota, email, maupun nilai individual per orang).
   */
  const hitungProgres = (list) => {
    const bobot = list.reduce((sum, k) => sum + (Number(k.bobot) || 1), 0);
    const skor = list.reduce((sum, k) => {
      const target = Number(k.qty_target) || 0;
      const hasil = Number(k.qty_result) || 0;
      if (!target) return sum;
      const pct = Math.max(0, Math.min(100, (hasil / target) * 100));
      return sum + pct * (Number(k.bobot) || 1);
    }, 0);
    return bobot ? Math.round(skor / bobot) : 0;
  };

  const statusKR = (k) => {
    const target = Number(k.qty_target) || 0;
    const hasil = Number(k.qty_result) || 0;
    if (!target) return "kosong";
    const pct = (hasil / target) * 100;
    if (pct >= 100) return "tercapai";
    if (pct >= 85) return "sehat";
    if (pct >= 60) return "perlu";
    return "berisiko";
  };

  router.get("/api/public/okr-summary", (req, res) => {
    try {
      // Utamakan periode yang mencakup tanggal hari ini; jika tidak ada,
      // pakai periode berstatus aktif terbaru.
      const hariIni = new Date().toISOString().slice(0, 10);
      const period =
        db
          .prepare(`
            SELECT id, name, month, year, start_date, due_date, revenue_target
              FROM okr_periods
             WHERE date(start_date) <= date(?) AND date(due_date) >= date(?)
             ORDER BY year DESC, month DESC
             LIMIT 1
          `)
          .get(hariIni, hariIni) ||
        // Periode terakhir yang sudah punya capaian (agar dashboard publik
        // tidak tampil kosong), lalu periode terbaru apa pun.
        db
          .prepare(`
            SELECT p.id, p.name, p.month, p.year, p.start_date, p.due_date, p.revenue_target
              FROM okr_periods p
             WHERE COALESCE(p.is_hidden, 0) = 0
               AND EXISTS (
                 SELECT 1 FROM okr_key_results kr
                   JOIN okr_objectives o ON o.id = kr.objective_id
                  WHERE o.period_id = p.id AND COALESCE(kr.qty_result, 0) > 0
               )
             ORDER BY date(p.due_date) DESC
             LIMIT 1
          `)
          .get() ||
        db
          .prepare(`
            SELECT id, name, month, year, start_date, due_date, revenue_target
              FROM okr_periods
             WHERE COALESCE(is_hidden, 0) = 0
             ORDER BY date(due_date) DESC
             LIMIT 1
          `)
          .get();

      if (!period) {
        return res.json({
          period: null,
          objectives: 0,
          keyResults: 0,
          average: 0,
          distribution: { tercapai: 0, sehat: 0, perlu: 0, berisiko: 0, kosong: 0 },
          trend: [],
          rincian: [],
          deadline: null,
        });
      }

      const objectives = db.prepare(
        "SELECT id, name, description FROM okr_objectives WHERE period_id = ? ORDER BY created_at"
      ).all(period.id);

      const krs = db.prepare(`
        SELECT kr.id, kr.objective_id, kr.name, kr.qty_target, kr.qty_result, kr.bobot,
               kr.tipe_okr, kr.due_date, kr.monitoring
          FROM okr_key_results kr
          JOIN okr_objectives o ON o.id = kr.objective_id
         WHERE o.period_id = ?
      `).all(period.id);

      const dist = { tercapai: 0, sehat: 0, perlu: 0, berisiko: 0, kosong: 0 };
      krs.forEach((kr) => {
        dist[statusKR(kr)] += 1;
      });

      const rincian = objectives.map((o) => {
        const list = krs.filter((k) => k.objective_id === o.id);
        return {
          id: o.id,
          name: o.name,
          description: o.description || "",
          percent: hitungProgres(list),
          keyResults: list.map((k) => {
            const target = Number(k.qty_target) || 0;
            const hasil = Number(k.qty_result) || 0;
            const pct = target ? Math.round(Math.max(0, Math.min(100, (hasil / target) * 100))) : 0;
            return {
              name: k.name,
              percent: pct,
              hasil,
              target,
              tipe: k.tipe_okr || "",
              status: statusKR(k),
              due_date: k.due_date || null,
            };
          }),
        };
      });

      const average = rincian.length
        ? Math.round(rincian.reduce((sum, o) => sum + o.percent, 0) / rincian.length)
        : 0;

      // Tren rata-rata progres 6 periode terakhir (termasuk periode aktif).
      const periodeLalu = db.prepare(`
        SELECT id, month, year FROM okr_periods
         WHERE status IN ('active', 'closed')
         ORDER BY year DESC, CASE month
           WHEN 'Januari' THEN 1 WHEN 'Februari' THEN 2 WHEN 'Maret' THEN 3
           WHEN 'April' THEN 4 WHEN 'Mei' THEN 5 WHEN 'Juni' THEN 6
           WHEN 'Juli' THEN 7 WHEN 'Agustus' THEN 8 WHEN 'September' THEN 9
           WHEN 'Oktober' THEN 10 WHEN 'November' THEN 11 WHEN 'Desember' THEN 12
         END DESC
         LIMIT 6
      `).all();

      const trend = periodeLalu
        .map((pp) => {
          const obj = db.prepare("SELECT id FROM okr_objectives WHERE period_id = ?").all(pp.id);
          if (!obj.length) return { label: pp.month.slice(0, 3) + " " + String(pp.year).slice(2), value: 0 };
          const list = db.prepare(`
            SELECT kr.qty_target, kr.qty_result, kr.bobot
              FROM okr_key_results kr
              JOIN okr_objectives o ON o.id = kr.objective_id
             WHERE o.period_id = ?
          `).all(pp.id);
          return {
            label: pp.month.slice(0, 3) + " " + String(pp.year).slice(2),
            value: hitungProgres(list),
          };
        })
        .reverse();

      const due = period.due_date ? new Date(period.due_date) : null;
      const deadline = due
        ? {
            due_date: period.due_date,
            days_left: Math.ceil((due.getTime() - Date.now()) / 86400000),
          }
        : null;

      res.json({
        period: {
          name: period.name,
          month: period.month,
          year: period.year,
          start_date: period.start_date,
          due_date: period.due_date,
          revenue_target: period.revenue_target,
        },
        objectives: objectives.length,
        keyResults: krs.length,
        average,
        distribution: dist,
        trend,
        rincian,
        deadline,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get("/api/okr/periods/active", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    const period = db.prepare(`
      SELECT * FROM okr_periods
      WHERE status = 'active'
      ORDER BY year DESC, month DESC
      LIMIT 1
    `).get();
    res.json(period || null);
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

  router.post("/api/okr/periods", requireAdmin, (req, res) => {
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

  router.patch("/api/okr/periods/:id", requireAdmin, (req, res) => {
    const periode = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(req.params.id);
    if (!periode) return res.status(404).json({ error: "Periode tidak ditemukan" });

    // Periode yang sudah lewat terkunci: hanya Helpdesk yang boleh mengubah.
    const mintaBuka = req.body?.is_unlocked !== undefined;
    if ((isLocked(periode) || mintaBuka) && !isSuperAdmin(req.user)) {
      return res.status(403).json({
        error: "Periode ini sudah terlewati dan terkunci. Hanya Helpdesk yang bisa membukanya.",
      });
    }

    const { status, is_hidden, revenue_target, restructure_start_date, restructure_end_date, is_unlocked } = req.body;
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

  // ============================================================
  // OKR OBJECTIVES
  // ============================================================

  router.get("/api/okr/objectives", requireAuth, requirePermission("okr_monthly", "view"), (req, res) => {
    const { period_id } = req.query;

    let query = `
      SELECT o.*,
        m.name as owner_name, m.short as owner_short, m.color as owner_color
      FROM okr_objectives o
      LEFT JOIN members m ON o.owner_id = m.id
    `;

    const params = [];
    if (period_id) {
      query += " WHERE o.period_id = ?";
      params.push(period_id);
    }

    query += " ORDER BY o.created_at DESC";

    const objectives = db.prepare(query).all(...params);
    res.json(objectives);
  });

  router.post("/api/okr/objectives", requireOKRMonthlyEdit, (req, res) => {
    const { name, description, owner_id, period_id } = req.body;
    const id = "obj_" + Date.now() + Math.random().toString(36).slice(2, 6);
    const now = Date.now();

    db.prepare(`
      INSERT INTO okr_objectives (id, name, description, owner_id, period_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, description || null, owner_id || null, period_id || null, now);

    res.json({ id });
  });

  router.patch("/api/okr/objectives/:id", requireOKRManage, (req, res) => {
    const { name, description, owner_id } = req.body;
    const updates = [];
    const values = [];

    if (name !== undefined) { updates.push("name = ?"); values.push(name); }
    if (description !== undefined) { updates.push("description = ?"); values.push(description); }
    if (owner_id !== undefined) { updates.push("owner_id = ?"); values.push(owner_id); }

    if (updates.length > 0) {
      values.push(req.params.id);
      db.prepare(`UPDATE okr_objectives SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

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
    const {
      objective_id, name, leader_id, assignee_id, assignee_ids, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_target_w2, qty_result, monitoring,
      approval_status, restructure_approval, catatan, note
    } = req.body;

    console.log("[CREATE KR] assignee_ids received:", assignee_ids, "Type:", typeof assignee_ids, "IsArray:", Array.isArray(assignee_ids));

    const id = "kr_" + Date.now() + Math.random().toString(36).slice(2, 6);
    const now = Date.now();

    db.prepare(`
      INSERT INTO okr_key_results (
        id, objective_id, name, leader_id, assignee_id, start_date, due_date,
        bobot, tipe_okr, qty_target, qty_target_w2, qty_result, monitoring,
        approval_status, restructure_approval, catatan, note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, objective_id, name,
      leader_id || null, assignee_id || null,
      start_date || null, due_date || null,
      bobot || 1, tipe_okr || "Kuantitas",
      qty_target || 0, qty_target_w2 || 0, qty_result || 0,
      monitoring || "kick off",
      approval_status || "diajukan",
      restructure_approval || null,
      catatan || null, note || null, now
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
            '/okr/monitoring'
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
      "monitoring", "approval_status", "restructure_approval", "catatan", "note", "capping_point"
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

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(req.body[field]);
      }
    });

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
              '/okr/monitoring'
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

  router.get("/api/okr/dashboard/performance", requireAuth, requirePermission("monitoring", "view"), (req, res) => {
    const { period_id, user_id } = req.query;

    if (!period_id) {
      return res.status(400).json({ error: "period_id required" });
    }

    // Get all key results for the period with their assignees
    let query = `
      SELECT
        kr.*,
        obj.owner_id as objective_owner_id,
        GROUP_CONCAT(DISTINCT a.member_id) as assignee_ids
      FROM okr_key_results kr
      JOIN okr_objectives obj ON kr.objective_id = obj.id
      LEFT JOIN okr_kr_assignees a ON kr.id = a.kr_id
      WHERE obj.period_id = ?
      GROUP BY kr.id
    `;

    const params = [period_id];
    const keyResults = db.prepare(query).all(...params);

    // Get all members for lookup
    const members = db.prepare(`
      SELECT m.id, m.name, m.short, m.color, m.division_id, d.name as division_name
      FROM members m
      LEFT JOIN divisions d ON m.division_id = d.id
      WHERE m.is_bot = 0
    `).all();

    const memberMap = {};
    members.forEach(m => {
      memberMap[m.id] = m;
    });

    // Calculate performance for each user
    const userPerformance = {};

    keyResults.forEach(kr => {
      // Parse assignee_ids from GROUP_CONCAT result
      const assigneeIds = kr.assignee_ids ? kr.assignee_ids.split(',') : [];

      // Calculate % result
      const percentResult = (kr.qty_target > 0) ? (kr.qty_result / kr.qty_target) : 0;

      // Calculate % final result based on capping_point
      let percentFinal = percentResult;
      if (kr.capping_point === "Cap 100%" && percentResult > 1) percentFinal = 1;
      else if (kr.capping_point === "Cap 125%" && percentResult > 1.25) percentFinal = 1.25;
      else if (kr.capping_point === "Cap 150%" && percentResult > 1.5) percentFinal = 1.5;
      else if (kr.capping_point === "Cap 200%" && percentResult > 2) percentFinal = 2;
      else if (kr.tipe_okr === "1 Atau 0") percentFinal = kr.qty_result >= kr.qty_target ? 1 : 0;

      // Calculate total skor berbobot
      // Rumus: IF(%result < %final result, %result * bobot, %final result * bobot)
      const totalSkor = (percentResult < percentFinal ? percentResult : percentFinal) * kr.bobot;

      // Apply performance to each assignee
      assigneeIds.forEach(assigneeId => {
        if (!assigneeId) return;

        // Filter by user_id if specified
        if (user_id && assigneeId !== user_id) return;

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
            key_results: []
          };
        }

        userPerformance[assigneeId].total_bobot += kr.bobot;
        userPerformance[assigneeId].total_skor += totalSkor;
        userPerformance[assigneeId].key_results.push({
          ...kr,
          percent_result: percentResult * 100,
          percent_final: percentFinal * 100,
          total_skor: totalSkor
        });
      });
    });

    // Calculate final performance percentage for each user
    const thresholds = db.prepare("SELECT * FROM performance_thresholds ORDER BY min_percent").all();

    const rankings = Object.values(userPerformance).map(up => {
      const performancePercent = up.total_bobot > 0 ? (up.total_skor / up.total_bobot) * 100 : 0;

      // Determine status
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
        status_color: status.color
      };
    }).sort((a, b) => b.performance_percent - a.performance_percent);

    const average = rankings.length > 0
      ? rankings.reduce((sum, r) => sum + r.performance_percent, 0) / rankings.length
      : 0;

    // Count status distribution
    const statusDistribution = {};
    thresholds.forEach(t => {
      statusDistribution[t.status] = {
        label: t.label,
        color: t.color,
        count: 0
      };
    });

    rankings.forEach(r => {
      if (statusDistribution[r.status]) {
        statusDistribution[r.status].count++;
      }
    });

    res.json({
      rankings,
      average,
      period_id,
      total_users: rankings.length,
      status_distribution: statusDistribution
    });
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

  router.patch("/api/okr/thresholds/:id", requireAdmin, (req, res) => {
    const { min_percent, max_percent, label } = req.body;
    const updates = [];
    const values = [];

    if (min_percent !== undefined) { updates.push("min_percent = ?"); values.push(min_percent); }
    if (max_percent !== undefined) { updates.push("max_percent = ?"); values.push(max_percent); }
    if (label !== undefined) { updates.push("label = ?"); values.push(label); }

    if (updates.length > 0) {
      values.push(req.params.id);
      db.prepare(`UPDATE performance_thresholds SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }

    res.json({ success: true });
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
        const percentResult = kr.qty_target > 0 ? kr.qty_result / kr.qty_target : 0;
        let percentFinal = percentResult;

        if (kr.capping_point === "Cap 100%" && percentResult > 1) percentFinal = 1;
        else if (kr.capping_point === "Cap 125%" && percentResult > 1.25) percentFinal = 1.25;
        else if (kr.capping_point === "Cap 150%" && percentResult > 1.5) percentFinal = 1.5;
        else if (kr.capping_point === "Cap 200%" && percentResult > 2) percentFinal = 2;
        else if (kr.tipe_okr === "1 Atau 0") percentFinal = kr.qty_result >= kr.qty_target ? 1 : 0;

        const score = (percentResult < percentFinal ? percentResult : percentFinal) * kr.bobot;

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
