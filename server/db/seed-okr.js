import Database from "better-sqlite3";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = new Database(join(__dirname, "nyalaos.sqlite"));

console.log("[seed] Starting OKR seed...");

// Insert OKR tables if they don't exist
db.exec(`
  CREATE TABLE IF NOT EXISTS okr_periods (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    month TEXT NOT NULL,
    year INTEGER NOT NULL,
    start_date TEXT,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    closed_at INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS okr_objectives (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    owner_id TEXT,
    period_id TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES members(id) ON DELETE SET NULL,
    FOREIGN KEY (period_id) REFERENCES okr_periods(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS okr_key_results (
    id TEXT PRIMARY KEY,
    objective_id TEXT NOT NULL,
    name TEXT NOT NULL,
    leader_id TEXT,
    assignee_id TEXT,
    start_date TEXT,
    due_date TEXT,
    bobot REAL NOT NULL DEFAULT 1,
    tipe_okr TEXT NOT NULL DEFAULT 'Kuantitas',
    qty_target REAL NOT NULL DEFAULT 0,
    qty_target_w2 REAL NOT NULL DEFAULT 0,
    qty_result REAL NOT NULL DEFAULT 0,
    monitoring TEXT NOT NULL DEFAULT 'kick off',
    approval_status TEXT NOT NULL DEFAULT 'diajukan',
    restructure_approval TEXT,
    catatan TEXT,
    note TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (objective_id) REFERENCES okr_objectives(id) ON DELETE CASCADE,
    FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL,
    FOREIGN KEY (assignee_id) REFERENCES members(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS performance_thresholds (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    color TEXT NOT NULL,
    min_percent REAL NOT NULL,
    max_percent REAL NOT NULL
  );
`);

// Insert performance thresholds
const thresholds = [
  { id: "th_bad", status: "bad", label: "Bad Performer", color: "#DC2626", min: 0, max: 59.9 },
  { id: "th_low", status: "low", label: "Low Performer", color: "#F59E0B", min: 60, max: 84.9 },
  { id: "th_middle", status: "middle", label: "Middle Performer", color: "#2563EB", min: 85, max: 94.9 },
  { id: "th_high", status: "high", label: "High Performer", color: "#16A34A", min: 95, max: 119.9 },
  { id: "th_super", status: "super", label: "Super Performer", color: "#7C3AED", min: 120, max: 999 },
];

const insertThreshold = db.prepare(`
  INSERT OR IGNORE INTO performance_thresholds (id, status, label, color, min_percent, max_percent)
  VALUES (?, ?, ?, ?, ?, ?)
`);

thresholds.forEach((t) => {
  insertThreshold.run(t.id, t.status, t.label, t.color, t.min, t.max);
});

console.log("[seed] Performance thresholds created");

// Create active period
const now = Date.now();
const periodId = "period_jul2026";
db.prepare(`
  INSERT OR IGNORE INTO okr_periods (id, name, month, year, start_date, due_date, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run(periodId, "Juli 2026", "Juli", 2026, "2026-07-01", "2026-07-31", "active", now);

console.log("[seed] Period created: Juli 2026");

// Get some members
const members = db.prepare("SELECT id, name FROM members WHERE is_bot = 0 LIMIT 5").all();

if (members.length > 0) {
  // Create objectives
  const obj1Id = "obj_revenue";
  const obj2Id = "obj_efficiency";

  db.prepare(`
    INSERT OR IGNORE INTO okr_objectives (id, name, description, owner_id, period_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    obj1Id,
    "Meningkatkan Revenue Perusahaan",
    "Target revenue naik 25% dibanding bulan sebelumnya",
    members[0]?.id,
    periodId,
    now
  );

  db.prepare(`
    INSERT OR IGNORE INTO okr_objectives (id, name, description, owner_id, period_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    obj2Id,
    "Meningkatkan Efisiensi Operasional",
    "Optimasi proses kerja untuk mengurangi waste 20%",
    members[1]?.id || members[0]?.id,
    periodId,
    now
  );

  console.log("[seed] Objectives created");

  // Create key results
  const krs = [
    {
      id: "kr_sales1",
      objective_id: obj1Id,
      name: "Closing 20 deals baru",
      assignee_id: members[0]?.id,
      bobot: 3,
      tipe_okr: "Kuantitas",
      qty_target: 20,
      qty_result: 12,
      monitoring: "on track",
      approval_status: "disetujui",
    },
    {
      id: "kr_sales2",
      objective_id: obj1Id,
      name: "Revenue mencapai 500 juta",
      assignee_id: members[1]?.id,
      bobot: 5,
      tipe_okr: "Cap 100%",
      qty_target: 500,
      qty_result: 350,
      monitoring: "on track",
      approval_status: "disetujui",
    },
    {
      id: "kr_ops1",
      objective_id: obj2Id,
      name: "Implementasi sistem automasi",
      assignee_id: members[2]?.id,
      bobot: 4,
      tipe_okr: "1 Atau 0",
      qty_target: 1,
      qty_result: 0,
      monitoring: "problem",
      approval_status: "disetujui",
    },
    {
      id: "kr_ops2",
      objective_id: obj2Id,
      name: "Reduce operational cost 15%",
      assignee_id: members[3]?.id || members[0]?.id,
      bobot: 3,
      tipe_okr: "%progress",
      qty_target: 15,
      qty_result: 10,
      monitoring: "on track",
      approval_status: "disetujui",
    },
  ];

  const insertKR = db.prepare(`
    INSERT OR IGNORE INTO okr_key_results (
      id, objective_id, name, assignee_id, bobot, tipe_okr, qty_target, qty_result,
      monitoring, approval_status, start_date, due_date, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  krs.forEach((kr) => {
    insertKR.run(
      kr.id,
      kr.objective_id,
      kr.name,
      kr.assignee_id,
      kr.bobot,
      kr.tipe_okr,
      kr.qty_target,
      kr.qty_result,
      kr.monitoring,
      kr.approval_status,
      "2026-07-01",
      "2026-07-31",
      now
    );
  });

  console.log("[seed] Key results created");
}

console.log("[seed] OKR seed completed!");
db.close();
