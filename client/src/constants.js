// Design tokens & constants for NyalaOS v2
export const C = {
  // Base colors
  paper: "#F8F9FA",
  ink: "#161B26",
  card: "#FFFFFF",
  text: "#1F2937",
  mute: "#6B7280",
  line: "#E5E7EB",
  inkLine: "#2A3142",

  // Brand colors
  flame: "#E8590C",
  ember: "#DC2626",
  amber: "#F59E0B",

  // Status colors
  blue: "#2563EB",
  green: "#16A34A",
  red: "#DC2626",
  yellow: "#F59E0B",
  purple: "#7C3AED",
  slate: "#64748B",
};

export const FONT_D = "'DM Sans', -apple-system, sans-serif";
export const FONT_B = "'Inter', -apple-system, sans-serif";

// Performance status thresholds (default - can be customized via settings)
export const PERFORMER_STATUS = {
  bad: { label: "Bad Performer", color: "#DC2626", min: 0, max: 59.9 },
  low: { label: "Low Performer", color: "#F59E0B", min: 60, max: 84.9 },
  middle: { label: "Middle Performer", color: "#2563EB", min: 85, max: 94.9 },
  high: { label: "High Performer", color: "#16A34A", min: 95, max: 119.9 },
  super: { label: "Super Performer", color: "#7C3AED", min: 120, max: 999 },
};

// OKR Types
export const OKR_TYPES = [
  "1 Atau 0",
  "Kuantitas",
  "%check",
  "%progress",
  "waktu"
];

// Capping Point Options
export const CAPPING_OPTIONS = [
  "Cap 100%",
  "Cap 125%",
  "Cap 150%",
  "Cap 200%",
  "unlimited"
];

// Monitoring status
export const MONITORING_STATUS = [
  { value: "for review", label: "For Review", color: "#6B7280" },
  { value: "kick off", label: "Kick Off", color: "#2563EB" },
  { value: "on track", label: "On Track", color: "#16A34A" },
  { value: "problem", label: "Problem", color: "#F59E0B" },
  { value: "restrukturisasi", label: "Restrukturisasi", color: "#7C3AED" },
  { value: "success", label: "Success!", color: "#10B981" },
  { value: "postponed", label: "Postponed", color: "#64748B" },
  { value: "gagal", label: "Gagal", color: "#DC2626" },
  { value: "tertinggal", label: "Tertinggal", color: "#EF4444" },
];

// Approval status
export const APPROVAL_STATUS = [
  { value: "diajukan", label: "Diajukan", color: "#6B7280" },
  { value: "disetujui", label: "Disetujui", color: "#16A34A" },
  { value: "ditolak", label: "Ditolak", color: "#DC2626" },
  { value: "revisi", label: "Revisi", color: "#F59E0B" },
];
