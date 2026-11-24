// Skenario 09 — Tata letak workspace di layar laptop & Timeline interaktif.
import { test, expect } from "@playwright/test";
import { sesi, tanggal, AKUN } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const WS = "Kampanye Timeline (E2E)";
const PX_HARI = 44; // lebar satu hari pada skala "Hari"
let wsId;
const id = {};

/** Tambah n hari ke string YYYY-MM-DD. */
function geser(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function bukaTimeline(page, ukuran = { width: 1366, height: 768 }) {
  await page.setViewportSize(ukuran);
  await page.goto(`/#workspaces:${wsId}`);
  await expect(page.getByText(WS).first()).toBeVisible();
  await page.getByRole("button", { name: "Timeline", exact: true }).click();
  await expect(page.locator("[data-timeline]")).toBeVisible();
}

async function tugas(page, taskId) {
  return (await page.request.get(`/api/pm/tasks/${taskId}`)).json();
}

/** Seret dari titik (x, y) sejauh dx piksel dengan gerakan bertahap. */
async function seret(page, x, y, dx) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y);
  await page.mouse.up();
}

test.describe("Timeline & tata letak — Staff", () => {
  test.use({ storageState: sesi("staff") });

  test("T00 menyiapkan workspace berisi task terjadwal dan belum terjadwal", async ({ page }) => {
    const r = await page.request.post("/api/pm/workspaces", {
      data: { name: WS, description: "Uji timeline", member_ids: [AKUN.manager.id] },
    });
    wsId = (await r.json()).id;
    const kat = await (await page.request.post(`/api/pm/workspaces/${wsId}/categories`, { data: { name: "Produksi" } })).json();
    const list = await (await page.request.post(`/api/pm/workspaces/${wsId}/lists`, { data: { name: "Konten", category_id: kat.id } })).json();
    const buat = async (kunci, data) => {
      const t = await (await page.request.post(`/api/pm/lists/${list.id}/tasks`, { data })).json();
      id[kunci] = t.id;
    };
    await buat("geser", { name: "Bar untuk digeser", start_date: tanggal(1), due_date: tanggal(4) });
    await buat("ubah", { name: "Bar untuk diubah durasinya", start_date: tanggal(2), due_date: tanggal(5) });
    await buat("kosong", { name: "Task belum terjadwal" });
    await buat("deadline", { name: "Task hanya punya deadline", due_date: tanggal(6) });
    // Banyak task supaya board penuh lima kolom.
    for (const [i, st] of ["in_progress", "blocked", "on_hold", "done"].entries()) {
      const t = await (await page.request.post(`/api/pm/lists/${list.id}/tasks`, {
        data: { name: `Kartu ${st} dengan judul yang cukup panjang untuk dua baris`, due_date: tanggal(i), assignee_ids: [AKUN.staff.id, AKUN.manager.id] },
      })).json();
      await page.request.patch(`/api/pm/tasks/${t.id}`, { data: { status: st } });
    }
  });

  for (const ukuran of [{ width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }]) {
    test(`T01 ${ukuran.width}px: List, Board, dan Timeline tidak menimpa panel samping`, async ({ page }) => {
      await page.setViewportSize(ukuran);
      await page.goto(`/#workspaces:${wsId}`);
      await expect(page.getByText(WS).first()).toBeVisible();
      for (const mode of ["List", "Board", "Timeline", "Kotak"]) {
        await page.getByRole("button", { name: mode, exact: true }).click();
        await page.waitForTimeout(200);
        const utama = await page.locator("[data-kolom-utama]").boundingBox();
        const rail = await page.locator("[data-rail-kanan]").boundingBox();
        const tumpang =
          utama.x < rail.x + rail.width && rail.x < utama.x + utama.width &&
          utama.y < rail.y + rail.height && rail.y < utama.y + utama.height;
        expect(tumpang, `${mode}: kolom utama menimpa rail kanan`).toBe(false);

        // Tombol "+ Task" tidak tertutup elemen lain.
        const tombol = page.getByRole("button", { name: "Task", exact: true });
        const k = await tombol.boundingBox();
        const tertutup = await page.evaluate(
          ([x, y]) => !document.elementFromPoint(x, y)?.closest("button")?.textContent?.includes("Task"),
          [k.x + k.width / 2, k.y + k.height / 2]
        );
        expect(tertutup, `${mode}: tombol Task tertutup`).toBe(false);

        // Halaman tidak menggulir ke samping; isi lebar menggulir di dalam wadahnya.
        const lebarHalaman = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(lebarHalaman).toBeLessThanOrEqual(ukuran.width);
      }
    });
  }

  test("T02 kartu board: tag status, tanggal, dan avatar tidak saling menimpa", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/#workspaces:${wsId}`);
    await page.getByRole("button", { name: "Board", exact: true }).click();
    const kolom = page.locator('[data-kolom-status="blocked"]');
    const tumpang = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    // nth(1): tag pertama adalah judul kolom, tag kedua milik kartu.
    const tag = await kolom.getByText("Blocked", { exact: true }).nth(1).boundingBox();
    const tgl = await kolom.locator("svg.lucide-calendar").first().locator("..").boundingBox();
    const avatar = await kolom.getByTitle(AKUN.manager.nama).first().boundingBox();
    expect(tumpang(tag, tgl), "tag menimpa tanggal").toBe(false);
    if (avatar) expect(tumpang(tgl, avatar), "tanggal menimpa avatar").toBe(false);
  });

  test("T03 bar tampil sesuai tanggal mulai & deadline; task tanpa jadwal diberi petunjuk", async ({ page }) => {
    await bukaTimeline(page);
    const bar = page.locator(`[data-bar-task="${id.geser}"]`);
    await expect(bar).toHaveAttribute("data-tgl-mulai", tanggal(1));
    await expect(bar).toHaveAttribute("data-tgl-selesai", tanggal(4));
    const lebar = (await bar.boundingBox()).width;
    expect(Math.round((lebar + 2) / PX_HARI)).toBe(4); // 4 hari

    // Hanya deadline → bar satu hari di tanggal deadline.
    const satu = page.locator(`[data-bar-task="${id.deadline}"]`);
    await expect(satu).toHaveAttribute("data-tgl-mulai", tanggal(6));
    await expect(satu).toHaveAttribute("data-tgl-selesai", tanggal(6));

    await expect(page.locator(`[data-baris-task="${id.kosong}"]`)).toContainText("Belum terjadwal — klik tanggal untuk menjadwalkan");
    await expect(page.locator("[data-garis-hari-ini]")).toBeVisible();
  });

  test("T04 menyeret bar menggeser tanggal mulai & deadline (+3 hari)", async ({ page }) => {
    await bukaTimeline(page);
    const bar = page.locator(`[data-bar-task="${id.geser}"]`);
    const k = await bar.boundingBox();
    await seret(page, k.x + k.width / 2, k.y + k.height / 2, PX_HARI * 3);
    await expect(bar).toHaveAttribute("data-tgl-mulai", tanggal(4));
    await expect(bar).toHaveAttribute("data-tgl-selesai", tanggal(7));
    await expect.poll(async () => (await tugas(page, id.geser)).start_date).toBe(tanggal(4));
    expect((await tugas(page, id.geser)).due_date).toBe(tanggal(7));
  });

  test("T05 menarik tepi kanan memperpanjang deadline, tepi kiri memajukan tanggal mulai", async ({ page }) => {
    await bukaTimeline(page);
    const bar = page.locator(`[data-bar-task="${id.ubah}"]`);
    await bar.hover();
    const kanan = await bar.locator('[data-handle="kanan"]').boundingBox();
    await seret(page, kanan.x + kanan.width / 2, kanan.y + kanan.height / 2, PX_HARI * 2);
    await expect(bar).toHaveAttribute("data-tgl-selesai", tanggal(7));
    await expect(bar).toHaveAttribute("data-tgl-mulai", tanggal(2));

    await bar.hover();
    const kiri = await bar.locator('[data-handle="kiri"]').boundingBox();
    await seret(page, kiri.x + kiri.width / 2, kiri.y + kiri.height / 2, -PX_HARI);
    await expect(bar).toHaveAttribute("data-tgl-mulai", tanggal(1));
    await expect.poll(async () => (await tugas(page, id.ubah)).start_date).toBe(tanggal(1));
    expect((await tugas(page, id.ubah)).due_date).toBe(tanggal(7));
  });

  test("T06 tepi kanan tidak bisa ditarik melewati tanggal mulai", async ({ page }) => {
    await bukaTimeline(page);
    const bar = page.locator(`[data-bar-task="${id.ubah}"]`);
    await bar.hover();
    const kanan = await bar.locator('[data-handle="kanan"]').boundingBox();
    await seret(page, kanan.x + kanan.width / 2, kanan.y + kanan.height / 2, -PX_HARI * 20);
    await expect(bar).toHaveAttribute("data-tgl-selesai", tanggal(1));
    await expect(bar).toHaveAttribute("data-tgl-mulai", tanggal(1));
  });

  test("T07 klik tanggal pada baris task belum terjadwal → task terjadwal di hari itu", async ({ page }) => {
    await bukaTimeline(page);
    const garis = await page.locator("[data-garis-hari-ini]").boundingBox();
    const baris = await page.locator(`[data-baris-task="${id.kosong}"]`).boundingBox();
    // Klik kolom dua hari setelah hari ini.
    await page.mouse.click(garis.x + PX_HARI * 2, baris.y + baris.height / 2);
    const bar = page.locator(`[data-bar-task="${id.kosong}"]`);
    await expect(bar).toHaveAttribute("data-tgl-mulai", tanggal(2));
    await expect(bar).toHaveAttribute("data-tgl-selesai", tanggal(2));
    await expect.poll(async () => (await tugas(page, id.kosong)).due_date).toBe(tanggal(2));
  });

  test("T08 klik bar (tanpa menggeser) membuka detail task dengan tanggal mulai & deadline", async ({ page }) => {
    await bukaTimeline(page);
    await page.locator(`[data-bar-task="${id.geser}"]`).click();
    await expect(page.getByLabel("Tanggal mulai")).toHaveValue(tanggal(4));
    await expect(page.getByLabel("Deadline", { exact: true })).toHaveValue(tanggal(7));

    // Mengubah tanggal mulai dari detail ikut tersimpan.
    await page.getByLabel("Tanggal mulai").fill(tanggal(3));
    await expect.poll(async () => (await tugas(page, id.geser)).start_date).toBe(tanggal(3));
  });

  test("T09 skala Hari/Minggu/Bulan mengubah lebar bar; 'Hari ini' menampilkan garis hari ini", async ({ page }) => {
    await bukaTimeline(page);
    const bar = page.locator(`[data-bar-task="${id.geser}"]`);
    const hari = (await bar.boundingBox()).width;
    await page.getByRole("button", { name: "Minggu", exact: true }).click();
    const minggu = (await bar.boundingBox()).width;
    await page.getByRole("button", { name: "Bulan", exact: true }).click();
    const bulan = (await bar.boundingBox()).width;
    expect(hari).toBeGreaterThan(minggu);
    expect(minggu).toBeGreaterThan(bulan);

    await page.getByRole("button", { name: "Hari", exact: true }).click();
    await page.locator("[data-timeline]").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
    await expect(page.locator("[data-garis-hari-ini]")).not.toBeInViewport();
    await page.getByRole("button", { name: "Hari ini" }).click();
    await expect(page.locator("[data-garis-hari-ini]")).toBeInViewport();
  });

  test("T10 pengelompokan Status & melipat grup", async ({ page }) => {
    await bukaTimeline(page);
    await page.getByRole("button", { name: "Status", exact: true }).click();
    const grupTodo = page.locator("[data-timeline]").getByRole("button", { name: /^To Do/ });
    await expect(grupTodo).toBeVisible();
    await expect(page.locator(`[data-bar-task="${id.geser}"]`)).toBeVisible();
    await grupTodo.click();
    await expect(page.locator(`[data-bar-task="${id.geser}"]`)).toHaveCount(0);
    await grupTodo.click();
    await expect(page.locator(`[data-bar-task="${id.geser}"]`)).toBeVisible();
  });
});

test.describe("Timeline — hanya lihat (VP bukan anggota workspace publik)", () => {
  test.use({ storageState: sesi("vp") });

  test("T11 bar tidak bisa digeser dan tidak punya pegangan ubah durasi", async ({ page }) => {
    await bukaTimeline(page);
    const bar = page.locator(`[data-bar-task="${id.geser}"]`);
    const sebelum = await bar.getAttribute("data-tgl-mulai");
    await expect(bar.locator("[data-handle]")).toHaveCount(0);
    const k = await bar.boundingBox();
    await seret(page, k.x + k.width / 2, k.y + k.height / 2, PX_HARI * 2);
    await expect(bar).toHaveAttribute("data-tgl-mulai", sebelum);
  });
});

test.describe("Timeline — pembersihan", () => {
  test.use({ storageState: sesi("staff") });
  test("T12 hapus workspace uji", async ({ page }) => {
    const r = await page.request.delete(`/api/pm/workspaces/${wsId}`);
    expect(r.ok()).toBeTruthy();
  });
});
