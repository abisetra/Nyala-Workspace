# Nyala Workspace — Design System

Dokumen ini menjelaskan fondasi tampilan (Batch 1). Halaman-halaman dipoles
bertahap di atas fondasi ini tanpa mengubah logika/fitur.

## Arah desain

Clean SaaS modern: sidebar gelap, kanvas terang, kartu radius besar dengan
shadow lembut, tipografi rapi, aksen oranye brand, dan **mode gelap penuh**.

Mockup acuan ada di `design/mockups/` (file `5-clean-saas-v2.html` dan
`6-master-okr.html` bisa dibuka langsung di browser).

## Satu sumber kebenaran warna: `src/theme.js`

```js
export const PALETTES = { light: {...}, dark: {...} }   // nilai hex
```

`applyTheme(name)` melakukan dua hal:

1. Menulis setiap token ke CSS variable `--c-*` di `<html>` → dipakai Tailwind
   (`bg-surface`, `text-mute`, `border-line`, …) dan kelas `.ui-*`.
2. Mengubah palet aktif yang dibaca oleh `C`.

### Kenapa `C` sebuah Proxy

Seluruh kode lama memakai `C.text`, `C.line`, dst. di 1.200+ inline style.
`C` di `src/constants.js` adalah **Proxy** yang membaca palet aktif saat
diakses, sehingga:

- ganti tema → semua inline style ikut berubah tanpa menyentuh 14 halaman;
- nilai tetap hex, jadi pola lama `C.flame + "26"` (alpha 8-digit) tetap valid.

Konsekuensi: komponen harus **re-render** saat tema berganti. Itu tugas
`ThemeProvider` (`src/contexts/ThemeContext.jsx`) yang menyimpan tema di state.

## Tailwind

Tailwind dimuat sebagai **build proper** (bukan CDN lagi):

- `tailwind.config.js` — warna menunjuk `var(--c-*)`, `darkMode: "class"`.
- `postcss.config.js` — tailwind + autoprefixer.
- `src/index.css` — `@tailwind` + base + kelas komponen `.ui-*`.

Keuntungan dibanding CDN: tidak butuh internet saat runtime, tidak ada FOUC,
bisa custom theme, dan CSS ikut ter-minify saat build.

> Catatan: kelas Tailwind bersifat JIT — hanya kelas yang tertulis di
> `content` yang digenerate. Jangan mengharapkan kelas "dinamis" hasil
> penyusunan string runtime.

## Kelas komponen yang tersedia

| Kelas | Kegunaan |
| --- | --- |
| `.ui-btn` + `.ui-btn-primary/secondary/ghost/danger` | tombol, varian + `.ui-btn-sm` / `.ui-btn-lg` |
| `.ui-input`, `.ui-label` | input & select dengan focus ring |
| `.ui-card`, `.ui-card-pad`, `.ui-card-head`, `.ui-card-title`, `.ui-card-sub` | kartu |
| `.ui-chip`, `.ui-chip-active` | filter/pill |
| `.ui-badge` | badge dengan titik status |
| `.ui-nav-item`, `.ui-nav-item-active` | item sidebar |
| `.ui-th`, `.ui-td`, `.ui-row` | tabel (header sticky) |
| `.ui-kbd`, `.ui-progress`, `.ui-divider` | detail kecil |

## Komponen React (`src/components/UI.jsx`)

Ekspor lama dipertahankan agar halaman tidak perlu diubah:

`Avatar`, `Badge`, `Card`, `Button`, `Modal`, `Input`, `Select`

Tambahan untuk batch berikutnya:

`IconButton`, `Segmented`, `StatusBadge`, `EmptyState`, `Skeleton`

`Modal` sekarang menutup dengan **Escape** dan punya header ber-tombol tutup.

## Mode gelap

- Toggle di topbar (ikon matahari/bulan) dan di layar login.
- Disimpan di `localStorage` dengan key `nyala-theme`.
- Default mengikuti `prefers-color-scheme` sistem.
- `index.html` menyetel tema sebelum paint pertama agar tidak ada kedipan putih.

## Menambah halaman baru

1. Pakai kelas `.ui-*` / warna Tailwind (`bg-surface`, `text-txt`, `border-line`).
2. Kalau butuh warna dinamis di JS, ambil dari `C` (bukan hex literal), supaya
   otomatis ikut dark mode.
3. Jangan menulis `#fff` / `#F8F9FA` langsung — itu yang membuat dark mode
   bocor di halaman lama dan akan diperbaiki bertahap.
