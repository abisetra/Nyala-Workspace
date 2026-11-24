// Skenario 06 — Perjalanan Dinas: pengajuan Staff → verifikasi HCGA → VP project
// → Direksi (approver final) → diproses & diselesaikan HCGA.
import { test, expect } from "@playwright/test";
import { sesi, buka, sukses, konfirmasi, jawabDialog, dialog, isianSetelah, tanggal, AKUN } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const KEGIATAN = "Pendampingan Mitra Balikpapan (E2E)";

/** Buka detail pengajuan uji dari tab "Semua yang saya lihat". */
async function bukaPengajuan(page) {
  await buka(page, "perdin");
  await page.getByRole("button", { name: "Semua yang saya lihat" }).click();
  await page.getByRole("row").filter({ hasText: KEGIATAN }).getByRole("button", { name: "Detail" }).click();
  await expect(page.getByText(KEGIATAN).first()).toBeVisible();
}

/** Ambil keputusan pada kartu "Keputusan Anda". */
async function putuskan(page, label, catatan = "") {
  await page.getByRole("button", { name: label, exact: true }).click();
  await expect(page.getByText(`Keputusan: ${label}`)).toBeVisible();
  if (catatan) await page.getByPlaceholder("Tulis alasan…").or(isianSetelah(page, "Catatan (opsional)")).first().fill(catatan);
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await jawabDialog(page, { judul: "Konfirmasi", tombol: "Ya" });
}

const status = (page, teks) => expect(page.getByText(teks, { exact: true }).first()).toBeVisible();

test.describe("Perdin — pengaju (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("P01 pengajuan tanpa peserta ditolak di sisi klien", async ({ page }) => {
    await buka(page, "perdin");
    await page.getByRole("button", { name: "Buat Pengajuan" }).click();
    await expect(page.getByText("A. Identitas & Penugasan")).toBeVisible();
    await page.getByPlaceholder("Puncak Acara Kutai Timur #2").fill("Draf tanpa peserta");
    await page.getByRole("button", { name: "Ajukan" }).click();
    await konfirmasi(page);
    const d = dialog(page);
    await expect(d).toContainText("Tambahkan minimal satu peserta");
    await d.getByRole("button", { name: "OK" }).click();
  });

  test("P02 membuat dan mengajukan perjalanan dinas", async ({ page }) => {
    await buka(page, "perdin");
    await page.getByRole("button", { name: "Buat Pengajuan" }).click();

    await page.getByPlaceholder("cth. FL Kutai Timur").fill("Kemitraan Kalimantan");
    await page.getByPlaceholder("Puncak Acara Kutai Timur #2").fill(KEGIATAN);
    await page.getByPlaceholder("Kutai Timur", { exact: true }).fill("Balikpapan");
    await isianSetelah(page, "Tanggal mulai").fill(tanggal(14));
    await isianSetelah(page, "Tanggal selesai").fill(tanggal(16));
    const vp = isianSetelah(page, "VP project", "select");
    await vp.selectOption({ label: AKUN.vp.nama });
    await page.getByPlaceholder("Ringkasan tujuan perjalanan").fill("Pendampingan program literasi mitra");

    await page.getByRole("checkbox", { name: new RegExp(`^${AKUN.staff.nama}`) }).check();

    await page.getByRole("button", { name: "Tambah baris" }).click();
    await isianSetelah(page, "Nominal (Rp)").fill("1500000");
    await page.getByPlaceholder("cth. Super Air Jet SUB–AAP 08:50–11:30").fill("Tiket pesawat SUB–BPN pulang pergi");
    await expect(page.getByText(/Rp\s?1\.500\.000/).first()).toBeVisible();

    await page.getByRole("button", { name: "Ajukan" }).click();
    await konfirmasi(page);
    expect(await sukses(page)).toBe("Pengajuan terkirim");
    // PIC = pengaju → langsung ke verifikasi HCGA.
    await status(page, "Verifikasi HCGA");
  });

  test("P03 pengaju tidak bisa menyetujui pengajuannya sendiri", async ({ page }) => {
    await bukaPengajuan(page);
    await expect(page.getByRole("button", { name: "Teruskan", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Setujui", exact: true })).toHaveCount(0);
  });
});

test.describe("Perdin — HCGA (HR)", () => {
  test.use({ storageState: sesi("hr") });

  test("P04 HCGA melihat pengajuan di 'Perlu tindakan saya', memverifikasi biaya, lalu meneruskan", async ({ page }) => {
    await buka(page, "perdin");
    await expect(page.getByRole("row").filter({ hasText: KEGIATAN })).toBeVisible();
    await bukaPengajuan(page);

    await page.getByRole("button", { name: "Verifikasi semua" }).click();
    expect(await sukses(page)).toBe("Semua baris diverifikasi sesuai pengajuan");

    await putuskan(page, "Teruskan", "Biaya sesuai standar tarif");
    expect(await sukses(page)).toBe('Keputusan "Teruskan" tersimpan');
    await status(page, "Menunggu VP");
  });
});

test.describe("Perdin — VP project", () => {
  test.use({ storageState: sesi("vp") });

  test("P05 alasan penolakan kurang dari 5 karakter ditolak", async ({ page }) => {
    await bukaPengajuan(page);
    await page.getByRole("button", { name: "Tolak", exact: true }).click();
    await page.getByPlaceholder("Tulis alasan…").fill("no");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    // Validasi terjadi sebelum dialog konfirmasi.
    await expect(dialog(page)).toContainText("minimal 5 karakter");
    await dialog(page).getByRole("button", { name: "OK" }).click();
  });

  test("P06 VP menyetujui → menunggu Direksi", async ({ page }) => {
    await bukaPengajuan(page);
    await putuskan(page, "Setujui");
    expect(await sukses(page)).toBe('Keputusan "Setujui" tersimpan');
    await status(page, "Menunggu Dirut");
  });
});

test.describe("Perdin — Direksi (approver final)", () => {
  test.use({ storageState: sesi("direksi") });

  test("P07 Direksi menyetujui → Disetujui", async ({ page }) => {
    await bukaPengajuan(page);
    await putuskan(page, "Setujui", "Disetujui, jaga anggaran");
    expect(await sukses(page)).toBe('Keputusan "Setujui" tersimpan');
    await status(page, "Disetujui");
  });
});

test.describe("Perdin — penyelesaian (HR)", () => {
  test.use({ storageState: sesi("hr") });

  test("P08 HCGA memproses lalu menyelesaikan pengajuan", async ({ page }) => {
    await bukaPengajuan(page);
    await page.getByRole("button", { name: "Mulai proses" }).click();
    expect(await sukses(page)).toBe("Pengajuan mulai diproses");
    await status(page, "Diproses");

    // Pengajuan tidak bisa diselesaikan sebelum realisasi tiap baris diisi.
    await page.getByRole("button", { name: "Selesaikan" }).click();
    await konfirmasi(page);
    await expect(dialog(page)).toContainText("baris biaya tanpa nominal realisasi");
    await dialog(page).getByRole("button", { name: "OK" }).click();

    const baris = page.getByRole("row").filter({ hasText: "Tiket pesawat SUB–BPN" });
    const selRealisasi = baris.getByRole("cell").nth(6); // kolom "Realisasi"
    await selRealisasi.getByRole("spinbutton").fill("1450000");
    await selRealisasi.getByRole("button").click();
    expect(await sukses(page)).toBe("Realisasi tersimpan");

    await page.getByRole("button", { name: "Selesaikan" }).click();
    await konfirmasi(page);
    expect(await sukses(page)).toBe("Pengajuan selesai");
    await status(page, "Selesai");
  });

  test("P09 riwayat mencatat setiap tahap persetujuan", async ({ page }) => {
    await bukaPengajuan(page);
    const riwayat = page.getByText("Riwayat").first();
    await riwayat.scrollIntoViewIfNeeded();
    for (const nama of [AKUN.hr.nama, AKUN.vp.nama, AKUN.direksi.nama]) {
      await expect(page.getByText(nama).first()).toBeVisible();
    }
  });
});

test.describe("Perdin — daftar untuk Helpdesk", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("P10 tab 'Semua yang saya lihat' yang dipilih segera setelah halaman dibuka tetap menampilkan pengajuan", async ({ page }) => {
    // Regresi BUG-05: dulu respons tab "Perlu tindakan saya" yang datang
    // terlambat menimpa tab "Semua", sehingga daftar Helpdesk tampak kosong.
    await buka(page, "perdin");
    await page.getByRole("button", { name: "Semua yang saya lihat" }).click();
    await page.waitForTimeout(1500);
    await expect(page.getByRole("row").filter({ hasText: KEGIATAN })).toBeVisible({ timeout: 2000 });
  });

  test("P11 pencarian kode/kegiatan menyaring daftar pada tab yang dipilih", async ({ page }) => {
    await buka(page, "perdin");
    await page.getByPlaceholder("Cari kode, kegiatan, PIC, peserta").fill("Balikpapan");
    await page.getByRole("button", { name: "Semua yang saya lihat" }).click();
    await expect(page.getByRole("row").filter({ hasText: KEGIATAN })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: KEGIATAN })).toContainText("Selesai");
  });
});

