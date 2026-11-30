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
// JS yang sudah tidak ada. Muat ulang sekali (bukan berulang) supaya pengguna
// tidak melihat "Render error".
const KUNCI_RELOAD = "nyala_chunk_reload";
window.addEventListener("error", (e) => {
  const pesan = String(e?.message || "");
  const gagalModul = /dynamically imported module|Importing a module script failed/i.test(pesan);
  if (!gagalModul) return;
  if (sessionStorage.getItem(KUNCI_RELOAD) === "1") return;
  sessionStorage.setItem(KUNCI_RELOAD, "1");
  window.location.reload();
});
window.addEventListener("unhandledrejection", (e) => {
  const pesan = String(e?.reason?.message || e?.reason || "");
  if (!/dynamically imported module|Importing a module script failed/i.test(pesan)) return;
  if (sessionStorage.getItem(KUNCI_RELOAD) === "1") return;
  sessionStorage.setItem(KUNCI_RELOAD, "1");
  window.location.reload();
});
window.addEventListener("load", () => sessionStorage.removeItem(KUNCI_RELOAD));
