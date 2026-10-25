import React, { createContext, useContext, useState, useEffect } from "react";
import { api } from "../api.js";

const ConfigContext = createContext();

export function useConfig() {
  const context = useContext(ConfigContext);
  if (!context) {
    throw new Error("useConfig must be used within ConfigProvider");
  }
  return context;
}

export function ConfigProvider({ children }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);

  async function loadConfig() {
    try {
      const data = await api.getSystemConfigGrouped();
      setConfig(data);
    } catch (err) {
      console.error("Failed to load system config:", err);
      // Fallback to hardcoded values
      setConfig({
        okr: {
          types: ["1 Atau 0", "Kuantitas", "%check", "%progress", "waktu"],
          capping_options: ["Cap 100%", "Cap 125%", "Cap 150%", "Cap 200%", "unlimited"],
          monitoring_status: [
            { value: "for review", label: "For Review", color: "#6B7280" },
            { value: "kick off", label: "Kick Off", color: "#2563EB" },
            { value: "on track", label: "On Track", color: "#16A34A" },
            { value: "problem", label: "Problem", color: "#F59E0B" },
            { value: "restrukturisasi", label: "Restrukturisasi", color: "#7C3AED" },
            { value: "success", label: "Success!", color: "#10B981" },
            { value: "postponed", label: "Postponed", color: "#64748B" },
            { value: "gagal", label: "Gagal", color: "#DC2626" },
            { value: "tertinggal", label: "Tertinggal", color: "#EF4444" }
          ],
          approval_status: [
            { value: "diajukan", label: "Diajukan", color: "#6B7280" },
            { value: "disetujui", label: "Disetujui", color: "#16A34A" },
            { value: "ditolak", label: "Ditolak", color: "#DC2626" },
            { value: "revisi", label: "Revisi", color: "#F59E0B" }
          ]
        },
        performance: {
          bad_performer_max: 59.9,
          low_performer_max: 84.9,
          middle_performer_max: 94.9,
          high_performer_max: 119.9
        }
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  async function reloadConfig() {
    await loadConfig();
  }

  if (loading) {
    return null; // Or a loading spinner
  }

  return (
    <ConfigContext.Provider value={{ config, reloadConfig }}>
      {children}
    </ConfigContext.Provider>
  );
}
