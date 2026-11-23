// Seed data — divisi + 35 karyawan Nyalanesia (dari CSV HR).
// Sejak Fase D (v2.7.0) tidak ada lagi data demo model lama (spaces/lists/tasks/
// goals/automations): semuanya dihapus lewat migrasi 004.

const EMPLOYEES = [
  ["Product", "Abiyyu Setrayana", "Web Developer"],
  ["Creative", "Achmadef Chakim", "Graphic Designer"],
  ["Creative", "Adelia Bayumurti", "Creative Designer"],
  ["Supply Chain & Operation", "Aditya Kusuma Putra", "Quality Control Manager"],
  ["Marketing", "Akbar Bagus Wicaksono", "Strategist Partnership Manager"],
  ["Creative", "Aqib Wisnu Priatmojo", ""],
  ["Marketing", "Arifin Nurdin (Aa Diens)", "Project & Partnership Officer"],
  ["Organizational Integration", "Arvinda Bangkit Bernando", "Accounting Officer"],
  ["Supply Chain & Operation", "Dhenisa Gitviana Putri", "Editor in Chief"],
  ["Product", "Diva Afrilian Putri Wulantari", "Customer Success"],
  ["Supply Chain & Operation", "Ega Prafitiasari", "Script Verifier"],
  ["Product", "Eka Indrayani", "Associate Product Manager"],
  ["Supply Chain & Operation", "Ferry Kurniawan", "Distribution Officer"],
  ["Sales", "Fitria Nuryani", "Vice President Sales"],
  ["Marketing", "GILANG IBNU SOFIAN", "Project & Partnership Officer"],
  ["Sales", "Indah Permata Azani", "Senior Digital Sales"],
  ["Board of Directors", "Khabib Bima Setiyawan", "Managing Director"],
  ["Board of Directors", "Lenang Manggala", "Chief Executive Officer"],
  ["Product", "Madiaz Roby Santoso", "Web & Platform DevOps"],
  ["Sales", "Mayasita Dewi", "Digital Sales"],
  ["Organizational Integration", "Mohamad Sufri Hakim", "Legal & Compliance Officer"],
  ["Supply Chain & Operation", "Nurul Latifah", "Script Verifier"],
  ["Supply Chain & Operation", "Rendy Langgeng Tri Yusniar", "Vice President Supply Chain"],
  ["Creative", "Rini Rahyuni", "Social Media Officer"],
  ["Organizational Integration", "Ririn Hani", "Human Capital & General Affair"],
  ["Marketing", "Ririn Setyowati", "Vice President Marketing"],
  ["Sales", "Rizky Mayliana Damayanti", "Digital Sales"],
  ["Product", "Salma Al-Ghiffary", "Customer Success"],
  ["Marketing", "Setyawan Hayu Primono", "Project & Partnership Officer"],
  ["Product", "Shafa Larasati", "Associate Product Officer"],
  ["Organizational Integration", "Shelvia Albertina Anggraeni", "Finance Manager"],
  ["Organizational Integration", "Sugih Dibyo Wicaksono", "Vice President Organization Integration"],
  ["Product", "Wildan Ibnu Chory", "Vice President Product"],
  ["Supply Chain & Operation", "Yolla Panji Pratama", "Production Officer"],
  ["Marketing", "Yosaphat Hari Setyawan Wijayanto", "Marketing Administrator"],
];


const DIREKSI_PATTERNS = ["managing director", "chief"];
const VP_PATTERN = "vice president";

const DEPARTMENTS = [
  { name: "Board of Directors",          color: "#E8590C" }, // flame
  { name: "Product",                     color: "#16A34A" }, // green
  { name: "Creative",                    color: "#8B5CF6" }, // violet
  { name: "Marketing",                   color: "#0EA5E9" }, // sky
  { name: "Sales",                       color: "#DC2626" }, // red
  { name: "Supply Chain & Operation",    color: "#F59F00" }, // amber
  { name: "Organizational Integration",  color: "#2563EB" }, // blue
];

// Avatar color palette (cycled for visual distinction among members)

const AVATAR_PALETTE = [
  "#E8590C", "#2563EB", "#16A34A", "#8B5CF6", "#0EA5E9",
  "#F59F00", "#DC2626", "#0891B2", "#7C3AED", "#DB2777",
  "#059669", "#EA580C", "#4F46E5", "#0D9488", "#CA8A04",
  "#9333EA", "#E11D48", "#65A30D", "#0284C7", "#D97706",
];


function deriveLevel(title) {
  const t = (title || "").toLowerCase();
  if (!t.trim()) return "Staff";
  if (VP_PATTERN && t.includes(VP_PATTERN)) return "Vice President";
  if (DIREKSI_PATTERNS.some((p) => t.includes(p))) return "Direksi";
  if (t.includes("manager")) return "Manager";
  return "Staff";
}

function deriveInit(name) {
  const parts = name.trim().split(/\s+/);
  const a = parts[0]?.[0] || "";
  const b = parts[1]?.[0] || "";
  return (a + b).toUpperCase();
}

function deriveShort(name, taken) {
  const base = name.trim().split(/\s+/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  let short = base;
  let n = 2;
  while (taken.has(short.toLowerCase())) {
    short = base + n;
    n++;
  }
  taken.add(short.toLowerCase());
  return short.charAt(0).toUpperCase() + short.slice(1);
}


/**
 * Isi database kosong: divisi, anggota, dan bot. Idempoten (menghapus baris
 * lebih dulu) agar seed ulang deterministik.
 */
export function seed(db) {
  const wipe = db.transaction(() => {
    for (const t of ["activity_log", "sessions", "members", "divisions"]) db.exec(`DELETE FROM ${t}`);
  });
  wipe();

  const divisionSeeds = DEPARTMENTS.map((d, i) => ({ id: `dv${i + 1}`, name: d.name, color: d.color }));
  const dvInsert = db.prepare("INSERT INTO divisions (id, name, color, created_at) VALUES (?, ?, ?, ?)");
  for (const d of divisionSeeds) dvInsert.run(d.id, d.name, d.color, Date.now());

  const memberSeeds = [];
  const takenShorts = new Set();
  EMPLOYEES.forEach((row, i) => {
    const [dept, name, title] = row;
    const dv = divisionSeeds.find((d) => d.name === dept);
    memberSeeds.push({
      id: `u${i + 1}`,
      name,
      short: deriveShort(name, takenShorts),
      init: deriveInit(name),
      color: AVATAR_PALETTE[i % AVATAR_PALETTE.length],
      division_id: dv?.id || null,
      level: deriveLevel(title),
      is_admin: name === "Lenang Manggala" ? 1 : 0,
      role: name === "Lenang Manggala" || name === "Ririn Hani" ? "helpdesk" : "staff",
      email: name === "Ririn Hani" ? "helpdesk@nyalanesia.id" : null,
      password_hash:
        name === "Ririn Hani" ? "$2b$10$xRqDG1nDeAYLh5D0MTefx.CmmzfUvsbNLBznTA7SQLzzbiPoD72XC" : null,
    });
  });
  memberSeeds.push({
    id: "bot",
    name: "Otomatisasi Nyala",
    short: "Otomatisasi",
    init: "⚡",
    color: "#161B26",
    division_id: null,
    level: "Staff",
    is_bot: 1,
  });

  const mInsert = db.prepare(
    `INSERT INTO members (id, name, short, init, color, division_id, is_bot, is_admin, level, role, email, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const m of memberSeeds) {
    const role = m.role || (m.is_admin ? "helpdesk" : "staff");
    mInsert.run(
      m.id, m.name, m.short, m.init, m.color, m.division_id,
      m.is_bot || 0, m.is_admin || 0, m.level, role,
      m.email || null, m.password_hash || null, Date.now()
    );
  }

  return { divisions: divisionSeeds.length, members: memberSeeds.length };
}
