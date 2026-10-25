// ============================================================================
// Tema Nyala Workspace — satu sumber kebenaran untuk warna.
//
// PALETTES dipakai dua arah:
//   1. applyTheme() menulis setiap token ke CSS variable (--c-*) di <html>,
//      sehingga kelas Tailwind (bg-surface, text-mute, ...) ikut berubah.
//   2. constants.js mengekspos `C` sebagai Proxy yang membaca palet aktif,
//      sehingga 1200+ inline style lama (C.text, C.line, ...) otomatis
//      mengikuti tema tanpa perlu disentuh satu per satu.
//
// Nilai tetap hex supaya pola lama seperti `C.flame + "26"` (alpha 8-digit)
// masih menghasilkan warna yang valid.
// ============================================================================

export const PALETTES = {
  light: {
    paper: "#F6F7F9",
    ink: "#0F1219",
    inkLine: "#1E2430",
    card: "#FFFFFF",
    surface2: "#FAFBFC",
    surface3: "#F2F4F7",
    text: "#111827",
    mute: "#667085",
    line: "#EBEDF1",

    flame: "#E8590C",
    ember: "#DC2626",
    amber: "#F59E0B",

    blue: "#2563EB",
    green: "#059669",
    red: "#DC2626",
    yellow: "#D97706",
    purple: "#7C3AED",
    slate: "#64748B",
  },
  dark: {
    paper: "#0A0D13",
    ink: "#0C1017",
    inkLine: "#232A38",
    card: "#11151D",
    surface2: "#151A24",
    surface3: "#1B2230",
    text: "#E9EDF4",
    mute: "#93A0B2",
    line: "#232A38",

    flame: "#FF7A33",
    ember: "#FF5A1F",
    amber: "#FFAB4D",

    blue: "#7D9BFF",
    green: "#34D399",
    red: "#FF6B6B",
    yellow: "#FBBF24",
    purple: "#A78BFA",
    slate: "#8B95A7",
  },
};

export const THEME_KEY = "nyala-theme";

let activeTheme = "light";

export function getTheme() {
  return activeTheme;
}

export function getPalette() {
  return PALETTES[activeTheme] || PALETTES.light;
}

/** Terapkan tema: set atribut, class .dark, dan semua CSS variable. */
export function applyTheme(name) {
  const next = name === "dark" ? "dark" : "light";
  activeTheme = next;

  const root = document.documentElement;
  root.setAttribute("data-theme", next);
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;

  const palette = PALETTES[next];
  for (const key of Object.keys(palette)) {
    root.style.setProperty(`--c-${key}`, palette[key]);
  }
  return next;
}

/** Tema awal: pilihan tersimpan → preferensi sistem → light. */
export function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    /* localStorage bisa diblokir */
  }
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  return applyTheme(saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light");
}

export function setTheme(name) {
  const next = applyTheme(name);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* abaikan */
  }
  return next;
}
