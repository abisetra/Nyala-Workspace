// Skenario 08 — Tampilan responsif & kompatibilitas tautan lama.
import { test, expect } from "@playwright/test";
import { sesi, buka } from "./bantuan.js";

test.describe("Tampilan seluler (375×812)", () => {
  test.use({ storageState: sesi("staff"), viewport: { width: 375, height: 812 } });

  test("V01 sidebar tersembunyi dan dibuka lewat tombol Menu", async ({ page }) => {
    await page.goto("/#dashboard");
    await expect(page.getByPlaceholder("Cari…")).toBeVisible();
    const menu = page.getByRole("complementary").getByRole("button", { name: "Workspaces", exact: true });
    await expect(menu).not.toBeInViewport();
    await page.getByTitle("Menu").click();
    await expect(menu).toBeInViewport();
    await menu.click();
    await expect(page).toHaveURL(/#workspaces/);
  });

  test("V02 halaman tidak menggulir ke samping", async ({ page }) => {
    for (const hash of ["dashboard", "okr", "workspaces", "dm", "perdin", "settings"]) {
      await page.goto(`/#${hash}`);
      await page.waitForLoadState("networkidle");
      const lebar = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(lebar, `#${hash} lebar ${lebar}px`).toBeLessThanOrEqual(375 + 1);
    }
  });
});

test.describe("Tampilan publik seluler", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("V03 dashboard publik & halaman login tampil di layar kecil", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Dashboard OKR" })).toBeVisible();
    await page.goto("/login");
    await expect(page.getByPlaceholder("nama@nyalanesia.id")).toBeInViewport();
  });
});

test.describe("Tautan lama", () => {
  test.use({ storageState: sesi("staff") });

  test("V04 hash lama (#okr-monitoring, #direct-messages) dialihkan ke rute baru", async ({ page }) => {
    await page.goto("/#okr-monitoring");
    await expect(page).toHaveURL(/#okr$/);
    await page.goto("/#direct-messages");
    await buka(page, "dm");
    await expect(page).toHaveURL(/#dm$/);
  });
});
