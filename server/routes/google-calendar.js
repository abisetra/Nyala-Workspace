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
import { bersihkanNotifikasiYatim } from "./notifications.js";

const router = Router();

function requireGcalHelpdesk(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Autentikasi diperlukan" });
  if (String(req.user.role || "").toLowerCase() === "helpdesk") {
    return next();
  }
  return res.status(403).json({ error: "Hanya akun Helpdesk yang dapat mengelola integrasi Google Calendar" });
}

function maskConfig(raw) {
  return {
    ...raw,
    has_private_key: Boolean(raw.private_key),
    private_key: raw.private_key ? "__UNCHANGED__" : "",
  };
}

router.get("/api/google-calendar/config", requireAuth, requireGcalHelpdesk, (req, res) => {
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

router.put("/api/google-calendar/config", requireAuth, requireGcalHelpdesk, (req, res) => {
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

router.post("/api/google-calendar/test", requireAuth, requireGcalHelpdesk, async (req, res) => {
  try {
    const result = await googleCalendarService.testConnection();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal terhubung ke Google Calendar" });
  }
});

router.post("/api/google-calendar/sync", requireAuth, requireGcalHelpdesk, async (req, res) => {
  try {
    const full = Boolean(req.body?.full);
    const result = await googleCalendarService.syncFromGoogle({ full });
    res.json({ direction: "pull", pushed: 0, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message || "Gagal menyinkronkan Google Calendar" });
  }
});

router.delete("/api/google-calendar/synced-agendas", requireAuth, requireGcalHelpdesk, (req, res) => {
  try {
    const info = db.prepare("DELETE FROM calendar_agendas WHERE google_event_id IS NOT NULL").run();
    bersihkanNotifikasiYatim();
    recordLog({
      actorId: req.user.id,
      action: "delete",
      entityType: "google_calendar_config",
      entityId: "default",
      entityName: "synced_agendas",
      summary: `Menghapus ${info.changes} agenda hasil sinkronisasi Google Calendar`,
    });
    res.json({ ok: true, deleted: info.changes });
  } catch (err) {
    res.status(500).json({ error: err.message || "Gagal menghapus agenda hasil sync Google" });
  }
});

export default router;
