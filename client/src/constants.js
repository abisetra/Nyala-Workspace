// Design tokens & constants for Nyala Workspace
import { getPalette, getFonts } from "./theme.js";

// `C` adalah Proxy: setiap pembacaan (C.text, C.line, ...) mengambil nilai dari
// palet tema yang sedang aktif (diturunkan dari ui/tokens.js, lihat theme.js). Ini membuat ribuan inline style lama otomatis
// light/dark tanpa perlu diubah, dan tetap hex sehingga pola `C.flame + "26"`
// (alpha 8-digit) tetap valid.
export const C = new Proxy(
  {},
  {
    get(_target, prop) {
      const palette = getPalette();
      const value = palette[prop];
      return value === undefined ? "#000000" : value;
    },
    has(_target, prop) {
      return prop in getPalette();
    },
    ownKeys() {
      return Object.keys(getPalette());
    },
    getOwnPropertyDescriptor() {
      return { enumerable: true, configurable: true };
    },
  }
);

// Font aplikasi (Roboto, dari ui/tokens.js).
export const FONT_D = getFonts().d;
export const FONT_B = getFonts().b;





