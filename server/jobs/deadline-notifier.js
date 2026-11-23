// Deadline Notification Job
//
// Memindai task PM (tabel `pm_tasks`) yang masih terbuka lalu mengirim:
//   1. pengingat H-x sesuai preferensi tiap anggota (`members.notif_deadline_days`,
//      default "1,3,7"), satu notifikasi per task per hari;
//   2. SATU ringkasan harian per anggota untuk task yang sudah lewat tenggat —
//      bukan satu notifikasi per task, karena ada ratusan task terlambat.
//
// Catatan: pemindaian dulu memakai `workspace_tasks` (tabel lama, kosong), jadi
// tidak pernah ada notifikasi deadline yang terkirim.

import { db } from "../db/connection.js";
import { createNotification } from "../routes/notifications.js";

const MS_PER_HARI = 24 * 60 * 60 * 1000;

/** Awal hari (00:00 waktu lokal server) dalam milidetik. */
function awalHari(ms = Date.now()) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Selisih hari KALENDER lokal antara due_date (teks "YYYY-MM-DD") dan hari ini.
 * Sengaja tidak memakai `new Date("YYYY-MM-DD")`: itu dibaca sebagai UTC, sehingga
 * di Asia/Jakarta (UTC+7) bisa meleset sehari — kelas bug yang sudah pernah
 * muncul di logika tenggat lain.
 */
function selisihHariKalender(dueDate, sekarang = new Date()) {
  const bagian = String(dueDate).slice(0, 10).split("-").map(Number);
  const [tahun, bulan, tanggal] = bagian;
  if (!tahun || !bulan || !tanggal) return null;
  const due = new Date(tahun, bulan - 1, tanggal);
  const kini = new Date(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate());
  return Math.round((due.getTime() - kini.getTime()) / MS_PER_HARI);
}

/** "1,3,7" -> [1,3,7]. Ditolak kalau kosong/tidak valid. */
function bacaPreferensi(nilai) {
  if (!nilai) return [];
  return String(nilai)
    .split(",")
    .map((d) => parseInt(d, 10))
    .filter((d) => !isNaN(d) && d >= 0);
}

/** Semua (task, anggota) yang perlu diperiksa hari ini. */
function ambilTaskTerbuka() {
  return db.prepare(`
    SELECT
      t.id            AS task_id,
      t.name          AS task_name,
      t.due_date      AS due_date,
      t.workspace_id  AS workspace_id,
      w.name          AS workspace_name,
      a.member_id     AS assignee_id,
      m.name          AS assignee_name,
      COALESCE(m.notif_deadline_days, '1,3,7') AS notif_deadline_days
    FROM pm_tasks t
    JOIN pm_workspaces w ON w.id = t.workspace_id
    JOIN (
      -- Assignee bisa banyak (task_assignees) atau satu (kolom assignee_id).
      SELECT task_id, member_id FROM task_assignees WHERE member_id IS NOT NULL
      UNION
      SELECT id, assignee_id FROM pm_tasks WHERE assignee_id IS NOT NULL
    ) a ON a.task_id = t.id
    JOIN members m ON m.id = a.member_id
    WHERE (t.completed_at IS NULL OR t.completed_at = 0)
      AND t.due_date IS NOT NULL
      AND t.due_date <> ''
      AND COALESCE(w.status, 'active') = 'active'
      AND COALESCE(m.is_bot, 0) = 0
  `).all();
}

/** Sudah pernah dikirim hari ini? (dedupe supaya job per jam tidak dobel) */
function sudahDikirimHariIni(userId, type, link, mulaiHari) {
  return !!db.prepare(`
    SELECT id FROM notifications
    WHERE user_id = ? AND type = ? AND link = ? AND created_at >= ?
  `).get(userId, type, link, mulaiHari);
}

/** Tanggal lokal "YYYY-MM-DD" (bukan toISOString, yang selalu UTC). */
function tanggalLokal(ms) {
  const d = new Date(ms);
  const dua = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
}

/**
 * Jalankan pemeriksaan deadline.
 *
 * @param {object} opsi
 * @param {boolean} opsi.dryRun  true = tidak menulis apa pun, hanya mengembalikan rencana
 * @param {number}  opsi.now     waktu acuan (ms) — dipakai untuk uji tanggal
 */
export function checkDeadlines({ dryRun = false, now = Date.now() } = {}) {
  const mulaiHari = awalHari(now);
  const sekarang = new Date(now);
  const baris = ambilTaskTerbuka();

  const pengingat = [];               // { userId, taskId, judul, pesan, link, hari }
  const terlambatPerUser = new Map(); // userId -> { nama, tugas: [{ nama, link, hari }] }

  for (const r of baris) {
    const sisaHari = selisihHariKalender(r.due_date, sekarang);
    if (sisaHari === null) continue;

    const link = `workspaces:${r.workspace_id}:task:${r.task_id}`;

    // ---------- 1. Pengingat H-x ----------
    const preferensi = bacaPreferensi(r.notif_deadline_days);
    // H-0 (jatuh tempo hari ini) selalu dikirim: preferensi hanya menyimpan angka
    // > 0 (divalidasi di PATCH /api/session/notification-settings), jadi tidak ada
    // cara mengaturnya lewat UI — dan ini pengingat terakhir sebelum terlambat.
    const kenaPengingat = sisaHari === 0 || (sisaHari > 0 && preferensi.includes(sisaHari));
    if (kenaPengingat) {
      const judul = sisaHari === 0 ? "Deadline hari ini" : `Deadline H-${sisaHari}`;
      const kapan = sisaHari === 0 ? "hari ini" : sisaHari === 1 ? "besok" : `${sisaHari} hari lagi`;
      pengingat.push({
        userId: r.assignee_id,
        assignee: r.assignee_name,
        taskId: r.task_id,
        hari: sisaHari,
        judul,
        pesan: `Task "${r.task_name}" di workspace "${r.workspace_name}" jatuh tempo ${kapan}`,
        link,
      });
    }

    // ---------- 2. Kumpulkan yang terlambat (diringkas nanti) ----------
    if (sisaHari < 0) {
      if (!terlambatPerUser.has(r.assignee_id)) {
        terlambatPerUser.set(r.assignee_id, { nama: r.assignee_name, tugas: [] });
      }
      terlambatPerUser.get(r.assignee_id).tugas.push({
        nama: r.task_name,
        workspace: r.workspace_name,
        hari: Math.abs(sisaHari),
        link,
      });
    }
  }

  // ---------- Kirim pengingat ----------
  let terkirim = 0;
  const dilewati = [];

  for (const p of pengingat) {
    if (!dryRun && sudahDikirimHariIni(p.userId, "deadline_reminder", p.link, mulaiHari)) {
      dilewati.push({ ...p, alasan: "sudah dikirim hari ini" });
      continue;
    }
    if (!dryRun) {
      createNotification(p.userId, "deadline_reminder", p.judul, p.pesan, p.link);
    }
    terkirim++;
  }

  // ---------- Kirim ringkasan keterlambatan (maks 1 per anggota per hari) ----------
  const ringkasan = [];

  for (const [userId, info] of terlambatPerUser) {
    const jumlah = info.tugas.length;
    // Tautan ringkasan: workspace dari task yang paling lama terlambat.
    const palingLama = [...info.tugas].sort((a, b) => b.hari - a.hari)[0];
    const contoh = info.tugas.slice(0, 3).map((t) => `"${t.nama}"`).join(", ");
    const sisa = jumlah > 3 ? `, +${jumlah - 3} lainnya` : "";
    const judul = `Task Terlambat (${jumlah})`;
    const pesan = `${jumlah} task melewati tenggat: ${contoh}${sisa}`;

    const paket = { userId, assignee: info.nama, jumlah, judul, pesan, link: palingLama.link };
    ringkasan.push(paket);

    if (!dryRun && !sudahDikirimHariIni(userId, "deadline_overdue", palingLama.link, mulaiHari)) {
      createNotification(userId, "deadline_overdue", judul, pesan, palingLama.link);
      terkirim++;
    }
  }

  if (!dryRun && terkirim > 0) {
    console.log(`[deadline-notifier] terkirim ${terkirim} notifikasi`);
  }

  return {
    dryRun,
    tanggal: tanggalLokal(mulaiHari),
    taskDiperiksa: baris.length,
    pengingat,
    ringkasan,
    dilewati,
    terkirim,
  };
}
