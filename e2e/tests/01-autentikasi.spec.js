// Skenario 01 — Halaman publik, login, logout, dan penjagaan sesi.
import { test, expect } from "@playwright/test";
import { AKUN, KATA_SANDI } from "./bantuan.js";

test.describe("Autentikasi", () => {
  test("A01 pengunjung tanpa login melihat Dashboard OKR publik", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Dashboard OKR", level: 1 })).toBeVisible();
    // Tidak ada menu aplikasi (sidebar) untuk pengunjung.
    await expect(page.getByPlaceholder("Cari task, workspace, atau anggota…")).toHaveCount(0);
    await page.getByRole("button", { name: "Masuk" }).first().click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("A02 form login menolak isian kosong", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    // Validasi bawaan browser (type=email/required) atau pesan aplikasi.
    await expect(page).toHaveURL(/\/login$/);
  });

  test("A03 password salah menampilkan pesan galat", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("nama@nyalanesia.id").fill(AKUN.staff.email);
    await page.getByPlaceholder("••••••••").fill("password-yang-salah");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page.getByText("Email atau password salah.")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("A04 tombol 'Lupa password?' mengarahkan ke Helpdesk", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Lupa password?" }).click();
    await expect(page.getByText("Untuk reset password, hubungi Helpdesk Nyalanesia.")).toBeVisible();
  });

  test("A05 tombol mata menampilkan/menyembunyikan password", async ({ page }) => {
    await page.goto("/login");
    const sandi = page.getByPlaceholder("••••••••");
    await sandi.fill("rahasia");
    await expect(sandi).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Lihat password" }).click();
    await expect(sandi).toHaveAttribute("type", "text");
  });

  test("A06 login berhasil, lalu logout kembali ke halaman publik", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("nama@nyalanesia.id").fill(AKUN.manager.email);
    await page.getByPlaceholder("••••••••").fill(KATA_SANDI);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();

    await expect(page).toHaveURL(/#dashboard$/);
    await expect(page.getByText("Dashboard OKR", { exact: true }).first()).toBeVisible();
    const profil = page.getByRole("banner").getByRole("button", { name: new RegExp(AKUN.manager.nama) });
    await expect(profil).toBeVisible();

    // Sudah login: membuka /login dialihkan ke aplikasi.
    await page.goto("/login");
    await expect(page).not.toHaveURL(/\/login$/);

    // Logout lewat menu profil (kanan atas).
    await profil.click();
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    await expect(page.getByPlaceholder("Cari task, workspace, atau anggota…")).toHaveCount(0);

    // Sesi benar-benar dicabut di server.
    const res = await page.request.get("/api/session");
    expect(res.status()).toBe(401);
  });

  test("A07 API terlindungi menolak permintaan tanpa sesi", async ({ request }) => {
    for (const p of ["/api/session", "/api/okr/periods", "/api/pm/workspaces", "/api/dm-conversations"]) {
      const r = await request.get(p);
      expect([401, 403], `${p} -> ${r.status()}`).toContain(r.status());
    }
  });
});
