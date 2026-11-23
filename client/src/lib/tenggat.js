/**
 * Aturan tenggat: sebuah tugas baru dianggap TERLAMBAT pada hari berikutnya
 * setelah tanggal tenggat (H+1), bukan pada hari tenggat itu sendiri.
 * Tenggat 23 Nov → masih wajar sepanjang 23 Nov, terlambat mulai 24 Nov.
 */

function akhirHari(tanggal) {
  const d = new Date(tanggal);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function lewatTenggat(dueDate) {
  const akhir = akhirHari(dueDate);
  if (!akhir) return false;
  return Date.now() > akhir.getTime();
}

/** Jumlah hari terlambat (0 bila belum lewat). */
export function hariTerlambat(dueDate) {
  const akhir = akhirHari(dueDate);
  if (!akhir) return 0;
  const selisih = Date.now() - akhir.getTime();
  if (selisih <= 0) return 0;
  return Math.ceil(selisih / (1000 * 60 * 60 * 24));
}

/** Tugas dianggap terlambat hanya kalau belum selesai dan tenggatnya lewat. */
export function tugasTerlambat(task) {
  if (!task || task.status === "done") return false;
  return lewatTenggat(task.due_date);
}
