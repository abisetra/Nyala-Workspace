# Panduan Penggunaan Nyala Workspace

Nyala Workspace adalah aplikasi internal Nyalanesia untuk mengelola **OKR**
(Objective & Key Result), **pekerjaan tim** (workspace dan task), **pesan
langsung**, dan **perjalanan dinas**.

Panduan ini mengikuti versi 2.7.0. Setiap langkah di dalamnya sudah dicoba lewat
pengujian end-to-end pada 24 November 2026 (lihat
[laporan pengujian](pengujian/LAPORAN-PENGUJIAN-E2E.md)). Tangkapan layar diambil
dari server uji dengan data contoh.

> Alamat aplikasi: **https://workspace.nyalanesia.id**

---

## Daftar isi

1. [Mengenal peran & menu](#1-mengenal-peran--menu)
2. [Masuk, keluar, dan lupa password](#2-masuk-keluar-dan-lupa-password)
3. [Tata letak layar](#3-tata-letak-layar)
4. [Dashboard OKR](#4-dashboard-okr)
5. [OKR Monitoring — mengisi capaian key result](#5-okr-monitoring--mengisi-capaian-key-result)
6. [Workspaces — proyek & task](#6-workspaces--proyek--task)
7. [Direct Messages](#7-direct-messages)
8. [Perjalanan Dinas](#8-perjalanan-dinas)
9. [Pengaturan pribadi](#9-pengaturan-pribadi)
10. [Untuk HR, Helpdesk & Direksi: mengelola OKR](#10-untuk-hr-helpdesk--direksi-mengelola-okr)
11. [Untuk HR & Helpdesk: Raport OKR](#11-untuk-hr--helpdesk-raport-okr)
12. [Untuk Helpdesk: administrasi](#12-untuk-helpdesk-administrasi)
13. [Pertanyaan umum](#13-pertanyaan-umum)

---

## 1. Mengenal peran & menu

Setiap akun punya satu **level** (Helpdesk, Direksi, Vice President, Manager,
Staff, atau Intern). Menu yang tampil di sidebar mengikuti hak akses level
tersebut. Hak akses itu diatur Helpdesk di menu **Level & Hak Akses**.

Selain level, akun bisa diberi tanda tambahan:

- **HR**: mengelola OKR, raport, anggota, dan memverifikasi perjalanan dinas (HCGA).
- **Finance**: mencatat pembayaran perjalanan dinas.
- **Approver final**: persetujuan akhir perjalanan dinas (biasanya Direksi).
- **Eksternal**: untuk mitra, vendor, atau freelancer. Akun ini hanya bisa memakai Workspace (lihat 1.1).

Plotting yang berlaku saat ini:

| Menu | Staff | Manager | VP | Direksi | HR | Helpdesk |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| OKR Monitoring | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Raport OKR | | | | | ✓ | ✓ |
| Workspaces | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Direct Messages | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Perjalanan Dinas | ✓ | ✓ | ✓ | ✓ | ✓ (+ Konfigurasi) | ✓ (+ Konfigurasi) |
| Pengaturan | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Page Control | | | | ✓ | ✓ | ✓ |
| Activity Log | | | | | | ✓ |
| Level & Hak Akses | | | | | | ✓ |

Membuka halaman tanpa izin, misalnya lewat tautan yang dibagikan orang lain,
akan menampilkan pesan **"Tidak punya akses"**.

### 1.1 Akun eksternal (mitra, vendor, freelancer)

Akun bertanda **Eksternal** sengaja dibatasi, apa pun level yang dipilih:

| Bisa | Tidak bisa |
|---|---|
| Membuka **Workspaces**, tetapi hanya workspace tempat ia diundang sebagai anggota | Melihat workspace lain, termasuk workspace publik |
| Melihat, membuat, dan mengerjakan task di workspace itu: status, komentar, lampiran, Timeline | Membuat workspace baru |
| Menerima notifikasi workspace | Dashboard, OKR, Raport, Direct Messages, Perjalanan Dinas, halaman konten, Activity Log |
| **Pengaturan**: Profil, Notifikasi, Keamanan (ganti password) | Melihat daftar karyawan. Di pemilih penanggung jawab, ia hanya melihat rekan satu workspace. |

Setelah masuk, akun eksternal langsung dibawa ke halaman **Workspaces**. Tautan ke halaman lain otomatis dialihkan ke sana, dan server menolak akses ke data selain workspace.

Akun eksternal juga **dikeluarkan dari sistem lain**. Aturan ini dijaga di server, bukan hanya di tampilan:

| Modul | Aturan untuk akun eksternal |
|---|---|
| **OKR** | Tidak bisa dijadikan leader atau assignee Key Result (bulanan maupun tahunan). Tidak ikut Rangking Performa di dashboard, termasuk dashboard publik. |
| **Raport OKR** | Tidak muncul di daftar karyawan dan tidak dikirimi raport. |
| **Perjalanan Dinas** | Tidak bisa menjadi PIC, VP project, peserta, atau approver final. Tidak menerima notifikasi HCGA/Finance. |
| **Direct Messages** | Tidak bisa dikirimi pesan. |
| **Lainnya** | Tidak muncul di pencarian anggota, pilihan VP divisi, atau daftar Super Admin. |

Supaya data tetap rapi, ada dua batasan saat memasang penanda Eksternal:

- Anggota yang masih memegang **Key Result di periode aktif** atau masih terlibat di **perjalanan dinas yang sedang berjalan** tidak bisa langsung ditandai eksternal. Alihkan dulu tugasnya ke anggota lain. Data periode yang sudah ditutup tetap tersimpan sebagai riwayat.
- Penanda Eksternal tidak bisa digabung dengan tanda **HR**, **Finance**, atau **Approver final**. Saat kotak Eksternal dicentang, ketiga tanda itu otomatis dilepas.

Penanda Eksternal tidak berlaku untuk level **Helpdesk**.

Cara membuat akun eksternal ada di bagian 12.1.

## 2. Masuk, keluar, dan lupa password

![Halaman masuk](panduan/gambar/02-login.png)

**Masuk**

1. Buka alamat aplikasi, lalu klik **Masuk** di kanan atas.
2. Isi **Email** dan **Password** dari Helpdesk. Ikon mata menampilkan password yang diketik.
3. Klik **Masuk**. Anda langsung dibawa ke Dashboard.

Jika muncul "Email atau password salah.", periksa kembali isian Anda.

Setelah beberapa kali gagal, aplikasi meminta Anda **menunggu beberapa menit**.
Ini perlindungan terhadap tebakan password.

**Lupa password.** Klik **Lupa password?**. Aplikasi tidak mengirim email reset.
Hubungi **Helpdesk Nyalanesia**; Helpdesk akan mengatur password baru untuk Anda.

**Keluar**

1. Klik nama Anda di kanan atas.
2. Pilih **Keluar**.

Sesi langsung dicabut dan Anda kembali ke halaman publik.

**Tanpa login**, halaman utama menampilkan **Dashboard OKR publik**: ringkasan
objective, key result, rata-rata progres, dan rangking performa periode aktif.

![Dashboard publik](panduan/gambar/01-dashboard-publik.png)

## 3. Tata letak layar

![Dashboard](panduan/gambar/03-dashboard.png)

| Area | Fungsi |
|---|---|
| **Sidebar kiri** | Menu utama, halaman konten dari Page Control (mis. panduan internal), dan daftar **Workspace aktif** |
| **Kotak pencarian** (atas) | Cari task, workspace, anggota, atau objective. Ketik minimal 2 huruf. Pintasan: **⌘K** / **Ctrl+K**. Memilih **anggota** dari hasil pencarian langsung membuka pesan dengannya. |
| **Lonceng** | Notifikasi. Angka merah menunjukkan jumlah yang belum dibaca. Klik notifikasi untuk membuka item terkait; **Semua dibaca** menandai semuanya sudah dibaca. |
| **Nama Anda** (kanan atas) | **Profil saya**, **Pengaturan**, **Mode gelap/terang**, **Keluar** |
| **Ikon bulan** (bawah sidebar) | Beralih mode gelap/terang |

Di ponsel, sidebar disembunyikan; buka lewat tombol **☰ Menu** di kiri atas.

## 4. Dashboard OKR

Dashboard merangkum OKR periode aktif:

- Jumlah objective dan key result.
- Rata-rata progres (berbobot) dan revenue periode.
- Objective dan key result yang tercapai.
- Grafik tren.
- **Rangking Performa** per anggota.

Tombol di atas kartu mengatur apa yang ditampilkan:

- **OKR Bulanan / OKR Tahunan**: memilih jenis periode.
- **Semua OKR / OKR Saya**: OKR Saya hanya menampilkan key result tempat Anda menjadi leader atau assignee.
- **Semua divisi**: menyaring rangking per divisi.

## 5. OKR Monitoring — mengisi capaian key result

![OKR Monitoring](panduan/gambar/04-okr-monitoring.png)

Halaman ini menampilkan semua objective periode aktif beserta key result-nya.
Label di atas daftar menghitung status KR: **Kick off**, **On track**,
**Problem**, dan **Tertinggal**.

**Mengisi hasil (khusus leader key result)**

1. Klik **OKR saya** untuk menampilkan KR Anda saja.
2. Klik nama key result, atau ikon pensil di barisnya.
3. Isi **Hasil**. Target ditampilkan di bawah kolom.
   - Untuk tipe **1 Atau 0**, pilih **Belum (0)** atau **Sudah (1)**.
   - Untuk tipe **Check**, centang item yang selesai.
4. Tulis **Catatan**: kendala atau rencana tindak lanjut.
5. Klik **Simpan** → muncul "Perubahan disimpan".

![Mengisi hasil key result](panduan/gambar/05-okr-isi-hasil.png)

> **Siapa yang boleh mengisi?** Hanya **leader** key result tersebut, HR, dan
> Helpdesk. Assignee yang bukan leader bisa melihat KR, tetapi tidak bisa
> mengubah hasilnya. Penolakan ini juga berlaku di server.
>
> Tipe, bobot, target, tanggal, leader, assignee, dan status monitoring tidak
> diubah di sini, melainkan di **Master OKR** (bagian 10).

## 6. Workspaces — proyek & task

Workspace adalah ruang kerja proyek. Isinya tersusun bertingkat:
**Category → List → Task**.

![Daftar workspace](panduan/gambar/06-workspaces.png)

### 6.1 Membuat workspace

1. Buka **Workspaces**, lalu klik **+ Workspace**.
2. Isi **Nama workspace** (wajib) dan **Deskripsi** (opsional). Pilih **Ikon** dan **Warna**.
3. Pilih **Visibilitas**:
   - **Public**: terlihat seluruh tim.
   - **Private**: hanya terlihat oleh anggota workspace.
4. Pilih **Anggota**. Bisa juga ditambah belakangan. Setiap anggota mendapat notifikasi "Ditambahkan ke Workspace".
5. Klik **Buat** → "Workspace dibuat". Workspace baru langsung muncul di daftar dan di sidebar **Workspace aktif**.

### 6.2 Category, list, dan task

![Isi workspace](panduan/gambar/07-workspace-list.png)

1. Buka workspace, lalu klik **Category** (atau **Buat Category** bila masih kosong). Isi **Nama**, lalu **Simpan**.
2. Di baris category, klik ikon **+ Tambah list**. Isi nama list, lalu **Simpan**.
3. Di baris list, klik **+ Tambah task**. Isi:
   - **Nama**
   - **Deadline** (opsional)
   - **Deskripsi** (opsional)
   - **Penanggung jawab**: klik nama anggota untuk memilihnya.

   Klik **Simpan**.

Tab di atas daftar memilih task yang tampil:

- **Aktif**: task yang belum selesai.
- **My Tasks**: task yang ditugaskan kepada Anda.
- **Selesai**: task yang sudah selesai.
- **Semua**: seluruh task.

Kartu angka menunjukkan total task, yang selesai, yang terlambat, dan jumlah anggota.

### 6.3 Mengerjakan task

![Detail task](panduan/gambar/09-task-detail.png)

Klik nama task untuk membuka detailnya. Di sini Anda bisa:

- Mengubah **status**: To Do, In Progress, Blocked, On Hold, Done. Perubahan langsung tersimpan.
- Mengubah judul, deskripsi, **tanggal mulai**, **deadline**, dan penanggung jawab. Tanggal mulai dan deadline menentukan panjang bar di Timeline.
- **Unggah** lampiran (maks. 10 MB), mengunduh lampiran, atau menghapusnya.
- Menulis **komentar**: ketik lalu **Kirim** atau tekan Enter.
- **Hapus task**.

Untuk menandai task selesai dengan cepat, klik lingkaran di depan nama task.

### 6.4 Empat tampilan

Gunakan tombol **List**, **Board**, **Timeline**, dan **Kotak**.

| Tampilan | Isi |
|---|---|
| **List** | Task per category dan list, lengkap dengan status, penanggung jawab, dan deadline |
| **Board** | Kolom per status (To Do, In Progress, Blocked, On Hold, Done). Geser kartu ke kolom lain untuk mengubah statusnya. Bila kolom tidak muat di layar, gulir board ke samping. |
| **Timeline** | Jadwal task dalam bentuk bar di atas kalender (Gantt), lihat 6.5 |
| **Kotak** | Kartu task dikelompokkan per category |

Di layar laptop (di bawah ± 1536 px), panel **Anggota tim**, **Tenggat terdekat**, dan **Aktivitas** pindah ke bawah saat Anda membuka Board atau Timeline. Dengan begitu kolom board dan kalender mendapat lebar penuh.

![Tampilan board](panduan/gambar/08-workspace-board.png)

### 6.5 Timeline

![Tampilan timeline](panduan/gambar/08b-workspace-timeline.png)

Setiap task tampil sebagai bar dari **tanggal mulai** sampai **deadline**. Task yang hanya punya deadline tampil sebagai bar satu hari. Warna bar mengikuti status (abu-abu To Do, biru In Progress, merah Blocked, oranye On Hold, hijau Done), dan task yang terlambat diberi garis tepi merah. Garis tegak biru menandai hari ini.

**Mengatur tampilan**

- **Category / Status / Tanpa grup**: mengelompokkan baris. Klik judul grup untuk melipat atau membukanya.
- **Hari / Minggu / Bulan**: mengubah skala kalender.
- **Hari ini**: menggulir kalender kembali ke hari ini.
- Gulir ke samping untuk melihat tanggal lain. Kolom nama task dan baris tanggal tetap menempel di tempatnya.

**Mengubah jadwal langsung di Timeline**

| Yang ingin diubah | Caranya |
|---|---|
| Menggeser jadwal (mulai dan deadline sekaligus) | Seret bar ke kiri atau ke kanan |
| Mengubah deadline | Arahkan kursor ke bar, lalu tarik **tepi kanan** bar |
| Mengubah tanggal mulai | Tarik **tepi kiri** bar |
| Menjadwalkan task yang belum punya tanggal | Klik tanggal yang diinginkan di baris task bertuliskan "Belum terjadwal" |
| Membuka detail task | Klik bar (tanpa menggeser) atau klik nama task di kolom kiri |

Selama menyeret, tanggal baru dan jumlah harinya tampil di atas bar. Perubahan langsung tersimpan begitu tombol mouse dilepas. Tekan **Esc** untuk membatalkan seretan.

Jadwal hanya bisa diubah oleh anggota workspace. Bila Anda membuka workspace publik yang bukan milik Anda, Timeline hanya bisa dilihat.

### 6.6 Mengelola workspace

- **Atur** (di dalam workspace): mengubah nama, deskripsi, warna, dan visibilitas; menambah atau mengeluarkan anggota.
- Di halaman **Workspaces**, pemilik workspace (atau Helpdesk) bisa memakai ikon:
  - **Arsipkan**: workspace pindah ke tab **Arsip**.
  - **Pulihkan**: mengembalikan workspace dari tab Arsip.
  - **Hapus**: permanen, beserta seluruh category, list, dan task.

## 7. Direct Messages

![Direct Messages](panduan/gambar/10-direct-messages.png)

**Memulai percakapan baru**

1. Ketik nama rekan di **kotak pencarian atas**, minimal 2 huruf.
2. Di kelompok **Anggota**, klik namanya. Aplikasi membuka percakapan dengannya.

Cara ini berlaku dari halaman mana pun, termasuk saat Anda sedang berada di
halaman Direct Messages.

**Mengirim pesan**

- Ketik di kolom **Tulis pesan…**, lalu klik **Kirim** atau tekan **Enter**.
- Untuk melampirkan berkas, klik ikon **klip kertas**. Berkas yang mencurigakan ditolak.

Tanda ✓ berarti pesan terkirim, ✓✓ berarti sudah dibaca.

**Pesan masuk.** Saat Anda membuka halaman lain, pesan baru muncul sebagai
popup **Pesan langsung** di pojok layar, dalam waktu ± 15 detik. Anda bisa
membalas langsung dari popup itu.

Kotak **Cari anggota…** di halaman Direct Messages hanya menyaring percakapan yang sudah ada.

## 8. Perjalanan Dinas

![Daftar perjalanan dinas](panduan/gambar/11-perdin-daftar.png)

### 8.1 Alur persetujuan

```
Draft ──Ajukan──▶ (Konfirmasi PIC*) ──▶ Verifikasi HCGA ──▶ Menunggu VP ──▶ Menunggu Dirut ──▶ Disetujui ──▶ Diproses ──▶ Selesai
                                            │                    │                │
                                            └──── Kembalikan / Tolak (dengan alasan) ────┘
```

\* Tahap **Konfirmasi PIC** hanya muncul bila pengajuan dibuat atas nama orang
lain. Bila Anda sendiri PIC-nya, pengajuan langsung masuk ke Verifikasi HCGA.

Tahap VP bisa dilewati sesuai kebijakan di Konfigurasi.

### 8.2 Membuat pengajuan (semua karyawan)

![Form pengajuan](panduan/gambar/12-perdin-form.png)

1. Buka **Perjalanan Dinas**, lalu klik **Buat Pengajuan**.
2. **A. Identitas & Penugasan** — isi:

   | Kolom | Keterangan |
   |---|---|
   | Program | opsional |
   | **Nama kegiatan** | wajib |
   | Lokasi | opsional |
   | Klasifikasi area | pilih dari daftar |
   | **Tanggal mulai** / **Tanggal selesai** | wajib |
   | **PIC** | wajib; bawaannya Anda sendiri |
   | **VP project** | wajib |
   | Tujuan | opsional |

3. **B. Peserta**: centang anggota yang ikut, minimal satu. Tanggal berangkat/kembali mengikuti tanggal kegiatan dan bisa diubah per peserta.
4. **C. Rincian Biaya**: klik **Tambah baris** (minimal satu). Untuk setiap baris, isi:
   - **Kategori**
   - **Tanggal kebutuhan**
   - **Metode**: *Kantor membayar langsung* atau *Transfer ke karyawan*. Untuk transfer, pilih juga penerimanya.
   - **Nominal (Rp)**
   - **Rincian**, mis. nomor penerbangan
   - Peserta yang memakai biaya ini

   Nominal **Uang saku** tidak diisi pengaju; nominalnya ditentukan HCGA.
5. **D. Ringkasan** menghitung total yang diajukan, porsi kantor, dan porsi transfer.
6. Pilih salah satu:
   - **Simpan draf**: disimpan dulu tanpa diajukan.
   - **Ajukan** → **Ya**: muncul "Pengajuan terkirim".

Bila ada isian yang kurang, muncul kotak merah **"Pengajuan belum lengkap"** berisi daftar kekurangannya.

### 8.3 Memberi keputusan (PIC, HCGA, VP, Direksi)

Tab **Perlu tindakan saya** berisi pengajuan yang menunggu keputusan Anda. Klik
**Detail** untuk membukanya.

![Detail pengajuan](panduan/gambar/13-perdin-detail.png)

1. **HCGA (HR)** memverifikasi setiap baris biaya:
   - Isi nominal di kolom **Verifikasi** lalu klik ✓, atau klik **Verifikasi semua** bila semua sesuai pengajuan.
   - Bila nominal dikoreksi, alasan wajib diisi minimal 5 karakter.
   - Status **uang saku** tiap peserta juga diatur di sini.
2. Di kartu **Keputusan Anda**, klik tombol yang sesuai: **Konfirmasi**, **Teruskan**, **Setujui**, **Tolak**, atau **Kembalikan**.
3. Isi catatan. Untuk **Tolak** dan **Kembalikan**, alasan wajib diisi minimal 5 karakter.
4. Klik **Simpan**, lalu **Ya**.

Anda tidak bisa menyetujui pengajuan yang Anda buat sendiri.

### 8.4 Setelah disetujui (HCGA & Finance)

1. HCGA klik **Mulai proses** → status menjadi *Diproses*.
2. Pemesanan bisa diperbarui lewat **Ubah pemesanan** di tiap baris biaya.
3. Isi nominal **Realisasi** di setiap baris biaya, lalu klik ✓.
   Pengajuan **tidak bisa diselesaikan** sebelum semua baris punya nominal realisasi.
4. Klik **Selesaikan** → **Ya** → status menjadi *Selesai*.
5. **Finance** mencatat transfer lewat **Catat bayar**: isi tanggal dan referensi transfer.

Fitur lain di halaman detail:

- **CSV** / **PDF**: mengunduh pengajuan.
- **Lampiran**: unggah struk atau bukti persetujuan.
- **Riwayat**: mencatat setiap tindakan.
- **Revisi** dan **Batalkan**: tersedia untuk PIC sesuai status pengajuan.

> **Tip:** klik **Segarkan** untuk memuat ulang daftar tanpa me-refresh halaman.

## 9. Pengaturan pribadi

Buka **Pengaturan** di sidebar, atau lewat menu nama Anda. Setiap orang punya tiga tab berikut:

| Tab | Kegunaan |
|---|---|
| **Profil** | Mengubah **Nama lengkap** dan **Nama singkat**. Email hanya bisa diubah Helpdesk. → "Profil disimpan" |
| **Notifikasi** | Memilih pengingat tenggat task (H-1, H-2, H-3, H-5, H-7, H-14) → **Simpan** |
| **Keamanan** | Mengganti password |

![Keamanan](panduan/gambar/18-keamanan.png)

**Mengganti password**

1. Buka tab **Keamanan**.
2. Isi **Password lama**, **Password baru** (minimal 6 karakter), dan **Konfirmasi password baru**.
3. Klik **Ubah password** → "Password berhasil diubah".

Setelah itu, password lama tidak berlaku lagi.

## 10. Untuk HR, Helpdesk & Direksi: mengelola OKR

Tab tambahan di **Pengaturan**, tergantung hak akses Anda:

- Periode OKR
- Master OKR Bulanan / Tahunan
- Anggota & Tim
- Threshold Performa
- Konfigurasi Sistem
- Data & Privasi

### 10.1 Periode OKR

![Periode OKR](panduan/gambar/14-periode-okr.png)

Urutan menyiapkan periode baru:

1. **Periode tahunan.** Di kartu **Tambah Periode**, pilih **Tahunan**, isi tahun, lalu klik **Tambah Tahun ⟨tahun⟩**. Rentangnya otomatis 1 Januari – 31 Desember.
2. **Periode bulanan.** Pilih **Bulanan**, pilih periode tahunan dan **Bulan**, lalu klik **Tambah Bulan**.
3. **Aktifkan.** Di kartu **Periode OKR Aktif**, pilih bulan lalu klik **Jadikan Aktif**. Periode aktif inilah yang dipakai Dashboard dan Monitoring.
4. **Periode Restrukturisasi** (opsional). Isi **Mulai** dan **Selesai**, lalu **Simpan**. Di luar rentang ini, hanya admin dan Direksi yang bisa menambah atau menghapus Objective. Mengisi hasil KR tidak dibatasi tanggal ini.

Di **Riwayat Periode** Anda bisa:

- mengisi target revenue dan realisasinya per bulan;
- menutup atau mengaktifkan bulan;
- menyembunyikan periode;
- mengunci periode tahunan.

### 10.2 Master OKR

![Master OKR Bulanan](panduan/gambar/15-master-okr.png)

1. Pilih periode di kanan atas, lalu klik **Tambah Objective**. Isi **Nama Objective** dan **Deskripsi**, lalu **Simpan**.
2. Di kartu objective, klik **Tambah KR**, lalu isi:
   - **Nama Key Result**
   - **Leader**: pilih satu orang. Wajib; leader adalah orang yang mengisi hasil.
   - **Assignees**: pilih satu atau lebih, lalu klik **Selesai**.
   - **Tanggal Mulai** dan **Tanggal Selesai**: wajib.
   - **Bobot**: 1–5.
   - **Tipe OKR**: Kuantitas, % progress, 1 Atau 0, Check, atau Waktu.
   - **Capping Point**
   - **Target**
3. Klik **Simpan**.

Mengubah dan menghapus:

- Ubah KR lewat ikon pensil.
- Hapus KR atau objective lewat ikon tempat sampah, lalu konfirmasi **Ya**.
- Nama objective diubah dari halaman **OKR Monitoring**.

## 11. Untuk HR & Helpdesk: Raport OKR

![Raport OKR](panduan/gambar/16-raport-okr.png)

1. Buka **Raport OKR**, lalu pilih **Periode** dan **Karyawan**.
2. Raport menampilkan:
   - identitas karyawan;
   - total bobot, total nilai, capaian (%), dan predikat;
   - rincian per objective.
3. Pilih tindakan:
   - **Cetak / PDF**: mencetak atau menyimpan raport sebagai PDF lewat dialog cetak browser.
   - **Kirim**: mengirim raport PDF ke karyawan terpilih lewat Direct Message.
   - **Kirim Ke Semua Anggota**: mengirim raport ke seluruh anggota yang terdaftar di OKR periode itu.

> Raport dihitung dari key result tempat karyawan tercatat sebagai
> **assignee**. Leader yang tidak sekaligus assignee akan mendapat raport kosong.

## 12. Untuk Helpdesk: administrasi

### 12.1 Anggota & Tim (Pengaturan → Anggota & Tim)

![Anggota & Tim](panduan/gambar/17-anggota-tim.png)

**Menambah anggota**

1. Klik **Tambah Anggota**.
2. Isi:
   - **Nama Lengkap** dan **Panggilan / Username** (wajib)
   - **Email** dan **Password**: dipakai untuk login
   - **Divisi**, **Level**, dan **Jabatan**
   - **Akun eksternal (hanya Workspace)**: centang untuk mitra, vendor, atau freelancer. Lihat 1.1.
   - Tanda **HR**, **Finance**, atau **Approver final**, bila perlu (hanya Helpdesk)
3. Klik **Simpan**.

**Mengubah data atau mereset password**

1. Klik ikon pensil di kartu anggota.
2. Ubah data yang perlu. Untuk mereset password, isi kolom **Password**; kosongkan bila password tidak diubah.
3. Klik **Simpan**.

Kartu anggota eksternal ditandai badge **EKSTERNAL**. Untuk memberinya akses ke sebuah proyek, pemilik workspace menambahkannya sebagai anggota, lewat **Atur → + Tambah anggota…** atau saat membuat workspace. Untuk mencabut status eksternal, buka **Edit Anggota**, hapus centang **Akun eksternal**, lalu simpan.

**Impersonate (masuk sebagai anggota)** — untuk membantu memecahkan masalah:

1. Klik **Impersonate** di kartu anggota, lalu **Ya**.
2. Banner kuning **"Mode impersonasi"** muncul di atas layar.
3. Selesai membantu, klik **Kembali ke akun saya**.

Selama impersonasi, password dan data perjalanan dinas tidak bisa diubah.

**Menghapus anggota:** klik ikon tempat sampah, lalu **Ya**. Penghapusan ini permanen.

**Divisi:** ditambah lewat **Tambah Divisi**, berisi nama, warna, dan VP divisi.

### 12.2 Level & Hak Akses

![Level & Hak Akses](panduan/gambar/19-level-hak-akses.png)

- **Kelola** di kartu level membuka daftar izin per modul (Lihat, Buat, Edit, Hapus, dan seterusnya). Centang izin yang diinginkan, lalu klik **Simpan Permissions**.
- **Buat Level Baru** menambah level khusus. Level bawaan bertanda *System* tidak bisa dihapus.
- **Super Admin** memberi akses penuh kepada anggota tertentu.

### 12.3 Page Control — halaman konten internal

![Page Control](panduan/gambar/20-page-control.png)

**Membuat halaman** (mis. panduan cuti, SOP)

1. Klik **Halaman baru** dan isi judulnya.
2. Tulis isinya di tab **Tulis** (atau **HTML**). Cek hasilnya di **Pratinjau**.
3. Ubah status dari **Draf** menjadi **Terbit**, lalu klik **Simpan**.

Halaman yang terbit tampil di sidebar semua pengguna, dikelompokkan per **Kategori**.

Halaman yang dihapus masuk ke **Sampah** dan masih bisa dipulihkan. **Riwayat versi** menyimpan versi-versi lama sebuah halaman.

### 12.4 Activity Log

![Activity Log](panduan/gambar/21-activity-log.png)

Activity Log mencatat semua aktivitas: masuk/keluar, perubahan OKR, workspace,
anggota, dan sebagainya.

Catatan bisa disaring berdasarkan teks, pelaku, jenis aksi, dan rentang tanggal.
Klik sebuah baris untuk melihat rincian perubahannya, atau klik **Unduh CSV**
untuk mengekspor.

### 12.5 Data & Privasi

- **Backup database**: mengunduh salinan lengkap database.
- **Export**: semua data, atau data satu anggota, dalam format JSON.
- **Import**: **mengganti seluruh data**. Hanya lakukan bila benar-benar paham akibatnya, dan setelah membuat backup.

## 13. Pertanyaan umum

**Menu yang saya butuhkan tidak ada.**
Hak akses level Anda belum mencakup menu itu. Minta Helpdesk mengaturnya di
**Level & Hak Akses**.

**Saya tidak bisa mengisi hasil key result.**
Hanya **leader** KR (serta HR dan Helpdesk) yang boleh mengisi. Pastikan Anda
dipilih sebagai leader di Master OKR.

**Raport saya kosong padahal saya leader KR.**
Raport menghitung KR tempat Anda tercatat sebagai **assignee**. Minta HR
menambahkan Anda sebagai assignee.

**Saya tidak menerima notifikasi saat ditugaskan task.**
Notifikasi "Task Baru Ditugaskan" dikirim ke setiap penanggung jawab, kecuali
pembuat task sendiri. Periksa lonceng notifikasi. Pengingat tenggat mengikuti
pilihan di **Pengaturan → Notifikasi**.

**Lupa password atau akun terkunci.**
Hubungi Helpdesk. Batas percobaan masuk akan pulih sendiri setelah ± 15 menit.
