/**
 * Cetak halaman raport menjadi PDF memakai Chromium tanpa tampilan.
 *
 * Tujuannya: PDF yang dikirim lewat DM identik dengan hasil "Cetak / PDF"
 * di halaman Raport OKR (font, logo, warna, dan tata letak yang sama),
 * karena keduanya memakai mesin cetak dan CSS yang sama.
 */
// Dimuat malas: kalau paket tidak tersedia (mis. dev tanpa Chromium),
// pemanggil otomatis memakai generator PDF sederhana sebagai cadangan.
let modulPuppeteer = null;
async function muatPuppeteer() {
  if (modulPuppeteer) return modulPuppeteer;
  modulPuppeteer = await import("puppeteer-core");
  return modulPuppeteer;
}

const EXE =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  process.env.CHROME_PATH ||
  "/usr/bin/chromium";

let peramban = null;
let gagalDiumumkan = false;

async function ambilPeramban() {
  if (peramban && peramban.connected) return peramban;
  const puppeteer = (await muatPuppeteer()).default || (await muatPuppeteer());
  peramban = await puppeteer.launch({
    executablePath: EXE,
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--font-render-hinting=none",
      "--hide-scrollbars",
    ],
  });
  return peramban;
}

/** Ubah string cookie header menjadi array cookie untuk Chromium. */
function uraikanCookie(headerCookie, url) {
  if (!headerCookie) return [];
  const host = new URL(url).hostname;
  return String(headerCookie)
    .split(";")
    .map((bagian) => bagian.trim())
    .filter(Boolean)
    .map((bagian) => {
      const i = bagian.indexOf("=");
      if (i < 0) return null;
      return {
        name: bagian.slice(0, i),
        value: bagian.slice(i + 1),
        domain: host,
        path: "/",
      };
    })
    .filter(Boolean);
}

/**
 * Render satu halaman menjadi PDF A4.
 * @returns {Promise<Buffer|null>} null bila Chromium tidak tersedia/gagal.
 */
// Batasi cetak bersamaan: Chromium berat (RAM 420 MB di produksi) dan dua
// permintaan serentak sebelumnya bisa meluncurkan instance tambahan.
const MAKS_CETAK_BERSAMAAN = Number(process.env.MAKS_CETAK_BERSAMAAN) || 1;
let cetakBerjalan = 0;
const antreanCetak = [];

function ambilSlot() {
  if (cetakBerjalan < MAKS_CETAK_BERSAMAAN) {
    cetakBerjalan += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => antreanCetak.push(resolve));
}

function lepasSlot() {
  const berikut = antreanCetak.shift();
  if (berikut) berikut();
  else cetakBerjalan -= 1;
}

export async function pdfDariHalaman({ url, cookieHeader = "", tinggiTunggu = 1200, percobaan = 2 }) {
  await ambilSlot();
  try {
    for (let ke = 1; ke <= percobaan; ke += 1) {
      const hasil = await sekaliCetak({ url, cookieHeader, tinggiTunggu });
      if (hasil) return hasil;
      await new Promise((r) => setTimeout(r, 800));
    }
    return null;
  } finally {
    lepasSlot();
  }
}

async function sekaliCetak({ url, cookieHeader, tinggiTunggu }) {
  let halaman = null;
  try {
    const browser = await ambilPeramban();
    halaman = await browser.newPage();
    await halaman.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 1 });

    const cookies = uraikanCookie(cookieHeader, url);
    if (cookies.length) await halaman.setCookie(...cookies);

    await halaman.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await halaman.waitForSelector(".raport-kertas", { timeout: 60000 });

    // Tunggu angka raport selesai dimuat (bukan lagi "Memuat raport…").
    await halaman
      .waitForFunction(
        () => !document.body.innerText.includes("Memuat raport"),
        { timeout: 40000 }
      )
      .catch(() => {});
    await halaman.evaluate(() => document.fonts?.ready);
    // Pastikan logo & font selesai dimuat sebelum dicetak; tanpa ini logo
    // kadang belum sempat tergambar pada PDF.
    await halaman
      .evaluate(async () => {
        const gambar = [...document.images].filter((i) => !i.complete);
        await Promise.all(
          gambar.map(
            (i) =>
              new Promise((selesai) => {
                i.addEventListener("load", selesai, { once: true });
                i.addEventListener("error", selesai, { once: true });
                setTimeout(selesai, 3000);
              })
          )
        );
        if (document.fonts?.ready) await document.fonts.ready.catch(() => {});
      })
      .catch(() => {});
    await new Promise((r) => setTimeout(r, tinggiTunggu));

    await halaman.emulateMediaType("print");
    const pdf = await halaman.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
    });
    return Buffer.from(pdf);
  } catch (e) {
    if (!gagalDiumumkan) {
      console.error("[cetak] Chromium tidak bisa dipakai:", e.message);
      gagalDiumumkan = true;
    }
    return null;
  } finally {
    if (halaman) await halaman.close().catch(() => {});
  }
}

export async function tutupPeramban() {
  if (peramban) {
    await peramban.close().catch(() => {});
    peramban = null;
  }
}
