import express from "express";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import * as systemConfig from "../db/systemConfig.js";

const router = express.Router();

// Get all configs (public - needed for app initialization)
router.get("/", requireAuth, (req, res) => {
  try {
    const configs = systemConfig.getAllConfigs();

    // For Settings page: return raw array of config objects
    // For ConfigContext: group by category (use /grouped endpoint)
    res.json(configs);
  } catch (err) {
    console.error("Failed to get system config:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get grouped configs for ConfigContext
router.get("/grouped", requireAuth, (req, res) => {
  try {
    const configs = systemConfig.getAllConfigs();

    // Group by category and parse JSON values
    const grouped = {};
    for (const config of configs) {
      if (!grouped[config.category]) {
        grouped[config.category] = {};
      }

      let parsedValue = config.value;
      if (config.type === "json_array" || config.type === "json_object") {
        try {
          parsedValue = JSON.parse(config.value);
        } catch (e) {
          console.error("Failed to parse config value:", config.key, e);
        }
      }

      grouped[config.category][config.key] = parsedValue;
    }

    res.json(grouped);
  } catch (err) {
    console.error("Failed to get system config:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get configs by category
router.get("/category/:category", requireAuth, (req, res) => {
  try {
    const configs = systemConfig.getConfigsByCategory(req.params.category);
    res.json(configs);
  } catch (err) {
    console.error("Failed to get configs by category:", err);
    res.status(500).json({ error: err.message });
  }
});

// Update config (admin only)

// Konfigurasi sistem hanya untuk admin/helpdesk — HR (is_hr) tidak boleh
// mengubah konfigurasi sistem walau punya izin settings:edit.
function hanyaAdminSistem(req, res, next) {
  if (req.user && (req.user.is_admin || req.user.role === "helpdesk")) return next();
  return res.status(403).json({ error: "Hanya admin yang dapat mengubah konfigurasi sistem" });
}

router.put("/:id", requireAuth, hanyaAdminSistem, requirePermission("settings", "edit"), (req, res) => {
  try {
    const { value } = req.body;

    // If value is object/array, stringify it
    let finalValue = value;
    if (typeof value === "object") {
      finalValue = JSON.stringify(value);
    }

    systemConfig.updateConfig(req.params.id, finalValue);
    res.json({ success: true });
  } catch (err) {
    console.error("Failed to update config:", err);
    res.status(500).json({ error: err.message });
  }
});

// Add new config (admin only)
router.post("/", requireAuth, hanyaAdminSistem, requirePermission("settings", "edit"), (req, res) => {
  try {
    const { category, key, value, label, description, type } = req.body;

    // If value is object/array, stringify it
    let finalValue = value;
    if (typeof value === "object") {
      finalValue = JSON.stringify(value);
    }

    const result = systemConfig.addConfig(category, key, finalValue, label, description, type || "text");
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (err) {
    console.error("Failed to add config:", err);
    res.status(500).json({ error: err.message });
  }
});

// Delete config (admin only)
router.delete("/:id", requireAuth, requirePermission("settings", "delete"), (req, res) => {
  try {
    systemConfig.deleteConfig(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error("Failed to delete config:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
