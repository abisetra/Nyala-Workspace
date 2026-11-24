# Pengujian End-to-End (E2E) Nyala Workspace

Pengujian E2E menjalankan aplikasi sungguhan (API Express + UI React hasil
`vite build`) dan mengendalikannya lewat Google Chrome dengan
[Playwright](https://playwright.dev), persis seperti pengguna mengeklik layar.

Hasil pengujian terakhir: [docs/pengujian/LAPORAN-PENGUJIAN-E2E.md](../docs/pengujian/LAPORAN-PENGUJIAN-E2E.md).

## Prasyarat

| Kebutuhan | Keterangan |
|---|---|
| Node.js **20.20.2** lewat nvm | `nvm install 20.20.2`. Wajib karena `better-sqlite3` di `server/node_modules` dikompilasi untuk Node 20. |
| Google Chrome | Sudah terpasang di `/Applications`. Playwright memakainya langsung, jadi tidak perlu mengunduh browser. |
| Dependensi server & klien | `npm --prefix server install` dan `npm --prefix client install` (sekali saja). |

Skrip otomatis memakai `~/.nvm/versions/node/v20.20.2/bin`, walaupun Node bawaan
mesin berversi lain.

## Menjalankan

```bash
./e2e/jalankan.sh
```

Langkah yang dikerjakan skrip:

1. Memasang `@playwright/test` bila belum ada. Unduhan browser dilewati.
2. Build klien (`client/dist`).
3. Membuat ulang **database uji kosong** di `e2e/.data/e2e.sqlite` beserta akun uji.
4. Menyalakan server uji di **http://localhost:5199** (UI dan API dalam satu origin, sama seperti produksi).
5. Menjalankan 10 berkas skenario secara berurutan, lalu mematikan server.

Variasi:

```bash
./e2e/jalankan.sh --headed                    # lihat browsernya bekerja
./e2e/jalankan.sh tests/06-perdin.spec.js     # satu berkas saja
E2E_PORT=5198 ./e2e/jalankan.sh               # port lain
E2E_LEWATI_BUILD=1 ./e2e/jalankan.sh          # lewati build klien (dist sudah baru)
E2E_TANGKAPAN=1 ./e2e/jalankan.sh             # perbarui gambar di docs/panduan/gambar
npm --prefix e2e run report                   # buka laporan HTML terakhir
```

Keluaran:

- `e2e/laporan/html/`: laporan HTML interaktif. Untuk skenario yang gagal, berisi trace, tangkapan layar, dan snapshot DOM.
- `e2e/laporan/hasil.json`: hasil dalam format mesin.

## Keamanan data

- Pengujian **tidak pernah** memakai `server/db/nyalaos.sqlite` (salinan produksi) dan tidak menyentuh container Docker di port 5373.
- `scripts/siapkan-db.mjs` menolak berjalan bila `DB_PATH` berada di luar `e2e/.data/`.
- Berkas unggahan uji dibersihkan sendiri:
  - Lampiran task dihapus lewat UI oleh skenario W04.
  - Lampiran DM dihapus oleh `global-teardown.js`.
- `E2E_BASE_URL=http://host:port` mengarahkan pengujian ke server yang **sudah berjalan**. Akibatnya:
  - Server itu harus punya akun uji yang sama.
  - Skenario akan membuat dan menghapus data di sana.
  - **Jangan** dipakai untuk produksi maupun salinannya.

## Akun uji

Akun ditentukan di `akun-uji.mjs` dan hanya ada di database uji. Kata sandinya juga ada di berkas itu.

| Peran | Email | Anggota seed |
|---|---|---|
| Helpdesk (admin) | helpdesk@uji.local | Lenang Manggala |
| Direksi (approver final perdin) | direksi@uji.local | Khabib Bima Setiyawan |
| Vice President | vp@uji.local | Wildan Ibnu Chory |
| Manager | manager@uji.local | Eka Indrayani |
| Manager + HR (HCGA) | hr@uji.local | Ririn Hani |
| Staff | staff@uji.local | Abiyyu Setrayana |
| Akun eksternal (mitra/vendor) | mitra@uji.local | Mitra Vendor Uji (dibuat fixture) |

Plotting **Level & Hak Akses** di database uji disamakan dengan plotting
produksi per 24 Nov 2026 (`PLOTTING_HAK_AKSES`). Install baru sendiri tidak
memberi izin inti ke level non-admin (lihat BUG-01 di laporan).

Login dilakukan sekali per peran di `global-setup.js`, lalu cookie sesinya
dipakai ulang. Ini perlu karena server membatasi login maksimal 15 kali per IP
per 15 menit.

## Struktur

```
e2e/
├── jalankan.sh               # titik masuk
├── playwright.config.js
├── akun-uji.mjs              # akun & plotting hak akses uji
├── global-setup.js           # login per peran → .auth/<peran>.json
├── global-teardown.js        # bersihkan lampiran DM uji
├── scripts/
│   ├── mulai-server.sh       # build + DB uji + server (dipanggil Playwright)
│   └── siapkan-db.mjs        # database uji kosong + akun
└── tests/
    ├── bantuan.js            # fungsi bantu bersama
    ├── 01-autentikasi.spec.js
    ├── 02-hak-akses.spec.js
    ├── 03-okr.spec.js
    ├── 04-workspace.spec.js
    ├── 05-pesan.spec.js
    ├── 06-perdin.spec.js
    ├── 07-admin.spec.js
    ├── 08-tampilan.spec.js
    ├── 09-timeline.spec.js     # tata letak laptop + Timeline interaktif
    ├── 10-eksternal.spec.js    # akun eksternal: hanya workspace
    └── 99-tangkapan-layar.spec.js   # hanya aktif dengan E2E_TANGKAPAN=1
```

## Mencatat bug yang belum diperbaiki

Saat ini tidak ada bug yang diketahui: BUG-01 s.d. BUG-05 sudah diperbaiki, dan
skenario pembuktinya kini menjadi uji regresi biasa.

Bila menemukan bug baru yang belum bisa langsung diperbaiki, tandai skenario
pembuktinya dengan `test.fail(true, "BUG-xx …")`.

- Di keluaran `list`, skenario seperti ini tampil dengan tanda ✘, tetapi dihitung **lulus**: kegagalannya memang diharapkan.
- Bila bugnya sudah diperbaiki, skenario itu justru akan **gagal** dengan pesan "Expected to fail, but passed". Hapus baris `test.fail` tersebut supaya skenario kembali menjadi uji regresi biasa.
