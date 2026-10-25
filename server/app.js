import "node:process";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { attachSession } from "./middleware/auth.js";
import { initDb } from "./db/connection.js";
import sessionRoutes from "./routes/session.js";
import memberRoutes from "./routes/members.js";
import okrRoutes from "./routes/okr.js";
import okrYearlyRoutes from "./routes/okr-yearly.js";
import attachmentRoutes from "./routes/attachments.js";
import workspaceRoutes from "./routes/workspaces.js";
import notificationRoutes from "./routes/notifications.js";
import pmWorkspaceRoutes from "./routes/pm-workspace.js";
import directMessageRoutes from "./routes/direct-messages.js";
import pmAttachmentRoutes from "./routes/pm-attachments.js";
import settingsRoutes from "./routes/settings.js";
import adminRoutes from "./routes/admin.js";
import roleRoutes from "./routes/roles.js";
import systemConfigRoutes from "./routes/systemConfig.js";

// Initialize the database (idempotent — seeds on first run, migrates on later runs).
initDb();

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "5mb" }));
app.use(cookieParser());

// Best-effort session resolution: attaches `req.user` if a valid session
// cookie is present, otherwise leaves it null. Routes decide their own auth
// requirements via `requireAuth` / `requireAdmin` / `requireRoleAbove`.
// Data API tidak boleh di-cache browser: sesi/permission bisa berubah dan
// respons lama membuat UI menampilkan state basi (mis. tab admin hilang).
app.use((req, res, next) => {
  if (req.path.startsWith("/api")) {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate");
    res.set("Pragma", "no-cache");
  }
  next();
});

app.use(attachSession);

app.use(sessionRoutes);
app.use(memberRoutes);
app.use(okrRoutes);
app.use(okrYearlyRoutes);
app.use(attachmentRoutes);
app.use(workspaceRoutes);
app.use(notificationRoutes);
app.use(pmWorkspaceRoutes);
app.use(directMessageRoutes);
app.use(pmAttachmentRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/system-config', systemConfigRoutes);
app.use(adminRoutes);
app.use(roleRoutes);

// Global error handler — keeps malformed requests from leaking stack traces as HTML 500s
app.use((err, req, res, next) => {
  console.error("[nyalaos]", err);
  res.status(500).json({ error: "internal error" });
});

export default app;
