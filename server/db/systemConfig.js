import { db } from "./connection.js";

// Get all configs
export function getAllConfigs() {
  return db.prepare("SELECT * FROM system_config ORDER BY category, key").all();
}

// Get configs by category
export function getConfigsByCategory(category) {
  return db.prepare("SELECT * FROM system_config WHERE category = ? ORDER BY key").all(category);
}

// Get single config by key

// Update config value
export function updateConfig(id, value) {
  return db.prepare("UPDATE system_config SET value = ?, updated_at = unixepoch() WHERE id = ?").run(value, id);
}

// Add new config
export function addConfig(category, key, value, label, description = "", type = "text") {
  return db.prepare(`
    INSERT INTO system_config (category, key, value, label, description, type)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(category, key, value, label, description, type);
}

// Delete config
export function deleteConfig(id) {
  return db.prepare("DELETE FROM system_config WHERE id = ?").run(id);
}

// Initialize default configs (called on first run)
export function initializeSystemConfig() {
  const existing = db.prepare("SELECT COUNT(*) as count FROM system_config").get();

  if (existing.count > 0) {
    return; // Already initialized
  }

  console.log("Initializing default system config...");

  const configs = [
    // OKR Types
    {
      category: "okr",
      key: "types",
      value: JSON.stringify(["1 Atau 0", "Kuantitas", "%check", "%progress", "waktu"]),
      label: "Tipe OKR",
      description: "Daftar tipe OKR yang tersedia",
      type: "json_array"
    },

    // Capping Options
    {
      category: "okr",
      key: "capping_options",
      value: JSON.stringify(["Cap 100%", "Cap 125%", "Cap 150%", "Cap 200%", "unlimited"]),
      label: "Opsi Capping",
      description: "Daftar opsi capping point untuk OKR",
      type: "json_array"
    },

    // Monitoring Status
    {
      category: "okr",
      key: "monitoring_status",
      value: JSON.stringify([
        { value: "for review", label: "For Review", color: "#6B7280" },
        { value: "kick off", label: "Kick Off", color: "#2563EB" },
        { value: "on track", label: "On Track", color: "#16A34A" },
        { value: "problem", label: "Problem", color: "#F59E0B" },
        { value: "restrukturisasi", label: "Restrukturisasi", color: "#7C3AED" },
        { value: "success", label: "Success!", color: "#10B981" },
        { value: "postponed", label: "Postponed", color: "#64748B" },
        { value: "gagal", label: "Gagal", color: "#DC2626" },
        { value: "tertinggal", label: "Tertinggal", color: "#EF4444" }
      ]),
      label: "Status Monitoring",
      description: "Daftar status monitoring OKR",
      type: "json_array"
    },

    // Approval Status
    {
      category: "okr",
      key: "approval_status",
      value: JSON.stringify([
        { value: "diajukan", label: "Diajukan", color: "#6B7280" },
        { value: "disetujui", label: "Disetujui", color: "#16A34A" },
        { value: "ditolak", label: "Ditolak", color: "#DC2626" },
        { value: "revisi", label: "Revisi", color: "#F59E0B" }
      ]),
      label: "Status Approval",
      description: "Daftar status approval OKR",
      type: "json_array"
    },

    // Performance Thresholds
    {
      category: "performance",
      key: "bad_performer_max",
      value: "59.9",
      label: "Bad Performer Max",
      description: "Nilai maksimal untuk Bad Performer",
      type: "number"
    },
    {
      category: "performance",
      key: "low_performer_max",
      value: "84.9",
      label: "Low Performer Max",
      description: "Nilai maksimal untuk Low Performer",
      type: "number"
    },
    {
      category: "performance",
      key: "middle_performer_max",
      value: "94.9",
      label: "Middle Performer Max",
      description: "Nilai maksimal untuk Middle Performer",
      type: "number"
    },
    {
      category: "performance",
      key: "high_performer_max",
      value: "119.9",
      label: "High Performer Max",
      description: "Nilai maksimal untuk High Performer",
      type: "number"
    }
  ];

  const stmt = db.prepare(`
    INSERT INTO system_config (id, category, key, value, label, description, type, created_at, updated_at)
    VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, unixepoch(), unixepoch())
  `);

  for (const config of configs) {
    stmt.run(config.category, config.key, config.value, config.label, config.description, config.type);
  }

  console.log("System config initialized with default values");
}

// Tarif uang makan prototipe v11 (Rp per makan) — area x level.
export const TARIF_MAKAN_V11 = {
  "Luar Solo Raya": { Staff: 30000, Manager: 40000, "Vice President": 50000, Direksi: 50000 },
  "Jawa–Bali": { Staff: 30000, Manager: 40000, "Vice President": 50000, Direksi: 50000 },
  "Luar Jawa–Bali": { Staff: 40000, Manager: 40000, "Vice President": 60000, Direksi: 60000 },
};

/**
 * Konfigurasi pemeliharaan database (retensi & pemeriksaan). Idempoten: nilai
 * yang sudah diubah admin tidak ditimpa.
 */
export function pastikanConfigPemeliharaan() {
  const isi = [
    ["retensi_notifikasi_hari", "90", "Retensi notifikasi (hari)", "Notifikasi yang sudah dibaca dan lebih tua dari ini dihapus; 0 = simpan semua", "number"],
    ["retensi_activity_bulan", "24", "Retensi Activity Log (bulan)", "Jejak audit lebih tua dari ini dihapus; 0 = simpan semua", "number"],
    ["optimalkan_mingguan", "true", "Optimalkan database mingguan", "PRAGMA optimize agar statistik rencana query tetap akurat", "text"],
    ["integritas_bulanan", "true", "Periksa integritas bulanan", "PRAGMA integrity_check dicatat ke log container", "text"],
  ];
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO system_config (category, key, value, label, description, type) VALUES ('pemeliharaan', ?, ?, ?, ?, ?)"
  );
  db.transaction(() => isi.forEach((r) => stmt.run(...r)))();
}

/**
 * Konfigurasi modul Perdin — idempoten (INSERT OR IGNORE), aman dijalankan
 * setiap start. Nilai yang sudah diubah admin tidak ditimpa.
 */
export function pastikanConfigPerdin() {
  const isi = [
    ["vp_project_required", "true", "VP project wajib", "D-1: VP project wajib diisi saat submit", "text"],
    ["skip_vp_if_pic_is_vp", "true", "Lewati VP bila PIC = VP", "D-2", "text"],
    ["allow_record_on_behalf", "false", "Izinkan Record Approval on Behalf", "D-3, aktifkan setelah SK", "text"],
    ["material_change_pct", "10", "Ambang perubahan material (%)", "D-4", "number"],
    ["sla_days", JSON.stringify({ pic_confirm: 2, hcga_review: 2, vp_review: 2, director_review: 3 }), "SLA per tahap (hari kerja)", "D-6", "json_object"],
    ["final_approver_ids", "[]", "Approver final (Dirut)", "ID anggota yang berwenang menyetujui tahap akhir", "json_array"],
    ["meal_rates", JSON.stringify(TARIF_MAKAN_V11), "Tarif uang makan", "Area x level (Rp per makan)", "json_object"],
    ["cost_categories", JSON.stringify(["Tiket pergi", "Tiket pulang", "Akomodasi", "Transportasi", "Konsumsi", "Uang saku", "Biaya lainnya"]), "Kategori biaya", "", "json_array"],
    ["holidays", "[]", "Hari libur", "Daftar tanggal YYYY-MM-DD", "json_array"],
  ];
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO system_config (category, key, value, label, description, type) VALUES ('perdin', ?, ?, ?, ?, ?)"
  );
  db.transaction(() => isi.forEach((r) => stmt.run(...r)))();
}
