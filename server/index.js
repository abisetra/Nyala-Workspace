import app from "./app.js";
import { PORT } from "./config.js";
import { checkDeadlines } from "./jobs/deadline-notifier.js";
import { pruneSessions } from "./db/sessions.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";

// Ensure upload directories exist. Dihitung dari lokasi file ini supaya tetap
// benar baik dijalankan dari /app/server (dev) maupun /app (produksi).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.join(__dirname, "..", "uploads");
const uploadDirs = [
  uploadsRoot,
  path.join(uploadsRoot, "pm-attachments")
];

uploadDirs.forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`[nyalaos] Created upload directory: ${dir}`);
  }
});

// Bersihkan sesi kedaluwarsa saat start, lalu tiap 6 jam.
console.log("[nyalaos] sesi kedaluwarsa dibersihkan:", pruneSessions());
setInterval(() => pruneSessions(), 6 * 60 * 60 * 1000).unref?.();

app.listen(PORT, () => console.log(`[nyalaos] API running on http://localhost:${PORT}`));

// Run deadline checker every hour
setInterval(() => {
  checkDeadlines();
}, 60 * 60 * 1000); // 1 hour

// Run once on startup
checkDeadlines();
