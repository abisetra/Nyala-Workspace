// Fungsi bantu bersama untuk skenario E2E.
import { expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { AKUN, KATA_SANDI } from "../akun-uji.mjs";

export { AKUN, KATA_SANDI };

/** Path storageState hasil global-setup untuk satu peran. */
export const sesi = (peran) => fileURLToPath(new URL(`../.auth/${peran}.json`, import.meta.url));

/** Penanda unik per run, supaya nama data uji tidak bentrok. */
export const unik = (awalan) => `${awalan} ${Date.now().toString(36).slice(-5)}`;

/** Menu samping (sidebar) AppShell. */
export const menu = (page, label) => page.locator("aside, nav").getByRole("button", { name: label, exact: true }).first();

/** Buka halaman lewat hash route lalu tunggu shell siap. */
export async function buka(page, hash = "dashboard") {
  await page.goto(`/#${hash}`);
  await expect(page.getByPlaceholder("Cari task, workspace, atau anggota…")).toBeVisible();
}

/** Dialog SweetAlert2 yang sedang tampil. */
export const dialog = (page) => page.locator(".swal2-popup");

/** Tunggu dialog SweetAlert2 dengan judul tertentu lalu tekan tombolnya. */
export async function jawabDialog(page, { judul, tombol = "OK" } = {}) {
  const d = dialog(page);
  await expect(d).toBeVisible();
  if (judul) await expect(d.locator(".swal2-title")).toHaveText(judul);
  await d.getByRole("button", { name: tombol, exact: true }).click();
  // Dialog berikutnya (mis. "Berhasil") bisa langsung memakai elemen popup
  // yang sama, jadi tunggu sampai dialog INI yang hilang.
  if (judul) await expect(page.locator(".swal2-popup .swal2-title", { hasText: judul })).toHaveCount(0);
  else await expect(d).toBeHidden();
}

/** Konfirmasi "Ya" pada dialog showConfirm. */
export const konfirmasi = (page) => jawabDialog(page, { judul: "Konfirmasi", tombol: "Ya" });

/** Tutup dialog sukses ("Berhasil") dan kembalikan teks pesannya. */
export async function sukses(page) {
  const d = dialog(page);
  await expect(d.locator(".swal2-title")).toHaveText("Berhasil");
  const pesan = (await d.locator(".swal2-html-container").textContent()) || "";
  await d.getByRole("button", { name: "OK", exact: true }).click();
  await expect(d).toBeHidden();
  return pesan.trim();
}

/** Klien API dengan cookie sesi peran tertentu (untuk menyiapkan/memeriksa data). */
export async function api(playwright, baseURL, peran) {
  return playwright.request.newContext({ baseURL, storageState: sesi(peran) });
}

/**
 * Input/select pertama SETELAH teks label `teks` (untuk form yang labelnya
 * bersaudara dengan input, bukan membungkusnya, sehingga getByLabel gagal).
 * Teks dicocokkan persis; `{ awalan: true }` mencocokkan awal teks
 * (mis. "Target" untuk "Target (QTY) — boleh minus").
 */
export const isianSetelah = (scope, teks, tag = "input", { awalan = false } = {}) => {
  const t = JSON.stringify(teks);
  const cocok = awalan ? `starts-with(normalize-space(text()), ${t})` : `normalize-space(text())=${t}`;
  return scope.locator(`xpath=(.//*[not(self::option) and ${cocok}]/following::${tag})[1]`);
};

/** Tanggal lokal (YYYY-MM-DD) dengan selisih hari dari hari ini. */
export function tanggal(selisihHari = 0) {
  const d = new Date();
  d.setDate(d.getDate() + selisihHari);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

/** Panel samping (Drawer lama di components/UI.jsx) dengan judul tertentu. */
export const laci = (page, judul) =>
  page.locator("div.fixed.inset-0").filter({ has: page.getByText(judul, { exact: true }) }).last();
