// Tangkapan layar untuk docs/PANDUAN-PENGGUNAAN.md. Dijalankan setelah semua
// skenario lain (data OKR, perdin, dan DM sudah ada di database uji).
// Hanya aktif bila E2E_TANGKAPAN=1:
//   E2E_TANGKAPAN=1 ./e2e/jalankan.sh
import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { sesi, buka, tanggal, AKUN } from "./bantuan.js";

test.skip(process.env.E2E_TANGKAPAN !== "1", "set E2E_TANGKAPAN=1 untuk memperbarui gambar panduan");
test.use({ viewport: { width: 1280, height: 800 } });

const FOLDER = fileURLToPath(new URL("../../docs/panduan/gambar/", import.meta.url));
const foto = (page, nama, opsi = {}) => page.screenshot({ path: `${FOLDER}${nama}.png`, ...opsi });
const tenang = async (page) => {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
};

test.describe("Tangkapan — publik", () => {
  test("publik & login", async ({ page }) => {
    await page.goto("/");
    await tenang(page);
    await foto(page, "01-dashboard-publik");
    await page.goto("/login");
    await tenang(page);
    await foto(page, "02-login");
  });
});

test.describe("Tangkapan — Staff", () => {
  test.use({ storageState: sesi("staff") });

  test("staff", async ({ page }) => {
    await buka(page, "dashboard");
    await tenang(page);
    await foto(page, "03-dashboard");

    await buka(page, "okr");
    await tenang(page);
    await foto(page, "04-okr-monitoring");
    await page.getByText("Menutup 10 tiket dukungan (E2E)", { exact: true }).first().click();
    await tenang(page);
    await foto(page, "05-okr-isi-hasil");
    await page.keyboard.press("Escape");

    // Workspace contoh (dibuat lewat API supaya gambar berisi data).
    const r = await page.request.post("/api/pm/workspaces", {
      data: { name: "Kampanye Literasi 2027", description: "Contoh workspace", icon: "🚀", color: "#3e5bd6", member_ids: [AKUN.manager.id] },
    });
    const { id } = await r.json();
    const kat = await (await page.request.post(`/api/pm/workspaces/${id}/categories`, { data: { name: "Persiapan" } })).json();
    const list = await (await page.request.post(`/api/pm/workspaces/${id}/lists`, { data: { name: "Konten", category_id: kat.id } })).json();
    const tugas = ["Susun kalender konten", "Desain poster kampanye", "Rekam video teaser"];
    for (const [i, nama] of tugas.entries()) {
      const t = await (await page.request.post(`/api/pm/lists/${list.id}/tasks`, {
        data: { name: nama, start_date: tanggal(i * 4 - 2), due_date: tanggal(3 + i * 4), assignee_ids: i ? [AKUN.manager.id] : [] },
      })).json();
      if (i === 1) await page.request.patch(`/api/pm/tasks/${t.id}`, { data: { status: "in_progress" } });
    }
    await buka(page, "workspaces");
    await tenang(page);
    await foto(page, "06-workspaces");
    await page.getByText("Kampanye Literasi 2027", { exact: true }).first().click();
    await tenang(page);
    await foto(page, "07-workspace-list");
    await page.getByRole("button", { name: "Board", exact: true }).click();
    await tenang(page);
    await foto(page, "08-workspace-board");
    await page.getByRole("button", { name: "Timeline", exact: true }).click();
    await tenang(page);
    await foto(page, "08b-workspace-timeline");
    await page.getByText("Desain poster kampanye", { exact: true }).first().click();
    await tenang(page);
    await foto(page, "09-task-detail");

    await buka(page, "dm");
    await page.getByRole("main").getByText(AKUN.manager.nama).first().click();
    await tenang(page);
    await foto(page, "10-direct-messages");

    await buka(page, "perdin");
    await page.getByRole("button", { name: "Buat Pengajuan" }).click();
    await tenang(page);
    await foto(page, "12-perdin-form", { fullPage: true });

    await buka(page, "settings:keamanan");
    await tenang(page);
    await foto(page, "18-keamanan");
  });
});

test.describe("Tangkapan — HR & Helpdesk", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("helpdesk", async ({ page }) => {
    await buka(page, "perdin");
    await page.getByRole("button", { name: "Semua yang saya lihat" }).click();
    await tenang(page);
    await foto(page, "11-perdin-daftar");
    await page.getByRole("button", { name: "Detail" }).first().click();
    await tenang(page);
    await foto(page, "13-perdin-detail", { fullPage: true });

    await buka(page, "settings:periode");
    await tenang(page);
    await foto(page, "14-periode-okr", { fullPage: true });
    await buka(page, "settings:bulanan");
    await tenang(page);
    await foto(page, "15-master-okr");
    await buka(page, "raport-okr");
    const karyawan = page.locator("select").nth(1);
    const opsi = karyawan.locator("option", { hasText: AKUN.manager.nama });
    await karyawan.selectOption({ value: await opsi.getAttribute("value") });
    await tenang(page);
    await foto(page, "16-raport-okr");
    await buka(page, "settings:tim");
    await tenang(page);
    await foto(page, "17-anggota-tim");
    await buka(page, "role-management");
    await tenang(page);
    await foto(page, "19-level-hak-akses");
    await buka(page, "pages");
    await tenang(page);
    await foto(page, "20-page-control");
    await buka(page, "activity");
    await tenang(page);
    await foto(page, "21-activity-log");
    await expect(page.getByText("Activity Log").first()).toBeVisible();
  });
});
