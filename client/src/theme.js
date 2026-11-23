// ============================================================================
// Tema Nyala Workspace — mode terang/gelap.
//
// Sumber kebenaran warna adalah ui/tokens.js (dipakai shell & kit baru).
// Sejak 2.5.0 palet lama `C` (constants.js) dan CSS variable `--c-*` (dipakai
// kelas Tailwind & .ui-* di index.css) DITURUNKAN dari token yang sama, jadi
// halaman yang masih memakai components/UI.jsx tampil identik dengan kit baru.
//
// Varian "nyala" (oranye) dihapus di 2.5.0: shell selalu navy, sehingga varian
// itu hanya membuat sebagian halaman berwarna oranye di dalam shell navy.
//
// Nilai tetap hex 6 digit supaya pola lama seperti `C.flame + "26"`
// (alpha 8-digit) masih menghasilkan warna yang valid.
// ============================================================================
import { themeTokens, FONT_FAMILY, RADIUS } from "./ui/tokens.js";

/**
 * Nama warna lama (C.*) → token. Warna status di mode gelap sengaja lebih
 * terang dari token dasar agar tetap kontras di atas latar gelap.
 */
function paletDariToken(mode) {
  const t = themeTokens(mode);
  const gelap = mode === "dark";
  return {
    paper: t.page,
    ink: t.primary800,
    inkLine: gelap ? "#212c52" : "#16234f",
    card: t.card,
    surface2: t.subtle,
    surface3: t.gray100,
    text: t.text,
    mute: gelap ? t.textMuted : t.textSecondary,
    line: t.border,

    flame: t.accent,
    ember: t.accentHover,
    amber: t.primary400,

    blue: gelap ? "#7d9bff" : t.primary400,
    green: gelap ? "#34d399" : t.success,
    red: gelap ? "#ff6b6b" : t.danger,
    yellow: gelap ? t.amber : t.warning,
    purple: gelap ? "#e0a2b0" : t.secondary600,
    slate: gelap ? "#8b95a7" : t.gray500,
  };
}

const PALET = { light: paletDariToken("light"), dark: paletDariToken("dark") };

export const THEME_KEY = "nyala-theme";

let activeTheme = "light";

export function getTheme() {
  return activeTheme;
}

export function getPalette() {
  return PALET[activeTheme] || PALET.light;
}

/** Font aplikasi (dipakai constants.js -> FONT_D / FONT_B). */
export function getFonts() {
  return { d: FONT_FAMILY, b: FONT_FAMILY };
}

/** Terapkan tema: set atribut, class .dark, dan semua CSS variable. */
export function applyTheme(name) {
  const next = name === "dark" ? "dark" : "light";
  activeTheme = next;
  const palette = PALET[next];

  const root = document.documentElement;
  root.setAttribute("data-theme", next);
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;

  for (const key of Object.keys(palette)) {
    root.style.setProperty(`--c-${key}`, palette[key]);
  }
  root.style.setProperty("--font-d", FONT_FAMILY);
  root.style.setProperty("--font-b", FONT_FAMILY);
  root.style.setProperty("--radius-ui", `${RADIUS.md}px`);
  root.style.setProperty("--radius-card", `${RADIUS.lg}px`);
  return next;
}

/** Tema awal: pilihan tersimpan → preferensi sistem → light. */
export function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
    // Sisa pengaturan varian lama tidak dipakai lagi.
    localStorage.removeItem("nyala-variant");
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
