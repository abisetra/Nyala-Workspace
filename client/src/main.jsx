import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { ConfigProvider } from "./contexts/ConfigContext.jsx";
import { ThemeProvider } from "./contexts/ThemeContext.jsx";
import { initTheme } from "./theme.js";
import "./index.css";

// Terapkan tema tersimpan / preferensi sistem sebelum render pertama.
initTheme();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ThemeProvider>
      <ConfigProvider>
        <App />
      </ConfigProvider>
    </ThemeProvider>
  </React.StrictMode>
);
