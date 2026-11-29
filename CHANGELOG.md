# Changelog - NyalaOS v2

All notable changes to this project will be documented in this file.

---

## [Unreleased]

---

## [2.8.0] — 2026-11-29

### ✈️ Modul Perdin: penyempurnaan menyeluruh (user review & standar HR)

- **Formulir & kalkulasi biaya.** Pencarian peserta & PIC berbasis dropdown searchable (`FormDropdown`), izin `perdin.create_on_behalf` untuk role Staff, mode perhitungan biaya **Per Orang** / **Per Transaksi**, kalkulator **Konsumsi** otomatis berdasarkan jumlah peserta & hari, duplikasi baris biaya, pemformatan input Rupiah, serta penguncian **Uang Saku** sesuai aturan dengan deteksi otomatis Sabtu/Minggu/hari libur.
- **Pembayaran Finance terkelompok.** Halaman detail & modal pembayaran mengelompokkan total transfer per karyawan lengkap dengan nomor rekening, dukungan unggah **bukti transfer**, dan ekspor **CSV Rekap Transfer** (`?mode=rekap`).
- **Tampilan daftar & filter ketat.** Tab default **Daftar Pengajuan** dengan filter lanjutan yang dapat dilipat, filter tab **Menunggu Transfer** terintegrasi ketat dengan audit trail (`awaiting_transfer=1`, mengecualikan draft/belum disetujui), fitur **Salin Pengajuan** (`POST /api/perdin/:id/duplicate`), serta ringkasan metrik akurat.
- **Template cetak PDF baru.** Pembaruan format tanggal `dd/mm/yyyy`, rincian kalkulasi biaya, tabel rekap transfer per karyawan, dan blok tanda tangan 2 kolom.

### 👤 Status karyawan nonaktif (`is_active`) lintas modul

- **Migrasi 007.** Kolom `members.is_active` ditambahkan untuk menonaktifkan karyawan keluar tanpa menghapus riwayat data.
- **Pengaturan Anggota & Tim.** Filter status **Aktif / Nonaktif / Semua** dan tombol aktifkan/nonaktifkan karyawan.
- **Konsistensi lintas menu.** Karyawan nonaktif otomatis disaring dari pilihan peserta/PIC Perdin, pemetaan OKR (`MasterOKRPage`, `MasterOKRYearlyPage`), tambah anggota Workspace (`WorkspacePage`, `AppShell`), dan pembuatan percakapan DM baru (`POST /api/dm/conversations` mengembalikan `403`, sementara riwayat percakapan lama tetap dapat dibaca).

### 🎨 Konsistensi UI: `FormDropdown`, `DatePicker` (`dd/mm/yyyy`), & perbaikan build

- **Komponen bersama.** Ekstraksi `FormDropdown` (berbasis Portal & searchable) dan penerapannya di **Perdin** (Form & Daftar), **Raport OKR** (dengan avatar & penanda `NONAKTIF`), serta **Activity Log**.
- **Format tanggal seragam.** Komponen `DatePicker` global berformat `dd/mm/yyyy` diterapkan lintas formulir.
- **Perbaikan 3 warning build (`vite build` 0 warning).** Penghapusan duplikasi key pada `OkrMonitoring.jsx` (perbaikan bug `cursor` override pada izin edit KR), `PublicDashboard.jsx`, dan `TeamPage.jsx`.

### 🧰 Pemeliharaan database: retensi, optimasi, dan pemeriksaan integritas

- **Retensi notifikasi.** Notifikasi yang sudah dibaca dan lebih tua dari `retensi_notifikasi_hari` (bawaan 90 hari) dihapus otomatis tiap hari pukul 03:30. Nilai `0` = simpan semua.
- **Retensi jejak audit.** `activity_log` lebih tua dari `retensi_activity_bulan` (bawaan 24 bulan) dihapus pada jadwal yang sama; jejak yang masih dalam masa simpan tidak disentuh.
- **Optimasi & integritas.** Tiap tanggal 1 pukul 04:00 dijalankan `PRAGMA integrity_check` (hasilnya dicatat di log container) lalu `PRAGMA optimize`.
- **Dapat diatur tanpa deploy.** Empat kunci baru di `system_config` kategori `pemeliharaan`, tampil di Pengaturan → Konfigurasi Sistem: `retensi_notifikasi_hari`, `retensi_activity_bulan`, `optimalkan_mingguan`, `integritas_bulanan`.
- **Migrasi 006.** Indeks `idx_tr_deleted_created` (daftar pengajuan dinas) dan `idx_notifications_read_created` (pembersihan notifikasi) — menghilangkan pemindaian penuh pada dua query yang tumbuh paling cepat.
- **Uji:** skrip baru `server/scripts/pemeliharaan-smoke.js` (12 pemeriksaan, termasuk bukti bahwa notifikasi belum dibaca dan jejak audit yang masih muda tidak terhapus).

### 🐛 BUG-06: server gagal start di database kosong

- **Gejala:** `node index.js` pada database yang belum ada langsung berhenti dengan galat `no such table: sessions`, sehingga instalasi baru dari nol gagal.
- **Penyebab:** `db/sessions.js` menyiapkan query saat modul dimuat, sebelum `initDb()` sempat membuat tabel.
- **Perbaikan:** query kini disiapkan saat pertama dipakai.
- **Pengaman regresi:**
  - Langkah CI baru "Start di database kosong (install baru)".
  - Skenario E2E H09.

### 🤝 Akun eksternal (hanya Workspace)

- **Penanda baru.** Anggota bisa ditandai **Akun eksternal** di Pengaturan → Anggota & Tim. Kartunya diberi badge EKSTERNAL.
- **Kolom database.** `members.is_external` ditambahkan lewat migrasi 005.
- **Batasan di server:**
  - Middleware `batasiAkunEksternal` hanya membuka daftar putih endpoint: sesi & pengaturan pribadi, `/api/pm/*`, notifikasi, pencarian, `GET /api/members`, `GET /api/system-config`, dan `/api/public/*`. Endpoint baru otomatis tertutup bagi akun eksternal.
  - Akun eksternal tidak bisa membuat workspace.
  - Ia hanya melihat workspace tempat ia pemilik/anggota, termasuk saat membuka lewat ID langsung (bukan workspace publik lain).
  - `GET /api/members` hanya mengembalikan rekan satu workspace.
  - Pencarian tidak mengembalikan anggota maupun OKR.
  - Permission efektif akun eksternal hanya `pm_workspace.view`.
- **Batasan di klien:**
  - Sidebar hanya berisi Workspaces & Pengaturan, dan hash lain dialihkan ke `#workspaces`.
  - Tidak ada polling DM atau pemuatan OKR.
  - Tombol buat workspace disembunyikan.
- **Dikeluarkan dari OKR, raport, perjalanan dinas, dan DM** (dijaga di server):
  - **OKR:** tidak bisa menjadi leader/assignee KR (bulanan & tahunan; `tolakPihakEksternalOKR`), dan tidak ikut ranking performa, termasuk dashboard publik.
  - **Raport OKR:** tidak masuk daftar raport.
  - **Perjalanan Dinas:** tidak bisa menjadi PIC/VP project/peserta/approver final, dan tidak menerima notifikasi HR/Finance.
  - **Direct Messages:** tidak bisa dikirimi DM.
  - **Daftar di klien:** disembunyikan dari pemilih OKR, peserta & filter PIC perdin, Raport, VP divisi, Super Admin, dan pencarian anggota.
- **Validasi penanda:**
  - Tidak bisa digabung dengan HR/Finance/Approver final (422); formulir melepas ketiga tanda itu otomatis.
  - Ditolak (409) bila anggota masih memegang KR di periode aktif atau perjalanan dinas yang berjalan.
- **Pengecualian.** Penanda ini tidak berlaku untuk level Helpdesk.
- **Uji E2E.** `10-eksternal.spec.js` berisi 22 skenario.

### 🗓️ Workspace: tata letak laptop & Timeline interaktif

- **Perbaikan tata letak.** Di layar laptop (1280–1440 px), kolom Board meluber menimpa panel "Anggota tim" dan menutupi tombol "+ Task". Kolom utama kini memakai `min-width: 0`, sehingga isinya digulir di dalam kolomnya sendiri. Saat Board/Timeline dibuka di layar di bawah 1536 px, panel samping turun ke bawah dan kartunya berjajar.
- **Kartu Board.** Tag status, tanggal, dan avatar tidak lagi saling menimpa di kolom sempit.
- **Timeline baru (Gantt ala ClickUp)**, menggantikan versi lama:
  - Bar memakai tanggal mulai → deadline.
  - Skala Hari, Minggu, dan Bulan, plus tombol "Hari ini".
  - Pengelompokan per Category atau Status (bisa dilipat).
  - Kolom task dan header tanggal menempel saat digulir.
  - Seret bar untuk menggeser jadwal, tarik tepi bar untuk mengubah tanggal mulai/deadline, dan klik tanggal untuk menjadwalkan task yang belum punya tanggal.
  - Dapat dipakai di mode gelap.
  - Hanya-lihat untuk pengunjung workspace publik.
- **Detail task** kini punya kolom **Tanggal mulai**.
- **Uji E2E** `09-timeline.spec.js`: 15 skenario untuk tata letak di 1280, 1366, dan 1440 px serta interaksi Timeline.

### 🧪 Pengujian end-to-end & perbaikan bug

> **Dampak ke pengguna:** notifikasi "Task Baru Ditugaskan" kini terkirim dan
> semua penanggung jawab task tersimpan. Sidebar, pesan langsung, dan daftar
> perjalanan dinas tidak lagi menampilkan data basi.

**Pengujian**
- Suite Playwright di `e2e/` (73 skenario, 8 modul, 6 peran) dengan server dan
  database uji terisolasi. Jalankan dengan `./e2e/jalankan.sh`.
- Laporan: `docs/pengujian/LAPORAN-PENGUJIAN-E2E.md`. Panduan pengguna baru:
  `docs/PANDUAN-PENGGUNAAN.md`.

**Perbaikan**
- BUG-02 (produksi): saat task dibuat, notifikasi memakai variabel `taskId`
  yang tidak ada. Akibatnya notifikasi tidak terkirim dan penanggung jawab
  ke-2 dst. hilang. Kini task dan assignee disimpan dalam satu transaksi, dan
  notifikasi dikirim sesudahnya.
- BUG-01: install baru kini mendapat plotting Level & Hak Akses bawaan,
  identik dengan produksi. Sebelumnya level non-admin hanya mendapat izin
  perdin. Database yang sudah punya izin inti tidak disentuh.
- BUG-03: daftar "Workspace aktif" di sidebar ikut diperbarui setelah
  workspace dibuat, diarsipkan, dipulihkan, atau dihapus. Halaman Workspaces
  memuat ulang daftarnya setiap kali dibuka.
- BUG-04: memulai DM dari pencarian saat sedang di halaman Direct Messages
  kini langsung membuka percakapannya. Teks petunjuk halaman DM kosong juga
  diperbaiki.
- BUG-05: daftar perjalanan dinas hanya menerima respons permintaan terakhir.
  Sebelumnya respons tab lama bisa menimpa tab yang dipilih.

---

## [2.7.0] - 2026-11-24

### 🧹 Fase D — bersih-bersih & efisiensi

> **Dampak ke pengguna:** tampilan dan alur kerja tidak berubah. Aplikasi terasa
> lebih ringan karena polling berhenti saat tab ditinggal, dan beberapa data
> sensitif tidak lagi ikut terkirim ke sembarang pengguna yang login.

**Kode mati dibuang (±2.300 baris)**
- 8 file server yatim (termasuk tiga yang meng-import modul yang sudah tidak ada).
- 12 export server tanpa pemakai + `migrateOkrFolders()`.
- Router `/api/workspaces` generasi 1 dicabut (menutup S-7: hapus tugas tanpa cek
  kepemilikan) beserta 15 metode `api.js`.
- 17 metode `api.js` lain dan 12 export klien tanpa pemakai.

**Tabel mati dibuang (migrasi 004)**
- 19 tabel model lama: `spaces`/`folders`/`lists`/`tasks`/`goals` beserta anaknya,
  workspace generasi 1 (`project_workspaces`, `workspace_*`, `workspaces`),
  `direct_messages`, dan `automations` (FK-nya menggantung ke `lists`).
- `schema.sql` & `seed.js` dibersihkan; seed sekarang hanya divisi + anggota.
- Data lama tetap tersimpan di backup pra-deploy VPS sebelum migrasi berjalan.

**Efisiensi**
- `usePolling` baru: notifikasi (60 dtk), popup DM (15 dtk), pesan DM (5 dtk),
  popup chat (4 dtk), Activity Log (30 dtk) berhenti total saat tab tersembunyi
  dan langsung menyegarkan sekali ketika tab kembali terlihat.
- `requireAuth` tidak lagi membaca sesi dua kali per request.
- `getSession` memakai prepared statement tingkat modul.
- `markDelivered` DM hanya menulis bila ada pesan belum terkirim.
- Cetak PDF dibatasi 2 proses bersamaan (semaphore) agar RAM 420 MB tidak jebol.
- `limit` notifikasi dibatasi 1–100 (sebelumnya `-1` mengembalikan semua baris).

**Keamanan**
- S-9: `GET /api/system-config` menyaring kategori `perdin` (berisi daftar approver
  final) — hanya HR/helpdesk/admin.
- S-10: `GET /api/members` dan `/api/divisions` sekarang membutuhkan login.

**Konsistensi data**
- Ganti assignee tugas PM dan penyimpanan versi halaman dibungkus transaksi.
- Log `req.body`/assignee di `pm-workspace.js` dihapus; pesan error internal tidak
  lagi dikirim ke klien.

**Repo**
- `yarn.lock` (proyek memakai npm) dan 7 PDF ganda di `docs/` dihapus; PDF panduan
  disajikan hanya dari `client/public/panduan/` (+1 berkas yang sebelumnya hanya
  ada di `docs/`).
- Empat laporan lama diganti `docs/SECURITY.md` + `docs/PANDUAN.md`.
- `.gitignore` dirapikan (entri `.bak` spesifik dan `client/dist/` ganda).

**Verifikasi:** `node --check` seluruh server, build klien, migrasi di DB kosong
dan di salinan DB produksi (integrity ok, data hidup utuh), smoke 9/9,
perdin 60/60, keamanan 23/23, dan uji browser: tab tersembunyi 16 detik = 0
request, tab kembali = polling jalan lagi.

---

## [2.6.0] - 2026-11-24

### 🔐 Semua menu & halaman diatur dari Level & Hak Akses

> **Dampak ke pengguna:** tidak ada perubahan akses untuk level yang ada sekarang.
> Migrasi 003 menyesuaikan pemberian izin supaya menu yang terlihat tetap sama.
> Bedanya, kini setiap menu benar-benar mengikuti centang di Level & Hak Akses.

**Masalah sebelumnya**
- Menu utama di shell baru (Dashboard, OKR Monitoring, Workspaces, Direct Messages,
  Perjalanan Dinas) tampil untuk semua orang; izin per level diabaikan.
- Raport OKR (khusus HR) dan Page Control (menumpang `settings.edit`) tidak punya
  modul izin sendiri.
- Beberapa centang tidak berpengaruh apa pun: Activity Log (menu & API selalu
  khusus admin), Data & Privasi, Konfigurasi Perdin, DM Kirim.

**Perubahan**
- Peta halaman → izin tunggal (`client/src/lib/izin.js` `IZIN_HALAMAN`) dipakai
  sidebar, routing AppShell (halaman terlarang menampilkan "Tidak punya akses"),
  submenu Konfigurasi Perdin, dan Raport OKR.
- Tab Pengaturan mengikuti izin: Konfigurasi Sistem & Threshold → `settings.edit`,
  Data & Privasi → `data_privacy.view`, Anggota & Tim → `team.edit` (HR selalu boleh).
- Modul izin baru: `raport_okr.view`, `raport_okr.send`, `page_control.edit`.
- Penjaga API disamakan: Activity Log → `activity_log.view`; kirim raport →
  `raport_okr.send`; Page Control → `page_control.edit`; kirim DM/lampiran/percakapan
  baru → `direct_messages.send`; konfigurasi Perdin → `perdin.config`; simpan threshold
  → `settings.edit`; ekspor data → `data_privacy.export`; unduh backup →
  `data_privacy.backup` (restore tetap khusus admin).
- **Migrasi 003**: buat modul baru; berikan `page_control.edit` & `data_privacy.view`
  ke level yang punya `settings.edit` (Direksi); cabut `activity_log.view` dari semua
  level (selama ini Activity Log khusus admin; tanpa pencabutan, Staff s.d. Direksi
  tiba-tiba bisa membaca seluruh log).
- Level & Hak Akses: nama modul & aksi berbahasa Indonesia, urut sesuai menu, dengan
  keterangan menu/halaman yang dikendalikan.
- **Perbaikan**: ekspor data per anggota (Data & Privasi) selalu gagal 500 karena
  kolom salah (`activity_log.actor_id`, `notifications.user_id`).
- `keamanan-smoke.js` memilih akun admin dari data, bukan id tetap.

---

## [2.5.0] - 2026-11-24

### 🎨 Satu design system (Fase C tahap 2 — adapter)

> **Dampak ke pengguna:** menu **Tema & Desain** dihapus, dan palet oranye ("nyala")
> tidak ada lagi. Semua halaman memakai palet navy, font Roboto, dan tombol utama
> warna aksen solid, sama seperti shell. Mode terang/gelap tetap pilihan tiap pengguna.

- **Satu sumber warna**: palet lama `C` (constants.js) dan CSS variable `--c-*`
  (Tailwind & kelas `.ui-*`) kini diturunkan dari `ui/tokens.js`. Halaman yang masih
  memakai `components/UI.jsx` (Perdin, Raport OKR, Activity Log, Level & Hak Akses,
  Master OKR, Team, Periode OKR, Konfigurasi Sistem) tampil identik dengan kit baru,
  terang maupun gelap.
- **Varian "nyala" (oranye) dihapus**: shell selalu navy, sehingga varian itu hanya
  membuat sebagian halaman oranye di dalam shell navy. Logika varian di `theme.js`
  (±170 baris), sinkron varian di `App.jsx`, dan `?variant=` dihapus.
- **Menu Tema & Desain** (`ThemePanel`) dan endpoint `GET/PATCH /api/settings/ui-design`
  dihapus. Baris `ui_design`/`ui_variant` lama di database dibiarkan, tidak dibaca lagi.
- **Kelas `.ui-*` diselaraskan dengan `ui/kit.jsx`**: tombol utama aksen solid
  (bukan gradien), label form gaya kit, radius 12/16; kelas sidebar klasik yang tidak
  dipakai dihapus.
- **Font**: hanya Roboto (DM Sans & Inter tidak diunduh lagi).
- `components/UI.jsx` kini lapisan kompatibilitas; export mati (`IconButton`,
  `FormLabelContext`, `useFormLabel`) dihapus. Komponen baru wajib memakai `ui/kit.jsx`.

---

## [2.4.0] - 2026-11-24

### 🧭 Satu tampilan (Fase C audit, tahap 1)

> **Dampak ke pengguna:** tampilan "Klasik" tidak ada lagi; semua orang memakai
> tampilan Modern. Tautan dan bookmark lama (`#pm-workspace-detail:<id>`,
> `#okr-monitoring`, `#direct-messages`, `#page:<slug>`) otomatis diarahkan ke
> halaman yang sama di tampilan baru. Pilihan "Design system" di Tema & Desain dihapus.

**Dihapus (±8.400 baris)**
- Shell klasik di `App.jsx` (sidebar, topbar, notifikasi & polling 5 detik yang tetap
  berjalan di tampilan Modern dan me-render ulang seluruh aplikasi tiap 5 detik).
- Halaman klasik duplikat: `DashboardPage`, `OKRMonitoringPage`, `PMWorkspacesPage`,
  `PMWorkspaceDetailPage`, `DirectMessagesPage`, `SettingsPage`, `PagesAdminPage`.
- `ThemeContext` (tidak dipakai shell Modern).
- "Hapus semua pesan" (hanya ada di klasik) sengaja tidak dibawa: endpoint-nya
  menghapus pesan kedua pihak (temuan audit §3).

**Perbaikan**
- **Raport OKR PDF** tidak lagi dirender lewat shell klasik
  (`/?design=classic&cetak=1`); kini `/?cetak=1#raport-okr` merender kartu raport
  saja.
- **OKR Monitoring mode Tahunan**: simpan/hapus KR dan ubah objective memakai API
  tahunan (sebelumnya API bulanan sehingga gagal). Ada tombol Bulanan/Tahunan di
  halaman OKR Monitoring.
- **Deep link**: refresh di `#activity`, `#role-management`, dan
  `#workspaces:<id>` kini tetap di halaman itu (sebelumnya jatuh ke dashboard / daftar).

**Performa**
- Halaman di dalam AppShell dimuat malas (`React.lazy`). Muatan JS awal setelah login
  turun dari ±635 KB menjadi ±357 KB (mentah); total JS 980 KB → 784 KB.

**Belum (Fase C tahap 2)**: halaman yang masih memakai komponen klasik
(`components/UI.jsx` + palet `C`): Perdin, Raport OKR, Activity Log, Level & Hak
Akses, Master OKR, Team, Periode OKR, Konfigurasi Sistem.

---

## [2.3.0] - 2026-11-24

### 🧱 Fondasi rilis (Fase B audit `docs/audit/AUDIT-KODE-2026-11.md`)

> **Dampak ke pengguna:** pengingat tenggat tugas Workspace mulai benar-benar
> terkirim (H-1/H-3/H-7 sesuai profil + sekali saat terlambat). Pada hari deploy,
> anggota yang tugasnya lewat tenggat kemarin akan menerima satu notifikasi.

**Perbaikan bug**
- **Install baru gagal start** (B-1): migrasi mengubah tabel `workspaces` yang tidak
  pernah dibuat, dan kolom `pm_task_attachments` diubah sebelum tabelnya ada. Database
  kosong kini bisa start dan lulus seluruh smoke test.
- **Skema `task_assignees`** (B-1): FK di `schema.sql` menunjuk tabel `tasks` lama,
  padahal produksi sudah ke `pm_tasks` (diubah manual). Disamakan lewat migrasi 001.
- **Pengingat tenggat tidak pernah terkirim** (B-2): job membaca tabel lama
  `workspace_tasks` (kosong). Kini membaca `pm_tasks` dan semua assignee, memakai
  tanggal kalender Asia/Jakarta, anti-duplikat dengan link yang sama dengan yang
  dibuat, dan pemberitahuan terlambat hanya sekali (H+1), tidak tiap hari.
- **Edit komentar tugas PM** (B-3) menulis ke tabel `workspace_task_comments`; kini
  `pm_task_comments` dan membalas 404 bila tidak ada yang berubah.
- **Restore DB dari tampilan baru** (B-5) memanggil endpoint yang tidak ada.
- **Backup/restore DB** memanggil CLI `sqlite3` yang tidak ada di image produksi,
  dan restore menimpa DB yang sedang dipakai (berisiko rusak karena WAL lama).
  Diganti API backup better-sqlite3 + restore bertahap (validasi → cadangan →
  `restore-pending` → diterapkan saat start). Endpoint duplikat
  `POST /api/settings/database/import` dihapus.
- **Konfirmasi Perdin tidak bisa dibatalkan**: "Selesaikan", "Simpan keputusan", dan
  "Ajukan" tetap jalan walau pengguna menekan Batal.

**Perdin (B-4)**
- Tombol **Hapus draf** (pembuat, draf versi 1 yang belum pernah diajukan).
- **Ubah pemesanan** per baris biaya untuk HCGA saat Disetujui/Diproses (deskripsi,
  tanggal layanan, catatan; tercatat di riwayat).
- **CSV** per pengajuan untuk Finance, HCGA, dan pemegang izin `perdin.export`;
  **Rekap CSV** di daftar (Finance/HCGA) mengikuti filter aktif.

**Operasional**
- **Migrasi bernomor** (`server/db/migrations/`, `PRAGMA user_version`), tiap migrasi
  dalam satu transaksi. Migrasi 002 menambah indeks untuk polling notifikasi/DM dan
  relasi assignee/Perdin. Aturan di DEVELOPMENT.md → "Perubahan skema".
- **Gerbang CI**: job `uji` (build klien + `smoke-test`, `perdin-smoke`,
  `keamanan-smoke` di database kosong) wajib lulus sebelum `deploy`.
  `deploy/auto-update.sh` dinonaktifkan (deploy tanpa uji).
- **Backup**: `scripts/backup-db.js` (online, terverifikasi, gzip, rotasi 14 hari),
  timer harian `deploy/nyala-backup.timer`, opsi salinan ke luar VPS via rclone.
  Backup pra-deploy tidak lagi `cp` database yang sedang ditulis.
- **Ketahanan**: `busy_timeout` 5 detik, shutdown rapi pada SIGTERM (tutup HTTP,
  Chromium, DB), job latar dibungkus agar gagalnya tidak mematikan server.
- `.nvmrc` (20.20.2) dan `engines` di semua `package.json`.
- `scripts/keamanan-smoke.js`: 23 uji regresi keamanan Fase A (uji negatif izin).

---

## [2.2.1] - 2026-11-24

### 🔒 Rilis keamanan (Fase A audit `docs/audit/AUDIT-KODE-2026-11.md`)

> **Dampak ke pengguna:** semua orang perlu **login ulang satu kali** setelah rilis
> ini, karena format ID sesi diganti dan sesi lama dicabut otomatis saat server start.

- **Lampiran (`/api/attachments/:filename`)**: nama berkas kini divalidasi ketat
  (pola nama buatan server, tidak bisa keluar dari folder uploads atau masuk ke
  subfolder modul lain). Sebelumnya `..%2F` bisa membaca/menghapus berkas apa pun,
  termasuk database. Hapus berkas kini khusus admin/helpdesk; ekstensi unggahan dari
  daftar izin.
- **Sesi**: ID sesi 256 bit dari `crypto.randomBytes` (sebelumnya 7 karakter
  `Math.random`). Ganti password mencabut sesi di perangkat lain; reset password oleh
  HR/admin mencabut sesi anggota tersebut. Ganti password saat menyamar ditolak.
- **Edit anggota oleh HR / `team.edit`**: tidak bisa lagi memberi peran helpdesk,
  membuat akun helpdesk, mengubah penanda HR/Finance/NIK/approver final, mengubah
  akun admin/helpdesk, menaikkan level diri sendiri, atau mengganti password sendiri
  lewat form anggota. Pengecekan membandingkan nilai lama, jadi form yang mengirim
  semua field tanpa perubahan tetap bisa disimpan (sebelumnya HR selalu kena 403).
- **Ketahanan server**: penolakan Promise dari handler `async` kini diteruskan ke error
  handler Express (`server/lib/async-errors.js`) dan `unhandledRejection` hanya dicatat.
  Sebelumnya login dengan password berupa angka mematikan proses Node. Input login dan
  ganti password wajib bertipe teks.
- **XSS**:
  - Halaman cetak Perdin meng-escape semua data pengguna + CSP tanpa skrip.
  - Lampiran DM: tipe konten dari ekstensi (bukan MIME kiriman klien), hanya gambar
    raster yang tampil inline, plus `CSP: sandbox`.
  - Isi halaman Page Control disanitasi dengan daftar izin di server
    (`server/lib/sanitasi-html.js`, `sanitize-html` 2.17.5) saat simpan, pulihkan versi,
    dan saat dibaca (isi lama ikut aman); sanitizer klien (`bersihkanHtml`) diganti
    allowlist yang sama dan kini juga dipakai editor sebelum memuat isi.
  - CSV Perdin menetralkan formula (`= + - @`).
- **Workspace PM publik**: non-anggota benar-benar hanya-baca di semua endpoint
  (tugas, list, kategori, komentar, lampiran). Sebelumnya hanya endpoint tingkat
  workspace yang mengecek.
- Halaman publik yang sudah di tong sampah tidak lagi bisa dibuka lewat
  `/api/public/pages/:slug`.

---

## [2.2.0] - 2026-11-23

### ✨ Modul baru: Perjalanan Dinas (Perdin)

Implementasi `docs/perdin/IMPLEMENTASI-PERDIN.md` Fase 0–3.

**Pengajuan & persetujuan**
- Pengajuan multi-peserta dengan rincian biaya teralokasi per peserta.
- Alur berjenjang `draft → pic_confirm → hcga_review → vp_review → director_review
  → approved → processing → completed`, dengan `return` mengembalikan ke draf dan
  menaikkan versi.
- Anti-self-approval, larangan aksi tulis saat sesi impersonasi, kunci optimistis
  `row_rev` (409 bila data berubah di tab lain).
- Record Approval on Behalf (opsional, nonaktif sampai diaktifkan admin) dengan
  bukti tertulis wajib.

**HCGA & Finance**
- Verifikasi per baris atau sekaligus, koreksi wajib beralasan, nominal uang saku
  ditentukan HCGA.
- Kelayakan uang saku per peserta, realisasi biaya, pembaruan pemesanan non-material.
- Pencatatan pembayaran transfer, pembatalan (void) beralasan, pencegahan bayar ganda,
  dan `finance_status` otomatis (belum dibayar/sebagian/lunas).
- Ekspor CSV per pengajuan dan rekap lintas pengajuan (BOM + pemisah `;`, NIK hanya
  untuk Finance/HCGA).

**Privasi**
- Nominal uang saku hanya untuk HCGA, Finance, dan approver final — admin tanpa peran
  tersebut tidak menerimanya, termasuk di CSV.
- Peserta hanya melihat penugasan dirinya tanpa nominal dan tanpa riwayat.

**Fase 3**
- Notifikasi per kejadian (konfirmasi PIC, verifikasi HCGA, persetujuan VP/akhir,
  pengembalian, penolakan, persetujuan, pembayaran, selesai) tanpa memuat nominal.
- Job pengingat SLA harian berbasis hari kerja (libur dilewati), maksimal sekali per
  hari per pengajuan: `npm run perdin:sla -- --dry`.
- Cetak PDF per pengajuan sesuai hak pemanggil.
- Halaman panduan "Perjalanan Dinas" di Page Control
  (`node scripts/seed-panduan-perdin.js`).

**Master data**
- Kolom `members.employee_id` (unik), `members.is_finance`, `divisions.vp_member_id`.
- Peran HR, Finance, dan Approver final diatur di form edit anggota (admin/helpdesk).
- 5 izin `perdin.*` dan 9 kunci `system_config` kategori `perdin`.

**Perbaikan lain**
- Simpan profil tidak lagi menuntut email (form tidak mengirimnya) dan inisial avatar
  tidak berubah saat menyimpan ulang.
- Pratinjau riwayat halaman tidak lagi kosong.
- Panel "Lihat JSON mentah" di Activity Log bisa dibuka.

---

## [2.1.5] - 2026-11-23

### 🐛 Perbaikan

- **Simpan profil gagal** dengan pesan *"name, short, and email are required"*.
  Form profil hanya mengirim nama & nama singkat (email dikelola admin), tetapi
  server mewajibkan ketiganya. Email kini opsional: kalau tidak dikirim, nilai
  lama yang dipakai.
- **Inisial avatar tidak lagi berubah** hanya karena menyimpan ulang profil —
  `init` dipertahankan selama nama singkat tidak diubah.

---

## [2.1.4] - 2026-11-23

### 🐛 Perbaikan

- **"Lihat JSON mentah" tidak bisa dibuka.** Klik pada `<summary>` ikut memicu
  handler baris log (buka/tutup detail), sehingga panel langsung tertutup
  sebelum JSON sempat tampil. Klik di dalam panel perubahan sekarang diisolasi
  (`stopPropagation`).

---

## [2.1.3] - 2026-11-23

### ✨ Fitur

- **Activity Log untuk helpdesk.** Menu baru di sidebar (khusus admin/helpdesk):
  pencarian, filter pelaku/jenis entitas/rentang tanggal, paginasi, detail
  perubahan, segarkan otomatis tiap 30 detik, dan **unduh CSV**.
- **Cakupan log diperluas**: halaman (buat/ubah/hapus/pulihkan/pulihkan-versi —
  termasuk panjang isi sebelum→sesudah), login & logout, serta workspace
  (buat/hapus/ubah visibilitas).
- **Detail perubahan berupa collapse "sebelum → sesudah"** — panjang isi
  ditampilkan seperti `6.627 kar. → 6.682 kar. (+55)` (merah bila menyusut),
  status/sidebar/visibilitas diterjemahkan jadi teks. JSON mentah tetap
  tersedia di dalam collapse.

### 🐛 Perbaikan

- **Pratinjau riwayat halaman kosong.** `IsiHalaman` dipanggil dengan prop yang
  salah (`html` alih-alih `isi` + `palet`), sehingga panel pratinjau tidak
  merender apa pun.
- **Tampilan Pengaturan di mobile.** Panel menu tadinya setinggi 780 px
  (menghabiskan satu layar) sehingga isi pengaturan terdorong ke bawah; kini
  jadi strip horizontal yang bisa digeser (76 px) dan isi langsung terlihat.

### 🔒 Keamanan

- Endpoint activity log (termasuk ekspor CSV) kini dibatasi **admin/helpdesk**.
  Sebelumnya semua pemegang izin `activity_log.view` — termasuk staff — bisa
  membaca seluruh log organisasi.

---

## [2.1.2] - 2026-11-23

### ✨ Fitur

- **Riwayat & pemulihan isi halaman.** Setiap penyuntingan, penghapusan, dan
  pemulihan halaman menyimpan isi sebelumnya ke tabel `page_versions`
  (maks 30 versi/halaman). Di Page Control ada tombol **Riwayat** untuk
  melihat daftar versi, mempratinjau, dan memulihkannya. Pemulihan menyimpan
  keadaan sekarang dulu, jadi bisa dibatalkan.
- **Gambar di editor halaman bisa digeser.** Tahan & geser gambar untuk
  memindahkan bloknya (figure/paragraf ikut utuh: caption, tautan, gaya),
  dengan placeholder penanda posisi tujuan.

### 🛡 Pengaman

- **PATCH yang mengosongkan konten ditolak** (`400`) kecuali klien mengirim
  `konfirmasi_kosong: true`. Ini mencegah kejadian 4 halaman yang isinya
  hilang tanpa jejak.
- Endpoint versi: `GET /api/pages/:id/versions`,
  `GET /api/pages/:id/versions/:versiId`,
  `POST /api/pages/:id/versions/:versiId/pulihkan`.

---

## [2.1.1] - 2026-11-23

### ✨ Fitur

- **Visibilitas workspace bisa diubah kapan saja** lewat Pengaturan workspace
  (tombol **Atur**) di halaman workspace: **Public** (terlihat seluruh tim) atau
  **Private** (hanya pemilik dan anggota yang di-assign). Sebelumnya visibilitas
  hanya bisa dipilih saat membuat workspace.
- Server kini mengirim field turunan `visibility` (`"public"`/`"private"`) dan
  `PATCH /api/pm/workspaces/:id` menerima `is_private` maupun `visibility`.

### 🐛 Perbaikan

- **Badge visibilitas selalu "Public".** Klien membaca `workspace.visibility`
  yang tidak pernah dikirim server (server hanya punya `is_private`), sehingga
  workspace privat pun tampil Public. Badge di daftar dan halaman detail kini
  membaca `is_private` dan ikut berubah setelah disimpan.

---

## [2.1.0] - 2026-11-23

### 🐛 Perbaikan

- **Header mobile tertutup scrim sidebar.** Lapisan gelap drawer memakai
  `inset: 0` sehingga menutupi topbar (z-index 70 > 30): header tampak gelap dan
  tombol menu/notifikasi/avatar tidak bisa diklik saat drawer terbuka. Scrim
  sekarang mulai di bawah header (`top: 64`), sesuai posisi drawer.

### 🚀 Rilis & rollback

- **CI/CD lewat GitHub Actions.** Push ke `main` dan push tag `v*` langsung
  deploy ke VPS; tab Actions bisa menjalankan ulang ref mana pun
  (`workflow_dispatch`) untuk rollback.
- **Tag rilis + skrip** `deploy/release.sh` (tag, push, tunggu deploy) dan
  `deploy/rollback.sh` (deploy ulang tag lama, lalu verifikasi `UI=200`/`API=401`).
- **VPS menarik kode dari GitHub** (clone dengan deploy key read-only, alias
  `github-nyala`); hook bare repo `post-receive` dinonaktifkan.
- **Menjalankan lokal ala produksi**: `docker-compose.local.yml` (satu origin,
  UI+API di `localhost:5373`).

---

## [2.0.0] - 2026-08-12

### 🎯 Major Features Completed

#### OKR System Enhancements
- **OKR Period Settings**: Admin-only system settings for managing active OKR periods
- **Period Integration**: Centralized period management across all OKR pages (Monthly & Yearly)
- **Inline Editing**: Direct progress updates from OKR Monitoring page
- **Leader/Assignee Permissions**: Leaders and assignees can edit their own KRs regardless of role level

#### Database & Migration
- **Activity Log Migration**: Automatic migration system for activity_log table
- **Idempotent Migrations**: All database migrations are safe to run multiple times
- **Migration at Startup**: Automatic schema updates on server initialization

#### Team Management
- **Real-time Search**: Search members by name, initials, email, or level
- **Live Filtering**: Instant results with "X dari Y anggota" counter
- **Enhanced UI**: Clean card-based layout with visual hierarchy

#### Security & Authorization
- **Role-Based OKR Permissions**:
  - Staff: Read-only access
  - Manager: Edit monthly OKR
  - VP: Edit monthly + yearly OKR
  - BoD/Admin: Full access
- **Context-Aware Access**: Leaders and assignees can edit their assigned KRs
- **SQL Injection Prevention**: All queries use parameterized statements
- **Password Security**: bcrypt with salt rounds 10
- **Session Management**: HttpOnly cookies with secure configuration

#### Documentation
- **DEVELOPMENT.md** (1011 lines): Complete development guide
  - Setup & installation
  - Architecture overview
  - Database schema
  - API endpoints
  - Authentication/Authorization
  - Deployment guide
  - Security guidelines
  - Troubleshooting
  
- **SECURITY-AUDIT.md** (338 lines): Comprehensive security audit
  - Authentication analysis
  - Authorization review
  - SQL injection assessment
  - File upload security
  - Session management review
  - Recommendations

- **README.md** (363 lines): Updated project overview
  - Quick start guide
  - Feature list
  - Tech stack
  - Project structure

---

## [1.9.0] - 2026-08-11

### Added
- OKR period settings in system settings
- Activity log table for audit trail
- Leader/assignee permission system
- OKR Monitoring inline edit capability
- Team page search functionality

### Changed
- Backend port changed to 5170 (was 5000)
- OKR filtering now supports leader_id
- Period management centralized across all pages

### Fixed
- Missing activity_log table migration
- Permission checks for OKR editing
- Filter logic in OKR Monitoring page

---

## [1.8.0] - 2026-07-30

### Added
- Real-time notification counter with polling
- Notification dropdown in header
- Task assignment notifications
- OKR assignment notifications

---

## [1.7.0] - 2026-07-24

### Added
- PM Workspace system (standalone project management)
- Categories and lists for task organization
- Task comments and attachments
- Direct messaging between users
- File upload/download for attachments

---

## [1.6.0] - 2026-07-16

### Added
- Deadline notification settings (H-1, H-3, H-7)
- Configurable notification preferences per user
- Hourly cron job for deadline reminders

---

## [1.5.0] - 2026-07-15

### Added
- Workspace "My Tasks" label customization
- OKR Bobot validation (1-5 range)
- Inline label editing

---

## [1.4.0] - 2026-07-14

### Added
- OKR multiple assignees with join table pattern
- Role-based OKR permissions (Staff/Manager/VP/BoD)
- GROUP_CONCAT queries for efficient data fetching
- Weighted performance calculation (bobot 1-5)

### Fixed
- OKR Bobot calculation formula to match Excel specification

---

## [1.3.0] - 2026-07-13

### Added
- User profile editing in Settings
- Self-service password change
- Master OKR modal enhancements
- Leader/Assignee selection modals with search

---

## [1.2.0] - 2026-07-10

### Added
- OKR Performance Dashboard System
- Leaderboard with rankings
- Configurable performance thresholds
- OKR Yearly (Tahunan) system
- Role-based access control (Staff/Manager/VP/Direksi/Admin/Helpdesk)
- User impersonation for admin troubleshooting
- Goals page OKR integration
- Workspace team-based access control
- Monorepo structure with `npm run dev`

---

## [1.1.0] - 2026-07-09

### Added
- Email/password authentication
- Role-based dashboard filtering
- Admin password management
- Login page with credential validation

---

## [1.0.0] - 2026-07-01

### Initial Release
- React + Express fullstack workspace application
- SQLite database with better-sqlite3
- Task management system
- Workspace organization
- Basic user authentication
- File upload/download for attachments
- Real-time updates

---

## Security Audit Summary

### ✅ Strengths
- Parameterized SQL queries (no SQL injection vulnerabilities)
- bcrypt password hashing with proper salt
- HttpOnly session cookies
- File upload validation (size + extension)
- Role-based authorization middleware
- Foreign key constraints enabled

### ⚠️ Recommendations Implemented
- Added comprehensive input validation
- Enhanced authorization checks
- Improved error handling
- Added security documentation
- Implemented audit logging

### 🔒 Security Best Practices
- All passwords hashed with bcrypt (10 rounds)
- Session cookies: HttpOnly, Secure (in production)
- File uploads: Max 10MB, whitelist extensions
- SQL queries: 100% parameterized
- Authorization: Checked at every endpoint
- CORS: Configured with credentials

---

## Technical Debt & Future Improvements

### High Priority
- [ ] Add unit tests (Vitest for frontend, Jest for backend)
- [ ] Add integration tests for API endpoints
- [ ] Implement rate limiting for login endpoint
- [ ] Add CSRF protection
- [ ] Set up automated backup system

### Medium Priority
- [ ] Add request logging middleware
- [ ] Implement API response caching
- [ ] Add database query optimization
- [ ] Set up monitoring and alerting
- [ ] Add health check endpoint

### Low Priority
- [ ] Migrate to TypeScript
- [ ] Add Swagger/OpenAPI documentation
- [ ] Implement WebSocket for real-time updates
- [ ] Add data export functionality
- [ ] Create admin dashboard analytics

---

## Breaking Changes

### v2.0.0
- Backend port changed from 5000 to 5170
- OKR permission system changed (role-based + leader/assignee)
- Period management now centralized (requires active period setting)

### v1.4.0
- OKR assignees moved to separate join table
- API response structure changed for KR assignees

### v1.2.0
- Authentication system changed to email/password
- Role system introduced (breaking for existing users)

---

## Migration Guide

### From v1.x to v2.0

1. **Update Backend Port**
   ```bash
   # Update client API base URL if hardcoded
   # Default: uses relative URLs (no change needed)
   ```

2. **Run Migrations**
   ```bash
   # Migrations run automatically on server start
   node server/server.js
   ```

3. **Set Active OKR Period**
   ```bash
   # Via Admin Settings page
   # Or directly in database:
   sqlite3 nyala.db "INSERT INTO system_settings (key, value, updated_at) VALUES ('active_okr_period', '\"period_id_here\"', $(date +%s)000)"
   ```

4. **Verify Permissions**
   - Check all users have correct role assigned
   - Test OKR editing permissions
   - Verify leader/assignee access

---

## Contributors

- **Abisetra** - Project Lead & Developer
- **OpenClaude AI** - Development Assistant

---

## License

Proprietary - All rights reserved

---

**Last Updated**: 12 Agustus 2026
