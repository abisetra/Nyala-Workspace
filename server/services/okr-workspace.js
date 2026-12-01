/**
 * Sinkronisasi 1 Workspace terintegrasi per Periode OKR Bulanan:
 * - Nama workspace: `[{Bulan Periode} Workspace]` (mis. `[November 2026 Workspace]`)
 * - 5 kategori standar:
 *   1. Penjualan dan Pemasaran
 *   2. Keuangan dan SDM
 *   3. Program
 *   4. Digital
 *   5. Back End Program
 * - Setiap Objective pada periode tersebut otomatis menjadi List (`pm_lists`)
 *   di bawah kategori yang sesuai.
 */

export const KATEGORI_OKR_STANDAR = [
  { name: "Penjualan dan Pemasaran", color: "#2563EB" },
  { name: "Keuangan dan SDM", color: "#059669" },
  { name: "Program", color: "#D97706" },
  { name: "Digital", color: "#7C3AED" },
  { name: "Back End Program", color: "#0891B2" },
];

function pilihKategoriUntukObjective(namaObjective = "") {
  const s = String(namaObjective || "").toLowerCase();
  if (/back\s*end|backend|redaksi|produksi|distribusi/.test(s)) return "Back End Program";
  if (/digital|ekosistem|aplikasi|platform|nyalaapp|dipsy|website|software|mvp/.test(s)) return "Digital";
  if (/keuangan|finance|sdm|integrasi|legalitas|perpajakan|sarpras|hr|akuntabilitas/.test(s)) return "Keuangan dan SDM";
  if (/revenue|penjualan|pemasaran|penetration|marketing|sales|prospek|lead|closing|omzet/.test(s)) return "Penjualan dan Pemasaran";
  return "Program";
}

function uidPendek(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sinkronkanWorkspacePeriodeOkr(db, periodId, actorId = null) {
  if (!periodId) return null;
  const period = db.prepare("SELECT * FROM okr_periods WHERE id = ?").get(periodId);
  if (!period) return null;

  const namaPeriode = String(period.name || `${period.month} ${period.year}`).trim();
  const wsName = `[${namaPeriode} Workspace]`;
  const now = Date.now();

  let ownerId = actorId;
  if (!ownerId) {
    const admin = db
      .prepare("SELECT id FROM members WHERE (is_admin = 1 OR role = 'helpdesk') AND COALESCE(is_active, 1) = 1 ORDER BY created_at ASC LIMIT 1")
      .get();
    const fallback = admin || db.prepare("SELECT id FROM members WHERE is_bot = 0 AND COALESCE(is_active, 1) = 1 LIMIT 1").get();
    ownerId = fallback?.id || null;
  }

  let ws = db.prepare("SELECT * FROM pm_workspaces WHERE okr_period_id = ?").get(periodId);
  if (!ws) {
    // Cek juga apakah sudah ada workspace bernama persis sama tanpa okr_period_id
    ws = db.prepare("SELECT * FROM pm_workspaces WHERE name = ? AND okr_period_id IS NULL").get(wsName);
    if (ws) {
      db.prepare("UPDATE pm_workspaces SET okr_period_id = ?, updated_at = ? WHERE id = ?").run(periodId, now, ws.id);
    }
  }

  if (!ws) {
    const wsId = uidPendek("ws_okr");
    db.prepare(
      `INSERT INTO pm_workspaces
         (id, name, description, color, icon, owner_id, status, is_private, okr_period_id, created_at, updated_at)
       VALUES (?, ?, ?, '#11267d', '🎯', ?, 'active', 0, ?, ?, ?)`
    ).run(
      wsId,
      wsName,
      `Workspace terintegrasi OKR periode ${namaPeriode}`,
      ownerId,
      periodId,
      now,
      now
    );
    ws = db.prepare("SELECT * FROM pm_workspaces WHERE id = ?").get(wsId);
  } else if (ws.name !== wsName) {
    db.prepare("UPDATE pm_workspaces SET name = ?, updated_at = ? WHERE id = ?").run(wsName, now, ws.id);
    ws.name = wsName;
  }

  // Pastikan seluruh anggota aktif internal terdaftar sebagai member workspace
  const activeMembers = db
    .prepare("SELECT id FROM members WHERE is_bot = 0 AND COALESCE(is_external, 0) = 0 AND COALESCE(is_active, 1) = 1")
    .all();
  const insMem = db.prepare(
    "INSERT OR IGNORE INTO pm_workspace_members (workspace_id, member_id, role, added_at) VALUES (?, ?, ?, ?)"
  );
  for (const m of activeMembers) {
    insMem.run(ws.id, m.id, String(m.id) === String(ownerId) ? "owner" : "member", now);
  }

  // Pastikan 5 kategori standar tersedia
  const catMap = {};
  const existingCats = db.prepare("SELECT * FROM pm_categories WHERE workspace_id = ?").all(ws.id);
  for (const c of existingCats) catMap[c.name] = c;

  KATEGORI_OKR_STANDAR.forEach((kat, idx) => {
    if (!catMap[kat.name]) {
      const cid = uidPendek("cat");
      db.prepare(
        `INSERT INTO pm_categories (id, workspace_id, name, color, position, collapsed, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      ).run(cid, ws.id, kat.name, kat.color, idx, now);
      catMap[kat.name] = { id: cid, name: kat.name, color: kat.color };
    }
  });

  // Sinkronkan setiap Objective pada periode ini menjadi List di bawah kategori yang cocok
  const objectives = db
    .prepare("SELECT id, name FROM okr_objectives WHERE period_id = ? ORDER BY created_at ASC")
    .all(periodId);

  objectives.forEach((obj, idx) => {
    const katNama = pilihKategoriUntukObjective(obj.name);
    const kat = catMap[katNama] || catMap["Program"];
    const existingList = db
      .prepare("SELECT * FROM pm_lists WHERE workspace_id = ? AND okr_objective_id = ?")
      .get(ws.id, obj.id);

    if (!existingList) {
      const lid = uidPendek("list");
      db.prepare(
        `INSERT INTO pm_lists (id, workspace_id, category_id, name, color, position, okr_objective_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(lid, ws.id, kat?.id || null, obj.name, kat?.color || "#11267d", idx, obj.id, now);
    } else if (existingList.name !== obj.name) {
      db.prepare("UPDATE pm_lists SET name = ? WHERE id = ?").run(obj.name, existingList.id);
    }
  });

  return ws;
}

export function sinkronkanPeriodeAktif(db) {
  const activePeriods = db
    .prepare("SELECT id FROM okr_periods WHERE status = 'active' ORDER BY year DESC, created_at DESC")
    .all();
  for (const p of activePeriods) {
    sinkronkanWorkspacePeriodeOkr(db, p.id, null);
  }
}

/**
 * Ambil daftar kategori & list dari Workspace OKR untuk suatu periode.
 * Digunakan oleh dropdown "Masuk ke List" pada form Initiative & Subtugas.
 */
export function daftarListWorkspacePeriode(db, periodId, objectiveId = null) {
  if (!periodId) return { workspace: null, categories: [], lists: [], default_list_id: null };
  const ws = sinkronkanWorkspacePeriodeOkr(db, periodId, null);
  if (!ws) return { workspace: null, categories: [], lists: [], default_list_id: null };

  const categories = db
    .prepare("SELECT id, name, color, position FROM pm_categories WHERE workspace_id = ? ORDER BY position ASC, created_at ASC")
    .all(ws.id);

  const lists = db
    .prepare(`
      SELECT l.id, l.name, l.color, l.category_id, l.okr_objective_id, l.position,
             c.name AS category_name
      FROM pm_lists l
      LEFT JOIN pm_categories c ON c.id = l.category_id
      WHERE l.workspace_id = ?
      ORDER BY COALESCE(c.position, 999) ASC, l.position ASC, l.created_at ASC
    `)
    .all(ws.id);

  const defaultList =
    (objectiveId && lists.find((l) => String(l.okr_objective_id || "") === String(objectiveId))) ||
    lists[0] ||
    null;

  return {
    workspace: { id: ws.id, name: ws.name, icon: ws.icon || "🎯" },
    categories,
    lists,
    default_list_id: defaultList?.id || null,
  };
}

/**
 * Sinkronkan 1 Initiative / Subtugas (`okr_kr_initiatives`) ke `pm_tasks`
 * pada List Workspace OKR yang dipilih (`pm_list_id`).
 */
export function sinkronkanInitiativeKeWorkspaceTask(db, initiativeId, actorId = null) {
  const ini = db.prepare("SELECT * FROM okr_kr_initiatives WHERE id = ?").get(initiativeId);
  if (!ini) return null;

  // Jika pm_list_id dikosongkan, hapus tautan & task di workspace
  if (!ini.pm_list_id) {
    if (ini.pm_task_id) {
      db.prepare("DELETE FROM pm_tasks WHERE id = ?").run(ini.pm_task_id);
      db.prepare("UPDATE okr_kr_initiatives SET pm_task_id = NULL WHERE id = ?").run(ini.id);
    }
    return null;
  }

  const list = db.prepare("SELECT id, workspace_id FROM pm_lists WHERE id = ?").get(ini.pm_list_id);
  if (!list) return null;

  // Tentukan parent_id di pm_tasks bila ini adalah subtugas & induknya berada di list yang sama
  let pmParentId = null;
  if (ini.parent_id) {
    const parentIni = db.prepare("SELECT id, pm_list_id, pm_task_id FROM okr_kr_initiatives WHERE id = ?").get(ini.parent_id);
    if (parentIni?.pm_task_id && String(parentIni.pm_list_id || "") === String(list.id)) {
      const parentTask = db.prepare("SELECT id FROM pm_tasks WHERE id = ?").get(parentIni.pm_task_id);
      if (parentTask) pmParentId = parentTask.id;
    }
  }

  const now = Date.now();
  const krIdUntukTask = ini.parent_id ? null : ini.kr_id;
  let pmTaskId = ini.pm_task_id;
  const existingTask = pmTaskId ? db.prepare("SELECT id FROM pm_tasks WHERE id = ?").get(pmTaskId) : null;

  if (existingTask) {
    db.prepare(`
      UPDATE pm_tasks
      SET list_id = ?, workspace_id = ?, name = ?, description = ?,
          leader_id = ?, assignee_id = ?, status = ?, priority = ?,
          start_date = ?, due_date = ?, completed_at = ?,
          kr_id = ?, parent_id = ?, updated_at = ?
      WHERE id = ?
    `).run(
      list.id,
      list.workspace_id,
      ini.title,
      ini.description || null,
      ini.leader_id || null,
      ini.assignee_id || null,
      ini.status || "todo",
      ini.priority || "medium",
      ini.start_date || null,
      ini.due_date || null,
      ini.completed_at || null,
      krIdUntukTask,
      pmParentId,
      now,
      existingTask.id
    );
    pmTaskId = existingTask.id;
  } else {
    pmTaskId = uidPendek("pmt");
    const maxPos = db
      .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS pos FROM pm_tasks WHERE list_id = ?")
      .get(list.id);
    db.prepare(`
      INSERT INTO pm_tasks (
        id, list_id, workspace_id, name, description, leader_id, assignee_id,
        status, priority, start_date, due_date, completed_at, kr_id, parent_id,
        position, created_at, updated_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      pmTaskId,
      list.id,
      list.workspace_id,
      ini.title,
      ini.description || null,
      ini.leader_id || null,
      ini.assignee_id || null,
      ini.status || "todo",
      ini.priority || "medium",
      ini.start_date || null,
      ini.due_date || null,
      ini.completed_at || null,
      krIdUntukTask,
      pmParentId,
      maxPos?.pos || 0,
      now,
      now,
      actorId || ini.created_by || null
    );
    db.prepare("UPDATE okr_kr_initiatives SET pm_task_id = ? WHERE id = ?").run(pmTaskId, ini.id);
  }

  // Sinkronkan task_assignees dari assignee_id + collaborators
  const kolabs = db
    .prepare("SELECT member_id FROM okr_initiative_collaborators WHERE initiative_id = ?")
    .all(ini.id)
    .map((r) => r.member_id);
  const allAssignees = [...new Set([ini.assignee_id, ...kolabs].filter(Boolean))];
  db.prepare("DELETE FROM task_assignees WHERE task_id = ?").run(pmTaskId);
  const insTa = db.prepare("INSERT OR IGNORE INTO task_assignees (task_id, member_id) VALUES (?, ?)");
  for (const mid of allAssignees) insTa.run(pmTaskId, mid);

  return pmTaskId;
}

/**
 * Hapus task Workspace yang terhubung saat Initiative / Subtugas dihapus.
 */
export function hapusTaskWorkspaceUntukInitiative(db, initiativeId) {
  const rows = db
    .prepare("SELECT pm_task_id FROM okr_kr_initiatives WHERE (id = ? OR parent_id = ?) AND pm_task_id IS NOT NULL")
    .all(initiativeId, initiativeId);
  const del = db.prepare("DELETE FROM pm_tasks WHERE id = ?");
  for (const r of rows) {
    if (r.pm_task_id) del.run(r.pm_task_id);
  }
}

/**
 * Sinkronisasi balik: saat task di Workspace diubah (status/judul/tanggal/list/assignee),
 * perbarui juga baris `okr_kr_initiatives` yang terhubung.
 */
export function sinkronkanPmTaskKeInitiative(db, pmTaskId) {
  const ini = db.prepare("SELECT * FROM okr_kr_initiatives WHERE pm_task_id = ?").get(pmTaskId);
  if (!ini) return;
  const task = db.prepare("SELECT * FROM pm_tasks WHERE id = ?").get(pmTaskId);
  if (!task) return;

  const taRows = db.prepare("SELECT member_id FROM task_assignees WHERE task_id = ?").all(pmTaskId).map((r) => r.member_id);
  const allTa = [...new Set([task.assignee_id, ...taRows].filter(Boolean))];
  const nextAssignee = allTa[0] || ini.assignee_id || null;
  const extraAssignees = allTa.slice(1);

  db.prepare(`
    UPDATE okr_kr_initiatives
    SET title = ?, description = ?, status = ?, priority = ?,
        leader_id = ?, assignee_id = ?, start_date = ?, due_date = ?,
        completed_at = ?, pm_list_id = ?, updated_at = ?
    WHERE id = ?
  `).run(
    task.name || ini.title,
    task.description ?? ini.description,
    task.status || ini.status,
    task.priority || ini.priority,
    task.leader_id ?? ini.leader_id,
    nextAssignee,
    task.start_date ?? ini.start_date,
    task.due_date ?? ini.due_date,
    task.completed_at ?? null,
    task.list_id || ini.pm_list_id,
    Date.now(),
    ini.id
  );

  if (allTa.length > 0) {
    db.prepare("DELETE FROM okr_initiative_collaborators WHERE initiative_id = ?").run(ini.id);
    const insKolab = db.prepare(
      "INSERT OR IGNORE INTO okr_initiative_collaborators (initiative_id, member_id, created_at) VALUES (?, ?, ?)"
    );
    extraAssignees.forEach((mid) => insKolab.run(ini.id, mid, Date.now()));
  }
}
