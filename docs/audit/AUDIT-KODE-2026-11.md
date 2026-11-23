# Audit Kode Nyala Workspace — November 2026

> **Status pengerjaan & tugas berikutnya:** lihat [`RENCANA-LANJUTAN.md`](RENCANA-LANJUTAN.md) (kartu tugas Fase D, C3, E untuk developer/agen AI).

> Tanggal audit: 24 November 2026 · Basis: `main` @ `a3ce5a1` (versi 2.2.0)
> Cakupan: `server/` (Express + better-sqlite3), `client/src/` (React + Vite), skrip deploy, dan isi repo.
> Sifat: **read-only**. Belum ada kode yang diubah. Tiap temuan memuat lokasi file supaya bisa langsung dikerjakan.

---

## 0. Ringkasan eksekutif

| Area | Kondisi | Catatan singkat |
|---|---|---|
| Keamanan | 🔴 4 celah kritis | Path traversal baca/hapus file (termasuk DB), session ID mudah ditebak, HR bisa menaikkan diri jadi helpdesk, server bisa dimatikan tanpa login |
| Bug fungsional | 🔴 5 temuan | Install baru gagal start, pengingat deadline salah tabel, restore DB di shell baru salah endpoint, edit komentar PM salah tabel, tombol Perdin Fase 2 belum ada |
| Dead code | 🟠 ±1.900 baris + 18 tabel | Sisa model lama "spaces/lists/goals", "workspaces" generasi 1, DM generasi 1 |
| Efisiensi | 🟠 | Polling 5 detik tetap jalan di shell baru dan me-render ulang seluruh aplikasi; tiap request auth membaca sesi 2× |
| Arsitektur | 🟠 | Dua generasi UI (klasik + baru) hidup berdampingan, ±7.000 baris duplikat |
| Proses rilis | 🟠 | Push ke `main` langsung deploy tanpa uji; backup SQLite pakai `cp` saat WAL aktif; skema produksi tidak bisa direproduksi dari kode |

Ukuran kode: ±44.600 baris JS/JSX di 425 file terlacak. Enam komponen client melebihi 1.200 baris.

**Urutan kerja yang disarankan:**
1. **Hari ini:** tutup S-1 sampai S-4 di §3. Semuanya perbaikan kecil, 1–10 baris per titik. Sesudahnya paksa semua pengguna login ulang.
2. **Minggu ini:** bug di §1 dan sisa temuan keamanan prioritas tinggi.
3. **Sprint berikut:** hapus dead code (§2), lalu pasang gerbang uji di pipeline (§6).

Rencana lengkapnya ada di §6.

---

## 1. Bug yang ditemukan selama audit

Ini bukan sekadar "kode tak terpakai". Masing-masing berdampak ke pengguna atau operasional.

### B-1. Install baru (database kosong) gagal start — 🔴 Tinggi
- **Lokasi:** `server/db/connection.js:72-74`
- **Masalah:** `migrateColumns()` menjalankan `ALTER TABLE workspaces ADD COLUMN my_tasks_label`. Padahal tabel `workspaces` **tidak dibuat di DDL mana pun** (`schema.sql`, `roles.sql`, `perdin.sql`, maupun `connection.js`). Tabel itu hanya ada di database produksi lama.
- **Bukti:** database baru dibuat dari ketiga file SQL, lalu perintah ALTER dijalankan → `no such table: workspaces`.
- **Dampak:** developer baru, CI, atau pemulihan bencana dari database kosong akan crash saat start.
- **Perbaikan:** hapus blok ALTER itu bersama router `workspaces.js` (lihat §2.2). Kalau masih dipakai, tambahkan `CREATE TABLE IF NOT EXISTS workspaces` sebelum ALTER.
- **Masalah kedua (schema drift):** `schema.sql:93-99` mendefinisikan `task_assignees.task_id` → `REFERENCES tasks(id)` (tabel lama). Database lokal dan produksi justru memakai `REFERENCES pm_tasks(id)`, dan tidak ada migrasi di kode yang mengubahnya. Artinya database pernah diubah manual. Di install baru dengan `foreign_keys = ON`, menambah assignee ke tugas PM akan gagal karena FK.
- **Pelajaran:** skema produksi saat ini **tidak bisa direproduksi dari kode**. Lihat rekomendasi migrasi bernomor di §6.

### B-2. Pengingat deadline tidak pernah terkirim untuk tugas PM — 🔴 Tinggi
- **Lokasi:** `server/jobs/deadline-notifier.js:13-28`, dijadwalkan tiap jam di `server/index.js:34-40`
- **Masalah:** job membaca tabel lama `workspace_tasks` (0 baris di DB lokal). Tugas yang sebenarnya dipakai ada di `pm_tasks` (598 baris). Tautan notifikasinya juga `/workspace/<id>/tasks`, format yang tidak dikenali router hash client (`#nav:...`).
- **Dampak:** preferensi "Ingatkan H-1/H-3/H-7" di profil anggota tidak berfungsi sama sekali.
- **Masalah tambahan:** pengecekan duplikat mencari link `/workspace/<id>/tasks` (`:47-56`, `:79-88`), padahal notifikasi dibuat dengan link `workspaces:<id>:task:<tid>` (`:66`, `:95`). Akibatnya pengecekan tidak pernah cocok. Begitu job diarahkan ke tabel yang benar, tugas terlambat akan mengirim notifikasi **tiap jam** dan tiap restart.
- **Perbaikan:**
  - arahkan query ke `pm_tasks` (kolom `due_date`, `status`, `assignee_id`)
  - pakai satu konstanta link yang sama untuk membuat notifikasi dan untuk mengecek duplikat
  - tambahkan uji di smoke test

### B-5. Restore database dari shell baru memanggil endpoint yang tidak ada — 🟠 Sedang
- **Lokasi:** `client/src/ui/SettingsView.jsx:126`
- **Masalah:** shell baru memanggil `POST /api/admin/import-database`, padahal server hanya punya `/api/admin/restore-database` (`server/routes/admin.js:78`). Shell klasik (`pages/SettingsPage.jsx:350`) sudah benar.
- **Dampak:** admin di tampilan default (shell baru) tidak bisa memulihkan database. Ini justru fitur yang dibutuhkan saat darurat.
- **Perbaikan:** pindahkan backup, restore, dan ekspor ke `api.js` (`api.backupDb`, `api.restoreDb`, `api.exportData`) supaya kedua shell memakai satu jalur. Perbaiki juga restore-nya sendiri (lihat S-11).

### B-3. Edit komentar tugas PM menulis ke tabel yang salah — 🟠 Sedang
- **Lokasi:** `server/routes/pm-workspace.js:689-698`
- **Masalah:** route `PATCH /api/pm/comments/:id` menjalankan `UPDATE workspace_task_comments`, padahal insert dan delete memakai `pm_task_comments`. Kolomnya juga beda (`content` vs `text`).
- **Dampak:** saat ini belum terasa karena `api.updatePMTaskComment` tidak dipanggil dari UI mana pun. Begitu tombol "edit komentar" dibuat, perubahan akan diam-diam hilang (respons tetap `success: true`).
- **Perbaikan:** ganti ke `UPDATE pm_task_comments`, lalu periksa `changes` dan balas 404 kalau 0.

### B-4. Fitur Perdin Fase 2 sudah ada di server tetapi belum ada tombolnya di UI — 🟠 Sedang
- **Lokasi:** `client/src/api.js:75, 95, 114`
- **Masalah:** tiga metode API Perdin tidak dipanggil dari halaman mana pun:
  - `perdinDelete`: hapus draft
  - `perdinBooking`: catat pemesanan per baris biaya
  - `perdinRekapCsvUrl`: ekspor CSV rekap/Finance
- **Dampak:** butir AC di brief ("Finance bisa melihat daftar transfer…", "export mengikuti izin pengguna") belum bisa diuji lewat UI.
- **Perbaikan:**
  - tambahkan tombol "Hapus draft" di `PerdinDetailPage` (hanya untuk pembuat, status draft)
  - form booking di baris biaya untuk HCGA
  - tombol "Unduh CSV" di `PerdinListPage` untuk pemegang izin `perdin.export`

---

## 2. Dead code

Ditemukan dengan dua cara: (a) graf import yang ditelusuri dari `server/index.js` dan `client/src/main.jsx`, (b) pencarian setiap nama export, metode `api.js`, dan nama tabel di seluruh kode. Semua kandidat sudah dicek ulang dengan grep.

### 2.1 File server yang tidak pernah di-import (aman dihapus)

| File | Baris | Keterangan |
|---|---:|---|
| `server/db/index.js` | 37 | Barrel lama. Meng-import `./spaces.js` dan `./goals.js` yang **sudah tidak ada**, jadi akan crash kalau di-import. |
| `server/db/tasks.js` | 201 | CRUD model task lama. Juga meng-import `./spaces.js` yang hilang. |
| `server/middleware/guards.js` | 46 | `canManageOkrList`/`guardOkrList`/`canEditKr` untuk model lists lama; meng-import `../db/spaces.js` yang hilang. |
| `server/db/seed-okr.js` | 215 | Seeder OKR model lama; tidak dipanggil. |
| `server/utils/password.js` | 12 | `hashPassword`/`verifyPassword` tidak dipakai; login memakai `bcryptjs` langsung. |
| `server/scripts/set-password.js` | 12 | Duplikat `set-password.mjs`. Pertahankan salah satu saja. |
| `server/scripts/import-okr-yearly.js`, `import-okr-yearly-v2.js` | 353 | Skrip impor sekali-pakai OKR 2026 dengan mapping ID anggota yang di-hardcode. Pindahkan ke arsip atau hapus. |

> Skrip lain di `server/scripts/` (`smoke-test.js`, `perdin-smoke.js`, `seed-perdin-kutim.js`, `impor-perdin-v11.js`, `seed-panduan-perdin.js`, `check-missing-attachments.js`) memang entrypoint mandiri, **bukan** dead code.

### 2.2 Router & fungsi server yang mati

| Lokasi | Keterangan |
|---|---|
| `server/routes/workspaces.js` (497 baris) + mount di `app.js:15` | Semua endpoint `/api/workspaces/*` tidak dipanggil client. Sudah diganti `pm-workspace.js`. Memakai tabel `workspaces` yang tidak punya DDL (lihat B-1). |
| `server/db/connection.js:712-751` `migrateOkrFolders()` | Didefinisikan tapi tidak pernah dipanggil. Bekerja di tabel lama `spaces/folders/lists/goals`. |
| `server/db/perdin.js:319` `ubahStatus` | Tidak dipakai; transisi status ditangani langsung di `routes/perdin.js`. |
| `server/db/roles.js` `createPermission`, `hasPermission` | Tidak dipakai (izin dicek lewat `punyaIzin`). |
| `server/db/systemConfig.js` `getConfig` | Tidak dipakai. |
| `server/db/members.js` `getDivision` | Tidak dipakai. |
| `server/lib/cetak-html.js` `tutupPeramban` | Tidak dipakai. Ini berarti instance Chromium tidak pernah ditutup saat shutdown. Lebih baik dipasang di handler `SIGTERM` daripada dihapus (lihat §5). |
| `server/lib/pdf-sederhana.js` `UKURAN_A4` | Konstanta tak terpakai. |
| `server/services/okr-dashboard.js` `statusDariPersen` | Tidak dipakai. |
| `server/services/perdin-workflow.js` `STATUS_FINAL`, `TAHAP_APPROVAL` | Diekspor tapi tak dipakai di luar file maupun di dalamnya. |
| `server/config.js` `C_FLAME`, `DEFAULT_STATUSES` | Sisa model task lama. |
| `server/utils.js` `fmtDate` | Tidak dipakai. |

### 2.3 Tabel database yang mati

Tabel berikut dibuat oleh `schema.sql` tetapi tidak dibaca atau ditulis oleh kode aplikasi (hanya oleh `seed.js` atau tidak sama sekali):

| Kelompok | Tabel | Diganti oleh |
|---|---|---|
| Model "ClickUp" lama | `spaces`, `folders`, `lists`, `list_members`, `tasks`, `comments`, `goals`, `goal_members`, `goal_comments` | `okr_*` dan `pm_*` |
| Workspace generasi 1 | `project_workspaces`, `workspace_members`, `workspace_categories`, `workspace_lists`, `workspace_tasks`, `workspace_task_comments`, `workspace_task_attachments`, `workspaces` | `pm_*` |
| DM generasi 1 | `direct_messages` | `dm_conversations` + `dm_messages` |

Pengecualian yang **masih dibaca**:
- `task_assignees`: **aktif dipakai** sebagai tabel assignee tugas PM (`routes/pm-workspace.js:407-583`, 594 baris data). Namanya menyesatkan, dan FK-nya di `schema.sql` salah (lihat B-1). Saat bersih-bersih, ganti nama menjadi `pm_task_assignees` dengan FK ke `pm_tasks`.
- `automations`: dibaca `routes/admin.js` untuk statistik.

**Rekomendasi:**
1. Hapus dulu kode yang memakai tabel-tabel ini.
2. Hapus DDL-nya dari `schema.sql` dan `seed.js`.
3. Untuk produksi, buat migrasi sekali jalan `DROP TABLE IF EXISTS …` **setelah** backup.

Data lama di DB lokal: `lists` 52, `goals` 7, `workspace_task_comments` 1. Ekspor ke arsip dulu kalau masih ingin disimpan.

### 2.4 Client: export & metode API tak terpakai

Semua file client terjangkau dari `main.jsx`. Yang mati ada di level export:

| Lokasi | Nama |
|---|---|
| `client/src/constants.js` | `PERFORMER_STATUS`, `OKR_TYPES`, `CAPPING_OPTIONS`, `MONITORING_STATUS`, `APPROVAL_STATUS` |
| `client/src/components/UI.jsx:529-531` | `useFormLabel` |
| `client/src/lib/tenggat.js` | `hariTerlambat` |
| `client/src/ui/charts.jsx` | `DonutChart` |
| `client/src/ui/kit.jsx` | `TModal` (shell baru memakai `TDrawer`) |
| `client/src/ui/tokens.js` | `initials` (duplikat `initialsOf` di `UI.jsx`) |
| `client/src/utils/alert.js` | `showInfo`, `showAlert` |

**Metode `client/src/api.js` yang tidak dipanggil dari mana pun (34):**
- Workspace generasi 1 (ikut dihapus bersama router-nya): `getWorkspaces`, `createWorkspace`, `updateWorkspace`, `deleteWorkspace`, `getWorkspaceTasks`, `getWorkspaceKeyResults`, `createWorkspaceTask`, `updateWorkspaceTask`, `deleteWorkspaceTask`, `getTaskComments`, `addTaskComment`, `deleteTaskComment`, `getTaskAttachments`, `addTaskAttachment`, `deleteTaskAttachment`
- Pembungkus `/api/attachments` yang tidak dipakai (route-nya tetap dipakai editor halaman lewat URL langsung): `deleteAttachment`, `downloadAttachment`
- Lainnya: `addSystemConfig`, `deleteSystemConfig`, `getSystemConfigByCategory`, `deleteDMMessage`, `deleteNotification`, `getActivePeriod`, `getMyPMTasks`, `getPage`, `getPublicPages`, `getRole`, `updatePMTaskComment`, `updateYearlyObjective`
- Perdin: `perdinDelete`, `perdinBooking`, `perdinRekapCsvUrl` — **bukan dead code** (dipakai UI sejak 2.6.0; catatan awal audit per 2.2.0 sudah usang)

Untuk metode "lainnya", putuskan per kasus. Hapus kalau memang tidak direncanakan. Kalau endpoint server-nya juga tak dipakai, hapus keduanya.

### 2.5 Isi repo yang membebani

| Temuan | Ukuran | Saran |
|---|---|---|
| 7 PDF panduan tersimpan **dua kali**: `docs/*.pdf` dan `client/public/panduan/*.pdf` | ±8,6 MB × 2 | Simpan satu sumber (`client/public/panduan/`). Di `docs/` cukup tautan. |
| `design/mockups/*.png`, `design/_parity-out/*.txt` | ±27 MB folder | Hasil eksplorasi desain. Pindah ke Drive atau Git LFS. |
| `yarn.lock` **dan** `package-lock.json` di root | — | Proyek memakai npm (`install:all`). Hapus `yarn.lock` supaya tidak ada dua sumber versi. |
| `SECURITY-AUDIT.md` **dan** `SECURITY_AUDIT.md`, `COMPLETION_REPORT.md`, `SUMMARY.md` | 1.187 baris | Laporan sekali jadi. Gabungkan yang masih relevan ke `docs/`, sisanya arsip. Root cukup README, CHANGELOG, DEPLOY, DEVELOPMENT. |
| `.gitignore` berisi `client/src/App.jsx.bak` dan `MasterOKRPage.jsx.bak` secara eksplisit, plus `client/dist/` dua kali | — | Rapikan; pola `*.bak` sudah mencakup. |

### 2.6 Estimasi penghematan

| Kategori | Baris |
|---|---:|
| File server mati (§2.1) | ±880 |
| `routes/workspaces.js` + `migrateOkrFolders` | ±540 |
| Fungsi/konstanta mati server | ±120 |
| Metode `api.js` mati | ±70 |
| DDL tabel mati di `schema.sql` + bagian `seed.js` | ±300 |
| **Total** | **±1.900 baris** |

Belum termasuk penyatuan dua generasi UI (§4), yang potensinya jauh lebih besar.

---

## 3. Keamanan

> Dokumen `SECURITY-AUDIT.md` dan `SECURITY_AUDIT.md` di root sudah tidak akurat. Beberapa klaimnya, yaitu "tidak ada eksekusi perintah", "tidak ada eskalasi hak", dan "tidak ada IDOR", kini terbantah oleh temuan di bawah. Setelah bagian ini dikerjakan, ganti kedua file itu dengan satu `docs/SECURITY.md`.

Temuan S-1 sampai S-4 sudah saya cek ulang langsung di kode.

### Kritis: perbaiki sebelum fitur lain

| # | Temuan | Lokasi | Perbaikan |
|---|---|---|---|
| **S-1** | **Path traversal di lampiran lama.** `GET` dan `DELETE /api/attachments/:filename` menjalankan `path.join(uploadsDir, req.params.filename)` tanpa memastikan hasilnya tetap di dalam folder uploads. Express men-decode `%2F`, jadi pengguna yang login bisa **mengunduh file database** (berisi hash password dan session ID aktif) atau **menghapus file apa pun** yang bisa ditulis proses. | `server/routes/attachments.js:84-108` | Router ini **masih dipakai** editor halaman untuk upload gambar (`PageEditor.jsx:693`, `PageControlUI.jsx:701`), jadi jangan dicabut. Pakai `path.basename()` lalu cek `resolved.startsWith(uploadsDir + path.sep)`. Untuk `DELETE`, batasi ke pemilik atau editor halaman. Cek juga apakah nginx atau Cloudflare meneruskan `%2F`. |
| **S-2** | **Session ID bisa ditebak.** `uid()` = `Math.random().toString(36).slice(2,9)`: 7 karakter, ±36 bit, dari generator acak yang bukan kriptografis. Ke-274 sesi di DB lokal semuanya 7 karakter. | `server/utils.js:1`, `server/db/sessions.js:9` | `crypto.randomBytes(32).toString("base64url")`. Setelah deploy, hapus semua sesi (`DELETE FROM sessions`) supaya semua orang login ulang. |
| **S-3** | **Eskalasi hak lewat edit anggota.** Pemegang `is_hr` atau izin `team.edit` bisa `PATCH role: "helpdesk"` (termasuk untuk dirinya sendiri) dan bisa mengganti password siapa pun, admin sekalipun. Helpdesk melewati semua pengecekan izin. | `server/routes/members.js:129-175` | `role`, `is_hr`, dan `password` milik anggota lain hanya boleh diubah admin. Larang mengubah role diri sendiri. Penjaga `aktorAdmin` (baris 136) sudah ada, tinggal diperluas ke kolom-kolom ini. |
| **S-4** | **Server bisa dimatikan tanpa login.** Kalau login dikirim dengan `password` berupa angka, `bcrypt.compare` melempar error di dalam handler async. Express 4 tidak menangkapnya, dan karena tidak ada handler `unhandledRejection`, proses Node langsung berhenti. Restart juga mengosongkan rate-limit login yang disimpan di memori. `change-password` punya celah yang sama. | `server/routes/session.js:68, 185`, `server/index.js` | Validasi `typeof password === "string"`. Bungkus semua handler async dengan helper seperti `tangani()` di `routes/perdin.js:37`. Tambahkan `process.on("unhandledRejection", log)`. |

### Tinggi

| # | Temuan | Lokasi | Perbaikan |
|---|---|---|---|
| S-5 | **Stored XSS di origin aplikasi.** (a) Halaman cetak Perdin menyisipkan judul, deskripsi, dan nama peserta tanpa escape, disajikan sebagai `text/html`, lalu dirender Chromium `--no-sandbox` yang membawa cookie pengguna. (b) Lampiran DM disajikan `inline` dengan MIME kiriman client, sehingga SVG bisa menjalankan skrip. (c) HTML halaman Page Control tidak disanitasi di server, dan filter client masih berupa daftar hitam. | `routes/perdin.js:1308-1375`, `lib/cetak-html.js:28-38`, `routes/direct-messages.js:258-264`, `routes/pages.js:399-408, 482-490`, `client/src/lib/pageContent.jsx:5-25` | Pasang fungsi `esc()` di template cetak. Lampiran DM: tentukan MIME dari ekstensi file, dan hanya png/jpg/webp yang boleh `inline` (tolak SVG). Halaman: sanitasi dengan `sanitize-html` saat simpan, memakai daftar izin (allowlist). |
| S-6 | **Non-anggota bisa menulis di workspace PM publik.** `requireListAccess`, `requireTaskAccess`, dan `requireCategoryAccess` mengabaikan `readOnly`. Hanya `requireWorkspaceAccess` (`:67`) yang mengeceknya. | `server/middleware/pm-access.js:128-190` | Satu helper `tolakJikaReadOnly(access, req)` yang dipanggil semua penjaga. |
| S-7 | **Router `workspaces.js` lama tanpa cek kepemilikan.** `DELETE /api/workspaces/:id/tasks/:taskId` menghapus tugas apa pun. | `server/routes/workspaces.js:379-382` | Cabut router ini (dead code, §2.2). |
| S-8 | **Impersonasi terlalu luas.** Helpdesk bisa menyamar sebagai admin. Penyamaran tidak dicatat di activity log dan sesinya berlaku penuh 30 hari. | `routes/session.js:139` | Larang menyamar sebagai admin, catat ke `activity_log`, dan batasi sesi impersonasi 1 jam. |
| S-9 | **Konfigurasi terbuka untuk semua yang login.** `GET /api/system-config` mengembalikan semua kategori, termasuk `perdin.final_approver_ids`. | `server/db/systemConfig.js:8` | Saring per kategori berdasarkan izin. |
| S-10 | **Daftar anggota dan divisi tanpa login.** `GET /api/members` dan `/api/divisions` bisa diakses publik (email sudah di-null, tapi nama dan peran tetap terbuka). | `routes/members.js:71, 300` | Pasang `requireAuth`. Kalau dashboard publik membutuhkannya, buat endpoint publik khusus yang hanya mengembalikan field minimum. |
| S-11 | **Restore DB tidak aman dan ada dua versi.** File DB live ditimpa sementara file `-wal` masih ada dan koneksi masih terbuka. Path di-hardcode, dan versi di `settings.js` me-resolve ke `/app/db` (salah folder di produksi). Restore cukup memakai izin `data_privacy.backup` yang bisa diberikan ke level jabatan mana pun. | `routes/admin.js:78-131`, `routes/settings.js:106+` | Satu implementasi saja. Tutup koneksi, salin ke file sementara, jalankan `PRAGMA integrity_check`, ganti file, lalu restart proses. Batasi hanya untuk admin. |

### Sedang & rendah

- **Sesi** (`session.js:161-191`):
  - TTL tetap 30 hari tanpa batas idle.
  - Ganti password tidak mencabut sesi lain.
  - Password minimum 6 karakter.
- **Rate limit login bisa dipalsukan:** `TRUST_PROXY: "4"` (`docker-compose.prod.yml:27`) kemungkinan lebih besar dari jumlah hop sebenarnya (Cloudflare → nginx). Ini membuat `X-Forwarded-For` bisa dipalsukan. Cek jumlah hop riil.
- **CSV formula injection:** `sel()` di `routes/perdin.js:196-199` belum menetralkan awalan `= + - @`. Ini relevan karena file CSV Finance dibuka di Excel.
- **Nama file tidak di-escape** di halaman error lampiran PM (`pm-attachments.js:38, 174`).
- **Pesan error ke client:** sekitar 20 handler mengembalikan `e.message` mentah. `pm-workspace.js:455` me-log seluruh `req.body`.
- **Direct message** (`direct-messages.js:140-167, 293-317`):
  - Membuat percakapan tidak mengecek apakah peserta benar-benar ada.
  - Route kirim dan lampiran tidak memakai izin `direct_messages` seperti route GET.
  - Menghapus percakapan ikut menghapus pesan pihak lain, dan file lampirannya tertinggal di disk.
- **Halaman publik:** `GET /api/public/pages/:slug` tidak mengecek `deleted_at`, jadi halaman yang sudah masuk tong sampah tetap tampil publik (`pages.js:128`).

### Status butir di SECURITY-AUDIT lama

| Butir | Status |
|---|---|
| Rate limit login | Ada, tetapi di memori (hilang saat crash) dan IP-nya bisa dipalsukan |
| Flag cookie (`secure`, `SameSite=Lax`) | ✅ Sudah |
| Timeout sesi idle | ❌ Belum |
| CSRF | Tanpa token, sebagian besar tertutup oleh SameSite=Lax + CORS allowlist + body JSON |
| Sanitasi input/HTML | ❌ Belum |
| Validasi MIME | Sebagian: PM, DM, dan Perdin pakai whitelist ekstensi; `attachments.js` lama dan penyajian DM belum |
| Audit log | Sebagian: login dan logout tercatat; gagal login dan impersonasi belum |

---

## 4. Efisiensi kode

### 4.1 Dua generasi UI hidup berdampingan, sumber duplikasi terbesar

Shell dipilih dari `?design=` atau setelan server `ui_design` (bawaan `fresh`) (`App.jsx:84-87, 549-551`). Shell klasik **belum bisa dihapus**, karena:
- PDF raport OKR dirender server lewat `/?design=classic&cetak=1#raport-okr` (`server/services/okr-raport.js:350`).
- Shell baru masih memuat beberapa halaman klasik secara langsung: Perdin, Laporan OKR, Activity Log, Role Management, Master OKR, Team, Periode OKR, System Config.

| Fitur | Klasik | Baru | Baris (klasik / baru) |
|---|---|---|---:|
| Pesan | `pages/DirectMessagesPage.jsx` | `ui/MessagesPage.jsx` | 658 / 360 |
| Monitoring OKR | `pages/OKRMonitoringPage.jsx` | `ui/OkrMonitoring.jsx` | 806 / 635 |
| Detail workspace | `pages/PMWorkspaceDetailPage.jsx` | `ui/WorkspacePage.jsx` | 2.323 / 1.421 |
| Pengaturan | `pages/SettingsPage.jsx` | `ui/SettingsView.jsx` | 1.073 / 714 |
| Dashboard | `pages/DashboardPage.jsx` | di dalam `ui/AppShell.jsx:512-848` | 1.167 / ±336 |
| Daftar workspace | `pages/PMWorkspacesPage.jsx` | di dalam `ui/AppShell.jsx:854-970` | 920 / ±116 |
| Komponen dasar | `components/UI.jsx` (palet `C`) | `ui/kit.jsx` (prop `t`) | 660 / 826 |
| Token warna | `theme.js` + `constants.js` | `ui/tokens.js` | 240 / 134 |

Perilakunya pun sudah mulai berbeda:
- Hapus semua pesan hanya ada di klasik.
- Kelola anggota workspace hanya ada di shell baru.
- Restore DB di shell baru rusak (B-5).

Setiap fitur baru harus dikerjakan dua kali, atau salah satu shell ketinggalan.

**Saran:** tetapkan shell baru sebagai satu-satunya target (rencana di §6, Fase C).

### 4.2 Polling: biaya terbesar yang terus berjalan

| Lokasi | Interval | Yang diambil |
|---|---|---|
| `App.jsx:418-430` | **5 dtk** | notifikasi + jumlah belum dibaca + percakapan DM (3 request). **Tetap jalan di shell baru.** |
| `ui/AppShell.jsx:325` | 15 dtk | percakapan DM (duplikat) |
| `ui/Shell.jsx:178` | 60 dtk | jumlah belum dibaca (duplikat) |
| `ui/MessagesPage.jsx:74`, `pages/DirectMessagesPage.jsx:55` | 5 dtk | pesan percakapan aktif |
| `components/DMChatPopup.jsx:43` | 4 dtk | pesan popup |
| `pages/PMWorkspaceDetailPage.jsx:73` | 5 dtk | 100 notifikasi |

Tidak ada satu pun yang berhenti saat tab tidak aktif (tidak ada `visibilitychange` di `client/src`). Karena `setNotifications` selalu menerima array baru, **seluruh pohon `AppShell` di-render ulang tiap 5 detik**.

Di sisi server, biaya tiap putaran polling:
- `requireAuth` membaca sesi dua kali (`auth.js:11, 17`), dan statement-nya di-prepare ulang setiap kali.
- `GET /api/dm-conversations` **menulis** ke database setiap kali dipanggil (`markDelivered`, `direct-messages.js:134`) dan menjalankan tiga subquery per percakapan.
- Endpoint pesan tanpa paginasi dan menjalankan 2 UPDATE per poll (`:183-195`).

Dengan 42 anggota yang membuka 1–2 tab, itu kira-kira **25–50 request per detik** sepanjang jam kerja, hanya untuk polling.

**Saran:**
1. Satu hook `usePolling(fn, ms)` yang berhenti saat `document.hidden` dan memakai backoff.
2. Satu sumber data notifikasi/DM bersama (context) untuk App, AppShell, dan Shell. Jalankan polling `App.jsx` hanya untuk shell klasik.
3. Server:
   - `requireAuth` cukup membaca sesi sekali
   - prepared statement diangkat ke level modul
   - kursor `since` di endpoint pesan dan notifikasi
   - `markDelivered` hanya dijalankan kalau ada pesan baru
4. Jangka menengah: Server-Sent Events untuk notifikasi dan DM. Bisa dengan Express biasa, tanpa library tambahan.

### 4.3 Bundle client

Diukur dari build `client/dist` yang ada:
- Muatan awal setelah login: **±635 KB mentah / 180 KB gzip**.
- Chunk terbesar: `vendor-react` 142 KB, `AppShell` 130 KB, `index` 85 KB, `vendor` 79 KB (berisi sweetalert2), `PageControlUI` 68 KB.

Shell klasik dan `SettingsView` sudah memakai `React.lazy`. **`AppShell` belum**: ia meng-import langsung Perdin, Laporan OKR, Activity Log, ThemePanel, WorkspacePage, MessagesPage, SettingsView, OkrMonitoring, dan PagesAdmin (`ui/AppShell.jsx:7-30`).

**Saran:** bungkus halaman-halaman itu dengan `React.lazy`. Perkiraan muatan awal turun ±40%.

### 4.4 Komponen raksasa & render

| File | Baris | Titik pecah alami |
|---|---:|---|
| `pages/PMWorkspaceDetailPage.jsx` | 2.323 | 37 `useState`, 0 `useMemo`, 255 inline style. Pecah jadi header, daftar tugas, panel kanan, dan 7 modal (1194–2323). |
| `components/PageEditor.jsx` | 1.594 | Hook `useImageControls` (258–676), dialog tautan/tombol (742–805), dan data `BLOK_SIAP`/`IKON` ke file data (17–113). |
| `ui/WorkspacePage.jsx` | 1.421 | `tasks.filter(visible)` dipanggil 4× per render (`:641-697`), plus filter per kategori/list O(list × tugas) (`:725, 770`). Satu `useMemo` map `tasksByList` cukup. |
| `App.jsx` | 1.385 | Ekstrak `ClassicShell` (680–1265) dan hook `useNotifications`. |
| `pages/MasterOKRPage.jsx` | 1.341 | Tabel KR (419–540) dan 6 modal (541–1341). |
| `ui/AppShell.jsx` | 1.229 | `DashboardView` (512–848), `WorkspaceList` (854–970), hook DM popup, dan hook router hash. |
| `server/routes/perdin.js` | 1.495 | Pindahkan template cetak (1358+) ke `lib/`, CSV ke `services/perdin-ekspor.js`, dan handler per tahap ke file terpisah. |

### 4.5 Duplikasi di server yang layak diekstrak

| Pola | Jumlah | Helper usulan |
|---|---:|---|
| Cek `is_admin \|\| role === "helpdesk"` ditulis ulang | ±24 | `isAdminLike(user)` di `middleware/auth.js` |
| `UPDATE … SET ${updates.join(", ")}` dinamis | ±20 | `buildUpdate(table, allowedCols, body)` |
| ID dari `Date.now()+Math.random` + 3 implementasi `uid` | 23 + 3 | `newId(prefix)` berbasis `crypto.randomUUID()`, sekaligus menutup S-2 |
| Konfigurasi multer dengan whitelist duplikat | 5 | `makeUpload({ dir, exts, maxMb })` |
| Query cek peserta DM | 4 | middleware `requireConversationMember` |
| Implementasi restore DB | 2 | satu `services/db-restore.js` |
| Handler async tanpa pembungkus error | hampir semua route non-Perdin | `tangani()` dari `perdin.js:37` dipindah ke `utils` |

### 4.6 Transaksi & indeks

- **Penulisan multi-langkah tanpa `db.transaction`:**
  - PATCH tugas PM + assignee (`pm-workspace.js:552-610`)
  - simpan versi + update halaman (`pages.js:508-513`)
  - ganti nama dan hapus kategori halaman (`pages.js:226-227, 258-259`)
- **Indeks yang belum ada:**
  - `task_assignees(member_id)`
  - `okr_kr_assignees(member_id)`
  - `travel_payments(request_id)`
  - `travel_attachments(request_id)`
  - `dm_messages(conversation_id, created_at)`
  - `notifications(user_id, created_at)`

  Data masih kecil, jadi belum terasa. Tapi biayanya hampir nol, dan dua indeks terakhir langsung mengenai jalur polling.
- **Kolom berat di endpoint daftar:** `GET /api/pages` mengembalikan `p.*` termasuk HTML penuh setiap halaman (`pages.js:156`). Untuk daftar, cukup kolom metadata.
- **Notifikasi:** parameter `limit` tidak dibatasi (`-1` = semua), tabelnya tidak pernah dipangkas, dan setiap notifikasi menulis 2 baris `console.log`.

### 4.7 Konsistensi client

- **`fetch` langsung yang melewati `api.js`:** `ui/SettingsView.jsx:85, 126` dan `pages/SettingsPage.jsx:304, 350, 393`.
- **Dialog bawaan browser di tengah sweetalert2:**
  - `window.confirm`/`alert` di `PageControlUI.jsx:250, 263`
  - `window.prompt` di `PerdinDetailPage.jsx:828`
- **Error yang ditelan diam-diam:** sekitar 43 `catch {}` kosong, mis. `App.jsx:377, 412` dan `Shell.jsx:172`.
- **Warna tier performa beda antara dua file:** `constants.js:36-41` vs `ui/RankingPerforma.jsx:8-12`. `PublicDashboard.jsx:21` memakai ambang 100/85/60 hardcode, bukan nilai dari konfigurasi.
- **Warna hardcode terbanyak:** `TeamPage` 39, `ActivityLogPage` 24, `DashboardPage` 20.
- **Fallback `Suspense`** memakai `#f3f5f9`, jadi layar berkedip putih di mode gelap (`App.jsx:655, 664, 672`).
- **`ThemeContext` dilewati oleh `AppShell`**, sehingga state-nya basi di shell baru.
- **Label campur bahasa:** "To Do", "In Progress", "My Tasks" (`PMWorkspaceDetailPage.jsx:490-494`).

---

## 5. Operasional

| Temuan | Lokasi | Saran |
|---|---|---|
| **Deploy tanpa gerbang uji.** Push ke `main` langsung dideploy oleh GitHub Actions. Uji yang ada hanya health check *setelah* deploy (UI 200, API 401). Selain itu ada **mekanisme kedua**: `auto-update.sh` via systemd timer tiap 2 menit. | `.github/workflows/deploy.yml`, `deploy/auto-update.sh` | Pilih satu mekanisme (sarankan Actions). Tambahkan job `test` sebelum `deploy`: `npm ci`, `vite build`, `node scripts/smoke-test.js`, dan `node scripts/perdin-smoke.js` di DB baru. |
| **Backup pra-deploy memakai `cp`** pada SQLite mode WAL yang sedang dipakai, sehingga hasil salinannya bisa tidak konsisten. Tidak ada backup terjadwal (perlu cek cron di host). | `deploy/deploy-vps.sh:24-27` | `sqlite3 nyalaos.sqlite ".backup 'backups/x.sqlite'"` atau `VACUUM INTO`. Tambahkan backup harian dengan retensi 14 hari, dan salinan ke luar VPS. |
| **Migrasi ad-hoc.** Ada 42 `ALTER TABLE` dengan penjaga cek kolom, tanpa `PRAGMA user_version` dan tanpa transaksi. Pembangunan ulang tabel `roles` (`:309-324`) menghapus lalu membuat ulang tabel. Skema produksi sudah menyimpang dari kode (B-1). | `server/db/connection.js` | Folder `server/db/migrations/NNN-nama.sql` + runner kecil berbasis `user_version`, tiap migrasi dalam satu transaksi. Migrasi 001 = skema produksi saat ini (diambil dari `.schema` DB prod). |
| **Tanpa `busy_timeout`.** Hanya WAL dan foreign_keys yang di-set. | `connection.js` | `db.pragma("busy_timeout = 5000")`, penting karena skrip CLI (seed/impor) bisa berjalan bersamaan dengan server. |
| **Tanpa shutdown yang rapi.** Tidak ada handler `SIGTERM`, `db.close()` tidak pernah dipanggil, `tutupPeramban` tidak pernah dipanggil, dan tidak ada handler `unhandledRejection`/`uncaughtException`. | `server/index.js` | Satu blok `shutdown()` yang menutup server HTTP, Chromium, dan DB. |
| **Job di dalam proses.** Deadline notifier berjalan tiap jam dan tiap start, SLA Perdin pukul 07:00, semua lewat `setInterval` tanpa lock. Ada `mem_limit: 420m`. | `server/index.js:34-55` | Cukup untuk 1 instance. Tambahkan log hasil job dan tabel `job_runs` sederhana supaya kegagalan terlihat. |
| **PDF di jalur request.** Tidak ada batas concurrency Chromium, dan dua panggilan pertama yang bersamaan masing-masing meluncurkan browser. Kirim raport massal berjalan sinkron dalam satu request HTTP. | `lib/cetak-html.js:25-40`, `routes/okr.js:733`, `services/okr-raport.js:331-424` | Semaphore 1–2 slot di sekitar Chromium. Kirim massal jadi job latar dengan status yang bisa dipantau. |
| **Versi Node tidak dipatok.** Docker memakai Node 20, mesin lokal Node 26. Modul native `better-sqlite3` jadi gagal dimuat di lokal (`NODE_MODULE_VERSION` tidak cocok). | root | Tambahkan `.nvmrc` (`20`) dan `"engines"` di `package.json`. |
| **Log hanya `console`** (144 `console.log` di server). | — | Logger kecil berlevel (cukup `pino`), tanpa mencetak `req.body`. |
| **Dependensi client tua.** `lucide-react` 0.263 (caret di versi 0.x mengunci semua pembaruan), `vite` 4.5 (sudah EOL), `@vitejs/plugin-react` 4.7. | `client/package.json` | Naikkan `vite` + plugin bertahap (5 → 6). `lucide-react` dinaikkan sekali sambil cek ikon yang berganti nama (dipakai di 36 file). |

---

## 6. Rekomendasi ke depan

Urutannya dipilih supaya tiap fase mengurangi risiko untuk fase berikutnya. Estimasi untuk 1 developer.

### Fase A: Tutup celah (1–2 hari) ✅ selesai di 2.2.1 (24 Nov 2026)

> Selesai dikerjakan:
> - S-1 sampai S-6
> - escape CSV Perdin
> - halaman publik di tong sampah tidak lagi tampil
> - reset/ganti password mencabut sesi lain
>
> Uji di salinan DB lokal (Node 20):
> - 23 skenario keamanan lulus (jumlah pemeriksaan per skrip saat ini; "37" pada draf awal menghitung juga asersi berulang)
> - `smoke-test.js` lulus 9/9
> - `perdin-smoke.js` lulus 59/60; satu yang gagal adalah PDF, karena Chromium tidak ada di `/usr/bin` laptop. Dengan `CHROME_PATH` ke Chrome lokal, PDF terbit normal.
> - Sanitasi tidak mengubah teks maupun struktur 17 halaman yang sudah tersimpan, baik di server maupun di klien.


1. S-1 path traversal: cek containment di `routes/attachments.js`; `DELETE` hanya untuk pemilik atau editor.
2. S-2 session ID kripto, lalu hapus semua sesi.
3. S-3 batasi PATCH `role`/`is_hr`/`password` hanya untuk admin; larang ubah diri sendiri.
4. S-4 validasi tipe input login, pembungkus async, handler `unhandledRejection`.
5. S-5 escape template cetak Perdin, sajikan lampiran DM dengan aman, sanitasi HTML halaman di server.
6. S-6 `readOnly` di semua penjaga PM.
7. Rilis sebagai **2.2.1 (security)**. Umumkan bahwa semua pengguna perlu login ulang.

### Fase B: Bug & fondasi rilis (3–5 hari) ✅ selesai di 2.3.0

> Selesai dikerjakan:
> - B-1 sampai B-5
> - migrasi bernomor 001–002
> - gerbang CI dengan job `uji` (3 smoke test di DB kosong)
> - backup online harian beserta timer
> - restore bertahap
> - `busy_timeout`, shutdown rapi, `.nvmrc`/`engines`
>
> Temuan tambahan yang juga diperbaiki:
> - konfirmasi Perdin yang tidak bisa dibatalkan
> - backup/restore UI yang bergantung pada CLI `sqlite3` (tidak ada di image produksi)
>
> Sisa langkah di VPS: pasang `nyala-backup.timer`, matikan `nyala-autoupdate.timer`, isi `BACKUP_REMOTE` (DEPLOY.md §6).
1. B-1 sampai B-5.
2. **Migrasi bernomor** + migrasi 001 dari skema produksi. Uji: DB kosong → start → smoke test lulus.
3. **Gerbang CI:** build + smoke test + perdin-smoke sebelum deploy. Matikan `auto-update.sh`.
4. Backup `.backup` harian + salinan ke luar VPS. Uji restore sekali sampai berhasil.
5. `.nvmrc`, `engines`, `busy_timeout`, shutdown yang rapi.

### Fase C: Satu shell (2–3 minggu) 🟡 tahap 1 selesai di 2.4.0

> Selesai:
> - butir 1 (raport PDF lepas dari shell klasik)
> - butir 3 (paritas: OKR tahunan diperbaiki; "hapus semua pesan" sengaja tidak dibawa)
> - butir 5 (`React.lazy`)
> - sebagian butir 4: shell klasik, 7 halaman duplikat, `ThemeContext`, dan polling `App.jsx` dihapus (±8.400 baris)
>
> **Tahap 2 (2.5.0, pendekatan adapter):**
> - palet `C` dan `--c-*` diturunkan dari `ui/tokens.js`
> - varian oranye dan menu Tema & Desain dihapus
> - kelas `.ui-*` diselaraskan dengan kit
>
> Hasilnya, satu sumber warna dan tampilan yang seragam di semua halaman.
>
> **Sisa (opsional, bertahap):** ganti pemakaian `Button/Card/Input/...` dari `components/UI.jsx` di 8 halaman dengan `T*` dari `ui/kit.jsx` saat halaman itu disentuh. Setelah tidak ada pemakai, hapus file tersebut.
1. Pindahkan rendering raport PDF ke route cetak khusus yang tidak bergantung pada shell klasik.
2. Port halaman klasik yang masih dipinjam shell baru (Perdin, Laporan OKR, Activity Log, Role, Master OKR, Team) ke `ui/kit.jsx` dan token `t`. Untuk Perdin, sekaligus lengkapi tombol Fase 2 (B-4).
3. Samakan fitur yang hanya ada di salah satu shell (hapus semua pesan, kelola anggota).
4. Hapus `pages/*` duplikat, `components/UI.jsx`, `theme.js` (palet `C`), `ThemeContext`, dan polling di `App.jsx`. Perkiraan berkurang **±7.000 baris**.
5. `React.lazy` untuk semua halaman `AppShell`.

### Fase D: Bersih-bersih & efisiensi (1 minggu, bisa paralel dengan C) 🟢
1. Hapus semua dead code di §2 beserta tabel matinya (lewat migrasi `DROP`, setelah backup).
2. Helper bersama di §4.5. Hasilnya otomatis menutup sebagian temuan keamanan.
3. `usePolling` dengan jeda saat tab tersembunyi, `requireAuth` sekali baca, indeks polling, kursor `since`.
4. Pecah 3 komponen terbesar (`PMWorkspaceDetailPage`, `PageEditor`, `routes/perdin.js`).
5. Rapikan root repo: satu lockfile, satu `SECURITY.md`, PDF panduan satu salinan, aset desain ke luar repo.

### Fase E: Kebiasaan jangka panjang
- **Uji otomatis per modul.** Pola `perdin-smoke.js` (uji API di DB sementara) sudah bagus. Tiru untuk OKR, PM, dan DM, minimal satu skenario per peran. Tambahkan **uji otorisasi negatif** (pengguna X **tidak boleh** melakukan Y), karena sebagian besar temuan audit ini berupa izin yang terlalu longgar.
- **ESLint + Prettier** dengan aturan `no-unused-vars`, `import/no-unused-modules`, dan `react-hooks/exhaustive-deps`, dijalankan di CI. Dead code seperti di §2 akan tertangkap otomatis.
- **Notifikasi real-time lewat SSE** menggantikan polling 5 detik.
- **Pertimbangkan TypeScript** (atau minimal JSDoc + `checkJs`) di `server/` lebih dulu. Bug seperti B-3 (salah nama tabel/kolom) dan B-5 (salah endpoint) adalah jenis yang tertangkap oleh tipe dan kontrak API bersama.
- **Satu aturan di DEVELOPMENT.md:** setiap perubahan skema wajib lewat file migrasi, **tidak pernah** diubah langsung di DB produksi. Ini mencegah drift seperti `task_assignees`.
- **Audit ulang ringan tiap rilis minor:** jalankan skrip graf import dan pencari export tak terpakai yang dipakai untuk dokumen ini (lihat Lampiran).

---

## Lampiran: cara audit ini dibuat & diulang

1. **Graf import.** Telusuri semua `import`/`export … from`/`import()` dari `server/index.js` dan `client/src/main.jsx`. File yang tidak terjangkau dan bukan skrip CLI menjadi kandidat dead code.
2. **Export tak terpakai.** Untuk setiap nama yang diekspor, hitung kemunculannya di file lain (barrel `db/index.js` dikecualikan supaya tidak menutupi pemakaian palsu).
3. **Metode `api.js`.** Setiap key objek `api` dicari di seluruh `client/src` selain `api.js`.
4. **Tabel.** Setiap nama tabel dicari dengan pola `FROM|JOIN|INTO|UPDATE|TABLE <nama>` di kode aplikasi (di luar `seed.js` dan file mati).
5. **Reproduksibilitas skema.** DB kosong dibuat dari `schema.sql` + `roles.sql` + `perdin.sql`, lalu migrasi dari `connection.js` dijalankan.
6. **Tinjauan manual** untuk keamanan, efisiensi, dan duplikasi. Temuan kritis (S-1 sampai S-4, B-5, polling) dicek ulang langsung di baris kodenya.

Yang **tidak** dicakup:
- uji penetrasi terhadap server produksi
- perilaku nginx/Cloudflare terhadap `%2F` dan jumlah hop proxy
- isi DB produksi (yang dipakai hanya DB lokal)
- nilai setelan `ui_design` di produksi
