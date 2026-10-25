import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getTheme, setTheme as persistTheme } from "../theme.js";

const ThemeContext = createContext({ theme: "light", toggle: () => {}, set: () => {} });

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => getTheme());

  // Saat tema berganti, semua komponen di bawah provider ikut re-render,
  // sehingga inline style yang membaca `C` langsung memakai palet baru.
  const apply = useCallback((next) => {
    setThemeState(persistTheme(next));
  }, []);

  const toggle = useCallback(() => {
    setThemeState((prev) => persistTheme(prev === "dark" ? "light" : "dark"));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggle, set: apply }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
