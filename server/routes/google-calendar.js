/**
 * Endpoint administrasi Google Calendar 2 Arah (/api/google-calendar/*):
 * - GET  /api/google-calendar/config — Konfigurasi + statistik sinkronisasi
 * - PUT  /api/google-calendar/config — Simpan Calendar ID, JSON Service Account, interval, & toggle aktif
 * - POST /api/google-calendar/test   — Uji koneksi ke Google Calendar
 * - POST /api/google-calendar/sync   — Trigger sinkronisasi 2 arah manual (tarik dari Google + dorong agenda Workspace)
 */
import { Router } from "express";
import { db } from "../db/connection.js";
import { recordLog } from "../db/activity.js";
import { requireAuth } from "../middleware/auth.js";
import { googleCalendarService } from "../services/google-calendar-service.js";

const router = Router();

function requireGcalAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Autentikasi diperlukan" });
  const role = String(req.user.role || "").toLowerCase();
  if (req.user.is_admin || role === "helpdesk" || Number(req.user.is_hr) === 1) {
    return next();
  }
  return res.status(403).json({ error: "Hanya Admin, Helpdesk, atau HR yang dapat mengelola integrasi Google Calendar" });
}

function maskConfig(raw) {
  return {
    ...raw,
    has_private_key: Boolean(raw.private_key),
    private_key: raw.private_key ? "__UNCHANGED__" : "",
  };
}

router.get("/api/google-calendar/config", requireAuth, requireGcalAdmin, (req, res) => {
  const cfg = googleCalendarService.getConfig();
  const syncedRow = db
    .prepare("SELECT COUNT(*) AS c FROM calendar_agendas WHERE google_event_id IS NOT NULL")
    .get();
  res.json({
    config: maskConfig(cfg),
    stats: {
      synced_agendas: Number(syncedRow?.c || 0),
    },
  });
});

router.put("/api/google-calendar/config", requireAuth, requireGcalAdmin, (req, res) => {
  try {
    const saved = googleCalendarService.saveConfig(req.body || {});
    recordLog({
      actorId: req.user.id,
      action: "update",
      entityType: "google_calendar_config",
      entityId: "default",
      entityName: saved.calendar_id,
      summary: `Memperbarui konfigurasi Google Calendar (${saved.calendar_id}, ${saved.enabled ? "Aktif" : "Nonaktif"})`,
    });
    res.json({ ok: true, config: maskConfig(saved) });
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal menyimpan konfigurasi Google Calendar" });
  }
});

router.post("/api/google-calendar/test", requireAuth, requireGcalAdmin, async (req, res) => {
  try {
    const result = await googleCalendarService.testConnection();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal terhubung ke Google Calendar" });
  }
});

router.post("/api/google-calendar/sync", requireAuth, requireGcalAdmin, async (req, res) => {
  try {
    const full = Boolean(req.body?.full);
    const direction = req.body?.direction === "pull" ? "pull" : "both";
    const result =
      direction === "pull"
        ? await googleCalendarService.syncFromGoogle({ full })
        : await googleCalendarService.syncBidirectional({ full });
    res.json({ direction, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal menyinkronkan Google Calendar" });
  }
});

export default router;
