# Rencana Lanjutan Nyala Workspace (setelah v2.6.0)

> **Untuk siapa:** developer manusia ATAU agen AI (Claude, GPT, dll.) yang melanjutkan pekerjaan
> di repo ini. Ditulis supaya bisa dikerjakan tanpa konteks percakapan sebelumnya.
>
> **Status per:** 24 November 2026 · versi **2.7.0** (Fase D selesai di branch, belum dirilis).
> Versi live produksi saat dokumen ini ditulis: **2.6.0**.
>
> **Dokumen terkait:**
> - [`AUDIT-KODE-2026-11.md`](AUDIT-KODE-2026-11.md) — audit lengkap, alasan di balik setiap temuan. ID temuan (S-1, B-2, dst.) merujuk ke sana.
> - [`../../CHANGELOG.md`](../../CHANGELOG.md) — apa yang sudah berubah per versi (2.2.1–2.6.0).
> - [`../../DEVELOPMENT.md`](../../DEVELOPMENT.md) bagian "Perubahan skema" — aturan migrasi.
> - [`../../DEPLOY.md`](../../DEPLOY.md) §6 & §8 — backup, restore, CI/CD.

---

## 0. Cara memakai dokumen ini (baca dulu)

1. Baca **§2 Aturan kerja** sepenuhnya sebelum mengubah kode. Beberapa aturan mencegah kerusakan data produksi.
2. Pilih **satu kartu tugas** dari §3–§6. Kerjakan berurutan menurut prioritas, kecuali pemilik repo meminta lain.
3. Satu kartu (atau beberapa kartu kecil yang sejenis) = **satu branch + satu PR**. Jangan campur fase.
4. Setiap kartu punya **Kriteria selesai** dan **Cara uji**. Kartu belum selesai sebelum keduanya terpenuhi.
5. Kartu bertanda **🧑 KEPUTUSAN PEMILIK** tidak boleh dikerjakan sebelum pemilik repo memilih opsi. Tanyakan dulu.
6. Kartu bertanda **🖥️ DI VPS** hanya bisa dilakukan pemilik repo (butuh akses server). Jangan coba SSH sendiri.
7. Setelah selesai: perbarui CHANGELOG, naikkan versi, dan **centang kartunya di dokumen ini** (ubah `[ ]` jadi `[x]` dan tulis versi rilisnya).

---

## 1. Kondisi saat ini (ringkas)

| Fase | Isi | Status |
|---|---|---|
| A — Keamanan kritis | S-1 s.d. S-6 (path traversal, session ID, eskalasi HR, crash login, XSS, workspace publik) | ✅ 2.2.1 |
| B — Bug & fondasi rilis | B-1 s.d. B-5, migrasi bernomor, gerbang CI, backup online harian, restore bertahap | ✅ 2.3.0 |
| C1 — Satu shell | Shell klasik & 7 halaman duplikat dihapus, raport PDF mandiri, lazy loading | ✅ 2.4.0 |
| C2 — Satu design system | Palet `C` diturunkan dari `ui/tokens.js`, varian oranye & menu Tema & Desain dihapus | ✅ 2.5.0 |
| Izin semua halaman | Semua menu/tab diatur dari Level & Hak Akses (`IZIN_HALAMAN`), migrasi 003 | ✅ 2.6.0 |
| **D — Bersih-bersih & efisiensi** | dead code, tabel mati, helper bersama, polling, sisa keamanan sedang | 🟡 **D1–D6, D9, D11, D12 sebagian selesai di 2.7.0** |
| C3 — Port komponen (opsional) | 8 halaman dari `components/UI.jsx` ke `ui/kit.jsx` | ⏳ |
| E — Kebiasaan jangka panjang | lint, uji per modul, SSE, tipe | ⏳ |

**Arsitektur singkat**

```
client/ (React 18 + Vite 4, Tailwind 3)
  src/main.jsx → App.jsx (sesi, /login, PublicDashboard, mode cetak raport) → ui/AppShell.jsx (shell utama; layout/sidebar ada di ui/Shell.jsx)
  src/ui/            shell, kit komponen baru (kit.jsx), tokens.js (SUMBER WARNA), halaman baru
  src/pages/         8 halaman yang masih memakai components/UI.jsx (lapisan kompatibilitas)
  src/lib/izin.js    IZIN_HALAMAN: peta halaman → izin (sidebar, routing, tab)
server/ (Node 20, Express 4, better-sqlite3, ESM)
  index.js           start, job latar, shutdown rapi
  app.js             middleware, router, error handler (lib/async-errors.js menangkap async)
  db/connection.js   koneksi tunggal + migrasi baseline (cek-kolom) → db/migrasi.js (bernomor)
  db/migrations/     001–003; tambah di sini untuk SETIAP perubahan skema
  routes/            satu file per area (okr, pm-workspace, perdin, pages, members, ...)
  scripts/           smoke-test, perdin-smoke, keamanan-smoke, fixture-uji, backup-db
deploy/, .github/workflows/deploy.yml   CI (job `uji`) → deploy ke VPS via SSH
```

---

## 2. Aturan kerja (WAJIB)

### 2.1 Lingkungan
- **Node 20.20.2** (lihat `.nvmrc`). Laptop pemilik default-nya Node 26, dan `better-sqlite3` tidak bisa dimuat di sana. Pakai:
  ```bash
  export PATH=$HOME/.nvm/versions/node/v20.20.2/bin:$PATH
  ```
- Bahasa kode: **identifier, komentar, pesan error, dan teks UI berbahasa Indonesia** (`simpanDraf`, `bolehHalaman`, `tolakJikaHanyaBaca`). Ikuti gaya ini.
- Database lokal `server/db/nyalaos.sqlite` adalah **salinan data produksi asli** (42+ anggota, hash password). Jangan di-commit (sudah di `.gitignore`).

### 2.2 Jangan pernah
- ❌ Mengubah skema langsung di database (produksi maupun lokal). Selalu lewat file `server/db/migrations/NNN-*.js` + daftarkan di `migrations/index.js`. Migrasi harus jalan di **DB kosong dan DB produksi**.
- ❌ Mengubah atau menghapus migrasi yang sudah masuk `main`.
- ❌ Menjalankan skrip yang menulis data (`perdin-smoke.js`, `keamanan-smoke.js`, `fixture-uji.js`) terhadap `server/db/nyalaos.sqlite`. Pakai salinan (lihat §2.4).
- ❌ Membuka `server/db/nyalaos.sqlite` dari host **selagi container Docker lokal berjalan** (`nyala-api-local`). WAL lintas VM Docker Desktop macOS bisa merusak data. `docker exec … node skrip.js` di Mac juga gagal `disk I/O error` karena alasan yang sama (di VPS Linux aman).
- ❌ Push langsung ke `main`. Push ke `main` = **deploy otomatis ke produksi** (setelah job `uji` lulus).
- ❌ Menambah dependensi tanpa memastikan mendukung **Node 20** (contoh: `sanitize-html` 2.17.6 butuh Node 22 → dipatok 2.17.5).
- ❌ Memberi admin/helpdesk pengecualian untuk **nominal uang saku Perdin** (desain modul).

### 2.3 Model izin (penting untuk hampir semua kartu)
- Izin = baris `permissions(module, action)` yang dicentang per **level** (`roles`, key: `bod`, `vp`, `manager`, `staff`, `intern`, `helpdesk`) di tabel `role_permissions`. Diatur dari menu **Level & Hak Akses**.
- `members.is_admin = 1` atau `role = 'helpdesk'` → **melewati semua izin** (`punyaIzin()` di `server/middleware/auth.js`, `permissions: ['*']` di `server/db/sessions.js`).
- `members.is_hr = 1` → melewati modul OKR (`HR_MODULES`) dan halaman bertanda `hr: true`.
- Server: `requirePermission(modul, aksi)` atau `requireAdminOrHrOrPermission(modul, aksi)`.
- Client: `boleh(user, "modul.aksi")` dan `bolehHalaman(user, idHalaman)` di `client/src/lib/izin.js`.
- **Halaman/menu baru WAJIB**: (1) baris di `IZIN_HALAMAN`, (2) penjaga server yang sama, (3) bila modul izin baru, buat lewat migrasi dan tambahkan label di `MODUL` pada `client/src/pages/RoleManagementPage.jsx`.

### 2.4 Cara uji (sama dengan CI)
```bash
export PATH=$HOME/.nvm/versions/node/v20.20.2/bin:$PATH
export DB_PATH=/tmp/ci.sqlite PORT=5196 SMOKE_BASE=http://localhost:5196 ALLOWED_ORIGINS=http://localhost:5196
rm -f $DB_PATH*
cd server
IZINKAN_FIXTURE=1 node scripts/fixture-uji.js      # DB kosong + peran uji (u25 HR, helpdesk_acc, ...)
node index.js &                                    # tunggu "API running"
node scripts/smoke-test.js && node scripts/perdin-smoke.js && node scripts/keamanan-smoke.js
```
- Uji di **salinan data produksi**: `sqlite3 server/db/nyalaos.sqlite ".backup '/tmp/salinan.sqlite'"` (hanya bila container lokal mati), lalu `DB_PATH=/tmp/salinan.sqlite`.
- `perdin-smoke` butuh Chrome untuk uji PDF: set `CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` di Mac. Tanpa itu 1 uji (PDF) gagal; di CI Chrome tersedia.
- Membuat sesi uji tanpa password: `DB_PATH=… node --input-type=module -e "const {createSession}=await import('./db/sessions.js');console.log(createSession('u1'))"` → pakai sebagai cookie `nyalaos_session`.
- Uji UI di browser: build klien (`npm --prefix client run build`), jalankan server dengan `SERVE_CLIENT=1`, buka **`http://127.0.0.1:<port>`** (bukan `localhost`, karena cookie httpOnly `localhost` milik login pemilik akan menghalangi cookie uji). `ALLOWED_ORIGINS` harus memuat origin `127.0.0.1:<port>`, juga agar cetak PDF raport (Chromium memuat `http://127.0.0.1:<PORT>/?cetak=1#raport-okr`) tidak terblokir CORS.
- Build klien: `npm --prefix client run build` harus `exit 0`.

### 2.5 Alur rilis
1. Branch dari `main` terbaru: `git checkout main && git pull --ff-only && git checkout -b <jenis>/<nama>`.
2. Pastikan `git log origin/main..HEAD` hanya berisi commit milikmu (pernah terjadi: 9 commit lokal ikut ter-deploy tanpa sengaja).
3. Commit berbahasa Indonesia, format `jenis(area): ringkasan` (`feat`, `fix`, `docs`, `ci`, `refactor`), akhiri dengan baris `Co-Authored-By` bila ditulis AI.
4. Naikkan `version` di `package.json` root + entri baru di `CHANGELOG.md` (format sama dengan entri 2.2.1–2.6.0, termasuk "Dampak ke pengguna").
5. PR ke `main` → job `uji` jalan otomatis di PR (tanpa deploy). Merge hanya setelah pemilik menyetujui → deploy otomatis.
6. Setelah deploy: cek `https://workspace.nyalanesia.id/` = 200 dan `/api/session` = 401. Bila job `deploy` merah, baca log-nya dulu: langkah "Tarik ref & deploy" yang sukses berarti kode sudah live (bandingkan nama berkas `AppShell-*.js` di log build dengan yang disajikan domain).

---

## 3. Fase D — Bersih-bersih & efisiensi (PRIORITAS BERIKUTNYA)

Risiko rendah–sedang. Disarankan dipecah jadi 3–4 PR: **D-dead**, **D-keamanan**, **D-efisiensi**, **D-repo**.

### D1 · Hapus file server mati `[x]` ✅ 2.7.0
- **File** (tidak di-import dari `server/index.js`; tiga pertama bahkan meng-import modul yang sudah tidak ada sehingga akan crash bila di-import):
  `server/db/index.js`, `server/db/tasks.js`, `server/middleware/guards.js`, `server/db/seed-okr.js`, `server/utils/password.js`, `server/scripts/set-password.js` (duplikat `set-password.mjs`), `server/scripts/import-okr-yearly.js`, `server/scripts/import-okr-yearly-v2.js` (impor sekali pakai 2026 dengan ID hardcode).
- **Jangan hapus**: `server/seed-production.js` (entrypoint seeder produksi), skrip lain di `server/scripts/`.
- **Kriteria selesai**: file terhapus; `node --check` semua file server lulus; uji §2.4 lulus.

### D2 · Hapus fungsi/konstanta server mati `[x]` ✅ 2.7.0
- `server/config.js`: `C_FLAME`, `DEFAULT_STATUSES` · `server/db/members.js`: `getDivision` · `server/db/perdin.js`: `ubahStatus` · `server/db/roles.js`: `createPermission`, `hasPermission` · `server/db/systemConfig.js`: `getConfig` · `server/lib/pdf-sederhana.js`: `UKURAN_A4` · `server/services/okr-dashboard.js`: `statusDariPersen` · `server/services/perdin-workflow.js`: `STATUS_FINAL`, `TAHAP_APPROVAL` (cek dulu tidak dipakai di dalam file) · `server/utils.js`: `fmtDate` · `server/db/connection.js`: fungsi `migrateOkrFolders()` (didefinisikan, tidak pernah dipanggil).
- **Verifikasi sebelum hapus**: `git grep -n "<nama>"` harus hanya menemukan definisinya.

### D3 · Cabut router workspace generasi 1 `[x]` (menutup S-7) ✅ 2.7.0
- `server/routes/workspaces.js` + `app.use(workspaceRoutes)` di `server/app.js`. Tidak dipanggil klien; `DELETE /api/workspaces/:id/tasks/:taskId` tanpa cek kepemilikan.
- Hapus juga metode `client/src/api.js` yang hanya memanggilnya: `getWorkspaces`, `createWorkspace`, `updateWorkspace`, `deleteWorkspace`, `getWorkspaceTasks`, `getWorkspaceKeyResults`, `createWorkspaceTask`, `updateWorkspaceTask`, `deleteWorkspaceTask`, `getTaskComments`, `addTaskComment`, `deleteTaskComment`, `getTaskAttachments`, `addTaskAttachment`, `deleteTaskAttachment`.
- ⚠️ **JANGAN** cabut `server/routes/attachments.js` (`/api/attachments/*`): dipakai editor Page Control untuk gambar.

### D4 · Metode `api.js` mati lainnya `[x]` ✅ 2.7.0
- Tidak dipanggil dari mana pun (per `d83802f`): `addSystemConfig`, `deleteSystemConfig`, `getSystemConfigByCategory`, `deleteDMMessage`, `deleteNotification`, `deleteAllDMMessages`, `getActivePeriod`, `getHistory`, `getMyPMTasks`, `getPMTask`, `getPMWorkspace`, `getPage`, `getPublicPages`, `getRole`, `updatePMTaskComment`, `deleteAttachment`, `downloadAttachment`.
- Untuk tiap metode, cek endpoint server-nya. Hapus endpoint juga **hanya bila** tidak ada pemakai lain (grep di `client/src` untuk URL literal, mis. `/api/attachments/`).
- ⚠️ `deleteAllDMMessages`: lihat kartu **K2** sebelum menghapus endpoint-nya.

> **Koreksi 2.7.0:** catatan lama bahwa `perdinDelete`, `perdinBooking`, dan
> `perdinRekapCsvUrl` belum ada UI-nya sudah **tidak berlaku** — ketiganya dipakai
> `PerdinDetailPage.jsx` (hapus draft, booking) dan `PerdinListPage.jsx` (rekap CSV).

### D5 · Export klien mati `[x]` ✅ 2.7.0
- `client/src/constants.js`: `PERFORMER_STATUS`, `OKR_TYPES`, `CAPPING_OPTIONS`, `MONITORING_STATUS`, `APPROVAL_STATUS` · `client/src/lib/tenggat.js`: `hariTerlambat` · `client/src/ui/charts.jsx`: `DonutChart` · `client/src/ui/kit.jsx`: `TModal` (biarkan bila kartu C3 akan memakainya) · `client/src/ui/tokens.js`: `initials` · `client/src/utils/alert.js`: `showInfo`, `showAlert`.

### D6 · Tabel database mati (lewat migrasi `004`) `[x]` ✅ 2.7.0
- **Tabel tanpa pemakai di kode aplikasi**: `spaces`, `folders`, `lists`, `list_members`, `tasks`, `comments`, `goals`, `goal_members`, `goal_comments`, `project_workspaces`, `workspace_members`, `workspace_categories`, `workspace_lists`, `workspace_tasks`, `workspace_task_comments`, `workspace_task_attachments`, `workspaces`, `direct_messages`.
- **Masih dipakai (JANGAN di-drop)**: `task_assignees` (assignee tugas PM), `automations` (dibaca ekspor data di `routes/admin.js` — hapus pembacaannya dulu bila ingin drop).
- **Urutan**:
  1. D1 & D3 selesai.
  2. Hapus data demo model lama di `server/db/seed.js` (bagian spaces/folders/lists/tasks/goals) dan DDL-nya di `server/db/schema.sql`.
  3. Hapus blok `migrateColumns` yang menyentuh tabel itu (mis. `workspaces.my_tasks_label`) di `server/db/connection.js`.
  4. Migrasi baru `00N-drop-tabel-mati.js`: `DROP TABLE IF EXISTS …` (urutkan anak sebelum induk karena FK).
- **Kriteria selesai**: DB kosong start & lulus uji §2.4; salinan produksi start, migrasi diterapkan, uji lulus.
- **Catatan**: backup pra-deploy otomatis (`deploy-vps.sh`) sudah menyimpan data lama. Sebutkan di CHANGELOG.

### D7 · Ganti nama `task_assignees` → `pm_task_assignees` `[ ]` (opsional, sesudah D6)
- Migrasi: buat tabel baru (FK ke `pm_tasks` & `members`), salin, drop lama. Ubah semua query di `server/routes/pm-workspace.js` dan `server/jobs/deadline-notifier.js`, serta DDL di `server/db/schema.sql` (cek ulang dengan `git grep -n task_assignees -- server`). Indeks dari migrasi 002 ikut terhapus bersama tabel lama → buat ulang di migrasi baru (jangan ubah file migrasi lama).

### D8 · Sisa keamanan tingkat sedang `[~]` 🟡 S-9 & S-10 selesai 2.7.0; sisanya menunggu keputusan
Masing-masing kecil; boleh satu PR. Tambahkan uji negatif ke `server/scripts/keamanan-smoke.js` untuk setiap butir.
| # | Masalah (per `d83802f`) | Lokasi | Perbaikan |
|---|---|---|---|
| S-8 | Helpdesk bisa menyamar sebagai **admin**; impersonasi tidak dicatat; sesi impersonasi 30 hari | `POST /api/session/impersonate` di `server/routes/session.js`; `SESSION_TTL` di `server/config.js` | 🧑 KEPUTUSAN PEMILIK (kartu K3) untuk aturan, lalu: tolak target `is_admin=1`, `recordLog({action:"impersonate"})`, TTL sesi impersonasi 1 jam |
| S-9 | `GET /api/system-config` mengembalikan semua kategori (termasuk `perdin.final_approver_ids`) ke semua yang login | `server/routes/systemConfig.js` `router.get("/")` | saring per kategori; kategori `perdin` lengkap hanya untuk `bolehKonfigPerdin`; sisanya untuk `settings.view` |
| S-10 | `GET /api/members` & `/api/divisions` tanpa login | `server/routes/members.js` | `requireAuth`; bila `client/src/ui/PublicDashboard.jsx` membutuhkannya, buat endpoint publik minimal (id, name, short, color, division) |
| — | Ganti password/sesi: tidak ada timeout idle; minimal password 6 | `server/db/sessions.js`, `server/routes/session.js` | idle timeout (mis. 7 hari tanpa aktivitas, perbarui `last_seen`), minimal 8 |
| — | `TRUST_PROXY: "4"` mungkin terlalu besar (IP rate-limit login bisa dipalsukan) | `docker-compose.prod.yml` | 🖥️ DI VPS: pastikan jumlah hop riil (Cloudflare→nginx = 2?) lalu sesuaikan |
| — | Nama berkas tidak di-escape di halaman error HTML lampiran PM | `kirimHalamanError` di `server/routes/pm-attachments.js` | escape HTML `original_name` |
| — | ±21 handler membalas `e.message` mentah; `console.log(req.body)` di create task | `server/routes/*.js` (`grep -rn "error: e.message\|details: err.message"`); `server/routes/pm-workspace.js` | pesan generik ke klien, detail ke log; hapus log `req.body` |
| — | DM: buat percakapan tidak cek peserta ada; tidak ada constraint pasangan unik; hapus percakapan menghapus pesan pihak lain & meninggalkan berkas | `server/routes/direct-messages.js` | validasi peserta; `UNIQUE(min(user1,user2), max(...))` via migrasi; lihat K2 |
| — | `GET /api/notifications?limit=-1` mengembalikan semua; tabel tak pernah dipangkas; 2 `console.log` per notifikasi | `server/routes/notifications.js` | clamp `limit` 1–100; job pangkas notifikasi terbaca > 90 hari |

### D9 · Efisiensi polling & sesi `[x]` ✅ 2.7.0
- **Polling yang tidak berhenti saat tab tersembunyi** (per `d83802f`): `client/src/ui/Shell.jsx` (unread, 60 dtk), `client/src/ui/AppShell.jsx` (`cekDM`, 15 dtk), `client/src/ui/MessagesPage.jsx` (pesan, 5 dtk), `client/src/components/DMChatPopup.jsx` (4 dtk), `client/src/pages/ActivityLogPage.jsx` (30 dtk, opt-in).
  → buat `client/src/lib/usePolling.js` (`usePolling(fn, ms, { aktif })`, berhenti saat `document.hidden`, jalan sekali saat tab kembali terlihat) lalu pakai di semua tempat.
- **Server**: `requireAuth` memanggil `getSession` lagi padahal `attachSession` sudah mengisi `req.user` (`server/middleware/auth.js`) → cukup cek `req.user`. `getSession` mem-`prepare` 3 statement tiap panggilan → angkat ke tingkat modul.
- `GET /api/dm-conversations` menulis (`markDelivered`) di setiap poll → hanya bila ada pesan belum terkirim. Endpoint pesan: tambah parameter `since` (kursor `created_at`).
- **Kriteria selesai**: di browser, tab tersembunyi 2 menit = 0 request polling (cek Network); uji §2.4 lulus.

### D10 · Helper server bersama `[ ]`
| Pola berulang | Perkiraan | Helper |
|---|---:|---|
| `is_admin \|\| role === "helpdesk"` ditulis ulang | ±24 | `isAdminLike(user)` di `middleware/auth.js` |
| `UPDATE … SET ${updates.join(", ")}` dinamis | ±20 | `buatUpdate(tabel, kolomDiizinkan, body)` |
| ID dari `Date.now()+Math.random` + `uid()` 7 karakter | ±23 | `idBaru(awalan)` dengan `crypto.randomUUID()` |
| Konfigurasi multer dengan whitelist duplikat | 5 | `buatUpload({ folder, ekstensi, maksMb })` |
| Cek peserta percakapan DM | 4 | middleware `requirePesertaPercakapan` |
| Handler async tanpa pembungkus | — | `lib/async-errors.js` sudah global; hapus `try/catch` yang hanya `res.status(500).json({error: e.message})` |
- Kerjakan bertahap per file; jangan satu PR raksasa.

### D11 · Transaksi untuk tulis multi-langkah `[x]` ✅ 2.7.0
- `PATCH /api/pm/tasks/:id` (update tugas + hapus/isi ulang `task_assignees`) di `server/routes/pm-workspace.js`.
- `server/routes/pages.js`: simpan versi + update halaman; ganti nama kategori; hapus kategori.
- Bungkus dengan `db.transaction(() => { … })()`.

### D12 · Endpoint & job berat `[ ]`
- `GET /api/pages` mengirim `p.*` termasuk HTML penuh tiap halaman → kolom metadata saja; isi lewat `GET /api/pages/:id`. Pastikan `client/src/components/PageControlUI.jsx` tidak membutuhkan `content` di daftar.
- Chromium (`server/lib/cetak-html.js`): tidak ada batas concurrency → semaphore 1–2 slot di sekitar `sekaliCetak`.
- Kirim raport massal (`kirimRaportPeriode` di `server/services/okr-raport.js`, dipanggil `POST /api/okr/raport/kirim`) berjalan sinkron dalam satu request HTTP → job latar + endpoint status/progres.

### D13 · Rapikan isi repo `[~]` 🟡 lockfile, PDF ganda, laporan lama selesai 2.7.0; `design/` menunggu pemilik
- ✅ 2.7.0: PDF panduan hanya di `client/public/panduan/` (7 berkas, termasuk satu yang tadinya hanya ada di `docs/`); `docs/PANDUAN.md` menjelaskan tautannya.
- `design/` (±27 MB mockup PNG/HTML) → pindah ke Drive/arsip (🧑 tanya pemilik dulu).
- `yarn.lock` di root padahal proyek memakai npm → hapus.
- `SECURITY-AUDIT.md` & `SECURITY_AUDIT.md` (usang, sebagian klaimnya terbantah) + `COMPLETION_REPORT.md` + `SUMMARY.md` → ganti satu `docs/SECURITY.md` ringkas (status S-1…S-11 + temuan D8).
- `.gitignore`: hapus entri `.bak` spesifik & `client/dist/` ganda.

---

## 4. Fase C3 — Port komponen ke `ui/kit.jsx` (opsional, bertahap)

**Konteks**: sejak 2.5.0 tampilannya sudah seragam (palet & kelas `.ui-*` diturunkan dari token). Yang tersisa murni kebersihan kode: 8 halaman/komponen masih memakai `components/UI.jsx` + palet `C`.

| File | Baris | Catatan |
|---|---:|---|
| `client/src/pages/MasterOKRPage.jsx` | ±1340 | terbesar; pecah dulu: tabel KR & 6 modal ke file sendiri |
| `client/src/pages/PerdinDetailPage.jsx` | ±1070 | banyak `<input className="ui-input">` mentah di sel tabel |
| `client/src/pages/MasterOKRYearlyPage.jsx` | ±970 | mirip MasterOKRPage → ekstrak komponen bersama |
| `client/src/pages/TeamPage.jsx` | ±830 | 39 warna hardcode |
| `client/src/components/PageControlUI.jsx`, `OkrPeriodSettings.jsx`, `SystemConfigEditor.jsx`, `PerdinConfigEditor.jsx` | 300–760 | `window.confirm/alert` di PageControlUI → `showConfirm` |
| `client/src/pages/RoleManagementPage.jsx`, `OkrReportPage.jsx`, `PerdinFormPage.jsx`, `PerdinListPage.jsx`, `ActivityLogPage.jsx`, `PerdinPage.jsx` | 150–570 | — |

**Peta komponen** (props TIDAK 1:1, baca ini sebelum mengganti):
| Lama (`components/UI.jsx`) | Baru (`ui/kit.jsx`) | Perbedaan penting |
|---|---|---|
| `Button variant="primary\|secondary\|ghost\|danger"` | `TButton t variant="primary\|default\|ghost\|danger\|soft"` | `secondary` → `default`; `small` → `size="sm"`; `TButton` wajib prop `t` |
| `Card padded` (default padding 16) | `TCard t padding={0}` | padding default berbeda |
| `Input onChange(value)` (tanpa label = `<input>` polos) | `TInput t onChange(event)` (selalu dibungkus `<label>` blok 100%) | callback menerima **event**, bukan nilai; jangan dipakai inline di sel tabel tanpa penyesuaian |
| `Select options=[{value,label}] onChange(value)` | `TSelect t` + `<option>` anak, `onChange(event)` | |
| `NumberInput` | `TNumberInput t` | perilaku sama, `align` tidak ada (selalu kanan) |
| `Modal onClose title wide` (dirender = terbuka) | `TModal t open onClose title footer width` | butuh prop `open` |
| `Drawer` | `TDrawer t open …` | butuh prop `open` |
| `EmptyState icon title description action` | `TEmpty t title hint` | tanpa ikon/aksi |
| `Avatar user` (warna dari `user.color` DB) | `TAvatar t name` (warna dari hash nama) | **warna berubah** → pertahankan `Avatar` lama bila warna anggota penting |
| `StatusBadge tone="super\|high\|middle\|low\|bad"` | `TTag t tone=…` | tone berbeda; buat pemetaan |
- Token `t`: `useMemo(() => themeTokens(mode), [mode])` + `MutationObserver` pada `data-theme` (lihat `client/src/ui/AppShell.jsx`). Pertimbangkan hook `useTokens()` di `client/src/ui/tokens.js` dulu.
- `C.text` → `t.text`, `C.mute` → `t.textSecondary`, `C.line` → `t.border`, `C.card` → `t.card`, `C.paper` → `t.page`, `C.flame` → `t.accent` (pemetaan lengkap di `paletDariToken()` `client/src/theme.js`).
- **Kriteria selesai per halaman**: tidak ada import `components/UI.jsx`/`constants.js C` di file itu; cek visual terang & gelap; fungsi utama halaman dicoba di browser.
- Setelah semua halaman pindah: hapus `client/src/components/UI.jsx`, `C` di `constants.js`, kelas `.ui-*` yang tak terpakai di `index.css`.

---

## 5. Fase E — Kebiasaan jangka panjang

- `[ ]` **ESLint + Prettier** (`no-unused-vars`, `import/no-unused-modules`, `react-hooks/exhaustive-deps`) di CI → dead code seperti §3 tertangkap otomatis.
- `[ ]` **Uji API per modul** meniru `server/scripts/perdin-smoke.js` untuk OKR, PM Workspace, DM; minimal satu skenario per level + uji negatif izin. Masukkan ke job `uji`.
- `[ ]` **Uji PDF raport OKR** di CI (sekarang hanya PDF Perdin yang diuji).
- `[ ]` **SSE** (`text/event-stream`) untuk notifikasi & DM menggantikan polling (sesudah D9).
- `[ ]` **JSDoc + `checkJs`** di `server/` (atau TypeScript) — bug salah nama tabel/kolom (B-3, ekspor data 2.6.0) tertangkap tipe.
- `[ ]` **Logger berlevel** (`pino`) menggantikan ±144 `console.log` server; jangan log `req.body`.
- `[ ]` **Upgrade dependensi klien** bertahap: `vite` 4.5 (EOL) → 5 → 6 bersama `@vitejs/plugin-react`; `lucide-react` 0.263 (caret 0.x mengunci) → terbaru, cek ikon yang berganti nama (dipakai ±36 file). Pastikan tetap jalan di Node 20.
- `[ ]` **Audit ringan tiap rilis minor**: jalankan ulang pencari file/export mati (metode di Lampiran `AUDIT-KODE-2026-11.md`).

---

## 6. Butuh pemilik repo

### 🖥️ Di VPS (belum dilakukan per 24 Nov 2026; langkah di `DEPLOY.md` §6)
- `[ ]` V1 · Pasang `nyala-backup.timer` (backup harian 02:15 WIB).
- `[ ]` V2 · `systemctl disable --now nyala-autoupdate.timer` bila pernah dipasang (deploy tanpa uji).
- `[ ]` V3 · Isi `BACKUP_REMOTE` di `/etc/default/nyala-backup` + pasang `rclone` → backup tersalin ke luar VPS (**paling penting**: sekarang backup ada di disk yang sama dengan DB).
- `[ ]` V4 · Uji restore sekali dari `harian-*.sqlite.gz`.
- `[ ]` V5 · Cek jumlah hop proxy untuk `TRUST_PROXY` (lihat D8).

### 🧑 Keputusan
- `[ ]` K1 · **Approver final Perdin** (`final_approver_ids`) masih kosong → pengajuan tidak bisa sampai persetujuan Dirut. Isi lewat Konfigurasi Perjalanan Dinas atau form anggota.
- `[ ]` K2 · **"Hapus semua pesan" DM** tidak dibawa ke shell baru karena endpoint `DELETE /api/dm-conversations/:id/messages` menghapus pesan kedua pihak. Pilih: (a) hapus fitur & endpoint, atau (b) ubah jadi "sembunyikan untuk saya" (kolom `hidden_for` via migrasi) lalu tampilkan di `client/src/ui/MessagesPage.jsx`.
- `[ ]` K3 · **Aturan impersonasi** (S-8): bolehkah helpdesk menyamar sebagai admin? Berapa lama sesinya?
- `[ ]` K4 · **Super Admin**: Lenang Manggala & Khabib Bima tercatat Super Admin di produksi (sudah dicabut di DB lokal pemilik). Bila di produksi juga ingin dicabut, lakukan dari menu Level & Hak Akses → Super Admin (minimal satu admin tersisa).
- `[ ]` K5 · Folder `design/` (±27 MB) boleh dipindah keluar repo? (D13)

---

## 7. Jebakan yang sudah ditemukan (jangan diulang)

1. **`showConfirm()` selalu truthy** (objek SweetAlert). Selalu cek `(await showConfirm(...))?.isConfirmed`.
2. **`cols()` di `migrateColumns`** mengembalikan `null` untuk tabel yang belum ada; tetap tulis `cols("x") && …` untuk tabel yang dibuat belakangan.
3. **Cookie `localhost` lintas port**: cookie tidak dibedakan per port. Login di Docker lokal (5373) menghalangi cookie uji di port lain → pakai `127.0.0.1`.
4. **CORS & Chromium**: cetak PDF memuat halaman dari `127.0.0.1:<PORT>`; origin itu harus ada di `ALLOWED_ORIGINS`, kalau tidak skrip modul Vite ditolak dan PDF gagal tanpa pesan jelas (403 tidak di-log).
5. **`server/db` di-bind-mount**, tidak ada di image Docker (`.dockerignore`). Kode di `server/db/` (migrasi, `pemulihan.js`) datang dari checkout git di VPS, bukan dari image.
6. **Notifikasi tautan** memakai skema `workspaces:<wsId>:task:<taskId>` (diurai `client/src/lib/notif.js`). Anti-duplikat harus memakai string link yang persis sama.
7. **Tanggal** dibandingkan sebagai tanggal kalender **Asia/Jakarta** (`server/jobs/deadline-notifier.js`), bukan selisih milidetik.
8. **`IZIN_HALAMAN` vs server**: setiap kali menambah/mengubah penjaga di salah satu sisi, ubah sisi lainnya. Uji: menu tersembunyi ⇔ API 403.
9. **Grep terpotong**: jangan menyimpulkan "tidak dipakai" dari `grep … | head`. Pakai `git grep -n` tanpa pemotongan (pernah salah menghapus `ConfigContext` yang dipakai Master OKR).
