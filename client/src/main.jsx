import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { ConfigProvider } from "./contexts/ConfigContext.jsx";
import { initTheme } from "./theme.js";
import "./index.css";

// Terapkan tema tersimpan / preferensi sistem sebelum render pertama.
initTheme();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ConfigProvider>
      <App />
    </ConfigProvider>
  </React.StrictMode>
);

// Sesudah deploy, tab yang masih memegang index.html lama bisa meminta berkas
// JS yang sudah tidak ada ("Failed to fetch dynamically imported module").
// Tiga jalur ditangkap supaya pengguna tidak pernah melihat layar error:
//   1. vite:preloadError — preload chunk gagal (Vite 5+)
//   2. error — dynamic import yang dilempar ke window
//   3. unhandledrejection — promise import yang tidak tertangani
// Reload dibatasi sekali per 30 detik supaya tidak berputar-putar bila server
// memang sedang bermasalah.
const KUNCI_RELOAD = "nyala_chunk_reload";
const JEDA_RELOAD_MS = 30 * 1000;
const POLA_MODUL = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk \d+ failed/i;

export function muatUlangSekali() {
  try {
    const terakhir = Number(sessionStorage.getItem(KUNCI_RELOAD) || 0);
    if (Date.now() - terakhir < JEDA_RELOAD_MS) return false;
    sessionStorage.setItem(KUNCI_RELOAD, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function adalahGagalModul(pesan) {
  return POLA_MODUL.test(String(pesan || ""));
}

window.addEventListener("vite:preloadError", (e) => {
  e.preventDefault?.();
  muatUlangSekali();
});

window.addEventListener("error", (e) => {
  if (!adalahGagalModul(e?.message)) return;
  muatUlangSekali();
});

window.addEventListener("unhandledrejection", (e) => {
  const pesan = e?.reason?.message || e?.reason;
  if (!adalahGagalModul(pesan)) return;
  muatUlangSekali();
});
