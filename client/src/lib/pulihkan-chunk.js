/**
 * Pemulihan saat berkas JS halaman (chunk) gagal dimuat — biasanya karena tab
 * lama masih memegang index.html sebelum deploy, sehingga nama chunk yang
 * dimintanya sudah tidak ada di server.
 *
 * Strategi:
 *   1. coba impor ulang beberapa kali dengan jeda (gangguan jaringan sesaat),
 *   2. kalau tetap gagal, muat ulang halaman sekali agar memakai build terbaru,
 *   3. kalau masih gagal juga (server benar-benar bermasalah), biarkan
 *      ErrorBoundary menampilkan pesan ramah + tombol Muat ulang.
 */
export const KUNCI_RELOAD = "nyala_chunk_reload";
const JEDA_RELOAD_MS = 30 * 1000;
const JEDA_ULANG_MS = [400, 900, 1600];

export const POLA_GAGAL_MODUL =
  /dynamically imported module|Importing a module script failed|Loading chunk \d+ failed|ChunkLoadError|error loading dynamically imported module/i;

export function adalahGagalModul(pesan) {
  return POLA_GAGAL_MODUL.test(String(pesan || ""));
}

/** Muat ulang halaman, maksimal sekali per 30 detik supaya tidak berputar. */
export function muatUlangSekali() {
  try {
    const terakhir = Number(sessionStorage.getItem(KUNCI_RELOAD) || 0);
    if (Date.now() - terakhir < JEDA_RELOAD_MS) return false;
    sessionStorage.setItem(KUNCI_RELOAD, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Impor modul dengan percobaan ulang; gagal total → muat ulang bila boleh. */
export async function imporDenganUlang(loader) {
  let galat = null;
  for (let percobaan = 0; percobaan <= JEDA_ULANG_MS.length; percobaan += 1) {
    try {
      return await loader();
    } catch (e) {
      galat = e;
      if (!adalahGagalModul(e?.message)) break;
      const jeda = JEDA_ULANG_MS[percobaan];
      if (jeda === undefined) break;
      await new Promise((selesai) => setTimeout(selesai, jeda));
    }
  }
  if (adalahGagalModul(galat?.message)) muatUlangSekali();
  throw galat;
}

/** Pasang pendengar global (preload, error, unhandledrejection). */
export function pasangPemulihanChunk() {
  window.addEventListener("vite:preloadError", (e) => {
    e.preventDefault?.();
    muatUlangSekali();
  });
  window.addEventListener("error", (e) => {
    if (adalahGagalModul(e?.message)) muatUlangSekali();
  });
  window.addEventListener("unhandledrejection", (e) => {
    const pesan = e?.reason?.message || e?.reason;
    if (adalahGagalModul(pesan)) muatUlangSekali();
  });
}
