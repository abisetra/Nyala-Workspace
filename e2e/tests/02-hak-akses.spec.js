// Skenario 02 — Menu & hak akses per level (Level & Hak Akses / role_permissions).
import { test, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sesi, buka } from "./bantuan.js";
import { PLOTTING_HAK_AKSES } from "../akun-uji.mjs";

const SEMUA_MENU = [
  "Dashboard",
  "OKR Monitoring",
  "Raport OKR",
  "Workspaces",
  "Direct Messages",
  "Perjalanan Dinas",
  "Pengaturan",
  "Activity Log",
  "Level & Hak Akses",
  "Page Control",
];

// Menu yang diharapkan tampil untuk tiap peran (plotting produksi).
const HARAPAN = {
  helpdesk: SEMUA_MENU,
  direksi: ["Dashboard", "OKR Monitoring", "Workspaces", "Direct Messages", "Perjalanan Dinas", "Pengaturan", "Page Control"],
  vp: ["Dashboard", "OKR Monitoring", "Workspaces", "Direct Messages", "Perjalanan Dinas", "Pengaturan"],
  staff: ["Dashboard", "OKR Monitoring", "Workspaces", "Direct Messages", "Perjalanan Dinas", "Pengaturan"],
};

for (const [peran, tampil] of Object.entries(HARAPAN)) {
  test.describe(`Hak akses ${peran}`, () => {
    test.use({ storageState: sesi(peran) });

    test(`H-${peran} sidebar hanya memuat menu yang diizinkan`, async ({ page }) => {
      await buka(page, "dashboard");
      const sidebar = page.getByRole("complementary");
      for (const label of SEMUA_MENU) {
        const tombol = sidebar.getByRole("button", { name: label, exact: true });
        if (tampil.includes(label)) await expect(tombol, `${label} harus tampil`).toBeVisible();
        else await expect(tombol, `${label} harus tersembunyi`).toHaveCount(0);
      }
    });
  });
}

test.describe("Penjagaan halaman & API", () => {
  test.use({ storageState: sesi("staff") });

  test("H05 staff membuka #activity lewat URL langsung → 'Tidak punya akses'", async ({ page }) => {
    await page.goto("/#activity");
    await expect(page.getByRole("main")).toContainText("Tidak punya akses");
  });

  test("H06 staff membuka #role-management lewat URL langsung → 'Tidak punya akses'", async ({ page }) => {
    await page.goto("/#role-management");
    await expect(page.getByRole("main")).toContainText("Tidak punya akses");
  });

  test("H07 API admin menolak staff (activity log & daftar level)", async ({ page }) => {
    const log = await page.request.get("/api/activity-log");
    expect([401, 403]).toContain(log.status());
    const tambah = await page.request.post("/api/members", { data: { name: "Penyusup" } });
    expect([401, 403]).toContain(tambah.status());
  });
});

test.describe("Install baru", () => {
  // Regresi BUG-01 (diperbaiki 24 Nov 2026): dulu migrateColumns() membuat 6
  // level sebelum initializeRolesAndPermissions(), yang lalu berhenti karena
  // tabel roles sudah terisi — level non-admin hanya mendapat izin perdin.
  // Kini install baru harus berakhir dengan plotting yang sama dengan produksi.
  test("H08 install baru memberi plotting bawaan yang sama dengan produksi", async () => {
    const akar = fileURLToPath(new URL("../../", import.meta.url));
    const db = fileURLToPath(new URL("../.data/install-baru.sqlite", import.meta.url));
    for (const e of ["", "-wal", "-shm"]) if (existsSync(db + e)) rmSync(db + e);
    const keluaran = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const { db, initDb } = await import("./db/connection.js"); initDb();
         const r = db.prepare("SELECT r.key, p.module || '.' || p.action AS izin FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id").all();
         console.log("IZIN=" + JSON.stringify(r));`,
      ],
      { cwd: akar + "server", env: { ...process.env, DB_PATH: db }, encoding: "utf8" }
    );
    const baris = JSON.parse(keluaran.split("IZIN=")[1]);
    for (const [key, harapan] of Object.entries(PLOTTING_HAK_AKSES)) {
      const dapat = baris.filter((b) => b.key === key).map((b) => b.izin).sort();
      expect(dapat, `plotting level ${key}`).toEqual([...harapan].sort());
    }
  });

  // Regresi BUG-06 (diperbaiki 24 Nov 2026): db/sessions.js dulu menyiapkan
  // query saat modul dimuat, sebelum initDb() membuat tabel, sehingga
  // `node index.js` langsung berhenti ("no such table: sessions") di DB kosong.
  test("H09 server bisa start di database yang benar-benar kosong", async () => {
    const akar = fileURLToPath(new URL("../../", import.meta.url));
    const db = fileURLToPath(new URL("../.data/start-kosong.sqlite", import.meta.url));
    for (const e of ["", "-wal", "-shm"]) if (existsSync(db + e)) rmSync(db + e);
    const port = 5000 + Math.floor(Math.random() * 400) + 100;
    let log = "";
    const proses = spawn(process.execPath, ["index.js"], {
      cwd: akar + "server",
      env: { ...process.env, DB_PATH: db, PORT: String(port), ALLOWED_ORIGINS: `http://localhost:${port}` },
    });
    proses.stdout.on("data", (d) => (log += d));
    proses.stderr.on("data", (d) => (log += d));
    try {
      let status = 0;
      for (let i = 0; i < 40 && status !== 401; i++) {
        if (proses.exitCode !== null) break;
        status = await fetch(`http://localhost:${port}/api/session`).then((r) => r.status).catch(() => 0);
        if (status !== 401) await new Promise((ok) => setTimeout(ok, 250));
      }
      expect(status, `server tidak siap:\n${log}`).toBe(401);
    } finally {
      proses.kill();
    }
  });
});
