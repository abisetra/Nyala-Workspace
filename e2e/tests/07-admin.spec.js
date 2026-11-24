// Skenario 07 — Administrasi & pengaturan: kelola anggota, login anggota baru,
// ganti password, impersonasi, Level & Hak Akses, Page Control, Activity Log,
// profil, preferensi notifikasi, dan mode gelap.
import { test, expect } from "@playwright/test";
import { sesi, buka, sukses, konfirmasi, dialog, laci, isianSetelah, AKUN } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const BARU = {
  nama: "Putri Pengujian",
  panggilan: "Putri",
  email: "putri@uji.local",
  sandi: "Sandi-Awal-2026",
  sandiBaru: "Sandi-Baru-2026",
};
const HALAMAN = "Panduan Cuti Tahunan (E2E)";

async function loginForm(page, email, sandi) {
  await page.goto("/login");
  await page.getByPlaceholder("nama@nyalanesia.id").fill(email);
  await page.getByPlaceholder("••••••••").fill(sandi);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByPlaceholder("Cari task, workspace, atau anggota…")).toBeVisible();
}

test.describe("Admin — Helpdesk", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("M01 menambah anggota baru dari Pengaturan → Anggota & Tim", async ({ page }) => {
    await buka(page, "settings:tim");
    await expect(page.getByText("Anggota & Divisi")).toBeVisible();
    await page.getByRole("button", { name: "Tambah Anggota" }).click();
    const form = laci(page, "Tambah Anggota");
    await form.getByPlaceholder("John Doe").fill(BARU.nama);
    await form.getByPlaceholder("john", { exact: true }).fill(BARU.panggilan);
    await form.getByPlaceholder("john@nyalanesia.id").fill(BARU.email);
    await form.getByPlaceholder("••••••••").fill(BARU.sandi);
    await isianSetelah(form, "Level", "select").selectOption({ label: "Staff" });
    await form.getByPlaceholder("cth. Web Developer").fill("QA Tester");
    await form.getByRole("button", { name: "Simpan", exact: true }).click();

    await page.getByPlaceholder("Cari anggota (nama, username, email, level)...").fill(BARU.email);
    await expect(page.getByText(BARU.nama, { exact: true }).first()).toBeVisible();
  });

  test("M02 menolak anggota tanpa nama/panggilan", async ({ page }) => {
    await buka(page, "settings:tim");
    await page.getByRole("button", { name: "Tambah Anggota" }).click();
    await laci(page, "Tambah Anggota").getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(dialog(page)).toContainText("Nama dan panggilan wajib diisi");
    await dialog(page).getByRole("button", { name: "OK" }).click();
  });

  test("M03 impersonasi anggota lalu kembali ke akun Helpdesk", async ({ page }) => {
    await buka(page, "settings:tim");
    await page.getByPlaceholder("Cari anggota (nama, username, email, level)...").fill(BARU.email);
    await page.getByTitle("Login sebagai user ini").first().click();
    await konfirmasi(page);
    await expect(page.getByText(`Mode impersonasi — Anda melihat sebagai ${BARU.nama}`)).toBeVisible();
    // Sebagai Staff, menu admin tidak tampil.
    await expect(page.getByRole("complementary").getByRole("button", { name: "Level & Hak Akses" })).toHaveCount(0);

    await page.getByRole("button", { name: "Kembali ke akun saya" }).first().click();
    await expect(page.getByText("Mode impersonasi")).toHaveCount(0);
    await expect(page.getByRole("banner").getByRole("button", { name: new RegExp(AKUN.helpdesk.nama) })).toBeVisible();
  });

  test("M04 Level & Hak Akses: membuat, melihat izin, dan menghapus level", async ({ page }) => {
    await buka(page, "role-management");
    await expect(page.getByText("Level & Hak Akses").filter({ visible: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Buat Level Baru" }).click();
    await page.getByPlaceholder("Contoh: Marketing Team").fill("Tim Uji E2E");
    await page.getByPlaceholder("Deskripsi role...").fill("Level sementara untuk pengujian");
    await page.getByRole("button", { name: "Buat Level", exact: true }).click();
    const kartu = page.locator("div").filter({ hasText: /^Tim Uji E2E/ }).last();
    await expect(page.getByText("Tim Uji E2E").first()).toBeVisible();

    await page.getByTitle("Atur permission role ini").last().click();
    await expect(page.getByText("Permissions untuk: Tim Uji E2E")).toBeVisible();
    await page.getByRole("button", { name: "Batal" }).or(page.getByTitle("Tutup (Esc)")).first().click();

    await page.getByTitle("Hapus role").last().click();
    await konfirmasi(page);
    await expect(page.getByText("Tim Uji E2E")).toHaveCount(0);
    void kartu;
  });

  test("M05 Page Control: membuat halaman konten terbit", async ({ page }) => {
    await buka(page, "pages");
    await page.getByRole("button", { name: "Halaman baru" }).click();
    await page.getByPlaceholder("Judul halaman…").fill(HALAMAN);
    const isi = page.locator('[contenteditable][data-placeholder="Mulai tulis isi halaman…"]');
    await isi.click();
    await isi.pressSequentially("Pengajuan cuti tahunan dilakukan minimal 7 hari sebelumnya.");
    await page.locator("select").filter({ has: page.locator('option[value="published"]') }).selectOption("published");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByRole("row").filter({ hasText: HALAMAN })).toBeVisible();
  });

  test("M06 Activity Log mencatat login dan perubahan", async ({ page }) => {
    await buka(page, "activity");
    await page.getByPlaceholder("Cari ringkasan, objek, atau aksi…").fill("Masuk ke aplikasi");
    await expect(page.getByText(/Masuk ke aplikasi sebagai/).first()).toBeVisible();
  });
});

test.describe("Admin — anggota baru", () => {
  test("M07 anggota baru login, menolak konfirmasi yang tidak cocok, lalu mengganti password", async ({ page }) => {
    await loginForm(page, BARU.email, BARU.sandi);
    await buka(page, "settings:keamanan");
    await isianSetelah(page, "Password lama").fill(BARU.sandi);
    await isianSetelah(page, "Password baru").fill(BARU.sandiBaru);
    await isianSetelah(page, "Konfirmasi password baru").fill("tidak-sama");
    await page.getByRole("button", { name: "Ubah password" }).click();
    await expect(page.getByText("Password baru dan konfirmasi tidak cocok")).toBeVisible();
    if (await dialog(page).isVisible()) await dialog(page).getByRole("button", { name: "OK" }).click();

    await isianSetelah(page, "Konfirmasi password baru").fill(BARU.sandiBaru);
    await page.getByRole("button", { name: "Ubah password" }).click();
    expect(await sukses(page)).toBe("Password berhasil diubah");

    // Password lama tidak berlaku lagi, password baru berlaku.
    const lama = await page.request.post("/api/session/login", { data: { email: BARU.email, password: BARU.sandi } });
    expect(lama.status()).toBe(401);
  });

  test("M08 halaman konten terbit tampil di sidebar dan bisa dibuka", async ({ page }) => {
    await loginForm(page, BARU.email, BARU.sandiBaru);
    const tautan = page.getByRole("complementary").getByText(HALAMAN);
    await expect(tautan).toBeVisible();
    await tautan.click();
    await expect(page).toHaveURL(/#halaman:/);
    await expect(page.getByText("Pengajuan cuti tahunan dilakukan minimal 7 hari sebelumnya.")).toBeVisible();
  });
});

test.describe("Pengaturan pribadi — Staff", () => {
  test.use({ storageState: sesi("staff") });

  test("M09 mengubah nama singkat di Profil", async ({ page }) => {
    await buka(page, "settings:profil");
    await isianSetelah(page, "Nama singkat").fill("Abi");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Profil disimpan");
  });

  test("M10 menyimpan preferensi pengingat tenggat", async ({ page }) => {
    await buka(page, "settings:notifikasi");
    await page.getByRole("button", { name: "H-3", exact: true }).click();
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Preferensi notifikasi disimpan");
  });

  test("M11 mode gelap dapat dinyalakan dan dimatikan", async ({ page }) => {
    await buka(page, "dashboard");
    const html = page.locator("html");
    await page.getByRole("complementary").getByRole("button", { name: "Mode gelap" }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page.getByRole("complementary").getByRole("button", { name: "Mode terang" }).click();
    await expect(html).not.toHaveAttribute("data-theme", "dark");
  });
});

test.describe("Admin — pembersihan", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("M12 menghapus anggota uji", async ({ page }) => {
    await buka(page, "settings:tim");
    await page.getByPlaceholder("Cari anggota (nama, username, email, level)...").fill(BARU.email);
    const kartu = page
      .locator("div")
      .filter({ hasText: BARU.email })
      .filter({ has: page.getByTitle("Hapus", { exact: true }) })
      .last();
    await kartu.getByTitle("Hapus", { exact: true }).click();
    await expect(dialog(page)).toContainText(`Hapus anggota ${BARU.nama}?`);
    await konfirmasi(page);
    await expect(page.getByText(BARU.nama, { exact: true })).toHaveCount(0);
    // Divisi tidak ikut terhapus.
    await expect(page.getByText("7 divisi")).toBeVisible();
  });
});
