// Pengingat tenggat tugas Workspace PM (pm_tasks).
//
// - Pengingat H-n sesuai preferensi anggota (members.notif_deadline_days,
//   bawaan "1,3,7").
// - Pemberitahuan terlambat SEKALI, pada H+1 setelah tenggat (sama dengan
//   aturan "terlambat dihitung H+1" di klien). Tidak diulang tiap hari supaya
//   tugas lama yang lupa ditutup tidak membanjiri notifikasi.
// - Penerima: semua assignee (task_assignees) atau assignee_id lama.
// - Anti-duplikat: tipe + link yang SAMA dengan yang dibuat, pada hari yang sama.
//
// Sebelumnya job ini membaca tabel lama `workspace_tasks` (selalu kosong) dan
// memeriksa duplikat dengan link berbeda dari yang dibuat.

import { db } from "../db/connection.js";
import { createNotification } from "../routes/notifications.js";

const ZONA = "Asia/Jakarta";
const SEHARI = 24 * 60 * 60 * 1000;

/** Tanggal kalender (YYYY-MM-DD) di zona kantor. */
function tanggalHariIni(sekarang = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(sekarang);
}

/** Selisih hari kalender antara dua tanggal YYYY-MM-DD (b - a). */
function selisihHari(a, b) {
  const ms = (t) => Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10));
  return Math.round((ms(b) - ms(a)) / SEHARI);
}

export const tautanTugas = (workspaceId, taskId) => `workspaces:${workspaceId}:task:${taskId}`;

const ambilTugas = () =>
  db
    .prepare(
      `SELECT t.id, t.name, t.workspace_id, substr(t.due_date, 1, 10) AS due,
              w.name AS workspace_name,
              m.id AS penerima_id, m.notif_deadline_days
         FROM pm_tasks t
         JOIN pm_workspaces w ON w.id = t.workspace_id
         JOIN members m ON m.id IN (
           SELECT ta.member_id FROM task_assignees ta WHERE ta.task_id = t.id
           UNION
           SELECT t.assignee_id WHERE t.assignee_id IS NOT NULL
         )
        WHERE t.due_date IS NOT NULL AND t.due_date <> ''
          AND t.status <> 'done'
          AND t.completed_at IS NULL
          AND COALESCE(w.status, 'active') = 'active'
          AND m.is_bot = 0`
    )
    .all();

export function checkDeadlines(sekarang = new Date()) {
  const hariIni = tanggalHariIni(sekarang);
  const awalHari = sekarang.getTime() - SEHARI; // jendela anti-duplikat 24 jam
  const sudahDikirim = db.prepare(
    "SELECT 1 FROM notifications WHERE user_id = ? AND type = ? AND link = ? AND created_at > ?"
  );

  let terkirim = 0;
  for (const t of ambilTugas()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.due || "")) continue;
    const sisa = selisihHari(hariIni, t.due); // >0: belum, 0: hari ini, <0: lewat
    const link = tautanTugas(t.workspace_id, t.id);

    let tipe = null;
    let judul = "";
    let pesan = "";
    const hariPengingat = String(t.notif_deadline_days || "")
      .split(",")
      .map((d) => parseInt(d, 10))
      .filter((d) => Number.isInteger(d) && d > 0);

    if (sisa > 0 && hariPengingat.includes(sisa)) {
      tipe = "deadline_reminder";
      judul = `Deadline H-${sisa}`;
      const label = sisa === 1 ? "besok" : `${sisa} hari lagi`;
      pesan = `Task "${t.name}" di workspace "${t.workspace_name}" akan jatuh tempo ${label}`;
    } else if (sisa === -1) {
      tipe = "deadline_overdue";
      judul = "Task Terlambat";
      pesan = `Task "${t.name}" di workspace "${t.workspace_name}" melewati tenggat kemarin`;
    }
    if (!tipe) continue;
    if (sudahDikirim.get(t.penerima_id, tipe, link, awalHari)) continue;

    createNotification(t.penerima_id, tipe, judul, pesan, link);
    terkirim++;
  }

  if (terkirim > 0) {
    console.log(`[deadline-notifier] ${terkirim} notifikasi tenggat terkirim`);
  }
  return terkirim;
}
