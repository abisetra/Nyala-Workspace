// Seed data — 35 real Nyalanesia employees from HR CSV + demo workspace content
import { uid, dayOffset } from "../utils.js";

// ---- OKR Juli 2026 — parsed from CAPAIAN OKR 2026 - 1_1_OKR_Juli26.csv ----
// Each row: { objective, kr, leader, assignees (short names), startDate, dueDate, target, tipe, bobot, note }
const OKR_ROWS = [
  // Objective 1 — Mencetak Total Revenue 975 Juta
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Mencetak Total Revenue 975 Juta", leader: "LENANG", assignees: ["RIRIN", "AQIB", "FITRIA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 975, tipe: "Kuantitas, Unlimited", bobot: 5, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Program GSMB dan SLN 200 Juta", leader: "INDAH", assignees: ["INDAH", "ALFAN", "KIKI", "FITRIA", "FIDA", "NURDIN", "GILANG", "RIRIN", "AQIB"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 200, tipe: "Kuantitas, Unlimited", bobot: 5, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Program AMB + Bootcamp 40 Juta", leader: "AQIB", assignees: ["AQIB", "SITA", "NURDIN", "SALMA", "INDAH"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 40, tipe: "Kuantitas, Cap 150%", bobot: 3, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Produk Non Literasi 120 Juta", leader: "FITRIA", assignees: ["FITRIA", "SITA", "KIKI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 120, tipe: "Kuantitas, Unlimited", bobot: 4, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Festival Literasi Denpasar 350 Juta", leader: "RIRIN", assignees: ["RIRIN", "HARI", "FITRIA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 350, tipe: "Kuantitas, Unlimited", bobot: 5, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Festival Literasi Berau 50 Juta", leader: "AKBAR", assignees: ["AKBAR", "RIRIN", "FITRIA", "HAYU"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 50, tipe: "Kuantitas, Cap 150%", bobot: 3, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Festival Literasi Paser 200 Juta", leader: "AKBAR", assignees: ["AKBAR", "ALFAN", "KIKI", "INDAH", "HARI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 200, tipe: "Kuantitas, Unlimited", bobot: 5, note: "" },
  { objective: "Mencetak Total Revenue 975 Juta", kr: "Revenue Festival Literasi OKI 40 Juta", leader: "GILANG", assignees: ["GILANG", "HARI", "KIKI", "INDAH"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 40, tipe: "Kuantitas, Cap 150%", bobot: 3, note: "" },

  // Objective 2 — Implementasi Strategi Massive Penetration
  { objective: "Implementasi Strategi Massive Penetration", kr: "Implementasi Strategi Massive Penetration", leader: "LENANG", assignees: ["LENANG"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 150%", bobot: 3, note: "" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Hasilkan 300 Leads Literasi Reguler (All Kanal)", leader: "INDAH", assignees: ["INDAH", "NURDIN", "GILANG", "AQIB", "FIDA", "ALFAN", "RIRIN", "HAYU"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 300, tipe: "Kuantitas, Cap 200%", bobot: 3, note: "" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Hasilkan 1.000 Prospek Literasi Reguler (All Kanal)", leader: "AQIB", assignees: ["NURDIN", "HARI", "HAYU", "GILANG", "AQIB", "RINI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 1000, tipe: "Kuantitas, Cap 150%", bobot: 2, note: "- Webinar\n- Penggerak Literasi\n- Iklan\n- Medsos" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Hasilkan 400 Prospek FL Berau + Bandung Barat", leader: "AKBAR", assignees: ["AKBAR", "RIRIN", "HAYU"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 400, tipe: "Kuantitas, Cap 150%", bobot: 2, note: "" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Penyusunan Deck dan Pitching Pertamina UMK", leader: "BIMA", assignees: ["BIMA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 3, note: "" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Pembaruan Website Festival Literasi Daerah", leader: "AQIB", assignees: ["AQIB", "ABI", "CHAKIM", "ROBY"], startDate: "2026-07-01", dueDate: "2026-07-10", target: 100, tipe: "% Progres, Cap 100%", bobot: 2, note: "- OKI\n- Paser\n- Bandung Barat" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Training dan Talent Positioning Tim Bizdev", leader: "LENANG", assignees: ["RIRIN", "FITRIA", "AQIB"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 2, note: "" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Rilis Rekrutmen Penggerak Literasi Daerah", leader: "RIRIN", assignees: ["AKBAR", "AQIB", "RIRIN"], startDate: "2026-07-13", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 2, note: "" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Pendaftaran MagangHub Untuk Perkuat Tim", leader: "SUGIH", assignees: ["SUGIH", "HANI"], startDate: "2026-07-01", dueDate: "2026-07-15", target: 100, tipe: "% Progres, Cap 100%", bobot: 2, note: "DIAJUKAN" },
  { objective: "Implementasi Strategi Massive Penetration", kr: "Rekrutmen 3 Posisi untuk Perkuat Tim Bizdev", leader: "LENANG", assignees: ["HANI"], startDate: "2026-07-01", dueDate: "2026-07-08", target: 3, tipe: "Kuantitas, Cap 100%", bobot: 2, note: "" },

  // Objective 3 — Akuntabilitas Divisi Keuangan
  { objective: "Akuntabilitas Divisi Keuangan", kr: "Akuntabilitas Divisi Keuangan", leader: "SUGIH", assignees: ["SUGIH", "SHELVIA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 125%, % Progres", bobot: 2, note: "DIAJUKAN" },
  { objective: "Akuntabilitas Divisi Keuangan", kr: "Laporan Keuangan Juni Ontime", leader: "SUGIH", assignees: ["SUGIH", "SHELVIA", "ARVINDA"], startDate: "2026-07-01", dueDate: "2026-07-07", target: 100, tipe: "Waktu, Cap 125%", bobot: 3, note: "DIAJUKAN" },
  { objective: "Akuntabilitas Divisi Keuangan", kr: "Penjurnalan dan Rekonsiliasi Dipsy Juli 2026", leader: "SUGIH", assignees: ["ARVINDA", "SUGIH"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 90, tipe: "% Progres, Cap 125%", bobot: 2, note: "DIAJUKAN" },
  { objective: "Akuntabilitas Divisi Keuangan", kr: "Penuntasan Kewajiban Perpajakan", leader: "SUGIH", assignees: ["SHELVIA", "SUGIH"], startDate: "2026-07-01", dueDate: "2026-07-15", target: 100, tipe: "Cap 100%, % Progres", bobot: 1, note: "DIAJUKAN" },
  { objective: "Akuntabilitas Divisi Keuangan", kr: "Weekly Update RAB", leader: "SUGIH", assignees: ["ARVINDA", "SUGIH"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 4, tipe: "Cap 100%, % Check", bobot: 2, note: "DIAJUKAN" },

  // Objective 4 — Membangun Integrasi Organisasi
  { objective: "Membangun Integrasi Organisasi", kr: "Membangun Integrasi Organisasi", leader: "SUGIH", assignees: ["SUGIH", "HANI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN" },
  { objective: "Membangun Integrasi Organisasi", kr: "Pelaksanaan Kegiatan Keagamaan", leader: "SUGIH", assignees: ["SUGIH", "HANI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 6, tipe: "% Check, Cap 100%", bobot: 1, note: "DIAJUKAN" },
  { objective: "Membangun Integrasi Organisasi", kr: "Penuntasan Ke SDM an Bulan Juli 2026", leader: "SUGIH", assignees: ["SUGIH", "HANI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN\nEvaluasi PKWT: 1. Hayu; 2. Adel; 3. Abi\nRekrutmen Paid Intern: 1. Sales" },
  { objective: "Membangun Integrasi Organisasi", kr: "Penuntasan Legalitas Perusahaan", leader: "SUGIH", assignees: ["SUGIH", "MS.HAKIM"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN" },
  { objective: "Membangun Integrasi Organisasi", kr: "Survey Karyawan dan Evaluasi Semester I", leader: "SUGIH", assignees: ["SUGIH", "HANI", "MS.HAKIM", "BIMA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN" },

  // Objective 5 — Eksekusi Program Berjalan Tepat Waktu dan Berkualitas
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", leader: "WILDAN", assignees: ["EKA", "WILDAN", "RIRIN", "SHAFA", "AKBAR"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 125%", bobot: 3, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "100% Maintenance Program", leader: "EKA", assignees: ["SHAFA", "DIVA", "EKA", "SALMA", "YOLLA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 125%", bobot: 2, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "90% Ketepatan Waktu Front End", leader: "EKA", assignees: ["SHAFA", "DIVA", "EKA", "SALMA", "ROBY", "ABI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 90, tipe: "% Progres, Cap 125%", bobot: 3, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Pengajuan Puspresnas FL Denpasar", leader: "SHAFA", assignees: ["SHAFA", "SALMA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 2, tipe: "% Progres, Cap 100%", bobot: 3, note: "1. Pengajuan Denpasar - Cerpen\n2. Pengajuan Denpasar - Esai" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Penuntasan Fasilitas Program", leader: "EKA", assignees: ["EKA", "CHAKIM", "ADELIA", "RINI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 5, tipe: "% Progres, Cap 100%", bobot: 3, note: "Fasilitas Launching Buku untuk:\n1. SLN Paket Lengkap\n2. SMP Negeri 2 Kembang Janggut - Optimal\n3. SMA Wijaya Kusuma - Optimal\n4. MIN 27 Aceh Besar - GSMB\n5. AMB Bootcamp" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Launching FL Batam #2", leader: "AKBAR", assignees: ["EKA", "ABI", "ROBY", "AKBAR", "RINI", "ADELIA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Launching FL Bandung Barat #1", leader: "AKBAR", assignees: ["CHAKIM", "ADELIA", "EKA", "AQIB", "AKBAR", "ABI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Launching FL Bangli #2", leader: "RIRIN", assignees: ["ROBY", "CHAKIM", "RIRIN", "ABI", "RINI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 2, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Launching NextGen Teacher Academy 2026 #8", leader: "SHAFA", assignees: ["SHAFA", "RINI", "ADELIA", "ROBY", "INDAH", "AQIB", "HARI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 50, tipe: "Cap 100%, % Progres", bobot: 2, note: "DIAJUKAN" },
  { objective: "Eksekusi Program Berjalan Tepat Waktu dan Berkualitas", kr: "Akuisisi User Nyalanesia 3000 Akun", leader: "WILDAN", assignees: ["WILDAN", "BIMA", "AQIB"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 2000, tipe: "Kuantitas", bobot: 2, note: "DIAJUKAN" },

  // Objective 6 — Membangun ekosistem digital Nyalanesia yang scalable & stabil
  { objective: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", kr: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", leader: "BIMA", assignees: ["WILDAN", "BIMA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 3, note: "" },
  { objective: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", kr: "Nyalaapp: Perancangan Dashboard SLN, Sertifikat Peserta & Kepsek, SKJ, Daily Maintenance", leader: "BIMA", assignees: ["BIMA", "WILDAN", "ABI", "ROBY"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 4, note: "DIAJUKAN" },
  { objective: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", kr: "Pembuatan Fitur Event", leader: "WILDAN", assignees: ["WILDAN", "ABI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 25, tipe: "% Progres, Cap 100%", bobot: 2, note: "" },
  { objective: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", kr: "Dipsy: Mitra Penerbitan, Penjurian, Sertifikat, Daily Maintenance", leader: "BIMA", assignees: ["BIMA", "WILDAN"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 4, note: "DIAJUKAN" },
  { objective: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", kr: "Implementasi & Launching Tools Proyek SLN", leader: "WILDAN", assignees: ["ABI", "ROBY", "WILDAN"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 2, tipe: "% Progres, Cap 100%", bobot: 3, note: "DIAJUKAN" },
  { objective: "Membangun ekosistem digital Nyalanesia yang scalable & stabil", kr: "Transisi Implementasi Dipsy", leader: "WILDAN", assignees: ["ADITYA", "DHENISA", "INDAH", "SHELVIA", "HARI"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "% Progres, Cap 100%", bobot: 3, note: "DIAJUKAN" },

  // Objective 7 — Running Back End Program On Time
  { objective: "Running Back End Program On Time", kr: "Running Back End Program On Time", leader: "RENDY", assignees: ["ADITYA", "DHENISA", "RENDY"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 3, note: "DISETUJUI" },
  { objective: "Running Back End Program On Time", kr: "100% Penuntasan Redaksi Verifikasi Naskah", leader: "DHENISA", assignees: ["DHENISA", "EGA", "NURUL"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 3, note: "DISETUJUI — OKR SPCO 2025 - Baru" },
  { objective: "Running Back End Program On Time", kr: "100% Penuntasan Redaksi Siap Terbit", leader: "DHENISA", assignees: ["DHENISA", "EGA", "NURUL"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 3, note: "DISETUJUI — OKR SPCO 2025 - Baru" },
  { objective: "Running Back End Program On Time", kr: "100% Penuntasan Redaksi Kirim Produksi", leader: "ADITYA", assignees: ["ADITYA", "DHENISA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 3, note: "DISETUJUI — OKR SPCO 2025 - Baru" },
  { objective: "Running Back End Program On Time", kr: "100% Penuntasan Produksi", leader: "ADITYA", assignees: ["ADITYA", "YOLLA"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 3, note: "DISETUJUI — OKR SPCO 2025 - Baru" },
  { objective: "Running Back End Program On Time", kr: "100% Penuntasan Distribusi", leader: "ADITYA", assignees: ["ADITYA", "FERRY"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 100, tipe: "Cap 100%, % Progres", bobot: 2, note: "DISETUJUI — OKR SPCO 2025 - Baru" },
  { objective: "Running Back End Program On Time", kr: "98% Ketepatan Waktu Back End", leader: "RENDY", assignees: ["RENDY", "EGA", "DHENISA", "YOLLA", "FERRY", "ADITYA", "NURUL"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 98, tipe: "Cap 100%, % Progres", bobot: 2, note: "DISETUJUI — OKR SPCO 2025 - Baru" },
  { objective: "Running Back End Program On Time", kr: "Dealing Kerjasama Mitra Penerbitan, Mitra Percetakan, Mitra Fasilitas Tahun 2026", leader: "RENDY", assignees: ["RENDY"], startDate: "2026-07-01", dueDate: "2026-07-31", target: 7, tipe: "Kuantitas, Cap 100%", bobot: 3, note: "DISETUJUI" },
];

// SHORT name (as written in OKR CSV LEADER/ASSIGNEE column) -> full Employee Name.
// Built from Employee (hr.employee) CSV. Unmatched shorts are absent and will
// be skipped during seeding with a one-time console.warn per short.
const SHORT_TO_FULL = {
  RIRIN: "Ririn Setyowati",
  AQIB: "Aqib Wisnu Priatmojo",
  FITRIA: "Fitria Nuryani",
  LENANG: "Lenang Manggala",
  INDAH: "Indah Permata Azani",
  SITA: "Mayasita Dewi",
  SALMA: "Salma Al-Ghiffary",
  NURDIN: "Arifin Nurdin (Aa Diens)",
  GILANG: "GILANG IBNU SOFIAN",
  HARI: "Yosaphat Hari Setyawan Wijayanto",
  KIKI: "Rizky Mayliana Damayanti",
  AKBAR: "Akbar Bagus Wicaksono",
  BIMA: "Khabib Bima Setiyawan",
  ABI: "Abiyyu Setrayana",
  CHAKIM: "Achmadef Chakim",
  ROBY: "Madiaz Roby Santoso",
  HAYU: "Setyawan Hayu Primono",
  SUGIH: "Sugih Dibyo Wicaksono",
  HANI: "Ririn Hani",
  ARVINDA: "Arvinda Bangkit Bernando",
  SHELVIA: "Shelvia Albertina Anggraeni",
  EKA: "Eka Indrayani",
  WILDAN: "Wildan Ibnu Chory",
  SHAFA: "Shafa Larasati",
  DIVA: "Diva Afrilian Putri Wulantari",
  YOLLA: "Yolla Panji Pratama",
  ADITYA: "Aditya Kusuma Putra",
  DHENISA: "Dhenisa Gitviana Putri",
  EGA: "Ega Prafitiasari",
  NURUL: "Nurul Latifah",
  FERRY: "Ferry Kurniawan",
  RENDY: "Rendy Langgeng Tri Yusniar",
  RINI: "Rini Rahyuni",
  ADELIA: "Adelia Bayumurti",
  "MS.HAKIM": "Mohamad Sufri Hakim",
  // Unmatched in employee CSV — left absent so they are skipped:
  // KIKI, ALFAN, FIDA
};

// Derive KR metric type from the CSV "TIPE OKR" column. "Kuantitas" -> "number",
// anything else ("% Progres" / "Waktu" / "% Check") is percentage-like -> "number" too.
function krTypeFromTipe(tipe) {
  const t = (tipe || "").toLowerCase();
  return "number";
}

// Parse a QTY TARGET value that may contain thousands separators ("1.000") or be empty.
function parseTarget(raw) {
  if (raw === undefined || raw === null || raw === "") return 100;
  const n = Number(String(raw).replace(/\./g, "").replace(/,/g, "."));
  return Number.isFinite(n) && n >= 0 ? n : 100;
}

// Hardcoded HR CSV data (Department, Employee Name, Job Position)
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

// Department -> division id + color (distinct flame/amber/blue/etc. palette per dept)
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

export function seed(db, { divisions, members, spaces, goals, automations }) {
  // Idempotent: wipe all existing rows so re-seeds are deterministic.
  const TABLES = [
    "activity_log", "sessions", "automations", "goal_comments", "goal_members",
    "goals", "comments", "task_assignees", "tasks", "lists", "folders", "spaces",
    "members", "divisions",
  ];
  const wipe = db.transaction(() => {
    for (const t of TABLES) db.exec(`DELETE FROM ${t}`);
  });
  wipe();

  // ---- Divisions (7 unique departments) ----
  const divisionSeeds = DEPARTMENTS.map((d, i) => ({
    id: `dv${i + 1}`, name: d.name, color: d.color,
  }));
  const dvInsert = db.prepare(`INSERT INTO divisions (id, name, color, created_at) VALUES (?, ?, ?, ?)`);
  for (const d of divisionSeeds) dvInsert.run(d.id, d.name, d.color, Date.now());
  const divisionByName = (name) => divisionSeeds.find((d) => d.name === name);

  // ---- Members (35 real humans + 1 automation bot) ----
  const memberSeeds = [];
  const takenShorts = new Set();
  EMPLOYEES.forEach((row, i) => {
    const [dept, name, title] = row;
    const dv = divisionByName(dept);
    memberSeeds.push({
      id: `u${i + 1}`,
      name,
      short: deriveShort(name, takenShorts),
      init: deriveInit(name),
      color: AVATAR_PALETTE[i % AVATAR_PALETTE.length],
      division_id: dv?.id || null,
      level: deriveLevel(title),
      is_admin: name === "Lenang Manggala" ? 1 : 0,
      role: name === "Lenang Manggala" ? "helpdesk" : name === "Ririn Hani" ? "helpdesk" : "staff",
      email: name === "Ririn Hani" ? "helpdesk@nyalanesia.id" : null,
      password_hash: name === "Ririn Hani" ? "$2b$10$xRqDG1nDeAYLh5D0MTefx.CmmzfUvsbNLBznTA7SQLzzbiPoD72XC" : null,
    });
  });
  // Bot
  memberSeeds.push({
    id: "bot", name: "Otomatisasi Nyala", short: "Otomatisasi",
    init: "⚡", color: "#161B26", division_id: null, level: "Staff", is_bot: 1,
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
  const memberByName = (name) => memberSeeds.find((m) => m.name === name);

  // Convenience: real member ids used in demo data (was u1..u5)
  const L  = memberByName("Lenang Manggala").id;          // CEO (was u1)
  const S  = memberByName("Salma Al-Ghiffary").id;        // Customer Success
  const W  = memberByName("Wildan Ibnu Chory").id;        // VP Product
  const R  = memberByName("Rini Rahyuni").id;             // Social Media
  const M  = memberByName("Madiaz Roby Santoso").id;      // DevOps
  const Ma = memberByName("Mayasita Dewi").id;            // Sales
  const Se = memberByName("Setyawan Hayu Primono").id;    // Partnership
  const Sh = memberByName("Shafa Larasati").id;           // Product Officer

  const STD = () => [
    { id: "todo", name: "Rencana", color: "#94A3B8", done: false },
    { id: "progress", name: "Dikerjakan", color: "#2563EB", done: false },
    { id: "review", name: "Ditinjau", color: "#F59F00", done: false },
    { id: "done", name: "Selesai", color: "#16A34A", done: true },
  ];

  // ---- Spaces + folders + lists + tasks ----
  const spInsert = db.prepare(`INSERT INTO spaces (id, name, color, position, created_at) VALUES (?, ?, ?, ?, ?)`);
  const fInsert  = db.prepare(`INSERT INTO folders (id, space_id, name, position, created_at) VALUES (?, ?, ?, ?, ?)`);
  const lInsert  = db.prepare(`INSERT INTO lists (id, space_id, folder_id, name, statuses, custom_fields, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const tInsert  = db.prepare(`INSERT INTO tasks (id, list_id, title, description, status_id, priority, due_date, custom_values, subtasks, attachments, created_at, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const taInsert = db.prepare(`INSERT INTO task_assignees (task_id, member_id) VALUES (?, ?)`);
  const cInsert  = db.prepare(`INSERT INTO comments (id, task_id, author_id, text, created_at) VALUES (?, ?, ?, ?, ?)`);

  const task = (listId, o) => {
    const id = o.id || uid();
    tInsert.run(
      id, listId, o.title, o.desc || "", o.statusId, o.priority || "normal", o.dueDate || null,
      JSON.stringify(o.cf || {}), JSON.stringify(o.subtasks || []), JSON.stringify(o.attachments || []),
      Date.now(), o.position || 0
    );
    for (const a of (o.assigneeIds || [])) taInsert.run(id, a);
    for (const c of (o.comments || [])) cInsert.run(c.id || uid(), id, c.authorId, c.text, c.at || Date.now());
    return id;
  };

  // ---- Space — OKR Juli 2026 (container for all KR-linked lists) ----
  // Note: project demo spaces (GSMB Nasional, SLN 2026, AMB Bootcamp,
  // Majalah Nyala) were removed for production deploy. The dataset now ships
  // with members + divisions + OKR Juli 2026 only.
  const _bookStatuses = [
    { id: "naskah", name: "Naskah Masuk", color: "#94A3B8", done: false },
    { id: "editing", name: "Penyuntingan", color: "#8B5CF6", done: false },
    { id: "layout", name: "Tata Letak", color: "#F59F00", done: false },
    { id: "cetak", name: "Naik Cetak", color: "#2563EB", done: false },
    { id: "terbit", name: "Terbit", color: "#16A34A", done: true },
  ];
  void _bookStatuses;
  const OKR_SPACE_ID = "sp_okr";
  spInsert.run(OKR_SPACE_ID, "OKR Juli 2026", "#E8590C", 4, Date.now());
  db.prepare("UPDATE spaces SET is_okr = 1 WHERE id = ?").run(OKR_SPACE_ID);

  // Resolve a SHORT name to a member id; warns once per unmatched short.
  const warnedShorts = new Set();
  const memberIdByShort = (short) => {
    const full = SHORT_TO_FULL[short];
    if (!full) {
      if (!warnedShorts.has(short)) {
        warnedShorts.add(short);
        console.warn(`[seed] OKR short name "${short}" has no full-name mapping; skipped.`);
      }
      return null;
    }
    const m = memberByName(full);
    if (!m) {
      if (!warnedShorts.has(short)) {
        warnedShorts.add(short);
        console.warn(`[seed] OKR short "${short}" -> "${full}" not found in members; skipped.`);
      }
      return null;
    }
    return m.id;
  };

  // Build one List per KR (sequential ids) under a per-objective folder, and
  // collect KR metadata so each goal can reference its lists via listId.
  const okrFolderInsert = db.prepare(`INSERT INTO folders (id, space_id, name, position, created_at) VALUES (?, ?, ?, ?, ?)`);
  const okrListInsert = db.prepare(`INSERT INTO lists (id, space_id, folder_id, name, statuses, custom_fields, leader_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const okrLmInsert = db.prepare(`INSERT OR IGNORE INTO list_members (list_id, member_id) VALUES (?, ?)`);
  const okrDefaultStatuses = () => [
    { id: "todo", name: "Rencana", color: "#94A3B8", done: false },
    { id: "progress", name: "Dikerjakan", color: "#2563EB", done: false },
    { id: "review", name: "Ditinjau", color: "#F59F00", done: false },
    { id: "done", name: "Selesai", color: "#16A34A", done: true },
  ];

  // Group rows by objective preserving CSV order.
  const objectivesOrder = [];
  const rowsByObjective = new Map();
  for (const row of OKR_ROWS) {
    if (!rowsByObjective.has(row.objective)) {
      rowsByObjective.set(row.objective, []);
      objectivesOrder.push(row.objective);
    }
    rowsByObjective.get(row.objective).push(row);
  }

  // One folder per objective, named after the objective.
  const folderIdByObjective = new Map();
  objectivesOrder.forEach((objName, idx) => {
    const fid = `f_okr_g${idx + 1}`;
    okrFolderInsert.run(fid, OKR_SPACE_ID, objName, idx, Date.now());
    folderIdByObjective.set(objName, fid);
  });

  let okrListSeq = 0;
  const krsByObjective = new Map();
  OKR_ROWS.forEach((row) => {
    okrListSeq += 1;
    const listId = `l_okr_${okrListSeq}`;
    const folderId = folderIdByObjective.get(row.objective) || null;
    const leaderId = memberIdByShort(row.leader) || null;
    const assigneeIds = (row.assignees || [])
      .map(memberIdByShort)
      .filter(Boolean);
    okrListInsert.run(
      listId, OKR_SPACE_ID, folderId, row.kr,
      JSON.stringify(okrDefaultStatuses()), JSON.stringify([]),
      leaderId, okrListSeq - 1, Date.now()
    );
    for (const mid of assigneeIds) okrLmInsert.run(listId, mid);

    const target = parseTarget(row.target);
    const bobot = row.bobot && row.bobot > 0 ? row.bobot : 1;
    if (!krsByObjective.has(row.objective)) krsByObjective.set(row.objective, []);
    krsByObjective.get(row.objective).push({
      id: uid(),
      type: krTypeFromTipe(row.tipe),
      name: row.kr,
      target,
      current: 0,
      bobot,
      tipe: row.tipe,
      listId,
    });
  });

  // ---- Goals: 7 CSV objectives + their KRs ----
  const gInsert = db.prepare(`INSERT INTO goals (id, name, owner_id, leader_id, due, krs, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const gmInsert = db.prepare(`INSERT OR IGNORE INTO goal_members (goal_id, member_id) VALUES (?, ?)`);
  const gcInsert = db.prepare(`INSERT INTO goal_comments (id, goal_id, author_id, text, created_at) VALUES (?, ?, ?, ?, ?)`);

  objectivesOrder.forEach((objName, idx) => {
    const goalId = `g${idx + 1}`;
    const rows = rowsByObjective.get(objName);
    const krs = krsByObjective.get(objName);
    // Leader = first KR's leader short (fallback to CEO).
    const leaderShort = rows[0].leader;
    const leaderId = memberIdByShort(leaderShort) || L;
    // Due = max dueDate among KRs, fallback end of July.
    const dueDates = rows.map((r) => r.dueDate).filter(Boolean).sort();
    const due = dueDates[dueDates.length - 1] || "2026-07-31";
    // Members = union of all assignees + leader across this objective's KRs.
    const memberShorts = new Set();
    rows.forEach((r) => {
      if (r.leader) memberShorts.add(r.leader);
      (r.assignees || []).forEach((a) => memberShorts.add(a));
    });
    const memberIds = [...memberShorts].map(memberIdByShort).filter(Boolean);

    gInsert.run(goalId, objName, leaderId, leaderId, due, JSON.stringify(krs), Date.now());
    for (const mid of memberIds) gmInsert.run(goalId, mid);

    // Seed a comment per objective from the first KR that carries a note.
    const noted = rows.find((r) => r.note && r.note.trim());
    if (noted) {
      const authorId = memberIdByShort(noted.leader) || L;
      gcInsert.run(uid(), goalId, authorId, `Catatan: ${noted.note.split("\n")[0]}`, Date.now() - idx * 86400000);
    }
  });

  // ---- Automations ----
  // One sample automation on the first OKR KR-list so the feature is
  // represented in the deploy dataset (project-demo automations were removed).
  const aInsert = db.prepare(`INSERT INTO automations (id, list_id, enabled, trigger_type, trigger_value, action_type, action_value, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const firstOkrList = db.prepare("SELECT id FROM lists WHERE space_id='sp_okr' ORDER BY position LIMIT 1").get();
  if (firstOkrList) {
    aInsert.run("a1", firstOkrList.id, 1, "status_to", "done", "add_comment", "Tugas ditandai selesai. Kerja bagus, tim! 🔥", Date.now());
  }

  // ---- List-level leader + members (new concept: leadership on List, not OKR) ----
  // Staffing for the OKR KR-lists is set in the OKR block above (leader_id +
  // list_members). The old project-demo roster (l1–l6) was removed along with
  // those spaces for production deploy.

  return {
    divisions: divisionSeeds.length,
    members: memberSeeds.length,
    tasks: db.prepare("SELECT COUNT(*) n FROM tasks").get().n,
  };
}
