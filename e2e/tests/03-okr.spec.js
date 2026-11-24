// Skenario 03 — Siklus OKR: periode → objective → key result → update progres
// oleh leader → tampil di dashboard, dashboard publik, dan raport.
// Berurutan: tiap langkah memakai data dari langkah sebelumnya.
import { test, expect } from "@playwright/test";
import { sesi, buka, sukses, isianSetelah, laci, tanggal, NAMA_BULAN, AKUN } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const TAHUN = new Date().getFullYear();
const BULAN = NAMA_BULAN[new Date().getMonth()];
const OBJECTIVE = "Meningkatkan kualitas layanan pelanggan (E2E)";
const KR = "Menutup 10 tiket dukungan (E2E)";

test.describe("OKR — disiapkan Helpdesk", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("O01 membuat periode tahunan", async ({ page }) => {
    await buka(page, "settings:periode");
    await page.getByRole("button", { name: "Tahunan", exact: true }).click();
    await page.getByRole("button", { name: `Tambah Tahun ${TAHUN}` }).click();
    expect(await sukses(page)).toBe(`Periode tahunan ${TAHUN} dibuat`);
    await expect(page.getByText(`OKR Tahunan ${TAHUN}`).first()).toBeVisible();
  });

  test("O02 menambah periode bulanan dan menjadikannya aktif", async ({ page }) => {
    await buka(page, "settings:periode");
    await page.getByRole("button", { name: "Bulanan", exact: true }).click();
    await isianSetelah(page, "Bulan", "select").selectOption({ label: BULAN });
    await page.getByRole("button", { name: "Tambah Bulan" }).click();
    expect(await sukses(page)).toBe(`${BULAN} ditambahkan ke OKR Tahunan ${TAHUN}`);

    const pilih = isianSetelah(page, "Pilih periode bulanan", "select");
    const opsi = pilih.locator("option", { hasText: BULAN });
    await expect(opsi).toHaveCount(1);
    await pilih.selectOption({ value: await opsi.getAttribute("value") });
    await page.getByRole("button", { name: "Jadikan Aktif" }).click();
    expect(await sukses(page)).toBe("Periode OKR aktif disimpan");
  });

  test("O03 mengatur periode restrukturisasi yang mencakup hari ini", async ({ page }) => {
    await buka(page, "settings:periode");
    await isianSetelah(page, "Mulai").fill(tanggal(-1));
    await isianSetelah(page, "Selesai").fill(tanggal(30));
    await page.getByRole("button", { name: "Simpan", exact: true }).first().click();
    expect(await sukses(page)).toBe("Periode restrukturisasi disimpan");
    await expect(page.getByText("Sedang berlangsung")).toBeVisible();
  });

  test("O04 membuat objective di Master OKR Bulanan", async ({ page }) => {
    await buka(page, "settings:bulanan");
    await expect(page.getByText("Manajemen OKR Bulanan")).toBeVisible();
    await page.getByRole("button", { name: "Tambah Objective" }).click();
    await page.getByPlaceholder("cth. Meningkatkan revenue perusahaan").fill(OBJECTIVE);
    await page.getByPlaceholder("Deskripsi singkat objective").fill("Dibuat otomatis oleh pengujian E2E");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByText(OBJECTIVE, { exact: true })).toBeVisible();
  });

  test("O05 menolak key result tanpa leader", async ({ page }) => {
    await buka(page, "settings:bulanan");
    await page.getByRole("button", { name: "Tambah KR" }).first().click();
    await page.getByPlaceholder("cth. Closing 20 deals baru").fill("KR tanpa leader");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByText("Leader harus dipilih")).toBeVisible();
  });

  test("O06 membuat key result dengan leader, assignee, tanggal, dan target", async ({ page }) => {
    await buka(page, "settings:bulanan");
    await page.getByRole("button", { name: "Tambah KR" }).first().click();
    const form = laci(page, "Tambah Key Result");
    await form.getByPlaceholder("cth. Closing 20 deals baru").fill(KR);

    // Leader = Staff uji
    await page.getByRole("button", { name: "Pilih leader" }).click();
    await page.getByPlaceholder("Cari nama anggota...").fill(AKUN.staff.nama);
    await page.getByRole("button", { name: new RegExp(AKUN.staff.nama) }).click();
    await expect(page.getByText("Pilih satu anggota sebagai leader")).toBeHidden();

    // Assignee = Manager uji
    await page.getByRole("button", { name: "Pilih assignees" }).click();
    await page.getByPlaceholder("Cari nama anggota...").fill(AKUN.manager.nama);
    await page.getByRole("button", { name: new RegExp(AKUN.manager.nama) }).click();
    await page.getByRole("button", { name: "Selesai", exact: true }).click();
    await expect(page.getByRole("button", { name: "1 anggota dipilih" })).toBeVisible();

    await isianSetelah(form, "Tanggal Mulai").fill(tanggal(0));
    await isianSetelah(form, "Tanggal Selesai").fill(tanggal(20));
    await isianSetelah(form, "Bobot").fill("3");
    await isianSetelah(form, "Target", "input", { awalan: true }).fill("10");
    await form.getByRole("button", { name: "Simpan", exact: true }).click();

    const baris = page.getByRole("row").filter({ hasText: KR });
    await expect(baris).toBeVisible();
    await expect(baris).toContainText("Abiyyu");
    await expect(baris.getByRole("cell").nth(5)).toHaveText("3"); // Bobot
    await expect(baris.getByRole("cell").nth(7)).toHaveText("10"); // Target
  });
});

test.describe("OKR — leader mengisi progres", () => {
  test.use({ storageState: sesi("staff") });

  test("O07 staff (leader) memperbarui hasil KR di OKR Monitoring", async ({ page }) => {
    await buka(page, "okr");
    await expect(page.getByText(OBJECTIVE).first()).toBeVisible();
    await page.getByRole("button", { name: "OKR saya", exact: true }).click();
    await page.getByText(KR, { exact: true }).first().click();

    await expect(page.getByText("Edit key result").first()).toBeVisible();
    await page.getByLabel("Hasil").fill("6");
    await page.getByPlaceholder("Kendala / rencana tindak lanjut").fill("Sisa 4 tiket dijadwalkan minggu depan");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Perubahan disimpan");
    await expect(page.getByText("60%").first()).toBeVisible();
  });
});

test.describe("OKR — assignee bukan leader", () => {
  test.use({ storageState: sesi("manager") });

  test("O08 assignee tidak boleh mengisi hasil KR (ditolak server)", async ({ page }) => {
    const daftar = await (await page.request.get("/api/okr/key-results")).json();
    const kr = (Array.isArray(daftar) ? daftar : daftar.key_results || []).find((k) => k.name === KR);
    expect(kr, "KR uji harus terlihat oleh assignee").toBeTruthy();
    const res = await page.request.patch(`/api/okr/key-results/${kr.id}`, { data: { qty_result: 10 } });
    expect(res.status()).toBe(403);
    expect((await res.json()).error).toContain("Hanya leader key result ini");

    // Di UI: assignee tidak mendapat tombol edit pada KR tersebut.
    await page.goto("/#okr");
    const baris = page.getByText(KR, { exact: true }).first();
    await expect(baris).toBeVisible();
    await baris.click();
    await expect(page.getByPlaceholder("Kendala / rencana tindak lanjut")).toHaveCount(0);
  });
});

test.describe("OKR — hasil tampil di ringkasan", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("O09 dashboard menghitung 1 objective dan 1 key result", async ({ page }) => {
    await buka(page, "dashboard");
    await expect(page.getByText(`OKR Bulanan`).first()).toBeVisible();
    const kartuObjective = page.locator("div", { hasText: /^Objective\s*1/ }).first();
    await expect(kartuObjective).toBeVisible();
    const kartuKr = page.locator("div", { hasText: /^Key Result\s*1/ }).first();
    await expect(kartuKr).toBeVisible();
  });

  // Raport dihitung dari KR tempat karyawan tercatat sebagai ASSIGNEE
  // (bukan leader) — Manager uji adalah assignee KR uji.
  test("O10 raport OKR karyawan (assignee) memuat key result-nya", async ({ page }) => {
    await buka(page, "raport-okr");
    const karyawan = isianSetelah(page, "Karyawan", "select");
    const opsi = karyawan.locator("option", { hasText: AKUN.manager.nama });
    await expect(opsi).toHaveCount(1);
    await karyawan.selectOption({ value: await opsi.getAttribute("value") });
    await expect(page.getByText(KR).first()).toBeVisible();
    await expect(page.getByText(AKUN.manager.nama).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Cetak / PDF" })).toBeVisible();
  });
});

test.describe("OKR — pengunjung publik", () => {
  test("O11 dashboard publik menampilkan objective periode aktif", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(OBJECTIVE).first()).toBeVisible();
  });
});
