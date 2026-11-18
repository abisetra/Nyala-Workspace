/**
 * Token desain "fresh TKA" — dipakai halaman workspace versi baru.
 *
 * Nilainya disalin dari tka-platform-nyalanesia (frontend/src/styles/tokens.ts),
 * bukan diturunkan dari tema Nyala. Jadi halaman ini tidak terikat pada
 * style lama: font, warna, radius, dan shadow-nya milik TKA.
 */

export const TKA_COLORS = {
  primary50: "#f2f4fc",
  primary100: "#e2e6f9",
  primary200: "#c4cdf2",
  primary300: "#96a6e8",
  primary400: "#3e5bd6",
  primary500: "#263d9c",
  primary600: "#11267d",
  primary700: "#0d1d5e",
  primary800: "#0a1648",
  primary900: "#070f31",

  secondary50: "#faf4f5",
  secondary100: "#f4e5e7",
  secondary500: "#bc6170",
  secondary600: "#b04557",
  secondary700: "#903947",

  green: "#3aaa6e",
  coral: "#e9943c",
  amber: "#f1c84c",

  success: "#2b8a57",
  successSoft: "#eef8f2",
  warning: "#e9943c",
  danger: "#d81b15",
  dangerSoft: "#fdf1f1",
  info: "#11267d",

  gray50: "#f6f8fb",
  gray100: "#eff2f7",
  gray200: "#e3e8f0",
  gray300: "#d0d7e3",
  gray400: "#a9b3c4",
  gray500: "#7f8a9e",
  gray600: "#5f6a7f",
  gray700: "#434d61",
  gray800: "#283044",
  gray900: "#121a33",
};

export const TKA_FONT = "'Roboto', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

export const TKA_RADIUS = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };

export const TKA_SHADOW = {
  card: "0 1px 2px rgba(18,26,51,.04), 0 4px 16px rgba(18,26,51,.04)",
  pop: "0 8px 32px rgba(18,26,51,.12)",
};

/** Palet avatar (kontras >= 4.5:1 terhadap teks putih). */
export const TKA_AVATARS = [
  { bg: "#11267d", fg: "#ffffff" },
  { bg: "#3e5bd6", fg: "#ffffff" },
  { bg: "#b04557", fg: "#ffffff" },
  { bg: "#903947", fg: "#ffffff" },
  { bg: "#2b8a57", fg: "#ffffff" },
  { bg: "#f1c84c", fg: "#121a33" },
  { bg: "#e9943c", fg: "#121a33" },
  { bg: "#e2e6f9", fg: "#0d1d5e" },
  { bg: "#f4e5e7", fg: "#903947" },
];

const LIGHT = {
  ...TKA_COLORS,
  page: "#f3f5f9",
  card: "#ffffff",
  subtle: "#f6f8fb",
  border: "#e3e8f0",
  text: "#121a33",
  textSecondary: "#5f6a7f",
  textMuted: "#7f8a9e",
  accent: "#11267d",
  accentHover: "#0d1d5e",
  accentSoft: "#e2e6f9",
  onAccent: "#ffffff",
};

const DARK = {
  ...TKA_COLORS,
  page: "#070b1c",
  card: "#0f1733",
  subtle: "#141c3a",
  border: "#212c52",
  text: "#e8ecf7",
  textSecondary: "#b6c1da",
  textMuted: "#93a0bd",
  accent: "#96a6e8",
  accentHover: "#c4cdf2",
  accentSoft: "#1b2448",
  onAccent: "#070b1c",
  successSoft: "#10281c",
  dangerSoft: "#2a1113",
  primary50: "#121a3a",
  primary100: "#1b2448",
  primary200: "#26315c",
  gray50: "#121a3a",
  gray100: "#182141",
  gray200: "#212c52",
  gray300: "#2b3765",
};

/** Tema TKA untuk mode terang/gelap. */
export function tkaTheme(mode = "light") {
  return {
    ...(mode === "dark" ? DARK : LIGHT),
    mode,
    font: TKA_FONT,
    radius: TKA_RADIUS,
    shadow: TKA_SHADOW,
  };
}

/** Inisial nama untuk avatar (2 huruf). */
export function initials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "??";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** Warna avatar stabil berdasarkan nama. */
export function avatarColor(name = "") {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) sum += name.charCodeAt(i);
  return TKA_AVATARS[sum % TKA_AVATARS.length];
}
