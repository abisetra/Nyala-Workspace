// OKR Tahunan (Yearly OKR) Routes
import { Router } from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireAdminOrHr, requireAdminOrHrOrPermission, requireOKRYearlyEdit, requireOKRManage, requireOKRResultEdit, requirePermission, restructureStatus } from "../middleware/auth.js";
import { createNotification } from "./notifications.js";
import { recordLog } from "../db/activity.js";
import { normalisasiKR } from "../services/okr-tipe.js";

const router = Router();

// ============================================================
// YEARLY OKR PERIODS
// ============================================================

router.get("/api/okr-yearly/periods", requireAuth, requirePermission("okr_yearly", "view"), (req, res) => {
  const showHidden = req.query.show_hidden === 'true';
  const periods = db.prepare(`
    SELECT * FROM okr_yearly_periods
    ${showHidden ? '' : 'WHERE is_hidden = 0'}
    ORDER BY year DESC
  `).all();
  res.json(periods);
});

router.get("/api/okr-yearly/periods/active", requireAuth, requirePermission("okr_yearly", "view"), (req, res) => {
  const period = db.prepare(`
    SELECT * FROM okr_yearly_periods
    WHERE status = 'active'
    ORDER BY year DESC
    LIMIT 1
  `).get();
  res.json(period || null);
});

router.post("/api/okr-yearly/periods", requireAdminOrHrOrPermission("okr_yearly", "edit"), (req, res) => {
  const { name, year, start_date, due_date } = req.body;
  const id = "yperiod_" + Date.now();
  const now = Date.now();

  db.prepare(`
    INSERT INTO okr_yearly_periods (id, name, year, start_date, due_date, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?)
  `).run(id, name, year, start_date, due_date, now);

  res.json({ id });
});

router.patch("/api/okr-yearly/periods/:id", requireAdminOrHrOrPermission("okr_yearly", "edit"), (req, res) => {
  const periode = db.prepare("SELECT * FROM okr_yearly_periods WHERE id = ?").get(req.params.id);
  if (!periode) return res.status(404).json({ error: "Periode tahunan tidak ditemukan" });

  const sudahLewat = String(periode.due_date || "") < new Date().toISOString().slice(0, 10);
  const terkunci = sudahLewat && Number(periode.is_unlocked) !== 1;
  const mintaBuka = req.body?.is_unlocked !== undefined;
  // Revenue tahunan dihitung dari bulan, jadi tidak boleh diset manual.
  if (req.body?.revenue_actual !== undefined) {
    return res.status(400).json({
      error: "Revenue aktual tahunan dihitung otomatis dari jumlah revenue bulanan.",
    });
  }
  if (req.body?.revenue_target !== undefined) {
    return res.status(400).json({
      error: "Revenue tahunan dihitung otomatis dari jumlah revenue bulanan.",
    });
  }
  if (
    (terkunci || mintaBuka) &&
    !(req.user.is_admin || req.user.role === "helpdesk")
  ) {
    return res.status(403).json({
      error: "Periode ini sudah terlewati dan terkunci. Hanya Helpdesk yang bisa membukanya.",
    });
  }

  const { status, is_hidden, is_unlocked } = req.body;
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
    db.prepare(`UPDATE okr_yearly_periods SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  res.json({ success: true });
});

// ============================================================
// YEARLY OBJECTIVES
// ============================================================

router.get("/api/okr-yearly/objectives", requireAuth, requirePermission("okr_yearly", "view"), (req, res) => {
  const { period_id } = req.query;

  let query = `
    SELECT o.*,
      m.name as owner_name, m.short as owner_short, m.color as owner_color
    FROM okr_yearly_objectives o
    LEFT JOIN members m ON o.owner_id = m.id
  `;

  const params = [];
  if (period_id) {
    query += " WHERE o.period_id = ?";
    params.push(period_id);
  }

  query += " ORDER BY o.position ASC, o.created_at ASC";

  const objectives = db.prepare(query).all(...params);
  res.json(objectives);
});

router.post("/api/okr-yearly/objectives", requireOKRYearlyEdit, (req, res) => {
  const { name, description, owner_id, period_id } = req.body;
  const id = "yobj_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO okr_yearly_objectives (id, name, description, owner_id, period_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, name, description || null, owner_id || null, period_id, now);

  res.json({ id });
});

router.patch("/api/okr-yearly/objectives/:id", requireOKRManage, (req, res) => {
  const { name, description, owner_id } = req.body;
  const updates = [];
  const values = [];

  if (name !== undefined) { updates.push("name = ?"); values.push(name); }
  if (description !== undefined) { updates.push("description = ?"); values.push(description); }
  if (owner_id !== undefined) { updates.push("owner_id = ?"); values.push(owner_id); }

  if (updates.length > 0) {
    values.push(req.params.id);
    db.prepare(`UPDATE okr_yearly_objectives SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  res.json({ success: true });
});

router.delete("/api/okr-yearly/objectives/:id", requireOKRYearlyEdit, (req, res) => {
  db.prepare("DELETE FROM okr_yearly_objectives WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// ============================================================
// YEARLY KEY RESULTS
// ============================================================

router.get("/api/okr-yearly/key-results", requireAuth, requirePermission("okr_yearly", "view"), (req, res) => {
  const { objective_id, period_id, assignee_id } = req.query;

  let query = `
    SELECT kr.*,
      obj.name as objective_name, obj.period_id,
      leader.name as leader_name, leader.short as leader_short, leader.color as leader_color,
      GROUP_CONCAT(DISTINCT a.member_id) as assignee_ids,
      GROUP_CONCAT(DISTINCT m.name) as assignee_names,
      GROUP_CONCAT(DISTINCT m.short) as assignee_shorts,
      GROUP_CONCAT(DISTINCT m.color) as assignee_colors
    FROM okr_yearly_key_results kr
    LEFT JOIN okr_yearly_objectives obj ON kr.objective_id = obj.id
    LEFT JOIN members leader ON kr.leader_id = leader.id
    LEFT JOIN okr_yearly_kr_assignees a ON kr.id = a.kr_id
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

  if (assignee_id) {
    conditions.push("a.member_id = ?");
    params.push(assignee_id);
  }

  if (conditions.length > 0) {
    query += " WHERE " + conditions.join(" AND ");
  }

  query += " GROUP BY kr.id ORDER BY kr.position ASC, kr.created_at ASC";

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
      assignee_color: assigneeColors[0] || null,
    };
  });
  res.json(keyResults);
});

// Get my assigned yearly key results
router.get("/api/okr-yearly/key-results/my-assigned", requireAuth, requirePermission("okr_yearly", "view"), (req, res) => {
  const userId = req.user.id;

  const keyResults = db.prepare(`
    SELECT kr.*,
      obj.name as objective_name,
      p.name as period_name, p.year,
      leader.name as leader_name, leader.short as leader_short, leader.color as leader_color,
      GROUP_CONCAT(DISTINCT a.member_id) as assignee_ids,
      GROUP_CONCAT(DISTINCT m.name) as assignee_names,
      GROUP_CONCAT(DISTINCT m.short) as assignee_shorts,
      GROUP_CONCAT(DISTINCT m.color) as assignee_colors
    FROM okr_yearly_key_results kr
    LEFT JOIN okr_yearly_objectives obj ON kr.objective_id = obj.id
    LEFT JOIN okr_yearly_periods p ON obj.period_id = p.id
    LEFT JOIN members leader ON kr.leader_id = leader.id
    LEFT JOIN okr_yearly_kr_assignees a ON kr.id = a.kr_id
    LEFT JOIN members m ON a.member_id = m.id
    WHERE a.member_id = ?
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

router.post("/api/okr-yearly/key-results", requireOKRManage, (req, res) => {
  req.body = normalisasiKR(req.body);
  const {
    objective_id, name, leader_id, assignee_id, assignee_ids, start_date, due_date,
    bobot, tipe_okr, qty_target, qty_result, monitoring, approval_status, note,
    capping_point, checklist, durasi_hari
  } = req.body;

  const id = "ykr_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO okr_yearly_key_results (
      id, objective_id, name, leader_id, assignee_id, start_date, due_date,
      bobot, tipe_okr, qty_target, qty_result, monitoring, approval_status, note,
      capping_point, checklist, durasi_hari, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, objective_id, name,
    leader_id || null, assignee_id || null,
    start_date || null, due_date || null,
    bobot || 1, tipe_okr || "Kuantitas",
    qty_target || 0, qty_result || 0,
    monitoring || "kick off",
    approval_status || "diajukan",
    note || null,
    capping_point || "unlimited",
    checklist ? (typeof checklist === "string" ? checklist : JSON.stringify(checklist)) : null,
    Number(durasi_hari) || 0,
    now
  );

  // Insert assignees
  const assigneeList = assignee_ids || (assignee_id ? [assignee_id] : []);
  if (assigneeList.length > 0) {
    const insertAssignee = db.prepare("INSERT OR IGNORE INTO okr_yearly_kr_assignees (kr_id, member_id) VALUES (?, ?)");
    assigneeList.forEach(memberId => {
      insertAssignee.run(id, memberId);

      // Send notification to assignee
      if (memberId && req.user && memberId !== req.user.id) {
        const objective = db.prepare("SELECT name FROM okr_yearly_objectives WHERE id = ?").get(objective_id);
        createNotification(
          memberId,
          'okr_assigned',
          'Key Result Tahunan Ditugaskan',
          `Anda ditugaskan ke Key Result Tahunan "${name}" dalam Objective "${objective?.name || 'Unknown'}"`,
          '/okr/tahunan'
        );
      }
    });
  }

  res.json({ id });
});

router.patch("/api/okr-yearly/key-results/:id", requireOKRResultEdit, (req, res) => {
  // Ambil data terkini untuk validasi tipe (dipakai walau tipe tidak diubah).
  const kini = db.prepare("SELECT * FROM okr_yearly_key_results WHERE id = ?").get(req.params.id) || {};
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

  const allowedFields = [
    "name", "leader_id", "assignee_id", "start_date", "due_date",
    "bobot", "tipe_okr", "qty_target", "qty_result",
    "monitoring", "approval_status", "note", "capping_point",
    "checklist", "durasi_hari"
  ];

  // Get KR info for logging
  const kr = db.prepare(`
    SELECT kr.name, obj.name as objective_name
    FROM okr_yearly_key_results kr
    LEFT JOIN okr_yearly_objectives obj ON kr.objective_id = obj.id
    WHERE kr.id = ?
  `).get(req.params.id);

  const updates = [];
  const values = [];

  allowedFields.forEach(field => {
    if (req.body[field] !== undefined) {
      updates.push(`${field} = ?`);
      let nilai = req.body[field];
      // checklist disimpan sebagai JSON string — array/objek tidak bisa di-bind
      // langsung oleh better-sqlite3 (dulu membuat simpan KR tahunan gagal).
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
    db.prepare(`UPDATE okr_yearly_key_results SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  // Update assignees
  if (req.body.assignee_ids !== undefined) {
    // Get old assignees before update
    const oldAssignees = db.prepare(`
      SELECT member_id FROM okr_yearly_kr_assignees WHERE kr_id = ?
    `).all(req.params.id).map(a => a.member_id);

    db.prepare("DELETE FROM okr_yearly_kr_assignees WHERE kr_id = ?").run(req.params.id);

    const assigneeList = req.body.assignee_ids || [];
    if (assigneeList.length > 0) {
      const insertAssignee = db.prepare("INSERT OR IGNORE INTO okr_yearly_kr_assignees (kr_id, member_id) VALUES (?, ?)");
      assigneeList.forEach(memberId => {
        insertAssignee.run(req.params.id, memberId);

        // Send notification to newly added assignees only
        if (memberId && req.user && memberId !== req.user.id && !oldAssignees.includes(memberId)) {
          createNotification(
            memberId,
            'okr_assigned',
            'Key Result Tahunan Ditugaskan',
            `Anda ditugaskan ke Key Result Tahunan "${kr.name}" dalam Objective "${kr.objective_name || 'Unknown'}"`,
            '/okr/tahunan'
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
      entityType: "okr_yearly",
      entityId: req.params.id,
      entityName: kr?.name || "Key Result Tahunan",
      summary: `Mengubah Key Result Tahunan: ${kr?.name || "Unknown"}`
    });
  }

  res.json({ success: true });
});

router.delete("/api/okr-yearly/key-results/:id", requireOKRManage, (req, res) => {
  db.prepare("DELETE FROM okr_yearly_key_results WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

export default router;
