// Daftar migrasi bernomor, urut. Tambahkan baris baru di AKHIR; jangan ubah
// atau hapus migrasi yang sudah masuk main. Lihat ../migrasi.js.
import * as m001 from "./001-task-assignees-fk-pm.js";
import * as m002 from "./002-indeks-polling-dan-relasi.js";
import * as m003 from "./003-izin-semua-halaman.js";
import * as m004 from "./004-drop-tabel-mati.js";
import * as m005 from "./005-anggota-eksternal.js";
import * as m006 from "./006-indeks-pemeliharaan.js";
import * as m007 from "./007-perdin-feedback.js";
import * as m008 from "./008-objective-leader-assignees.js";
import * as m009 from "./009-objective-terukur.js";
import * as m010 from "./010-kalender-agenda.js";
import * as m011 from "./011-tugas-saya-full.js";
import * as m012 from "./012-kr-initiatives.js";
import * as m013 from "./013-pengumuman.js";
import * as m014 from "./014-hapus-ambang-performa-lama.js";
import * as m015 from "./015-flag-direksi.js";
import * as m016 from "./016-buang-kolom-is-direksi.js";
import * as m017 from "./017-inisiatif-lengkap.js";
import * as m018 from "./018-agenda-kehadiran-dan-baca-pengumuman.js";
import * as m019 from "./019-achievement.js";
import * as m020 from "./020-okr-workspace-sync.js";
import * as m021 from "./021-initiative-workspace-list.js";
import * as m022 from "./022-whatsapp-notifications.js";
import * as m023 from "./023-whatsapp-webhook.js";
import * as m024 from "./024-google-calendar-sync.js";
import * as m025 from "./025-wa-announcement-question.js";
import * as m026 from "./026-okr-ordering.js";

export const MIGRASI = [
  { nomor: 1, nama: "task-assignees-fk-pm", naik: m001.naik },
  { nomor: 2, nama: "indeks-polling-dan-relasi", naik: m002.naik },
  { nomor: 3, nama: "izin-semua-halaman", naik: m003.naik },
  { nomor: 4, nama: "drop-tabel-mati", naik: m004.naik },
  { nomor: 5, nama: "anggota-eksternal", naik: m005.naik },
  { nomor: 6, nama: "indeks-pemeliharaan", naik: m006.naik },
  { nomor: 7, nama: "perdin-feedback", naik: m007.naik },
  { nomor: 8, nama: "objective-leader-assignees", naik: m008.naik },
  { nomor: 9, nama: "objective-terukur", naik: m009.naik },
  { nomor: 10, nama: "kalender-agenda", naik: m010.naik },
  { nomor: 11, nama: "tugas-saya-full", naik: m011.naik },
  { nomor: 12, nama: "kr-initiatives", naik: m012.naik },
  { nomor: 13, nama: "pengumuman", naik: m013.naik },
  { nomor: 14, nama: "hapus-ambang-performa-lama", naik: m014.naik },
  { nomor: 15, nama: "flag-direksi", naik: m015.naik },
  { nomor: 16, nama: "buang-kolom-is-direksi", naik: m016.naik },
  { nomor: 17, nama: "inisiatif-lengkap", naik: m017.naik },
  { nomor: 18, nama: "agenda-kehadiran-dan-baca-pengumuman", naik: m018.naik },
  { nomor: 19, nama: "achievement", naik: m019.naik },
  { nomor: 20, nama: "okr-workspace-sync", naik: m020.naik },
  { nomor: 21, nama: "initiative-workspace-list", naik: m021.naik },
  { nomor: 22, nama: "whatsapp-notifications", naik: m022.naik },
  { nomor: 23, nama: "whatsapp-webhook", naik: m023.naik },
  { nomor: 24, nama: "google-calendar-sync", naik: m024.naik },
  { nomor: 25, nama: "wa-announcement-question", naik: m025.naik },
  { nomor: 26, nama: "okr-ordering", naik: m026.naik },
];
