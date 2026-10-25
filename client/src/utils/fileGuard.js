/**
 * Pemeriksaan berkas sebelum diunggah.
 *
 * Server tetap memvalidasi (whitelist ekstensi), tetapi umpan balik di klien
 * dibuat lebih jelas: berkas mencurigakan langsung ditolak dengan popup
 * peringatan, bukan sekadar toast error.
 */

const ALLOWED = new Set([
  "jpg", "jpeg", "png", "gif", "webp",
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "txt", "csv", "zip", "rar", "7z",
]);

// Ekstensi yang bisa menjalankan kode / disalahgunakan untuk phishing.
const DANGEROUS = new Set([
  "exe", "bat", "cmd", "com", "msi", "scr", "pif", "cpl", "hta", "wsf",
  "vbs", "vbe", "js", "mjs", "jar", "ps1", "sh", "bash", "php", "pl",
  "py", "rb", "html", "htm", "svg", "svgz", "lnk", "dll", "reg", "inf",
  "jsp", "asp", "aspx", "cgi", "apk", "gadget", "application",
]);

const BAD_MIME = /^(text\/html|application\/(x-msdownload|x-executable|x-sh|javascript|x-shockwave-flash)|image\/svg\+xml)/i;

/** @returns {{suspicious: boolean, ext?: string, reason?: string}} */
export function inspectUpload(file) {
  if (!file) return { suspicious: false };

  const name = String(file.name || "");
  const parts = name.toLowerCase().split(".");
  const ext = parts.length > 1 ? parts.pop() : "";
  const prev = parts.length > 1 ? parts[parts.length - 1] : "";
  const type = String(file.type || "").toLowerCase();

  if (DANGEROUS.has(prev)) {
    return {
      suspicious: true,
      ext: `${prev}.${ext}`,
      reason: `Nama berkas memakai ekstensi ganda (.${prev}.${ext}) — pola yang sering dipakai untuk menyamarkan berkas berbahaya.`,
    };
  }

  if (DANGEROUS.has(ext)) {
    return {
      suspicious: true,
      ext,
      reason: `Berkas .${ext} bisa menjalankan kode di komputer penerima, jadi diblokir demi keamanan.`,
    };
  }

  if (!ALLOWED.has(ext)) {
    return {
      suspicious: true,
      ext: ext || "(tanpa ekstensi)",
      reason: `Tipe berkas ${ext ? "." + ext : "tanpa ekstensi"} tidak termasuk daftar yang diizinkan.`,
    };
  }

  if (BAD_MIME.test(type)) {
    return {
      suspicious: true,
      ext,
      reason: `Isi berkas terdeteksi sebagai "${type}", tidak cocok dengan ekstensi .${ext} yang diklaim.`,
    };
  }

  if (file.size === 0) {
    return { suspicious: true, ext, reason: "Berkas kosong (0 byte)." };
  }

  if (file.size > 10 * 1024 * 1024) {
    return { suspicious: true, ext, reason: "Ukuran berkas melebihi batas 10 MB." };
  }

  return { suspicious: false, ext };
}

/** Pesan error server yang sebaiknya ditampilkan sebagai peringatan. */
export function isRejectionMessage(message) {
  return /tidak diizinkan|tidak valid|terlalu besar|melebihi batas/i.test(String(message || ""));
}
