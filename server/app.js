import "node:process";
import "./lib/async-errors.js"; // harus sebelum router dipakai
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { attachSession, batasiAkunEksternal, tolakPihakEksternalOKR } from "./middleware/auth.js";
import { initDb } from "./db/connection.js";
import sessionRoutes from "./routes/session.js";
import memberRoutes from "./routes/members.js";
import okrRoutes from "./routes/okr.js";
import okrYearlyRoutes from "./routes/okr-yearly.js";
import attachmentRoutes from "./routes/attachments.js";
import notificationRoutes from "./routes/notifications.js";
import searchRoutes from "./routes/search.js";
import pageRoutes from "./routes/pages.js";
import pmWorkspaceRoutes from "./routes/pm-workspace.js";
import directMessageRoutes from "./routes/direct-messages.js";
import pmAttachmentRoutes from "./routes/pm-attachments.js";
import settingsRoutes from "./routes/settings.js";
import adminRoutes from "./routes/admin.js";
import roleRoutes from "./routes/roles.js";
import systemConfigRoutes from "./routes/systemConfig.js";
import perdinRoutes from "./routes/perdin.js";
import sayaRoutes from "./routes/saya.js";
import karyawanRoutes from "./routes/karyawan.js";
import kalenderRoutes from "./routes/kalender.js";
import announcementRoutes from "./routes/announcements.js";
import achievementRoutes from "./routes/achievements.js";
import divisiRoutes from "./routes/divisi.js";
import whatsappRoutes from "./routes/whatsapp.js";
import googleCalendarRoutes from "./routes/google-calendar.js";
import { whatsappService } from "./services/whatsapp-service.js";
import { googleCalendarService } from "./services/google-calendar-service.js";
import { mulaiSchedulerArsipWorkspaceOkr } from "./services/okr-workspace.js";
import { db } from "./db/connection.js";
import { isWhatsAppFeatureEnabled } from "./config.js";

// Initialize the database (idempotent — seeds on first run, migrates on later runs).
initDb();
if (isWhatsAppFeatureEnabled()) {
  whatsappService.startScheduler();
}
googleCalendarService.startScheduler();
mulaiSchedulerArsipWorkspaceOkr(db);

const app = express();

// Di belakang reverse proxy (Vite dev / nginx), req.ip asli ada di
// X-Forwarded-For. Tanpa ini rate limit login akan menghitung semua pengguna
// sebagai satu IP proxy.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));

// CORS: hanya origin yang dikenal. Sebelumnya `origin: true` mencerminkan origin
// apa pun sambil mengirim cookie (credentials: true).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
  "http://localhost:5373,http://127.0.0.1:5373,http://localhost:5170,http://127.0.0.1:5170,https://workspace.nyalanesia.id")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      // Tanpa Origin = permintaan same-origin / curl / server-to-server.
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
      return cb(new Error("Origin tidak diizinkan: " + origin));
    },
    credentials: true,
  })
);

// Header keamanan dasar (tanpa menambah dependensi).
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "no-referrer");
  res.set("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  next();
});
app.use(
  express.json({
    limit: "5mb",
    verify: (req, _res, buf) => {
      if (buf && buf.length) req.rawBody = buf;
    },
  })
);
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
// Akun eksternal: hanya endpoint workspace & pengaturan pribadi (daftar putih).
app.use(batasiAkunEksternal);
// Akun eksternal tidak bisa menjadi pihak OKR (leader/assignee KR).
app.use(tolakPihakEksternalOKR);

app.use(sessionRoutes);
app.use(memberRoutes);
app.use(okrRoutes);
app.use(okrYearlyRoutes);
app.use(attachmentRoutes);
app.use(notificationRoutes);
app.use(searchRoutes);
app.use(pageRoutes);
app.use(pmWorkspaceRoutes);
app.use(directMessageRoutes);
app.use(pmAttachmentRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/system-config', systemConfigRoutes);
app.use(adminRoutes);
app.use(roleRoutes);
app.use(perdinRoutes);
app.use(sayaRoutes);
app.use(karyawanRoutes);
app.use(kalenderRoutes);
app.use(announcementRoutes);
app.use(achievementRoutes);
app.use(divisiRoutes);
app.use(whatsappRoutes);
app.use(googleCalendarRoutes);

// Global error handler — keeps malformed requests from leaking stack traces as HTML 500s
// ---------------------------------------------------------------------------
// Produksi: sajikan hasil build klien dari container yang sama (API + UI).
// Di dev, Vite yang melayani UI sehingga blok ini tidak aktif.
// ---------------------------------------------------------------------------
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client/dist");
if (process.env.SERVE_CLIENT === "1" && existsSync(clientDist)) {
  // Aset ber-hash aman di-cache lama; nama berkasnya berubah setiap build.
  app.use(
    "/assets",
    express.static(path.join(clientDist, "assets"), {
      index: false,
      immutable: true,
      maxAge: "1y",
      fallthrough: true,
    })
  );
  app.use(express.static(clientDist, { index: false, maxAge: "1h" }));

  // Permintaan aset yang tidak ada harus 404 JSON, BUKAN index.html.
  // Kalau dibalas HTML, browser menerimanya sebagai JavaScript dan muncul
  // "Failed to fetch dynamically imported module" pada tab yang masih memakai
  // index.html lama sesudah deploy.
  app.get(/^\/(assets|panduan)\//, (req, res) => {
    res.status(404).type("text/plain").send("Aset tidak ditemukan (versi aplikasi sudah diperbarui)");
  });

  app.get(/^(?!\/api).*/, (req, res) => {
    // index.html tidak boleh di-cache supaya tab lama cepat pindah ke build baru.
    res.set("Cache-Control", "no-cache, must-revalidate");
    res.sendFile(path.join(clientDist, "index.html"));
  });
  console.log("[nyalaos] UI disajikan dari", clientDist);
}

app.use((err, req, res, next) => {
  // Error dari multer / validasi upload: balas 400 dengan pesan yang bisa dibaca
  // pengguna, bukan 500 "internal error".
  const isUploadError =
    err?.name === "MulterError" ||
    /^Tipe file tidak diizinkan/.test(err?.message || "") ||
    /Multipart|Unexpected end of form/i.test(err?.message || "");

  if (/^Origin tidak diizinkan/.test(err?.message || "")) {
    return res.status(403).json({ error: "Origin tidak diizinkan" });
  }

  if (isUploadError) {
    console.warn("[nyalaos] upload ditolak:", err.message);
    return res.status(400).json({ error: err.message || "Berkas tidak valid" });
  }

  console.error("[nyalaos]", err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "internal error" });
});

export default app;
