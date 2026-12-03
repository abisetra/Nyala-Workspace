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

import { DateTimeWib } from "../lib/waktu-wib.js";
import { recordLog } from "../db/activity.js";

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

const BULAN_MAP = {
  januari: 1, january: 1, jan: 1,
  februari: 2, february: 2, feb: 2,
  maret: 3, march: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5, may: 5,
  juni: 6, june: 6, jun: 6,
  juli: 7, july: 7, jul: 7,
  agustus: 8, august: 8, agu: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  oktober: 10, october: 10, okt: 10, oct: 10,
  november: 11, nov: 11,
  desember: 12, december: 12, des: 12, dec: 12,
};

function parseBulanAngka(rawMonth, fallbackName = "") {
  const n = Number(rawMonth);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  const s = String(rawMonth || "").trim().toLowerCase();
  if (BULAN_MAP[s]) return BULAN_MAP[s];
  const nm = String(fallbackName || "").toLowerCase();
  for (const [k, v] of Object.entries(BULAN_MAP)) {
    if (nm.includes(k)) return v;
  }
  return null;
}

/** Cek apakah periode OKR sudah terlewati berdasarkan status closed, due_date, atau bulan/tahun WIB. */
export function isPeriodeOkrTerlewati(period, todayIso = DateTimeWib.todayIso()) {
  if (!period) return false;
  if (String(period.status || "").toLowerCase() === "closed") return true;
  if (period.due_date && /^\d{4}-\d{2}-\d{2}$/.test(String(period.due_date)) && String(period.due_date) < todayIso) {
    return true;
  }
  const [curY, curM] = todayIso.split("-").map(Number);
  const pYear = Number(period.year);
  const pMonth = parseBulanAngka(period.month, period.name);
  if (pYear && pMonth) {
    if (pYear < curY) return true;
    if (pYear === curY && pMonth < curM) return true;
  }
  return false;
}

/**
 * Arsipkan otomatis seluruh Workspace OKR (`okr_period_id IS NOT NULL`) yang masih 'active'
 * tetapi periode OKR-nya sudah terlewati atau ditutup.
 */
export function arsipkanWorkspaceOkrTerlewati(db) {
  try {
    const todayIso = DateTimeWib.todayIso();
    const candidates = db
      .prepare(
        `SELECT w.id, w.name, w.owner_id, w.okr_period_id,
                p.name AS period_name, p.month, p.year, p.due_date, p.status AS period_status
         FROM pm_workspaces w
         JOIN okr_periods p ON p.id = w.okr_period_id
         WHERE w.okr_period_id IS NOT NULL
           AND COALESCE(w.status, 'active') = 'active'`
      )
      .all();

    const archived = [];
    const now = Date.now();
    const upd = db.prepare("UPDATE pm_workspaces SET status = 'archived', updated_at = ? WHERE id = ?");
    let fallbackActorId = null;

    for (const row of candidates) {
      const periodLike = {
        name: row.period_name,
        month: row.month,
        year: row.year,
        due_date: row.due_date,
        status: row.period_status,
      };
      if (!isPeriodeOkrTerlewati(periodLike, todayIso)) continue;
      upd.run(now, row.id);
      archived.push({ id: row.id, name: row.name, period_name: row.period_name });
      try {
        let actorId = row.owner_id;
        if (!actorId) {
          if (fallbackActorId === null) {
            const botOrAdmin = db
              .prepare("SELECT id FROM members WHERE is_bot = 1 OR is_admin = 1 OR role = 'helpdesk' ORDER BY is_bot DESC, created_at ASC LIMIT 1")
              .get();
            fallbackActorId = botOrAdmin?.id || "";
          }
          actorId = fallbackActorId || null;
        }
        if (actorId) {
          recordLog({
            actorId,
            action: "archive",
            entityType: "workspace",
            entityId: row.id,
            entityName: row.name,
            summary: `Mengarsipkan otomatis workspace OKR "${row.name}" karena periode OKR (${row.period_name || row.okr_period_id}) telah terlewati`,
          });
        }
      } catch {
        /* non-blocking */
      }
    }
    if (archived.length > 0) {
      console.log(`[okr-workspace] auto-arsip ${archived.length} workspace OKR:`, archived.map((a) => a.name).join(", "));
    }
    return archived;
  } catch (err) {
    console.error("[okr-workspace] auto-archive gagal:", err.message || err);
    return [];
  }
}

let _arsipTimer = null;
/** Jalankan pengecekan auto-arsip workspace OKR setiap 1 jam. */
export function mulaiSchedulerArsipWorkspaceOkr(db) {
  arsipkanWorkspaceOkrTerlewati(db);
  if (_arsipTimer) return;
  _arsipTimer = setInterval(() => {
    arsipkanWorkspaceOkrTerlewati(db);
  }, 60 * 60 * 1000);
  _arsipTimer.unref?.();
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
    const statusAwal = isPeriodeOkrTerlewati(period) ? "archived" : "active";
    db.prepare(
      `INSERT INTO pm_workspaces
         (id, name, description, color, icon, owner_id, status, is_private, okr_period_id, created_at, updated_at)
       VALUES (?, ?, ?, '#11267d', '🎯', ?, ?, 0, ?, ?, ?)`
    ).run(
      wsId,
      wsName,
      `Workspace terintegrasi OKR periode ${namaPeriode}`,
      ownerId,
      statusAwal,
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

/**
 * Sinkronisasi balik saat subtugas dibuat di Workspace (`pm_tasks` dengan `parent_id`):
 * jika task induknya terhubung ke Initiative OKR, otomatis buat subtugas yang sama
 * di `okr_kr_initiatives` agar langsung muncul di OKR Monitoring.
 */
export function sinkronkanSubtaskPmKeInitiative(db, pmSubtaskId, actorId = null) {
  const sub = db.prepare("SELECT * FROM pm_tasks WHERE id = ?").get(pmSubtaskId);
  if (!sub || !sub.parent_id) return null;

  const existing = db.prepare("SELECT id FROM okr_kr_initiatives WHERE pm_task_id = ?").get(sub.id);
  if (existing) return existing.id;

  const parentIni = db.prepare("SELECT * FROM okr_kr_initiatives WHERE pm_task_id = ?").get(sub.parent_id);
  if (!parentIni) return null;

  const taRows = db
    .prepare("SELECT member_id FROM task_assignees WHERE task_id = ?")
    .all(sub.id)
    .map((r) => r.member_id);
  const allTa = [...new Set([sub.assignee_id, ...taRows].filter(Boolean))];
  const primaryAssignee = allTa[0] || actorId || parentIni.assignee_id || null;
  const extraAssignees = allTa.slice(1);

  const maxPos = db
    .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS pos FROM okr_kr_initiatives WHERE kr_id = ? AND parent_id = ?")
    .get(parentIni.kr_id, parentIni.id);

  const iniId = uidPendek("ini");
  const now = Date.now();
  db.prepare(`
    INSERT INTO okr_kr_initiatives (
      id, kr_id, parent_id, title, description, status, priority,
      leader_id, assignee_id, start_date, due_date, completed_at,
      position, pm_list_id, pm_task_id, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    iniId,
    parentIni.kr_id,
    parentIni.id,
    sub.name,
    sub.description || null,
    sub.status || "todo",
    sub.priority || parentIni.priority || "medium",
    sub.leader_id || null,
    primaryAssignee,
    sub.start_date || null,
    sub.due_date || null,
    sub.completed_at || null,
    maxPos?.pos || 0,
    sub.list_id || parentIni.pm_list_id || null,
    sub.id,
    actorId || sub.created_by || null,
    now,
    now
  );

  if (extraAssignees.length > 0) {
    const insKolab = db.prepare(
      "INSERT OR IGNORE INTO okr_initiative_collaborators (initiative_id, member_id, created_at) VALUES (?, ?, ?)"
    );
    extraAssignees.forEach((mid) => insKolab.run(iniId, mid, now));
  }

  return iniId;
}

/**
 * Sinkronisasi balik saat task/subtugas dihapus dari Workspace:
 * hapus juga baris `okr_kr_initiatives` (beserta subtugasnya) yang terhubung.
 */
export function hapusInitiativeUntukPmTask(db, pmTaskId) {
  const ini = db.prepare("SELECT id FROM okr_kr_initiatives WHERE pm_task_id = ?").get(pmTaskId);
  if (!ini) return;
  // Hapus dulu pm_tasks anak-anaknya yang terhubung ke subtugas initiative ini
  const childRows = db
    .prepare("SELECT id, pm_task_id FROM okr_kr_initiatives WHERE parent_id = ?")
    .all(ini.id);
  const delPm = db.prepare("DELETE FROM pm_tasks WHERE id = ?");
  for (const ch of childRows) {
    if (ch.pm_task_id) delPm.run(ch.pm_task_id);
  }
  db.prepare("DELETE FROM okr_kr_initiatives WHERE parent_id = ?").run(ini.id);
  db.prepare("DELETE FROM okr_kr_initiatives WHERE id = ?").run(ini.id);
}
