# Laporan Pengujian End-to-End — Nyala Workspace

| | |
|---|---|
| Tanggal pengujian | 24 November 2026 |
| Versi aplikasi | 2.7.0, commit `443a526` (branch `main`) |
| Alat | Playwright 1.64.1 + Google Chrome 158.0.8127.36 |
| Lingkungan | macOS 27.0, Node.js 20.20.2, zona waktu Asia/Jakarta |
| Server uji | build produksi (`SERVE_CLIENT=1`) di `http://localhost:5199`, database SQLite kosong hasil seed |
| Layar | desktop 1440×900; seluler 375×812 |
| Kode uji | folder [`e2e/`](../../e2e/README.md) |
| Status bug | 5 bug ditemukan pada putaran awal; **kelimanya diperbaiki** di hari yang sama dan diverifikasi ulang (bagian 4) |

## 1. Ringkasan

| Hasil | Putaran awal | Setelah perbaikan |
|---|---:|---:|
| Skenario dijalankan | 73 | **73** |
| ✅ Lulus | 67 | **73** |
| 🐞 Gagal karena bug yang ditemukan | 6 | **0** |
| ❌ Gagal tak terduga | 0 | **0** |
| 🔁 Flaky (hasil berubah-ubah) | 0 | **0** |
| ⏭️ Dilewati (pengambil tangkapan layar, hanya aktif dengan `E2E_TANGKAPAN=1`) | 3 | 3 |
| Durasi satu putaran penuh | ± 1,5 menit | ± 1,2 menit |

Smoke test CI yang sudah ada juga lulus setelah perbaikan:

| Skrip | Hasil |
|---|---|
| `smoke-test.js` | 9/9 |
| `perdin-smoke.js` | 60/60 (dengan `CHROME_PATH` untuk cetak PDF) |
| `keamanan-smoke.js` | 27/27 |

Kesimpulan:

- **Alur utama aplikasi berfungsi dari ujung ke ujung untuk semua peran.** Ini mencakup login/logout, hak akses menu, siklus OKR (periode → objective → key result → isi hasil → dashboard → raport), workspace & task, pesan langsung, perjalanan dinas sampai status *Selesai*, dan administrasi (anggota, impersonasi, level, Page Control, Activity Log, pengaturan pribadi).
- Pengujian menemukan **5 bug** (BUG-01 s.d. BUG-05) yang dibuktikan oleh 6 skenario. Satu bug **berdampak di produksi** (BUG-02) dan satu **mengunci pengguna non-admin pada instalasi baru** (BUG-01).
- **Kelima bug sudah diperbaiki.** Keenam skenario pembuktinya kini menjadi uji regresi dan lulus semua.
- Suite dijalankan penuh **5 kali**. Tidak ada skenario uji yang gagal tak terduga atau *flaky*.
  - Pada putaran ke-3 ada 2 kegagalan. Keduanya berasal dari skrip pengambil tangkapan layar dokumentasi, bukan dari skenario uji, dan sudah diperbaiki.
  - Skenario P10/P11 ditambahkan sesudahnya, jadi baru ikut di 2 putaran terakhir.
  - Setelah kelima bug diperbaiki, suite dijalankan lagi: 73/73 lulus.

## 2. Ruang lingkup & metode

- **Black-box lewat UI.** Setiap skenario membuka aplikasi di Chrome, mengeklik, dan mengisi form seperti pengguna. Pemeriksaan memakai teks yang tampil di layar. Beberapa pemeriksaan keamanan (mis. "assignee tidak boleh mengisi hasil KR") juga memanggil API langsung, untuk membuktikan penjagaannya ada di **server**, bukan hanya di UI.
- **Data terisolasi.** Database uji dibuat ulang dari seed setiap putaran (35 karyawan contoh, 7 divisi). Lima akun uji diberi email `@uji.local` dan kata sandi khusus uji. Plotting Level & Hak Akses disamakan dengan produksi. Salinan database produksi (`server/db/nyalaos.sqlite`) dan container lokal port 5373 **tidak disentuh**.
- **Berurutan.** Skenario dalam satu berkas saling bergantung; misalnya key result baru bisa diisi setelah periode dan objective dibuat. Karena itu suite berjalan dengan satu worker.
- **Peran yang diuji:**

| Peran | Akun |
|---|---|
| Helpdesk (admin) | Lenang Manggala |
| Direksi (approver final perdin) | Khabib Bima Setiyawan |
| Vice President | Wildan Ibnu Chory |
| Manager | Eka Indrayani |
| Manager + HR/HCGA | Ririn Hani |
| Staff | Abiyyu Setrayana |
| Anggota baru | dibuat saat pengujian |

## 3. Hasil per modul

| Berkas | Modul | Skenario | Lulus (setelah perbaikan) | Skenario yang menemukan bug |
|---|---|---:|---:|---:|
| `01-autentikasi` | Halaman publik, login, logout | 7 | 7 | 0 |
| `02-hak-akses` | Menu & penjagaan akses per level | 8 | 8 | 1 (diperbaiki) |
| `03-okr` | Periode, Master OKR, Monitoring, Dashboard, Raport | 11 | 11 | 0 |
| `04-workspace` | Workspace, category, list, task, board, notifikasi | 14 | 14 | 3 (diperbaiki) |
| `05-pesan` | Direct Messages | 6 | 6 | 1 (diperbaiki) |
| `06-perdin` | Perjalanan Dinas (alur persetujuan penuh) | 11 | 11 | 1 (diperbaiki) |
| `07-admin` | Anggota, impersonasi, level, Page Control, log, pengaturan | 12 | 12 | 0 |
| `08-tampilan` | Tampilan seluler & tautan lama | 4 | 4 | 0 |
| **Total** | | **73** | **73** | **6 skenario / 5 bug — semua diperbaiki** |

### 3.1 Autentikasi (`01-autentikasi.spec.js`)

| ID | Skenario | Hasil |
|---|---|---|
| A01 | Pengunjung tanpa login melihat Dashboard OKR publik dan tombol **Masuk** menuju `/login` | ✅ |
| A02 | Form login menolak isian kosong | ✅ |
| A03 | Password salah → pesan "Email atau password salah." | ✅ |
| A04 | "Lupa password?" menampilkan arahan ke Helpdesk | ✅ |
| A05 | Tombol mata menampilkan/menyembunyikan password | ✅ |
| A06 | Login berhasil → Dashboard; `/login` saat sudah masuk dialihkan; **Keluar** mencabut sesi di server (API membalas 401) | ✅ |
| A07 | API terlindungi (`/api/session`, `/api/okr/periods`, `/api/pm/workspaces`, `/api/dm-conversations`) menolak permintaan tanpa sesi | ✅ |

### 3.2 Hak akses (`02-hak-akses.spec.js`)

| ID | Skenario | Hasil |
|---|---|---|
| H-helpdesk | Sidebar memuat 10 menu (termasuk Activity Log, Level & Hak Akses, Page Control) | ✅ |
| H-direksi | Sidebar: Dashboard, OKR Monitoring, Workspaces, Direct Messages, Perjalanan Dinas, Pengaturan, Page Control | ✅ |
| H-vp | Sidebar: Dashboard, OKR Monitoring, Workspaces, Direct Messages, Perjalanan Dinas, Pengaturan | ✅ |
| H-staff | Sama dengan VP; menu admin tidak tampil | ✅ |
| H05 | Staff membuka `#activity` lewat URL langsung → "Tidak punya akses" | ✅ |
| H06 | Staff membuka `#role-management` lewat URL langsung → "Tidak punya akses" | ✅ |
| H07 | API admin (Activity Log, tambah anggota) menolak Staff (401/403) | ✅ |
| H08 | **Install baru** menghasilkan plotting Level & Hak Akses yang sama dengan produksi untuk semua level | ✅ (awalnya 🐞 BUG-01) |

### 3.3 OKR (`03-okr.spec.js`)

| ID | Skenario | Peran | Hasil |
|---|---|---|---|
| O01 | Membuat periode tahunan 2026 (Pengaturan → Periode OKR) | Helpdesk | ✅ |
| O02 | Menambah bulan November ke periode tahunan lalu **Jadikan Aktif** | Helpdesk | ✅ |
| O03 | Mengatur Periode Restrukturisasi yang mencakup hari ini → status "Sedang berlangsung" | Helpdesk | ✅ |
| O04 | Membuat objective di Master OKR Bulanan | Helpdesk | ✅ |
| O05 | Key result tanpa leader ditolak ("Leader harus dipilih") | Helpdesk | ✅ |
| O06 | Membuat key result dengan leader, assignee, tanggal, bobot 3, target 10; nilai tersimpan benar di tabel | Helpdesk | ✅ |
| O07 | Leader mengisi Hasil = 6 dan catatan di OKR Monitoring → "Perubahan disimpan", progres 60% | Staff | ✅ |
| O08 | Assignee (bukan leader) ditolak server saat mengisi hasil (403); form isi hasil tidak terbuka | Manager | ✅ |
| O09 | Dashboard menghitung 1 objective dan 1 key result | Helpdesk | ✅ |
| O10 | Raport OKR assignee memuat key result-nya dan tombol **Cetak / PDF** | Helpdesk | ✅ |
| O11 | Dashboard publik menampilkan objective periode aktif | Pengunjung | ✅ |

### 3.4 Workspace (`04-workspace.spec.js`)

| ID | Skenario | Peran | Hasil |
|---|---|---|---|
| W01 | Membuat workspace **Private** dengan ikon dan satu anggota | Staff | ✅ |
| W02 | Membuat category dan list | Staff | ✅ |
| W03 | Membuat task dengan deadline dan penanggung jawab | Staff | ✅ |
| W03b | Task dengan **dua** penanggung jawab menyimpan keduanya | Staff | ✅ (awalnya 🐞 BUG-02) |
| W04 | Detail task: status → In Progress, komentar, unggah lampiran, hapus lampiran | Staff | ✅ |
| W05 | Tampilan **Board** menempatkan task di kolom In Progress | Staff | ✅ |
| W06 | Anggota melihat task di tab **My Tasks** | Manager | ✅ |
| W06b | Anggota menerima notifikasi "Ditambahkan ke Workspace"; klik notifikasi membuka workspace | Manager | ✅ |
| W06c | Anggota menerima notifikasi "Task Baru Ditugaskan" | Manager | ✅ (awalnya 🐞 BUG-02) |
| W07 | Pencarian global menemukan task | Manager | ✅ |
| W08 | Workspace privat **tidak terlihat** oleh non-anggota | VP | ✅ |
| W09 | Menandai task selesai → muncul di tab Selesai | Staff | ✅ |
| W10 | Arsipkan → tab Arsip → Pulihkan → Hapus permanen | Staff | ✅ |
| W11 | Daftar "Workspace aktif" di sidebar ikut diperbarui tanpa muat ulang | Staff | ✅ (awalnya 🐞 BUG-03) |

### 3.5 Direct Messages (`05-pesan.spec.js`)

| ID | Skenario | Peran | Hasil |
|---|---|---|---|
| D00 | Memulai percakapan dari pencarian **saat sedang di halaman DM** | Staff | ✅ (awalnya 🐞 BUG-04) |
| D01 | Memulai percakapan dari pencarian anggota (dari Dashboard), lalu mengirim pesan | Staff | ✅ |
| D02 | Mengirim lampiran PDF | Staff | ✅ |
| D03 | Penerima melihat pesan & lampiran, lalu membalas dengan Enter | Manager | ✅ |
| D04 | Balasan muncul sebagai popup "Pesan langsung" di halaman lain (± 15 detik) | Staff | ✅ |
| D05 | Server menolak penghapusan pesan milik orang lain (403) | Staff | ✅ |

### 3.6 Perjalanan Dinas (`06-perdin.spec.js`)

| ID | Skenario | Peran | Hasil |
|---|---|---|---|
| P01 | Pengajuan tanpa peserta ditolak ("Tambahkan minimal satu peserta") | Staff | ✅ |
| P02 | Mengisi identitas, VP project, peserta, dan biaya Rp1.500.000, lalu **Ajukan** → status "Verifikasi HCGA" | Staff | ✅ |
| P03 | Pengaju tidak mendapat tombol Teruskan/Setujui untuk pengajuannya sendiri | Staff | ✅ |
| P04 | HCGA melihat pengajuan di "Perlu tindakan saya", **Verifikasi semua**, **Teruskan** → "Menunggu VP" | HR | ✅ |
| P05 | Alasan penolakan < 5 karakter ditolak | VP | ✅ |
| P06 | VP project **Setujui** → "Menunggu Dirut" | VP | ✅ |
| P07 | Direksi (approver final) **Setujui** → "Disetujui" | Direksi | ✅ |
| P08 | HCGA **Mulai proses**. **Selesaikan** ditolak sebelum realisasi diisi. Realisasi Rp1.450.000 disimpan → **Selesaikan** → "Selesai" | HR | ✅ |
| P09 | Riwayat mencatat HCGA, VP, dan Direksi | HR | ✅ |
| P10 | Tab "Semua yang saya lihat" yang dipilih segera setelah halaman dibuka tetap menampilkan pengajuan | Helpdesk | ✅ (awalnya 🐞 BUG-05) |
| P11 | Pencarian menyaring daftar; Helpdesk melihat pengajuan berstatus Selesai | Helpdesk | ✅ |

### 3.7 Administrasi & pengaturan (`07-admin.spec.js`)

| ID | Skenario | Peran | Hasil |
|---|---|---|---|
| M01 | Menambah anggota baru (nama, panggilan, email, password, level, jabatan) | Helpdesk | ✅ |
| M02 | Anggota tanpa nama/panggilan ditolak | Helpdesk | ✅ |
| M03 | Impersonasi anggota → banner "Mode impersonasi" dan menu admin hilang → **Kembali ke akun saya** | Helpdesk | ✅ |
| M04 | Level & Hak Akses: buat level, buka **Kelola** permissions, hapus level | Helpdesk | ✅ |
| M05 | Page Control: membuat halaman konten berstatus Terbit | Helpdesk | ✅ |
| M06 | Activity Log memuat catatan "Masuk ke aplikasi sebagai …" | Helpdesk | ✅ |
| M07 | Anggota baru login. Konfirmasi password yang tidak cocok ditolak. Ganti password berhasil, dan password lama tidak berlaku lagi | Anggota baru | ✅ |
| M08 | Halaman konten terbit tampil di sidebar dan bisa dibuka | Anggota baru | ✅ |
| M09 | Mengubah nama singkat di Profil → "Profil disimpan" | Staff | ✅ |
| M10 | Menyimpan preferensi pengingat tenggat (H-3) | Staff | ✅ |
| M11 | Mode gelap dinyalakan lalu dimatikan | Staff | ✅ |
| M12 | Menghapus anggota uji tanpa ikut menghapus divisi | Helpdesk | ✅ |

### 3.8 Tampilan (`08-tampilan.spec.js`)

| ID | Skenario | Hasil |
|---|---|---|
| V01 | Di layar 375 px, sidebar tersembunyi dan terbuka lewat tombol **Menu** | ✅ |
| V02 | Dashboard, OKR, Workspaces, DM, Perdin, dan Pengaturan tidak menggulir ke samping di 375 px | ✅ |
| V03 | Dashboard publik & halaman login tampil di layar kecil | ✅ |
| V04 | Tautan lama `#okr-monitoring` dan `#direct-messages` dialihkan ke rute baru | ✅ |

## 4. Temuan bug & perbaikannya

Kelima bug di bawah ini **sudah diperbaiki** (belum di-commit saat laporan ini ditulis). Setiap bug punya skenario regresi di suite E2E.

| Bug | Berkas yang diubah |
|---|---|
| BUG-01 | `server/db/roles.js` |
| BUG-02 | `server/routes/pm-workspace.js` |
| BUG-03 | `client/src/ui/AppShell.jsx` |
| BUG-04 | `client/src/ui/MessagesPage.jsx` |
| BUG-05 | `client/src/pages/PerdinListPage.jsx` |

Tingkat keparahan:

- **Tinggi**: fitur utama tidak bisa dipakai.
- **Sedang**: data hilang atau fitur tidak bekerja diam-diam.
- **Rendah**: tampilan basi, atau butuh muat ulang.

### BUG-01 — Install baru tidak memberi izin inti ke level non-admin

| | |
|---|---|
| Keparahan | **Tinggi** untuk instalasi baru / pemulihan dari nol. Produksi saat ini **tidak terdampak** karena plotting-nya sudah diatur manual. |
| Skenario | H08 |
| Lokasi | `server/db/connection.js:38` (`migrateColumns()` membuat 6 level di baris 222-228), lalu `server/db/roles.js:145` |

- **Gejala:** pada database baru, Staff, Manager, VP, Direksi, dan Intern hanya mendapat izin `perdin.*`. Setelah login, Dashboard menampilkan "Tidak punya akses". Sidebar hanya berisi Perjalanan Dinas dan Pengaturan; Raport/Page Control ikut tampil bila anggota bertanda HR.
- **Penyebab:** `migrateColumns()` menyisipkan level `role_helpdesk` … `role_intern` **sebelum** `initializeRolesAndPermissions()` dipanggil. Fungsi itu lalu berhenti di `if (existingRoles.count > 0) return;`, sehingga tabel `permissions` untuk modul dashboard/OKR/workspace/DM tidak pernah dibuat.
- **Saran:** jalankan inisialisasi izin bawaan berdasarkan "tabel `permissions` masih kosong" (bukan "tabel `roles` kosong"), atau beri izin bawaan ke level sistem yang belum punya izin sama sekali. Smoke test CI memakai database kosong tetapi tidak menguji menu, sehingga bug ini lolos.
- **✅ Perbaikan:**
  - `initializeRolesAndPermissions()` kini memakai penanda "izin `dashboard.view` belum ada". Ia membuat izin inti dan memberi plotting bawaan ke level sistem yang sudah dibuat `migrateColumns()`.
  - Hasilnya diverifikasi identik dengan plotting produksi untuk Direksi, VP, Manager, Staff, dan Intern. Untuk Helpdesk, bedanya hanya baris izin perdin, yang memang selalu dilewati untuk Helpdesk.
  - Pada salinan database produksi, perbaikan ini tidak mengubah satu baris izin pun.

### BUG-02 — Membuat task dengan penanggung jawab: notifikasi tidak terkirim & penanggung jawab ke-2 dst. hilang

| | |
|---|---|
| Keparahan | **Sedang**. **Berdampak di produksi** sejak commit `a0802a3`. |
| Skenario | W03b, W06c |
| Lokasi | `server/routes/pm-workspace.js:499`, `POST /api/pm/lists/:listId/tasks` |

- **Gejala:**
  1. Penanggung jawab task baru tidak menerima notifikasi "Task Baru Ditugaskan".
  2. Bila task dibuat dengan lebih dari satu penanggung jawab, hanya yang pertama tersimpan.
  3. Log server mencatat `Failed to insert assignees: ReferenceError: taskId is not defined`.
- **Penyebab:** tautan notifikasi memakai variabel `taskId` yang tidak ada (ID task tersimpan di `id`). Galat ini terjadi di dalam perulangan setelah penanggung jawab pertama disisipkan, lalu ditelan `try/catch`. Respons API tetap 200, jadi pengguna tidak melihat galat apa pun.
- **Saran:** ganti `taskId` menjadi `id`. Pertimbangkan juga transaksi seperti yang sudah dipakai `PATCH /api/pm/tasks/:id`, agar kegagalan tidak menyisakan data setengah jadi.
- **✅ Perbaikan:** task dan seluruh assignee disimpan dalam satu transaksi, dengan duplikat disaring. Tautan notifikasi memakai `id` task. Notifikasi dikirim setelah transaksi berhasil; bila pengiriman notifikasi gagal, task tetap tersimpan.

### BUG-03 — Daftar "Workspace aktif" di sidebar basi sampai halaman dimuat ulang

| | |
|---|---|
| Keparahan | Rendah |
| Skenario | W11 |
| Lokasi | `client/src/App.jsx:68` memuat daftar sekali saat login; `client/src/ui/AppShell.jsx:525` dan `1059` meneruskan prop `workspaces` itu ke Shell |

- **Gejala:** workspace yang baru dibuat tidak muncul di sidebar, dan workspace yang diarsipkan/dihapus tetap tampil, sampai halaman dimuat ulang (F5). Daftar di halaman Workspaces sendiri sudah benar.
- **Saran:** kirim `daftarWs` (state yang sudah diperbarui) ke Shell, atau muat ulang daftar App setelah buat/arsip/hapus.
- **✅ Perbaikan:**
  - AppShell kini menyimpan daftar sidebar sendiri (`wsSidebar`) dan selalu memperbaruinya dengan workspace aktif setelah workspace dibuat, diarsipkan, dipulihkan, atau dihapus.
  - Halaman Workspaces juga memuat ulang daftarnya setiap kali dibuka.

### BUG-04 — Memulai DM dari pencarian saat sedang di halaman Direct Messages tidak membuka percakapan

| | |
|---|---|
| Keparahan | Rendah |
| Skenario | D00 |
| Lokasi | `client/src/ui/MessagesPage.jsx:59` (`muatPercakapan()` hanya saat mount) dan efek `openConversationId` sesudahnya |

- **Gejala:**
  1. Pengguna berada di `#dm`, mengetik nama di kotak pencarian atas, lalu memilih anggota.
  2. Percakapan dibuat di server, tetapi tidak muncul dan tidak terbuka. Layar tetap "Belum ada percakapan" sampai pengguna pindah halaman atau memuat ulang.
  3. Dari halaman lain, alurnya berjalan normal (D01).
- **Penyebab:** daftar percakapan hanya dimuat sekali. Percakapan baru tidak ada di `convs`, sehingga `openConversationId` tidak pernah cocok. Daftar percakapan juga tidak di-poll; hanya isi pesannya.
- **Saran:** muat ulang daftar percakapan bila `openConversationId` tidak ditemukan, atau poll daftar percakapan.
- **✅ Perbaikan:** bila percakapan yang diminta belum ada di daftar, daftar dimuat ulang satu kali untuk id tersebut, lalu percakapannya dibuka. Teks petunjuk halaman kosong juga diganti menjadi "Ketik nama rekan di kotak pencarian atas untuk memulai."

### BUG-05 — Daftar Perjalanan Dinas bisa tertimpa hasil tab sebelumnya (race condition)

| | |
|---|---|
| Keparahan | Rendah |
| Skenario | P10 |
| Lokasi | `client/src/pages/PerdinListPage.jsx:66-74` (efek `[q]`) |

- **Gejala:** bila tab "Semua yang saya lihat" (atau filter lain) diubah kurang dari ± 350 ms setelah halaman dibuka, daftar tampil kosong atau tidak sesuai filter. Kartu metrik juga menunjukkan 0.
- **Penyebab:** efek debounce pencarian `[q]` juga berjalan saat halaman pertama dibuka. 350 ms kemudian ia memanggil `muat()` versi lama, yang masih memakai tab "Perlu tindakan saya". Responsnya datang terakhir dan menimpa hasil tab yang dipilih. Respons yang terlambat juga tidak pernah diabaikan.
- **Saran:** jangan jalankan efek `[q]` saat mount, dan abaikan respons yang bukan milik permintaan terakhir (penghitung permintaan atau `AbortController`).
- **✅ Perbaikan:**
  - `muat()` memakai penghitung permintaan, sehingga hanya respons terakhir yang mengisi daftar.
  - Efek pencarian dilewati saat mount dan selalu memanggil `muat()` versi terbaru.

### Pembaruan 24 Nov 2026 — tata letak workspace & Timeline

Laporan pengguna: di ukuran laptop, komponen pada tampilan Board saling tumpang tindih.

- **Penyebab:** kolom utama halaman workspace (grid `minmax(0,1fr) 300px` mulai 1280 px) tidak memakai `min-width: 0`. Akibatnya kelima kolom board meluber ke bawah panel "Anggota tim" dan menutupi tombol "+ Task". Di kartu board, tanggal dan avatar juga menimpa tag status.
- **Perbaikan:** kolom utama diberi `min-width: 0`, dan isi board/timeline digulir di dalam wadahnya sendiri. Untuk Board/Timeline di bawah 1536 px, panel samping turun ke bawah. Footer kartu dibuat bisa pindah baris.
- **Timeline** diganti menjadi Gantt interaktif (lihat CHANGELOG).

Berkas uji baru `09-timeline.spec.js` berisi **15 skenario**, semuanya lulus:

| ID | Skenario |
|---|---|
| T01 | Di 1280, 1366, dan 1440 px, mode List, Board, Timeline, dan Kotak tidak menimpa panel samping; tombol "+ Task" tidak tertutup; halaman tidak menggulir ke samping |
| T02 | Tag, tanggal, dan avatar di kartu board tidak bertumpuk |
| T03 | Bar timeline mengikuti tanggal mulai/deadline; task tanpa jadwal diberi petunjuk |
| T04 | Bar diseret +3 hari, dan tanggalnya tersimpan di server |
| T05 | Tepi kanan memperpanjang deadline, tepi kiri memajukan tanggal mulai |
| T06 | Deadline tidak bisa ditarik melewati tanggal mulai |
| T07 | Klik tanggal menjadwalkan task yang belum terjadwal |
| T08 | Klik bar membuka detail; mengubah tanggal mulai dari detail tersimpan |
| T09 | Skala Hari/Minggu/Bulan dan tombol "Hari ini" |
| T10 | Pengelompokan Status dan melipat grup |
| T11 | Pengunjung workspace publik hanya bisa melihat |
| T00, T12 | Persiapan dan pembersihan data uji |

T01 sudah dibuktikan gagal pada tata letak lama ("Board: tombol Task tertutup") dan lulus setelah perbaikan.

**Hasil suite penuh setelah pembaruan:** 88 skenario lulus, 0 gagal, 3 dilewati (pengambil tangkapan layar).

### Pembaruan 24 Nov 2026 — akun eksternal

Fitur baru: penanda **Akun eksternal**, untuk akun yang hanya boleh mengakses Workspace. Berkas `10-eksternal.spec.js` berisi **22 skenario**, semuanya lulus:

| ID | Skenario |
|---|---|
| E03 | Akun eksternal login, langsung dibawa ke Workspaces; sidebar hanya Workspaces & Pengaturan; tidak ada tombol buat workspace |
| E04 | Ia hanya melihat workspace tempat ia diundang, bukan workspace publik lain |
| E05 | Ia bisa melihat task-nya, membuat task, dan berkomentar |
| E06 | `GET /api/members` hanya mengembalikan rekan satu workspace |
| E07 | Hash `#dashboard`, `#okr`, `#dm`, `#perdin`, `#raport-okr`, dan `#activity` dialihkan ke `#workspaces` |
| E08 | API OKR, DM, Perdin, halaman konten, divisi, dan Activity Log, serta membuat workspace, ditolak 403; API sesi, notifikasi, workspace, dan konfigurasi tetap 200 |
| E09 | Workspace publik yang tidak mengundangnya tertutup saat dibuka lewat ID langsung |
| E10 | Pencarian hanya mengembalikan workspace/task miliknya, tanpa anggota & OKR |
| E11 | Pengaturan hanya berisi Profil, Notifikasi, dan Keamanan |
| E02, E13 | Akun eksternal tidak muncul di pencarian anggota karyawan maupun di daftar peserta perjalanan dinas |
| E12 | Helpdesk membuat anggota eksternal dari Anggota & Tim, dan badge EKSTERNAL tampil |
| E14 | Penanda eksternal tidak berlaku untuk Helpdesk |
| E16 | Server menolak akun eksternal sebagai leader/assignee KR bulanan & tahunan (422) |
| E17 | Ranking performa & daftar Raport OKR tidak memuat akun eksternal |
| E18 | Akun eksternal ditolak sebagai approver final perjalanan dinas |
| E19 | Penanda eksternal tidak bisa digabung dengan HR. Di formulir, mencentang Eksternal melepas & mengunci HR/Finance/Approver |
| E20 | Anggota yang masih memegang KR periode aktif tidak bisa langsung dijadikan eksternal (409) |
| E21 | Server menolak akun eksternal sebagai peserta/PIC perjalanan dinas |
| E22 | Karyawan tidak bisa mengirim DM ke akun eksternal |
| E01, E15 | Persiapan dan pembersihan data uji |

**Hasil suite penuh:** 110 skenario lulus, 0 gagal, 3 dilewati. Smoke test CI: 9/9, 60/60, dan 27/27.

**Temuan baru (BUG-06, sudah ada sebelum perubahan ini — ✅ diperbaiki, lihat di bawah):** pada database yang benar-benar kosong, `node index.js` langsung berhenti dengan galat `no such table: sessions`.
- **Penyebab:** `db/sessions.js` menyiapkan query di tingkat modul, sebelum `initDb()` di `app.js` sempat membuat tabel.
- **Kenapa lolos:** CI dan E2E selalu menyiapkan database lewat skrip fixture lebih dulu.
- **Dampak:** instalasi baru dari nol gagal start.

### Pembaruan 24 Nov 2026 — perbaikan BUG-06

- **Perbaikan:** query sesi di `server/db/sessions.js` kini disiapkan saat pertama dipakai, bukan saat modul dimuat. Hasilnya, `node index.js` di database kosong langsung menjalankan seed dan siap melayani permintaan.
- **Regresi E2E:** skenario **H09** di `02-hak-akses.spec.js` menyalakan server sungguhan di database kosong. Skenario ini terbukti gagal tanpa perbaikan (`no such table: sessions`) dan lulus setelahnya.
- **Regresi CI:** workflow kini punya langkah **"Start di database kosong (install baru)"** sebelum fixture, sehingga bug serupa tertangkap sebelum deploy.
- **Hasil suite penuh:** 111 skenario lulus, 0 gagal, 3 dilewati. Smoke test CI: 9/9, 60/60, dan 27/27.

## 5. Catatan lain (bukan bug, perlu diputuskan)

1. **Raport OKR hanya menghitung KR tempat karyawan tercatat sebagai *assignee*.** Leader yang tidak sekaligus assignee mendapat raport kosong ("Belum ada Key Result untuk orang ini"). Bila leader juga dinilai, ini perlu diubah. Bila tidak, pastikan leader selalu dimasukkan sebagai assignee.
2. **Komentar task tidak memicu notifikasi** ke penanggung jawab. Notifikasi yang terkirim hanyalah "Ditambahkan ke Workspace".
3. ~~Teks kosong di halaman DM, "Mulai dari halaman anggota.", menyesatkan.~~ Sudah diganti bersama perbaikan BUG-04.
4. Hasil telaah kode yang belum diuji: tombol **Impersonate** tampil untuk anggota HR, tetapi server hanya mengizinkan admin/Helpdesk. HR akan mendapat pesan gagal.

## 6. Di luar cakupan putaran ini

Fitur berikut belum diuji E2E dan disarankan untuk putaran berikutnya:

- Data & Privasi: backup, import database, ekspor JSON. Fitur ini berisiko mengganti seluruh data, jadi perlu lingkungan terpisah.
- Konfigurasi Sistem, Threshold Performa, Konfigurasi Perjalanan Dinas (tarif, libur, SLA, kebijakan).
- Master OKR **Tahunan**, tipe KR selain Kuantitas (% progress, 1/0, checklist, waktu), dan capping point.
- Kirim raport OKR lewat DM: membutuhkan pembuatan PDF oleh Chromium di server.
- Perdin: pengajuan atas nama orang lain (konfirmasi PIC), Kembalikan/Revisi/Batalkan, pencatatan pembayaran Finance, rekap CSV/PDF, uang saku.
- Seret-lepas kartu di Board, tampilan Timeline & Kotak.
- Pengingat tenggat otomatis (job terjadwal) dan pengingat SLA perdin.
- Batas laju login (sudah diuji `server/scripts/smoke-test.js` di CI).

## 7. Cara mengulang pengujian

```bash
./e2e/jalankan.sh
```

Panduan lengkap ada di [`e2e/README.md`](../../e2e/README.md). Laporan HTML interaktif
(termasuk *trace* untuk skenario yang gagal) dibuka dengan
`npm --prefix e2e run report`.
