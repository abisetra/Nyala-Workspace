# Panduan pengguna (PDF)

Berkas PDF panduan per peran disajikan dari aplikasi, bukan dari folder ini,
supaya tidak ada dua salinan yang bisa berbeda:

```
client/public/panduan/*.pdf
```

Alamat unduh di aplikasi: `/panduan/<nama-berkas>.pdf` (mis.
`/panduan/Panduan-Pengguna-Staff.pdf`).

Untuk memperbarui panduan: ganti berkas di `client/public/panduan/`, lalu
sebutkan perubahannya di `CHANGELOG.md`. Jangan menaruh salinan PDF di `docs/`.
