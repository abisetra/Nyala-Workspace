/**
 * Utilitas tanggal & waktu zona WIB (UTC+7) terpusat.
 * Dipakai bersama oleh AgendaService, saya.js, kalender.js, divisi.js, dll.
 */
export class DateTimeWib {
  static OFFSET_MS = 7 * 3600 * 1000;

  /** Tanggal hari ini di WIB dalam format YYYY-MM-DD. */
  static todayIso(nowMs = Date.now()) {
    return new Date(nowMs + DateTimeWib.OFFSET_MS).toISOString().slice(0, 10);
  }

  /** Jam saat ini di WIB dalam format HH:MM (24 jam). */
  static nowTimeHHMM(nowMs = Date.now()) {
    const wib = new Date(nowMs + DateTimeWib.OFFSET_MS);
    const hh = String(wib.getUTCHours()).padStart(2, "0");
    const mm = String(wib.getUTCMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  /** Tambah/kurang hari pada string tanggal ISO YYYY-MM-DD. */
  static addDays(isoDate, days) {
    const [y, m, d] = String(isoDate).split("-").map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
    return dt.toISOString().slice(0, 10);
  }

  /** Konversi epoch ms ke tanggal WIB YYYY-MM-DD. */
  static epochToDateIso(ms) {
    if (!ms) return null;
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return null;
    return new Date(n + DateTimeWib.OFFSET_MS).toISOString().slice(0, 10);
  }
}
