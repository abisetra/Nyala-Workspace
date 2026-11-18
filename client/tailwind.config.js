/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  // Tema digerakkan atribut data-theme + class .dark di <html> (lihat src/theme.js)
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Semua warna menunjuk CSS variable yang di-set dari satu sumber:
        // PALETTES di src/theme.js (dipakai juga oleh token C publik).
        canvas: "var(--c-paper)",
        surface: "var(--c-card)",
        surface2: "var(--c-surface2)",
        surface3: "var(--c-surface3)",
        ink: "var(--c-ink)",
        inkline: "var(--c-inkLine)",
        line: "var(--c-line)",
        txt: "var(--c-text)",
        mute: "var(--c-mute)",
        brand: "var(--c-flame)",
        ember: "var(--c-ember)",
        amber2: "var(--c-amber)",
        ok: "var(--c-green)",
        info: "var(--c-blue)",
        bad: "var(--c-red)",
        warn: "var(--c-yellow)",
        violet2: "var(--c-purple)",
        slate2: "var(--c-slate)",
      },
      fontFamily: {
        // Mengikuti varian tema (lihat src/theme.js): nyala = Inter/DM Sans,
        // tka = Roboto. Nilainya di-set sebagai CSS variable saat applyTheme.
        sans: ["var(--font-b, Inter)", "system-ui", "-apple-system", "sans-serif"],
        display: ["var(--font-d, DM Sans)", "Inter", "sans-serif"],
      },
      borderRadius: {
        ui: "var(--radius-ui, 10px)",
        card: "var(--radius-card, 15px)",
      },
      boxShadow: {
        card: "var(--sd-2)",
        pop: "var(--sd-pop)",
        btn: "0 6px 16px -6px color-mix(in srgb, var(--c-flame) 70%, transparent)",
      },
      keyframes: {
        "fade-in": { from: { opacity: 0 }, to: { opacity: 1 } },
        "slide-up": {
          from: { opacity: 0, transform: "translateY(6px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
        "slide-left": {
          from: { opacity: 0, transform: "translateX(18px)" },
          to: { opacity: 1, transform: "translateX(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in .18s ease-out",
        "slide-up": "slide-up .2s cubic-bezier(.22,1,.36,1)",
        "slide-left": "slide-left .26s cubic-bezier(.22,1,.36,1)",
      },
    },
  },
  plugins: [],
};
