# Keamanan Nyala Workspace

Ringkasan status temuan audit November 2026. Dokumen ini menggantikan
`SECURITY-AUDIT.md`, `SECURITY_AUDIT.md`, `COMPLETION_REPORT.md`, dan `SUMMARY.md`
yang sudah tidak akurat (beberapa klaimnya, seperti "tanpa eskalasi hak",
terbantah oleh temuan di bawah).

Rincian alasan dan lokasi kode: `docs/audit/AUDIT-KODE-2026-11.md`.
Rencana kerja yang belum selesai: `docs/audit/RENCANA-LANJUTAN.md`.

## Status temuan

| # | Temuan | Status |
|---|---|---|
| S-1 | Path traversal lampiran (`/api/attachments`) | ✅ ditutup 2.2.1 — `path.resolve` + cek containment |
| S-2 | Session ID 7 karakter dari `Math.random` | ✅ ditutup 2.2.1 — `crypto.randomBytes(32)` base64url |
| S-3 | Eskalasi hak lewat `PATCH /api/members` (role/is_hr/password) | ✅ ditutup 2.2.1 — khusus admin, tidak bisa mengubah diri sendiri |
| S-4 | Crash server dari login `password` non-string | ✅ ditutup 2.2.1 — validasi tipe + `unhandledRejection` |
| S-5 | Stored XSS (cetak Perdin, lampiran DM, HTML halaman) | ✅ ditutup 2.2.1 — `esc()` + allowlist MIME + `sanitize-html` |
| S-6 | Non-anggota bisa menulis di workspace publik | ✅ ditutup 2.2.1 — `readOnly` di semua penjaga PM |
| S-7 | Router `workspaces.js` tanpa cek kepemilikan | ✅ ditutup 2.7.0 — router dicabut (dead code) |
| S-8 | Impersonasi: bisa menyamar sebagai admin, tidak tercatat, sesi 30 hari | ⏳ butuh keputusan pemilik (K3) — catatan: aksi tulis perdin sudah ditolak saat impersonasi |
| S-9 | `GET /api/system-config` membocorkan `perdin.final_approver_ids` | ✅ ditutup 2.7.0 — kategori `perdin` hanya untuk HR/helpdesk/admin |
| S-10 | `GET /api/members` & `/api/divisions` tanpa login | ✅ ditutup 2.7.0 — `requireAuth` |
| S-11 | Restore DB menimpa file live sementara WAL aktif | ✅ ditutup 2.3.0 — satu implementasi, integrity check, hanya admin |

## Temuan tingkat sedang yang masih terbuka

- **Sesi**: belum ada idle timeout; minimal password 8 belum ditegakkan.
- **Rate limit login**: disimpan di memori (hilang saat restart) dan bergantung
  pada `TRUST_PROXY`; perlu dipastikan jumlah hop proxy riil di VPS.
- **Impersonasi**: belum tercatat di Activity Log.
- **Notifikasi**: tabel belum dipangkas otomatis (batas `limit` sudah 1–100).
- **Pesan error**: sebagian handler masih mengembalikan pesan internal; sudah
  dibersihkan untuk PM task dan impor.
- **DM**: pembuatan percakapan belum memvalidasi peserta; "hapus semua pesan"
  masih menunggu keputusan pemilik (K2).

## Prinsip yang dijaga

1. Semua otorisasi di server; UI hanya menyembunyikan tombol.
2. Pelaku selalu `req.user.id`, tidak pernah dari body request.
3. Nominal uang saku Perdin hanya untuk HCGA, Finance, dan approver final —
   admin/helpdesk tidak, termasuk pada ekspor CSV.
4. Tabel audit Perdin (`travel_events`, `travel_approvals`) append-only
   (trigger SQLite).
5. Setiap perubahan skema lewat `server/db/migrations/NNN-*.js`, tidak pernah
   diubah langsung di database.
