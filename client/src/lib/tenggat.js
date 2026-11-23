/**
 * Aturan tenggat: sebuah tugas baru dianggap TERLAMBAT pada hari berikutnya
 * setelah tanggal tenggat (H+1), bukan pada hari tenggat itu sendiri.
 * Tenggat 23 Nov → masih wajar sepanjang 23 Nov, terlambat mulai 24 Nov.
 */

function tanggalLokal(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function tanggalDari(nilai) {
  const teks = String(nilai || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(teks) ? teks : null;
}

/** true bila tanggal tenggat sudah lewat (H+1 dan seterusnya). */
export function lewatTenggat(dueDate, sekarang = new Date()) {
  const tenggat = tanggalDari(dueDate);
  if (!tenggat) return false;
  // Bandingkan tanggal kalender lokal: 23 Nov belum lewat pada 23 Nov,
  // baru lewat ketika tanggal lokal sudah 24 Nov.
  return tanggalLokal(sekarang) > tenggat;
}


/** Tugas terlambat = belum selesai dan tanggal tenggatnya sudah lewat. */
export function tugasTerlambat(task, sekarang = new Date()) {
  if (!task || task.status === "done") return false;
  return lewatTenggat(task.due_date, sekarang);
}
