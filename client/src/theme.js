// ============================================================================
// Tema Nyala Workspace — satu sumber kebenaran untuk warna.
//
// Dua VARIAN warna: "nyala" (flame, bawaan) dan "navy" (#11267d).
// Varian dipilih via URL `?variant=navy` lalu tersimpan di localStorage.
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

/**
 * Palet navy — palet identitas utama aplikasi
 * (primary #11267d, rose #b04557, page #f3f5f9, border #e3e8f0).
 */
export const PALETTES_NAVY = {
  light: {
    paper: "#F3F5F9",
    ink: "#0A1648",
    inkLine: "#16234F",
    card: "#FFFFFF",
    surface2: "#F6F8FB",
    surface3: "#EFF2F7",
    text: "#121A33",
    mute: "#5F6A7F",
    line: "#E3E8F0",

    flame: "#11267D", // primary 600
    ember: "#0D1D5E", // primary 700
    amber: "#3E5BD6", // primary 400 — pasangan gradien tombol

    blue: "#3E5BD6",
    green: "#2B8A57",
    red: "#D81B15",
    yellow: "#E9943C",
    purple: "#B04557", // secondary rose
    slate: "#7F8A9E",
  },
  dark: {
    paper: "#070B1C",
    ink: "#0A1130",
    inkLine: "#212C52",
    card: "#0F1733",
    surface2: "#141C3A",
    surface3: "#1B2448",
    text: "#E8ECF7",
    mute: "#9AA6C2",
    line: "#212C52",

    flame: "#96A6E8", // primary 300 agar kontras di latar gelap
    ember: "#C4CDF2",
    amber: "#3E5BD6",

    blue: "#7D9BFF",
    green: "#34D399",
    red: "#FF6B6B",
    yellow: "#F1C84C",
    purple: "#E0A2B0",
    slate: "#8B95A7",
  },
};

/** Dekorasi per varian: font & radius (varian navy memakai Roboto + radius 12/16). */
const VARIANTS = {
  nyala: {
    palettes: PALETTES,
    fonts: {
      d: "'DM Sans', -apple-system, sans-serif",
      b: "'Inter', -apple-system, sans-serif",
    },
    radius: { ui: "10px", card: "15px" },
  },
  navy: {
    palettes: PALETTES_NAVY,
    fonts: {
      d: "'Roboto', 'Inter', -apple-system, sans-serif",
      b: "'Roboto', 'Inter', -apple-system, sans-serif",
    },
    radius: { ui: "12px", card: "16px" },
  },
};

export const VARIANT_KEY = "nyala-variant";
export const THEME_KEY = "nyala-theme";

let activeTheme = "light";
let activeVariant = "nyala";

/** Varian awal: ?variant= di URL -> pilihan tersimpan -> "nyala". */
function readVariant() {
  try {
    let url = new URLSearchParams(window.location.search).get("variant");
    if (url === "navy" || url === "nyala") {
      localStorage.setItem(VARIANT_KEY, url);
      return url;
    }
    const saved = localStorage.getItem(VARIANT_KEY);
    if (saved === "navy" || saved === "nyala") return saved;
  } catch {
    /* localStorage/URL bisa dibatasi */
  }
  return "nyala";
}

if (typeof window !== "undefined") {
  activeVariant = readVariant();
}

export function getTheme() {
  return activeTheme;
}

export function getVariant() {
  return activeVariant;
}

export function getPalette() {
  const variant = VARIANTS[activeVariant] || VARIANTS.nyala;
  return variant.palettes[activeTheme] || variant.palettes.light;
}

/** Font aktif sesuai varian (dipakai constants.js -> FONT_D / FONT_B). */
export function getFonts() {
  return (VARIANTS[activeVariant] || VARIANTS.nyala).fonts;
}

/** Terapkan tema: set atribut, class .dark, dan semua CSS variable. */
export function applyTheme(name) {
  const next = name === "dark" ? "dark" : "light";
  activeTheme = next;

  const variant = VARIANTS[activeVariant] || VARIANTS.nyala;
  const palette = variant.palettes[next];

  const root = document.documentElement;
  root.setAttribute("data-theme", next);
  root.setAttribute("data-variant", activeVariant);
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;

  for (const key of Object.keys(palette)) {
    root.style.setProperty(`--c-${key}`, palette[key]);
  }
  root.style.setProperty("--font-d", variant.fonts.d);
  root.style.setProperty("--font-b", variant.fonts.b);
  root.style.setProperty("--radius-ui", variant.radius.ui);
  root.style.setProperty("--radius-card", variant.radius.card);
  return next;
}

/** Ganti varian tema (nyala/navy). Muat ulang halaman agar FONT_* ikut. */
export function setVariant(name) {
  activeVariant = name === "navy" ? "navy" : "nyala";
  try {
    localStorage.setItem(VARIANT_KEY, activeVariant);
  } catch {
    /* abaikan */
  }
  applyTheme(activeTheme);
  return activeVariant;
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
