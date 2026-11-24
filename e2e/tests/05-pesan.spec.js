// Skenario 05 — Direct Messages: memulai percakapan dari pencarian, mengirim
// pesan & lampiran, penerima membaca dan membalas.
import { test, expect } from "@playwright/test";
import { sesi, buka, AKUN } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const PESAN = "Halo Bu Eka, laporan mingguan sudah saya kirim. (E2E)";
const BALASAN = "Terima kasih, sudah saya terima. (E2E)";

test.describe("Pesan — pengirim (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("D00 memulai percakapan dari pencarian saat sedang di halaman DM", async ({ page }) => {
    // Regresi BUG-04: percakapan baru dulu tidak terbuka bila dimulai dari halaman DM.
    await buka(page, "dm");
    await expect(page.getByText("Belum ada percakapan")).toBeVisible();
    await expect(page.getByText("Ketik nama rekan di kotak pencarian atas untuk memulai.")).toBeVisible();
    await page.getByPlaceholder("Cari task, workspace, atau anggota…").fill("Wildan");
    await page.getByRole("button", { name: new RegExp(AKUN.vp.nama) }).filter({ visible: true }).first().click();
    await expect(page.getByPlaceholder("Tulis pesan…")).toBeVisible({ timeout: 3000 });
  });

  test("D01 memulai percakapan lewat pencarian anggota lalu mengirim pesan", async ({ page }) => {
    await buka(page, "dashboard");
    await page.getByPlaceholder("Cari task, workspace, atau anggota…").fill("Eka Indra");
    await page.getByRole("button", { name: new RegExp(AKUN.manager.nama) }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/#dm/);

    await page.getByPlaceholder("Tulis pesan…").fill(PESAN);
    await page.getByRole("button", { name: "Kirim", exact: true }).click();
    await expect(page.getByText(PESAN, { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder("Tulis pesan…")).toHaveValue("");
  });

  test("D02 mengirim lampiran berkas", async ({ page }) => {
    await buka(page, "dm");
    await page.getByRole("main").getByText(AKUN.manager.nama).first().click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "laporan-mingguan.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
    });
    await expect(page.getByText("laporan-mingguan.pdf").first()).toBeVisible();
    await page.getByRole("button", { name: "Kirim", exact: true }).click();
    await expect(page.getByText("laporan-mingguan.pdf").first()).toBeVisible();
  });
});

test.describe("Pesan — penerima (Manager)", () => {
  test.use({ storageState: sesi("manager") });

  test("D03 penerima melihat pesan masuk dan membalas", async ({ page }) => {
    await buka(page, "dm");
    await page.getByRole("main").getByText(AKUN.staff.nama).first().click();
    await expect(page.getByText(PESAN, { exact: true })).toBeVisible();
    await expect(page.getByText("laporan-mingguan.pdf").first()).toBeVisible();

    await page.getByPlaceholder("Tulis pesan…").fill(BALASAN);
    await page.getByPlaceholder("Tulis pesan…").press("Enter");
    await expect(page.getByText(BALASAN, { exact: true })).toBeVisible();
  });
});

test.describe("Pesan — popup di halaman lain (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("D04 balasan baru muncul sebagai popup 'Pesan langsung' di luar halaman DM", async ({ page }) => {
    await buka(page, "dashboard");
    // Popup diperiksa berkala (±15 detik).
    await expect(page.getByText("Pesan langsung")).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(BALASAN, { exact: true })).toBeVisible();
  });

  test("D05 penerima tidak bisa menghapus pesan milik orang lain", async ({ page }) => {
    const percakapan = await (await page.request.get("/api/dm-conversations")).json();
    const c = percakapan.find((x) => Number(x.message_count ?? 1) > 0 && JSON.stringify(x).includes(AKUN.manager.id)) || percakapan[0];
    const pesan = await (await page.request.get(`/api/dm-conversations/${c.id}/messages`)).json();
    const daftar = Array.isArray(pesan) ? pesan : pesan.messages || [];
    const milikLain = daftar.find((m) => m.sender_id !== AKUN.staff.id);
    expect(milikLain, "balasan manager harus ada").toBeTruthy();
    const res = await page.request.delete(`/api/dm-messages/${milikLain.id}`);
    expect(res.status()).toBe(403);
  });
});
