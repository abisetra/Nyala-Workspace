import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { ConfigProvider } from "./contexts/ConfigContext.jsx";
import { initTheme } from "./theme.js";
import { pasangPemulihanChunk } from "./lib/pulihkan-chunk.js";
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
// JS yang sudah tidak ada. Penanganannya ada di lib/pulihkan-chunk.js: impor
// ulang berjeda, lalu muat ulang halaman sekali (bukan berulang).
pasangPemulihanChunk();
