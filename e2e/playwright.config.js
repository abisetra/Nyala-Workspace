// Konfigurasi Playwright untuk pengujian E2E Nyala Workspace.
//
// Server uji dinyalakan otomatis (scripts/mulai-server.sh) dengan database
// kosong di e2e/.data/, jadi pengujian tidak pernah menyentuh data produksi.
// Untuk menguji server lain yang SUDAH berjalan, set E2E_BASE_URL (lihat
// README.md — skenario yang mengubah data akan ikut mengubah server itu).
import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 5199);
const BASE_URL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`;
const SERVER_SENDIRI = !process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./tests",
  // Skenario berbagi satu database dan sebagian berurutan (mis. periode OKR
  // dibuat dulu, lalu objective/KR), jadi dijalankan satu per satu.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalSetup: "./global-setup.js",
  globalTeardown: "./global-teardown.js",
  outputDir: "./laporan/artefak",
  reporter: [
    ["list"],
    ["html", { outputFolder: "./laporan/html", open: "never" }],
    ["json", { outputFile: "./laporan/hasil.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    // Pakai Google Chrome yang sudah terpasang (tidak perlu unduh browser).
    // Di CI/Linux tanpa Chrome: E2E_BROWSER_CHANNEL=chromium + `npx playwright install chromium`.
    channel: process.env.E2E_BROWSER_CHANNEL || "chrome",
    viewport: { width: 1440, height: 900 },
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    actionTimeout: 10_000,
  },
  webServer: SERVER_SENDIRI
    ? {
        command: "./scripts/mulai-server.sh",
        url: `${BASE_URL}/api/session`,
        reuseExistingServer: false,
        timeout: 120_000,
        stdout: "pipe",
        stderr: "pipe",
        env: { E2E_PORT: String(PORT) },
      }
    : undefined,
});
