import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DB_PATH, OKR_SPACE_ID } from "../config.js";
import { seed } from "./seed.js";
import { initializeDefaultSettings } from "./settings.js";
import { initializeRolesAndPermissions, pastikanIzinPerdin } from "./roles.js";
import { initializeSystemConfig, pastikanConfigPerdin } from "./systemConfig.js";
import { jalankanMigrasi } from "./migrasi.js";
import { terapkanPemulihanTertunda } from "./pemulihan.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// SINGLE shared better-sqlite3 instance. Every other module imports { db }
// from here so they all talk to the same connection / WAL state.
// Restore yang dijadwalkan admin diterapkan sebelum koneksi dibuka.
terapkanPemulihanTertunda(DB_PATH);
export const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
// Tunggu hingga 5 detik bila DB sedang dikunci proses lain (skrip seed/impor,
// backup) alih-alih langsung gagal SQLITE_BUSY.
db.pragma("busy_timeout = 5000");

export function initDb() {
  const schema = readFileSync(join(__dirname, "schema.sql"), "utf8");
  db.exec(schema);

  // Load roles schema
  const rolesSchema = readFileSync(join(__dirname, "roles.sql"), "utf8");
  db.exec(rolesSchema);

  // Modul Perjalanan Dinas (semua DDL idempoten: IF NOT EXISTS).
  const perdinSchema = readFileSync(join(__dirname, "perdin.sql"), "utf8");
  db.exec(perdinSchema);

  migrateColumns();

  const count = db.prepare("SELECT COUNT(*) n FROM members").get().n;
  if (count === 0) {
    const stats = seed(db, {});
    console.log(`[db] seeded:`, stats);
  } else {
    console.log(`[db] loaded existing database at ${DB_PATH}`);
  }

  // Initialize default system settings
  initializeDefaultSettings();

  // Initialize roles and permissions
  initializeRolesAndPermissions();

  // Izin modul Perdin: idempoten, karena initializeRolesAndPermissions()
  // berhenti lebih awal ketika tabel roles sudah terisi.
  pastikanIzinPerdin();

  // Initialize system config
  initializeSystemConfig();

  // Konfigurasi modul Perdin (juga idempoten).
  pastikanConfigPerdin();

  // Migrasi bernomor (mulai 2.3.0). Selalu terakhir: berjalan di atas skema
  // baseline di atas, baik untuk database lama maupun install baru.
  jalankanMigrasi(db);
}

// Add columns introduced after the initial schema to existing databases.
// Each addition is guarded by a column check so it is idempotent.
function migrateColumns() {
  // null bila tabel belum ada, supaya penjaga `cols(t) && ...` benar-benar
  // melewati tabel yang dibuat belakangan (sebelumnya Set kosong tetap truthy).
  const cols = (table) => {
    const daftar = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    return daftar.length ? new Set(daftar) : null;
  };

  // Tabel workspace PM dibuat lebih dulu: ALTER di bawah (mis. kolom
  // pm_task_attachments.mimetype) mengandaikan tabelnya sudah ada. Di install
  // baru urutan lama membuat start crash.
  migrateStandaloneWorkspace();

  if (!cols("members").has("email")) {
    db.exec("ALTER TABLE members ADD COLUMN email TEXT");
  }
  if (!cols("members").has("password_hash")) {
    db.exec("ALTER TABLE members ADD COLUMN password_hash TEXT");
  }
  if (!cols("members").has("role")) {
    db.exec("ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'staff'");
  }
  // Tabel `workspaces` (generasi 1) hanya ada di database lama; tidak ada
  // DDL-nya lagi. Lewati di install baru supaya start tidak crash.
  const adaWorkspaces = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'workspaces'")
    .get();
  if (adaWorkspaces && !cols("workspaces").has("my_tasks_label")) {
    db.exec("ALTER TABLE workspaces ADD COLUMN my_tasks_label TEXT DEFAULT 'My Tasks'");
  }
  if (!cols("members").has("notif_deadline_days")) {
    db.exec("ALTER TABLE members ADD COLUMN notif_deadline_days TEXT DEFAULT '1,3,7'");
  }
  if (!cols("okr_periods").has("is_hidden")) {
    db.exec("ALTER TABLE okr_periods ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0");
  }

  // --- Perdin: master anggota & divisi (Fase 0) ---
  if (!cols("members").has("employee_id")) {
    console.log("[db] Menambah kolom members.employee_id...");
    db.exec("ALTER TABLE members ADD COLUMN employee_id TEXT");
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_members_employee_id ON members(employee_id) WHERE employee_id IS NOT NULL AND employee_id <> ''"
  );
  if (!cols("members").has("is_finance")) {
    console.log("[db] Menambah kolom members.is_finance...");
    db.exec("ALTER TABLE members ADD COLUMN is_finance INTEGER NOT NULL DEFAULT 0");
  }
  if (!cols("divisions").has("vp_member_id")) {
    console.log("[db] Menambah kolom divisions.vp_member_id...");
    db.exec("ALTER TABLE divisions ADD COLUMN vp_member_id TEXT");
  }
  if (!cols("okr_yearly_periods").has("is_hidden")) {
    db.exec("ALTER TABLE okr_yearly_periods ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0");
  }

  // --- Integrasi periode bulanan <-> tahunan + revenue target per periode ---
  if (!cols("okr_periods").has("yearly_period_id")) {
    console.log("[db] Menambah kolom yearly_period_id di okr_periods...");
    db.exec("ALTER TABLE okr_periods ADD COLUMN yearly_period_id TEXT");
  }
  if (!cols("okr_periods").has("revenue_target")) {
    console.log("[db] Menambah kolom revenue_target di okr_periods...");
    db.exec("ALTER TABLE okr_periods ADD COLUMN revenue_target REAL NOT NULL DEFAULT 0");
  }
  if (!cols("okr_yearly_periods").has("revenue_target")) {
    console.log("[db] Menambah kolom revenue_target di okr_yearly_periods...");
    db.exec("ALTER TABLE okr_yearly_periods ADD COLUMN revenue_target REAL NOT NULL DEFAULT 0");
  }
  // Revenue aktual (realisasi) di samping target, supaya persentase pencapaian
  // bisa dihitung tanpa mengubah angka target.
  if (!cols("okr_periods").has("revenue_actual")) {
    console.log("[db] Menambah kolom revenue_actual di okr_periods...");
    db.exec("ALTER TABLE okr_periods ADD COLUMN revenue_actual REAL NOT NULL DEFAULT 0");
  }
  if (!cols("okr_yearly_periods").has("revenue_actual")) {
    console.log("[db] Menambah kolom revenue_actual di okr_yearly_periods...");
    db.exec("ALTER TABLE okr_yearly_periods ADD COLUMN revenue_actual REAL NOT NULL DEFAULT 0");
  }

  // Setiap tahun yang punya periode bulanan harus punya periode tahunan induk.
  for (const { year } of db.prepare("SELECT DISTINCT year FROM okr_periods").all()) {
    let induk = db.prepare("SELECT id FROM okr_yearly_periods WHERE year = ?").get(year);
    if (!induk) {
      const yid = "period_yearly_" + year;
      db.prepare(`INSERT INTO okr_yearly_periods (id, name, year, start_date, due_date, status, created_at)
                  VALUES (?, ?, ?, ?, ?, 'active', ?)`)
        .run(yid, `OKR Tahunan ${year}`, year, `${year}-01-01`, `${year}-12-31`, Date.now());
      induk = { id: yid };
      console.log(`[db] Periode tahunan ${year} dibuat otomatis`);
    }
    db.prepare(`UPDATE okr_periods SET yearly_period_id = ?
                WHERE year = ? AND (yearly_period_id IS NULL OR yearly_period_id = '')`)
      .run(induk.id, year);
  }

  // --- Attachment pada pesan langsung (DM) ---
  if (!cols("dm_messages").has("attachment_name")) {
    console.log("[db] Menambah kolom attachment di dm_messages...");
    db.exec("ALTER TABLE dm_messages ADD COLUMN attachment_name TEXT");
    db.exec("ALTER TABLE dm_messages ADD COLUMN attachment_original TEXT");
    db.exec("ALTER TABLE dm_messages ADD COLUMN attachment_mime TEXT");
    db.exec("ALTER TABLE dm_messages ADD COLUMN attachment_size INTEGER");
  }

  // --- Flag HR pada anggota ---
  if (!cols("members").has("is_hr")) {
    console.log("[db] Menambah kolom members.is_hr...");
    db.exec("ALTER TABLE members ADD COLUMN is_hr INTEGER NOT NULL DEFAULT 0");
  }

  // --- Jabatan (posisi) untuk identitas raport OKR ---
  if (!cols("members").has("jabatan")) {
    console.log("[db] Menambah kolom members.jabatan...");
    db.exec("ALTER TABLE members ADD COLUMN jabatan TEXT");
  }

  // --- Normalisasi nilai tema: varian warna hanya 'navy' atau 'nyala' ---
  try {
    const baris = db
      .prepare("UPDATE system_settings SET value = 'navy' WHERE key = 'ui_variant' AND value NOT IN ('navy', 'nyala')")
      .run();
    if (baris.changes) console.log("[db] nilai varian tema dinormalkan ke navy");
  } catch {
    /* tabel belum ada pada instalasi baru */
  }

  // --- Delivered & read receipt untuk Direct Messages ---
  if (!cols("dm_messages").has("delivered_at")) {
    console.log("[db] Menambah kolom delivered_at & read_at di dm_messages...");
    db.exec("ALTER TABLE dm_messages ADD COLUMN delivered_at INTEGER");
    db.exec("ALTER TABLE dm_messages ADD COLUMN read_at INTEGER");
    // Data lama yang sudah is_read=1 dianggap sudah delivered + dibaca.
    db.exec(
      "UPDATE dm_messages SET delivered_at = created_at, read_at = created_at WHERE is_read = 1"
    );
  }

  // --- Level tunggal: role & level disatukan, plus level superadmin ---
  // Daftar level resmi (urut dari tertinggi). Satu konsep untuk akses + jabatan.
  const LEVEL_SEED = [
    ["helpdesk", "Helpdesk", "Kasta tertinggi — akses penuh"],
    ["bod", "Direksi", "Board of Directors"],
    ["vp", "Vice President", "Wakil direksi"],
    ["manager", "Manager", "Manajer divisi"],
    ["staff", "Staff", "Anggota tim"],
    ["intern", "Intern", "Magang"],
  ];

  // Roles lama memakai key "direksi"; kode memakai "bod". Samakan agar
  // permission yang sudah ada tidak hilang.
  const adaDireksi = db.prepare("SELECT id FROM roles WHERE key = 'direksi'").get();
  const adaBod = db.prepare("SELECT id FROM roles WHERE key = 'bod'").get();
  if (adaDireksi && !adaBod) {
    db.prepare("UPDATE roles SET key = 'bod', name = 'Direksi' WHERE key = 'direksi'").run();
    console.log("[db] roles: key 'direksi' -> 'bod'");
  }

  for (const [key, name, desc] of LEVEL_SEED) {
    const ada = db.prepare("SELECT id FROM roles WHERE key = ?").get(key);
    if (!ada) {
      db.prepare(
        "INSERT INTO roles (id, key, name, description, is_system, created_at) VALUES (?, ?, ?, ?, 1, ?)"
      ).run("role_" + key, key, name, desc, Date.now());
      console.log(`[db] level baru: ${name}`);
    } else if (key !== "bod" && key !== "direksi") {
      // Samakan nama tampilan
      db.prepare("UPDATE roles SET name = ?, description = COALESCE(description, ?) WHERE key = ?").run(
        name, desc, key
      );
    }
  }

  // Level "admin" & "superadmin" dihapus — Helpdesk adalah kasta tertinggi.
  for (const keyLama of ["admin", "superadmin"]) {
    const peran = db.prepare("SELECT id FROM roles WHERE key = ?").get(keyLama);
    if (!peran) continue;
    const dipakai = db.prepare("SELECT COUNT(*) c FROM members WHERE role = ?").get(keyLama).c;
    if (dipakai > 0) {
      db.prepare("UPDATE members SET role = 'helpdesk', level = 'Helpdesk' WHERE role = ?").run(keyLama);
      console.log(`[db] ${dipakai} anggota level ${keyLama} -> helpdesk`);
    }
    db.prepare("DELETE FROM role_permissions WHERE role_id = ?").run(peran.id);
    db.prepare("DELETE FROM roles WHERE id = ?").run(peran.id);
    console.log(`[db] level ${keyLama} dihapus`);
  }
  db.prepare("UPDATE members SET is_admin = 1 WHERE role = 'helpdesk'").run();

  // Level baru belum punya permission -> tanpa ini mereka terkunci dari API
  // yang dijaga requirePermission. Salin dari level pembanding terdekat.
  const WARISAN_PERMISSION = { vp: "manager" };
  for (const [levelBaru, sumber] of Object.entries(WARISAN_PERMISSION)) {
    const baru = db.prepare("SELECT id FROM roles WHERE key = ?").get(levelBaru);
    const asal = db.prepare("SELECT id FROM roles WHERE key = ?").get(sumber);
    if (!baru || !asal) continue;
    const punya = db
      .prepare("SELECT COUNT(*) c FROM role_permissions WHERE role_id = ?")
      .get(baru.id).c;
    if (punya === 0) {
      const info = db
        .prepare(
          `INSERT INTO role_permissions (role_id, permission_id, granted_at)
           SELECT ?, permission_id, ? FROM role_permissions WHERE role_id = ?`
        )
        .run(baru.id, Date.now(), asal.id);
      console.log(`[db] permission level ${levelBaru} disalin dari ${sumber}: ${info.changes}`);
    }
  }

  // Turunkan role dari kolom level (teks) untuk member non-admin-tier,
  // supaya angka 5 Manager vs 2 role manager tidak lagi bertentangan.
  const LEVEL_TO_KEY = {
    helpdesk: "helpdesk",
    direksi: "bod",
    bod: "bod",
    "vice president": "vp",
    vp: "vp",
    manager: "manager",
    staff: "staff",
    intern: "intern",
  };
  for (const m of db.prepare("SELECT id, role, level FROM members").all()) {
    const keyAwal = String(m.role || "").toLowerCase();
    if (keyAwal === "helpdesk") continue;
    const key = LEVEL_TO_KEY[String(m.level || "").toLowerCase()] || keyAwal || "staff";
    if (key !== m.role) {
      db.prepare("UPDATE members SET role = ? WHERE id = ?").run(key, m.id);
      console.log(`[db] member ${m.id}: role '${m.role}' -> '${key}' (level ${m.level})`);
    }
  }

  // Sinkronkan teks level dengan nama level resmi.
  db.exec(`
    UPDATE members
    SET level = COALESCE((SELECT name FROM roles WHERE roles.key = members.role), level)
    WHERE role IS NOT NULL
  `);

  // Kunci periode yang sudah lewat (hanya superadmin yang bisa membuka).
  for (const tabel of ["okr_periods", "okr_yearly_periods"]) {
    if (!cols(tabel).has("is_unlocked")) {
      console.log(`[db] Menambah kolom kunci periode di ${tabel}...`);
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN is_unlocked INTEGER NOT NULL DEFAULT 0`);
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN unlocked_by TEXT`);
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN unlocked_at INTEGER`);
    }
  }

  // Revenue tahunan = jumlah revenue bulanan. Disamakan tiap boot (tabel kecil).
  db.exec(`
    UPDATE okr_yearly_periods
    SET revenue_target = (
      SELECT COALESCE(SUM(p.revenue_target), 0) FROM okr_periods p
      WHERE p.yearly_period_id = okr_yearly_periods.id
    ),
    revenue_actual = (
      SELECT COALESCE(SUM(p.revenue_actual), 0) FROM okr_periods p
      WHERE p.yearly_period_id = okr_yearly_periods.id
    )
    WHERE EXISTS (SELECT 1 FROM okr_periods p WHERE p.yearly_period_id = okr_yearly_periods.id)
  `);

  // Remove can_edit_revenue column from roles (revenue is now per-period, not per-role)
  if (cols("roles").has("can_edit_revenue")) {
    console.log("[db] Migrating roles table: removing can_edit_revenue column...");
    db.exec(`
      CREATE TABLE roles_new (
        id TEXT PRIMARY KEY,
        key TEXT UNIQUE,
        name TEXT NOT NULL,
        description TEXT,
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      INSERT INTO roles_new (id, key, name, description, is_system, created_at)
      SELECT id, key, name, description, is_system, created_at FROM roles;
      DROP TABLE roles;
      ALTER TABLE roles_new RENAME TO roles;
    `);
  }

  // Add mimetype column to pm_task_attachments
  if (cols("pm_task_attachments") && !cols("pm_task_attachments").has("mimetype")) {
    console.log("[db] Adding mimetype column to pm_task_attachments...");
    db.exec("ALTER TABLE pm_task_attachments ADD COLUMN mimetype TEXT");
  }

  // Add comment_id column to pm_task_attachments for linking attachments to comments
  if (cols("pm_task_attachments") && !cols("pm_task_attachments").has("comment_id")) {
    console.log("[db] Adding comment_id column to pm_task_attachments...");
    db.exec("ALTER TABLE pm_task_attachments ADD COLUMN comment_id TEXT");
  }

  // Create system_config table if not exists
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name);
  if (!tables.includes("system_config")) {
    console.log("[db] Creating system_config table...");
    db.exec(`
      CREATE TABLE system_config (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        label TEXT NOT NULL,
        description TEXT,
        type TEXT NOT NULL DEFAULT 'text',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(category, key)
      );
      CREATE INDEX idx_system_config_category ON system_config(category);
    `);
  }

  // Add capping_point to okr_key_results (stores cap type: "Cap 100%", "Cap 125%", etc)
  if (cols("okr_key_results") && !cols("okr_key_results").has("capping_point")) {
    console.log("[db] Adding capping_point column to okr_key_results...");
    db.exec("ALTER TABLE okr_key_results ADD COLUMN capping_point TEXT DEFAULT 'unlimited'");
  }

  // Add capping_point to okr_yearly_key_results
  if (cols("okr_yearly_key_results") && !cols("okr_yearly_key_results").has("capping_point")) {
    console.log("[db] Adding capping_point column to okr_yearly_key_results...");
    db.exec("ALTER TABLE okr_yearly_key_results ADD COLUMN capping_point TEXT DEFAULT 'unlimited'");
  }

  // Kolom pendukung tipe OKR baru:
  // - checklist  : daftar item (JSON) untuk tipe "Check"
  // - durasi_hari: jumlah hari untuk tipe "Waktu" (progress berbasis waktu)
  for (const tabel of ["okr_key_results", "okr_yearly_key_results"]) {
    if (cols(tabel) && !cols(tabel).has("checklist")) {
      console.log(`[db] Adding checklist column to ${tabel}...`);
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN checklist TEXT DEFAULT NULL`);
    }
    if (cols(tabel) && !cols(tabel).has("durasi_hari")) {
      console.log(`[db] Adding durasi_hari column to ${tabel}...`);
      db.exec(`ALTER TABLE ${tabel} ADD COLUMN durasi_hari INTEGER DEFAULT 0`);
    }
  }

  // Normalisasi tipe OKR lama ke tipe kanonik:
  // "Cap 100%" sebenarnya Kuantitas dengan batas 100%, "Biner" = 1/0,
  // "Kualitas" diperlakukan sebagai Kuantitas.
  for (const tabel of ["okr_key_results", "okr_yearly_key_results"]) {
    if (!cols(tabel)) continue;
    db.exec(`UPDATE ${tabel}
                SET capping_point = 'Cap 100%'
              WHERE tipe_okr = 'Cap 100%' AND (capping_point IS NULL OR capping_point = 'unlimited')`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = 'Kuantitas' WHERE tipe_okr = 'Cap 100%'`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = 'Kuantitas' WHERE tipe_okr = 'Kualitas'`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = '1 Atau 0', qty_target = 1 WHERE tipe_okr = 'Biner'`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = '1 Atau 0', qty_target = 1 WHERE tipe_okr = '1 atau 0'`);
    // Tipe "1 Atau 0" selalu target 1 dan hasil 0/1 — rapikan data lama/import
    // yang masih punya target > 1.
    db.exec(`UPDATE ${tabel} SET qty_target = 1 WHERE tipe_okr = '1 Atau 0' AND (qty_target IS NULL OR qty_target <> 1)`);
    db.exec(`UPDATE ${tabel}
                SET qty_result = CASE
                  WHEN qty_result IS NULL THEN NULL
                  WHEN qty_result >= 1 THEN 1
                  ELSE 0
                END
              WHERE tipe_okr = '1 Atau 0'`);
  }

  // Add restructure date range to okr_periods
  if (cols("okr_periods") && !cols("okr_periods").has("restructure_start_date")) {
    console.log("[db] Adding restructure date columns to okr_periods...");
    db.exec("ALTER TABLE okr_periods ADD COLUMN restructure_start_date TEXT");
    db.exec("ALTER TABLE okr_periods ADD COLUMN restructure_end_date TEXT");
  }

  // Activity log table
  migrateActivityLog();
  migrateContentPages();
  migratePageVersions();
}

function migrateStandaloneWorkspace() {
  const tables = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name)
  );

  // Check if we need to migrate
  if (!tables.has("pm_workspaces")) {
    console.log("[db] Creating standalone workspace tables...");

    // Project Management Workspaces
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        color TEXT NOT NULL DEFAULT '#E8590C',
        icon TEXT,
        owner_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        is_private INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    // Workspace members
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_workspace_members (
        workspace_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        added_at INTEGER NOT NULL,
        PRIMARY KEY (workspace_id, member_id),
        FOREIGN KEY (workspace_id) REFERENCES pm_workspaces(id) ON DELETE CASCADE,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    // Categories
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_categories (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        color TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        collapsed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES pm_workspaces(id) ON DELETE CASCADE
      )
    `);

    // Lists
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_lists (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        category_id TEXT,
        name TEXT NOT NULL,
        color TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES pm_workspaces(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES pm_categories(id) ON DELETE SET NULL
      )
    `);

    // Tasks
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_tasks (
        id TEXT PRIMARY KEY,
        list_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        leader_id TEXT,
        assignee_id TEXT,
        status TEXT NOT NULL DEFAULT 'todo',
        priority TEXT DEFAULT 'medium',
        start_date TEXT,
        due_date TEXT,
        completed_at INTEGER,
        position INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        created_by TEXT NOT NULL,
        FOREIGN KEY (list_id) REFERENCES pm_lists(id) ON DELETE CASCADE,
        FOREIGN KEY (workspace_id) REFERENCES pm_workspaces(id) ON DELETE CASCADE,
        FOREIGN KEY (leader_id) REFERENCES members(id) ON DELETE SET NULL,
        FOREIGN KEY (assignee_id) REFERENCES members(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES members(id) ON DELETE SET NULL
      )
    `);

    // Comments
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_task_comments (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER,
        FOREIGN KEY (task_id) REFERENCES pm_tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (author_id) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    // Attachments
    db.exec(`
      CREATE TABLE IF NOT EXISTS pm_task_attachments (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        filename TEXT NOT NULL,
        original_name TEXT NOT NULL,
        file_size INTEGER,
        uploaded_by TEXT NOT NULL,
        uploaded_at INTEGER NOT NULL,
        FOREIGN KEY (task_id) REFERENCES pm_tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    // Direct Message Conversations
    db.exec(`
      CREATE TABLE IF NOT EXISTS dm_conversations (
        id TEXT PRIMARY KEY,
        user1_id INTEGER NOT NULL,
        user2_id INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user1_id) REFERENCES members(id) ON DELETE CASCADE,
        FOREIGN KEY (user2_id) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    // Direct Messages
    db.exec(`
      CREATE TABLE IF NOT EXISTS dm_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        sender_id INTEGER NOT NULL,
        message TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES dm_conversations(id) ON DELETE CASCADE,
        FOREIGN KEY (sender_id) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    // Create indexes
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_pm_workspace_members ON pm_workspace_members(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_pm_categories ON pm_categories(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_pm_lists ON pm_lists(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_pm_list_category ON pm_lists(category_id);
      CREATE INDEX IF NOT EXISTS idx_pm_tasks_list ON pm_tasks(list_id);
      CREATE INDEX IF NOT EXISTS idx_pm_tasks_workspace ON pm_tasks(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_pm_tasks_assignee ON pm_tasks(assignee_id);
      CREATE INDEX IF NOT EXISTS idx_pm_task_comments ON pm_task_comments(task_id);
      CREATE INDEX IF NOT EXISTS idx_pm_task_attachments ON pm_task_attachments(task_id);
      CREATE INDEX IF NOT EXISTS idx_dm_conversations_user1 ON dm_conversations(user1_id);
      CREATE INDEX IF NOT EXISTS idx_dm_conversations_user2 ON dm_conversations(user2_id);
      CREATE INDEX IF NOT EXISTS idx_dm_messages_conversation ON dm_messages(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_dm_messages_sender ON dm_messages(sender_id);
    `);

    console.log("[db] Standalone workspace tables created");
  }

  // Add status and is_private columns if they don't exist
  const columns = db.prepare("PRAGMA table_info(pm_workspaces)").all().map(c => c.name);

  if (!columns.includes('status')) {
    console.log("[db] Adding status column to pm_workspaces...");
    db.exec("ALTER TABLE pm_workspaces ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  }

  if (!columns.includes('is_private')) {
    console.log("[db] Adding is_private column to pm_workspaces...");
    db.exec("ALTER TABLE pm_workspaces ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0");
  }
}

function migrateContentPages() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS content_pages (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      excerpt TEXT,
      content TEXT,
      cover_url TEXT,
      status TEXT DEFAULT 'draft',
      in_sidebar INTEGER DEFAULT 1,
      urutan INTEGER DEFAULT 0,
      author_id TEXT,
      created_at INTEGER,
      updated_at INTEGER
    );
  `);
  // Kolom tambahan untuk editor kaya & pengelompokan.
  const kolom = new Set(
    db.prepare("SELECT name FROM pragma_table_info('content_pages')").all().map((r) => r.name)
  );
  if (!kolom.has("icon")) db.exec("ALTER TABLE content_pages ADD COLUMN icon TEXT");
  if (!kolom.has("category")) db.exec("ALTER TABLE content_pages ADD COLUMN category TEXT");
  if (!kolom.has("attachments")) db.exec("ALTER TABLE content_pages ADD COLUMN attachments TEXT");
  if (!kolom.has("deleted_at")) db.exec("ALTER TABLE content_pages ADD COLUMN deleted_at INTEGER");
  if (!kolom.has("title_style")) db.exec("ALTER TABLE content_pages ADD COLUMN title_style TEXT");

  // Kategori (submenu) halaman bisa diubah namanya & ditambah manual.
  db.exec(`
    CREATE TABLE IF NOT EXISTS page_categories (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      urutan INTEGER DEFAULT 0,
      created_at INTEGER
    );
  `);
  const adaKategori = db.prepare("SELECT COUNT(*) c FROM page_categories").get().c;
  if (!adaKategori) {
    const nama = db
      .prepare("SELECT DISTINCT TRIM(category) AS nama FROM content_pages WHERE category IS NOT NULL AND TRIM(category) <> ''")
      .all();
    const ins = db.prepare("INSERT OR IGNORE INTO page_categories (id, name, urutan, created_at) VALUES (?, ?, ?, ?)");
    nama.forEach((r, i) => ins.run("pcat_" + Date.now().toString(36) + i, r.nama, i + 1, Date.now()));
  }
}

function migratePageVersions() {
  // Riwayat isi halaman. Simpanan pertama dari setiap penyuntingan, sehingga
  // konten yang terhapus/tertimpa masih bisa dipulihkan (pernah terjadi: 4
  // halaman jadi kosong dan tidak ada salinan di server).
  db.exec(`
    CREATE TABLE IF NOT EXISTS page_versions (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      title TEXT,
      slug TEXT,
      panjang_isi INTEGER,
      sumber TEXT,
      author_id TEXT,
      snapshot TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_page_versions_page
      ON page_versions (page_id, created_at DESC);
  `);
}

function migrateActivityLog() {
  const tables = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name)
  );

  if (!tables.has("activity_log")) {
    console.log("[db] Creating activity_log table...");

    db.exec(`
      CREATE TABLE IF NOT EXISTS activity_log (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        entity_name TEXT,
        summary TEXT NOT NULL,
        changes TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (actor_id) REFERENCES members(id) ON DELETE CASCADE
      )
    `);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_activity_log_created ON activity_log(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_activity_log_actor ON activity_log(actor_id);
    `);

    console.log("[db] activity_log table created");
  }
}

// Idempotent migration: group OKR KR-lists into one folder per objective
// (named after the goal), so the OKR Juli 2026 space reads as
// Objective → KR-lists instead of 57 flat lists. Only touches lists that are
// still direct children of the OKR space.
function migrateOkrFolders() {
  const okrSpace = db.prepare("SELECT id FROM spaces WHERE id = ?").get(OKR_SPACE_ID);
  if (!okrSpace) return;
  const goals = db.prepare("SELECT id, name, krs FROM goals").all();
  if (!goals.length) return;

  // Skip if every KR-list already has a folder (already migrated).
  const orphanKrsLists = db.prepare(
    "SELECT COUNT(*) n FROM lists WHERE space_id = ? AND folder_id IS NULL"
  ).get(OKR_SPACE_ID).n;
  if (orphanKrsLists === 0) return;

  const fIns = db.prepare(
    "INSERT OR IGNORE INTO folders (id, space_id, name, position, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const fFind = db.prepare("SELECT id FROM folders WHERE space_id = ? AND name = ?");
  const lUpd = db.prepare("UPDATE lists SET folder_id = ? WHERE id = ? AND folder_id IS NULL");

  let migrated = 0;
  let pos = db.prepare("SELECT COALESCE(MAX(position), -1) + 1 p FROM folders WHERE space_id = ?").get(OKR_SPACE_ID).p;
  const tx = db.transaction(() => {
    for (const g of goals) {
      let krs;
      try { krs = JSON.parse(g.krs || "[]"); } catch { krs = []; }
      const listIds = krs.map((k) => k.listId).filter(Boolean);
      if (!listIds.length) continue;
      let folder = fFind.get(OKR_SPACE_ID, g.name);
      if (!folder) {
        const fid = `f_okr_${g.id}`;
        fIns.run(fid, OKR_SPACE_ID, g.name, pos++, Date.now());
        folder = { id: fid };
      }
      for (const lid of listIds) {
        migrated += lUpd.run(folder.id, lid).changes;
      }
    }
  });
  tx();
  if (migrated > 0) console.log(`[db] migrated ${migrated} KR list(s) into per-objective OKR folders`);
}
