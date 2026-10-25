# Aturan Perizinan OKR

Dokumen singkat supaya aturan ini tidak berubah tanpa sengaja.
Implementasi: `server/middleware/auth.js`.

## Ringkasan

| Aksi | Dibatasi periode restrukturisasi? | Siapa yang boleh |
| --- | --- | --- |
| **Tambah / hapus Objective** | **Ya** | admin, BoD kapan saja; VP & Manager hanya di dalam jendela |
| Edit Objective (judul, deskripsi) | Tidak | Manager ke atas |
| **Tambah / hapus Key Result** | Tidak | Manager ke atas |
| **Isi / ubah Qty Result & Monitoring KR** | **Tidak** | Manager ke atas; Staff hanya KR miliknya (leader/assignee) |

Intinya: **periode restrukturisasi hanya mengatur penambahan/pengurangan Objective.**
Mengisi progress Key Result tidak pernah diblokir tanggal.

## Tanggal restrukturisasi bersifat GLOBAL

Sebelumnya disimpan per periode (`okr_periods.restructure_start_date/_end_date`),
sehingga tiap bulan bisa berbeda dan harus diatur ulang. Sekarang disimpan sebagai
system setting:

- `okr_restructure_start`
- `okr_restructure_end`

Kolom lama tetap dibaca sebagai *fallback* untuk data yang belum dimigrasi.
Endpoint `GET /api/okr/periods/restructure-status` mengembalikan sumbernya
(`source: "global" | "period"`).

Pengaturan UI: **Pengaturan → Periode OKR → card "Periode Restrukturisasi"**.

## Perubahan lain yang menyertainya

1. **Role `admin` disamakan dengan `is_admin`.**
   Kolom lama `members.is_admin` dan kolom baru `members.role` sempat tidak sinkron:
   user dengan `role = "admin"` tetapi `is_admin = 0` kehilangan akses ke tab admin
   dan ditolak guard. Normalisasi dilakukan sekali di `massageMember()`
   (`server/db/members.js`), jadi semua pengecekan lama ikut benar.

2. **Respons `/api/*` tidak lagi di-cache browser.**
   Tanpa `Cache-Control: no-store`, perubahan sesi/permission tidak terlihat sampai
   hard refresh (gejalanya: tab admin hilang padahal role sudah benar).

3. **Pembuatan periode dipusatkan.**
   Dulu tersebar di halaman Master OKR. Sekarang di
   **Pengaturan → Periode OKR** (bulanan & tahunan), dan tombol di halaman Master OKR
   mengarah ke sana lewat `#settings:okr_period`.

## Level (role & level digabung)

Sejak penyatuan, aplikasi hanya punya **satu konsep akses: Level**. Kolom
`members.role` (key: `superadmin`, `admin`, `helpdesk`, `bod`, `vp`, `manager`,
`staff`, `intern`) dan `members.level` (nama tampilan) selalu ditulis
bersamaan oleh server — UI hanya menampilkan satu dropdown "Level".

| Level | Peringkat | Catatan |
|---|---|---|
| superadmin | 5 | Akses penuh, di atas admin |
| admin | 4 | Administrator |
| helpdesk | 3 | Setara admin untuk operasional |
| bod | 3 | Direksi |
| vp | 2 | Vice President |
| manager | 1 | Manajer |
| staff | 0 | Anggota tim |
| intern | 0 | Magang |

- Buka kunci periode yang sudah lewat: `superadmin`, `admin`, `helpdesk`.
- Level `superadmin` mewarisi seluruh permission level `admin`; level `vp`
  mewarisi permission level `manager` (disalin otomatis saat migrasi).
