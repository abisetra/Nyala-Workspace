// Skenario 04 — Workspace proyek: buat workspace privat → category → list →
// task → detail task (status, komentar, lampiran) → board → anggota melihat
// tugasnya → arsip/pulihkan/hapus.
import { test, expect } from "@playwright/test";
import { sesi, buka, sukses, konfirmasi, tanggal, AKUN } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const WS = "Proyek Onboarding (E2E)";
const KATEGORI = "Sprint 1";
const LIST = "Backlog";
const TASK = "Siapkan materi onboarding karyawan";
const KOMENTAR = "Draf pertama sudah diunggah, mohon dicek.";

/** Buka workspace uji dari daftar Workspaces. */
async function bukaWorkspace(page) {
  await buka(page, "workspaces");
  await page.getByText(WS, { exact: true }).first().click();
  await expect(page.getByTitle("Kembali")).toBeVisible();
}

test.describe("Workspace — pemilik (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("W01 membuat workspace privat dengan satu anggota", async ({ page }) => {
    await buka(page, "workspaces");
    await page.getByRole("button", { name: "Workspace", exact: true }).click();
    await page.getByPlaceholder("Contoh: Marketing 2027").fill(WS);
    await page.getByPlaceholder("Tujuan singkat workspace").fill("Materi & jadwal onboarding karyawan baru");
    await page.getByTitle("🚀").click();
    await page.getByRole("button", { name: /^Private/ }).click();
    await page.getByRole("button", { name: new RegExp(AKUN.manager.nama) }).click();
    await expect(page.getByText("1 dipilih")).toBeVisible();
    await page.getByRole("button", { name: "Buat", exact: true }).click();
    expect(await sukses(page)).toBe("Workspace dibuat");
    await expect(page.getByText(WS, { exact: true }).first()).toBeVisible();
  });

  test("W02 membuat category dan list", async ({ page }) => {
    await bukaWorkspace(page);
    await page.getByRole("button", { name: "Buat Category" }).click();
    await page.getByPlaceholder("Nama", { exact: true }).fill(KATEGORI);
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Tersimpan");
    await expect(page.getByText(KATEGORI, { exact: true }).first()).toBeVisible();

    await page.getByTitle("Tambah list").first().click();
    await page.getByPlaceholder("Nama", { exact: true }).fill(LIST);
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Tersimpan");
    await expect(page.getByText(LIST, { exact: true }).first()).toBeVisible();
  });

  test("W03 membuat task dengan deadline dan penanggung jawab", async ({ page }) => {
    await bukaWorkspace(page);
    await page.getByTitle("Tambah task").first().click();
    await page.getByPlaceholder("Nama task").fill(TASK);
    await page.getByLabel("Deadline (opsional)").fill(tanggal(7));
    await page.getByRole("button", { name: new RegExp(AKUN.manager.nama) }).last().click();
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Tersimpan");
    await expect(page.getByText(TASK, { exact: true }).first()).toBeVisible();
  });

  test("W03b task dengan dua penanggung jawab menyimpan keduanya", async ({ page }) => {
    // Regresi BUG-02: dulu ReferenceError `taskId` menghentikan perulangan
    // setelah penanggung jawab pertama, sehingga yang ke-2 dst. hilang.
    const daftar = await (await page.request.get("/api/pm/workspaces")).json();
    const ws = daftar.find((w) => w.name === WS);
    const lists = await (await page.request.get(`/api/pm/workspaces/${ws.id}/lists`)).json();
    const buat = await page.request.post(`/api/pm/lists/${lists[0].id}/tasks`, {
      data: { name: "Task dua penanggung jawab (E2E)", assignee_ids: [AKUN.manager.id, AKUN.vp.id] },
    });
    expect(buat.ok()).toBeTruthy();
    const { id } = await buat.json();
    const task = await (await page.request.get(`/api/pm/tasks/${id}`)).json();
    const ids = String(task.assignee_ids || "").split(",").filter(Boolean).sort();
    await page.request.delete(`/api/pm/tasks/${id}`);
    expect(ids).toEqual([AKUN.manager.id, AKUN.vp.id].sort());
  });

  test("W04 detail task: ubah status, tulis komentar, unggah & hapus lampiran", async ({ page }) => {
    await bukaWorkspace(page);
    await page.getByText(TASK, { exact: true }).first().click();

    await page.getByRole("button", { name: "In Progress", exact: true }).click();
    await expect(page.getByText(/In Progress · jatuh tempo/)).toBeVisible();

    await page.getByPlaceholder("Tulis komentar…").fill(KOMENTAR);
    await page.getByRole("button", { name: "Kirim", exact: true }).click();
    await expect(page.getByText(KOMENTAR)).toBeVisible();
    await expect(page.getByText("KOMENTAR (1)")).toBeVisible();

    await page.locator('input[type="file"]').first().setInputFiles({
      name: "materi-onboarding.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Materi onboarding - berkas uji E2E\n"),
    });
    await expect(page.getByText("materi-onboarding.txt")).toBeVisible();

    // Bersihkan lampiran agar folder uploads/ tidak menyimpan berkas uji.
    await page.getByTitle("Hapus", { exact: true }).first().click();
    await konfirmasi(page);
    await expect(page.getByText("materi-onboarding.txt")).toHaveCount(0);
  });

  test("W05 tampilan Board menempatkan task di kolom In Progress", async ({ page }) => {
    await bukaWorkspace(page);
    await page.getByRole("button", { name: "Board", exact: true }).click();
    const kolom = page.locator('[data-kolom-status="in_progress"]');
    await expect(kolom.getByText(TASK)).toBeVisible();
  });
});

test.describe("Workspace — anggota (Manager)", () => {
  test.use({ storageState: sesi("manager") });

  test("W06 anggota melihat task di 'My Tasks'", async ({ page }) => {
    await bukaWorkspace(page);
    await page.getByRole("button", { name: /^My Tasks/ }).click();
    await expect(page.getByText(TASK, { exact: true }).first()).toBeVisible();
  });

  test("W06b anggota mendapat notifikasi 'Ditambahkan ke Workspace'", async ({ page }) => {
    await buka(page, "dashboard");
    await page.getByRole("banner").getByTitle("Notifikasi").click();
    const notif = page.getByRole("button", { name: /^Ditambahkan ke Workspace/ });
    await expect(notif).toBeVisible();
    await expect(notif).toContainText(`Anda ditambahkan ke workspace "${WS}"`);
    // Klik notifikasi membuka workspace terkait.
    await notif.click();
    await expect(page).toHaveURL(/#workspaces:/);
  });

  test("W06c anggota mendapat notifikasi 'Task Baru Ditugaskan'", async ({ page }) => {
    // Regresi BUG-02: notifikasi penugasan dulu tidak pernah terkirim saat task dibuat.
    await buka(page, "dashboard");
    await page.getByRole("banner").getByTitle("Notifikasi").click();
    await expect(page.getByText("Task Baru Ditugaskan").filter({ visible: true }).first()).toBeVisible({ timeout: 3000 });
  });

  test("W07 pencarian global menemukan task", async ({ page }) => {
    await buka(page, "dashboard");
    await page.getByPlaceholder("Cari task, workspace, atau anggota…").fill("materi onboarding");
    await expect(page.getByText(TASK).filter({ visible: true }).first()).toBeVisible();
  });
});

test.describe("Workspace — bukan anggota (VP)", () => {
  test.use({ storageState: sesi("vp") });

  test("W08 workspace privat tidak terlihat oleh non-anggota", async ({ page }) => {
    await buka(page, "workspaces");
    await expect(page.getByText("Kelola proyek, task, dan kolaborasi tim Anda")).toBeVisible();
    await expect(page.getByText(WS, { exact: true })).toHaveCount(0);
  });
});

test.describe("Workspace — penyelesaian & arsip (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("W09 menandai task selesai", async ({ page }) => {
    await bukaWorkspace(page);
    await page.getByTitle("Tandai selesai").first().click();
    await page.getByRole("button", { name: /^Selesai/ }).first().click();
    await expect(page.getByText(TASK, { exact: true }).first()).toBeVisible();
  });

  test("W10 mengarsipkan, memulihkan, lalu menghapus workspace", async ({ page }) => {
    await buka(page, "workspaces");
    const utama = page.getByRole("main");
    await page.getByTitle("Arsipkan workspace").first().click();
    await konfirmasi(page);
    expect(await sukses(page)).toBe("Workspace diarsipkan");
    await expect(utama.getByText(WS, { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Arsip", exact: true }).click();
    await expect(utama.getByText(WS, { exact: true }).first()).toBeVisible();
    await page.getByTitle("Pulihkan workspace").first().click();
    await konfirmasi(page);
    expect(await sukses(page)).toBe("Workspace dipulihkan");

    await page.getByRole("button", { name: "Aktif", exact: true }).click();
    await page.getByTitle("Hapus workspace").first().click();
    await konfirmasi(page);
    expect(await sukses(page)).toBe("Workspace dihapus");
    await expect(utama.getByText(WS, { exact: true })).toHaveCount(0);
  });

  test("W11 daftar 'Workspace aktif' di sidebar ikut diperbarui tanpa muat ulang", async ({ page }) => {
    // Regresi BUG-03: sidebar dulu memakai daftar yang dimuat sekali saat login.
    const nama = "Workspace sementara (E2E)";
    await buka(page, "workspaces");
    await page.getByRole("button", { name: "Workspace", exact: true }).click();
    await page.getByPlaceholder("Contoh: Marketing 2027").fill(nama);
    await page.getByRole("button", { name: "Buat", exact: true }).click();
    expect(await sukses(page)).toBe("Workspace dibuat");
    try {
      await expect(page.getByRole("complementary").getByText(nama)).toBeVisible({ timeout: 3000 });
    } finally {
      // bersihkan
      const daftar = await (await page.request.get("/api/pm/workspaces")).json();
      const ws = daftar.find((w) => w.name === nama);
      if (ws) await page.request.delete(`/api/pm/workspaces/${ws.id}`);
    }
  });
});
