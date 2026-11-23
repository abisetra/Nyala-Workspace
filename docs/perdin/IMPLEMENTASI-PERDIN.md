# Implementasi Modul Perjalanan Dinas (Perdin) — Fase 0 s.d. Fase 3

> Dokumen eksekusi sekali jalan untuk membangun modul Perdin di Nyala Workspace.
> Sumber: PRD Perdin (Claude Docs), prototipe `Nyala_Workspace_Perdin_v11` dan Brief IT v11 (20 Nov 2026).
> Disusun: 23 November 2026 · Target versi aplikasi: **2.2.0**

---

## Daftar isi

1. [Cara memakai dokumen ini](#1-cara-memakai-dokumen-ini)
2. [Asumsi default untuk keputusan terbuka](#2-asumsi-default-untuk-keputusan-terbuka)
3. [Penyesuaian dari PRD setelah membaca codebase](#3-penyesuaian-dari-prd-setelah-membaca-codebase)
4. [Peta file](#4-peta-file)
5. [Kosakata: status, tahap, peran](#5-kosakata-status-tahap-peran)
6. [Fase 0 — Fondasi](#6-fase-0--fondasi)
7. [Fase 1 — MVP inti (P0)](#7-fase-1--mvp-inti-p0)
8. [Fase 2 — HCGA dan Finance (P1)](#8-fase-2--hcga-dan-finance-p1)
9. [Fase 3 — Lanjutan (P2)](#9-fase-3--lanjutan-p2)
10. [Rilis dan pasca-rilis](#10-rilis-dan-pasca-rilis)
11. [Lampiran](#11-lampiran)

---

## 1. Cara memakai dokumen ini

- Kerjakan berurutan: **Fase 0 → 1 → 2 → 3**. Setiap fase punya *Definition of Done* (DoD); jangan lanjut sebelum DoD fase sebelumnya lulus.
- Semua langkah bersifat **idempoten**: migrasi memakai pola cek-lalu-buat yang sudah dipakai di `server/db/connection.js`, sehingga aman dijalankan berulang di DB lama maupun baru.
- Aturan bisnis yang belum disahkan manajemen **tidak di-hardcode**; nilainya dibaca dari `system_config` kategori `perdin` dengan default di bagian 2. Saat SK terbit, cukup ubah konfigurasi, tanpa deploy.
- Jalankan lokal dengan `npm run dev` (server :5170, client :5173) atau Docker (`docker compose up -d --build`).
- Gaya kode mengikuti repo: ESM, Express `Router`, `better-sqlite3` sinkron, nama fungsi/variabel bahasa Indonesia untuk kode baru, pesan error berbahasa Indonesia.

**Aturan emas (berlaku di semua fase):**

1. Actor selalu `req.user.id`. Jangan pernah membaca identitas pelaku dari body request.
2. Semua otorisasi di server. UI hanya menyembunyikan tombol.
3. Nominal disimpan sebagai `INTEGER` rupiah bulat. Tanggal kalender `TEXT 'YYYY-MM-DD'`. Waktu kejadian `INTEGER` epoch ms.
4. Nominal uang saku hanya keluar dari API untuk HCGA, Finance, dan approver final. Tidak ada bypass admin/helpdesk.
5. Sesi impersonasi (`req.user.impersonated_by`) **tidak boleh** melakukan aksi tulis perdin apa pun.
6. Tabel audit (`travel_events`, `travel_approvals`) append-only, dijaga trigger SQLite.
7. Data gaji, dasar payroll, dan nomor rekening **tidak disimpan**.

---

## 2. Asumsi default untuk keputusan terbuka

Disimpan di `system_config` (category `perdin`). Bisa diubah admin lewat editor System Config yang sudah ada.

| Keputusan | Key `system_config` | Default | Tipe |
| --- | --- | --- | --- |
| D-1 Approver project lintas departemen | `vp_project_required` | `true` (VP project wajib diisi saat submit; VP divisi peserta hanya FYI) | text (`true`/`false`) |
| D-2 Lewati tahap VP bila PIC = VP project | `skip_vp_if_pic_is_vp` | `true` | text |
| D-3 Record Approval on Behalf | `allow_record_on_behalf` | `false` (fitur ada, nonaktif sampai disahkan) | text |
| D-4 Ambang perubahan material | `material_change_pct` | `10` (kenaikan total terverifikasi > 10% = material) | number |
| D-5 Siapa melihat nominal uang saku | (kode, tidak dikonfigurasi) | HCGA (`is_hr`), Finance (`is_finance`), approver final | — |
| D-6 SLA per tahap (hari kerja) | `sla_days` | `{"pic_confirm":2,"hcga_review":2,"vp_review":2,"director_review":3}` | json_object |
| Approver final (Dirut) | `final_approver_ids` | `[]` — **wajib diisi admin sebelum go-live** | json_array |
| Tarif uang makan | `meal_rates` | Matriks dari prototipe v11 (lihat Lampiran C) | json_object |
| Kategori biaya | `cost_categories` | `["Tiket pergi","Tiket pulang","Akomodasi","Transportasi","Konsumsi","Uang saku","Biaya lainnya"]` | json_array |
| Hari libur | `holidays` | `[]` | json_array |

---

## 3. Penyesuaian dari PRD setelah membaca codebase

| PRD | Kenyataan di codebase | Keputusan implementasi |
| --- | --- | --- |
| Izin `perdin.verify`, `perdin.finance`, `perdin.approve_final`, `perdin.view_allowance` via Level & Hak Akses | `role_permissions` diikat ke `members.role` yang berisi **level** (`staff`, `manager`, `vp`, `bod`, `intern`, `helpdesk`). HCGA dan Finance adalah **fungsi**, bukan level: staf HCGA ber-role `staff` sama seperti staf Marketing. | Peran fungsional ditandai **per anggota**: HCGA = `members.is_hr = 1` (kolom sudah ada), Finance = kolom baru `members.is_finance`, approver final = daftar `final_approver_ids` di `system_config`. Izin role-based hanya untuk `perdin.view`, `perdin.create`, `perdin.create_on_behalf`, `perdin.export`, `perdin.config`. |
| Seed izin di `initializeRolesAndPermissions()` | Fungsi itu **berhenti** bila tabel `roles` sudah berisi, jadi izin baru tidak akan pernah masuk ke DB produksi. | Fungsi baru `pastikanIzinPerdin()` yang idempoten, dipanggil di `initDb()` setelah `initializeRolesAndPermissions()`. |
| Konfigurasi di `system_config` | `initializeSystemConfig()` juga berhenti bila sudah terisi. | Fungsi baru `pastikanConfigPerdin()` dengan `INSERT OR IGNORE`. |
| `travel_events` dengan FK ke `members` | Banyak FK di repo memakai `ON DELETE CASCADE`; cascade ke tabel append-only akan bentrok dengan trigger. | Tabel audit **tanpa FK** ke `members`; simpan `actor_id` + snapshot `actor_name`. Pengajuan tidak pernah di-hard-delete (soft delete `deleted_at`). |
| Satu navigasi | Ada **dua shell**: klasik (`client/src/App.jsx`, `NAV_IDS`) dan baru (`client/src/ui/AppShell.jsx`, `HALAMAN`). | Daftarkan route perdin di keduanya. |
| `PATCH /api/members/:id` | Bisa diakses HR (`requireAdminOrHrOrPermission("team","edit")`) dan sudah bisa mengubah `is_hr`. | `is_finance` dan `employee_id` hanya boleh diubah admin/helpdesk. Catat di risiko: HR dapat menandai anggota lain sebagai HCGA. |

---

## 4. Peta file

| File | Fase | Aksi |
| --- | --- | --- |
| `server/db/connection.js` | 0, 1 | Ubah: migrasi kolom `members`, `divisions`; eksekusi `perdin.sql`; panggil fungsi pastikan* |
| `server/db/roles.js` | 0 | Ubah: tambah `pastikanIzinPerdin()` |
| `server/db/systemConfig.js` | 0 | Ubah: tambah `pastikanConfigPerdin()` |
| `server/routes/members.js` | 0 | Ubah: terima `employee_id`, `is_finance` (admin/helpdesk saja); `divisions.vp_member_id` |
| `server/db/members.js` | 0 | Ubah: `massageMember` ikut mengirim `employee_id`, `is_finance` |
| `client/src/pages/TeamPage.jsx` (+ form edit anggota di `SettingsView.jsx` bila ada) | 0 | Ubah: field NIK, centang Finance, pilih VP per divisi |
| `server/db/perdin.sql` | 1 | Baru: DDL tabel, index, trigger |
| `server/db/perdin.js` | 1–2 | Baru: akses data |
| `server/services/perdin-workflow.js` | 1–2 | Baru: mesin status, routing, validasi |
| `server/services/perdin-akses.js` | 1–2 | Baru: resolusi relasi + serializer per peran |
| `server/routes/perdin.js` | 1–3 | Baru: router API |
| `server/app.js` | 1 | Ubah: `app.use(perdinRoutes)` |
| `client/src/api.js` | 1–3 | Ubah: method `perdin*` |
| `client/src/pages/PerdinListPage.jsx` | 1–2 | Baru |
| `client/src/pages/PerdinFormPage.jsx` | 1 | Baru |
| `client/src/pages/PerdinDetailPage.jsx` | 1–2 | Baru |
| `client/src/lib/perdin.js` | 1 | Baru: label status, format rupiah penuh, helper total |
| `client/src/App.jsx`, `client/src/ui/AppShell.jsx` | 1 | Ubah: navigasi |
| `client/src/pages/ActivityLogPage.jsx` | 1 | Ubah: `LABEL_ENTITAS.perdin = "Perjalanan Dinas"` |
| `server/scripts/smoke-test.js` | 1–2 | Ubah: blok uji perdin |
| `server/scripts/seed-perdin-kutim.js` | 1 | Baru: fixture staging |
| `server/jobs/perdin-sla.js` | 3 | Baru: pengingat SLA |
| `CHANGELOG.md`, `package.json` | Rilis | Ubah: 2.2.0 |

---

## 5. Kosakata: status, tahap, peran

### 5.1 Status approval (`travel_requests.status`)

| Key | Label UI | Final? |
| --- | --- | --- |
| `draft` | Draft | — |
| `pic_confirm` | Menunggu Konfirmasi PIC | — |
| `hcga_review` | Verifikasi HCGA | — |
| `vp_review` | Menunggu VP | — |
| `director_review` | Menunggu Dirut | — |
| `approved` | Disetujui | — |
| `processing` | Diproses | — |
| `completed` | Selesai | ya |
| `rejected` | Ditolak | ya |
| `cancelled` | Dibatalkan | ya |

"Dikembalikan" **bukan** status tersendiri: pengajuan kembali ke `draft` dengan `version + 1`, dan event terakhirnya `return`. UI menampilkan badge "Dikembalikan" bila `status = 'draft'` dan `version > 1`, beserta komentar pengembalian.

### 5.2 Status keuangan (`travel_requests.finance_status`)

| Key | Label | Aturan |
| --- | --- | --- |
| `not_applicable` | Tidak ada transfer | Tidak ada baris `payment_method = 'transfer'` |
| `unpaid` | Belum dibayar | Ada baris transfer, belum ada yang dibayar |
| `partial` | Sebagian dibayar | Sebagian baris transfer punya pembayaran aktif |
| `paid` | Lunas | Semua baris transfer punya pembayaran aktif |

Dihitung ulang oleh `hitungStatusKeuangan(requestId)` setiap kali biaya atau pembayaran berubah.

### 5.3 Transisi

| Dari | Aksi | Aktor sah | Ke |
| --- | --- | --- | --- |
| `draft` | `submit` | PIC, atau pembuat bila `on_behalf = 1` | `pic_confirm` bila on behalf, selain itu `hcga_review` |
| `draft` | `cancel` | PIC atau pembuat | `cancelled` |
| `pic_confirm` | `confirm` | PIC | `hcga_review` |
| `pic_confirm` | `return` | PIC | `draft` (version+1) |
| `hcga_review` | `forward` | HCGA (`is_hr`), bukan PIC/pembuat | `vp_review`, atau `director_review` bila tahap VP dilewati |
| `hcga_review` | `return` | HCGA | `draft` (version+1) |
| `vp_review` | `approve` / `reject` / `return` | `vp_project_id`, bukan PIC/pembuat | `director_review` / `rejected` / `draft` |
| `director_review` | `approve` / `reject` / `return` | anggota di `final_approver_ids`, bukan PIC/pembuat | `approved` / `rejected` / `draft` |
| `pic_confirm`…`director_review` | `cancel` | PIC | `cancelled` |
| `approved` | `start_processing` | HCGA | `processing` |
| `approved`, `processing` | `revise` | PIC (dengan alasan) | `draft` (version+1, `approved_total` dikosongkan) |
| `processing` | `complete` | HCGA | `completed` — syarat: semua biaya punya `amount_actual`, `finance_status` ∈ {`paid`,`not_applicable`} |

Tahap VP dilewati bila `skip_vp_if_pic_is_vp = true` **dan** `vp_project_id = pic_id`. Bila `vp_project_required = false` dan `vp_project_id` kosong, tahap VP juga dilewati.

### 5.4 Relasi pengguna terhadap satu pengajuan

Dihitung oleh `relasi(user, req)` di `perdin-akses.js`:

| Flag | Kondisi |
| --- | --- |
| `pembuat` | `req.created_by = user.id` |
| `pic` | `req.pic_id = user.id` |
| `peserta` | ada di `travel_participants` |
| `vpProject` | `req.vp_project_id = user.id` |
| `vpDivisi` | `user.id` = `divisions.vp_member_id` dari divisi salah satu peserta |
| `hcga` | `user.is_hr = 1` |
| `finance` | `user.is_finance = 1` |
| `approverFinal` | `user.id` ∈ `final_approver_ids` |
| `admin` | `user.is_admin` atau `user.role = 'helpdesk'` |

`bolehLihat = salah satu flag di atas true`. Bila false → **404** (bukan 403).

---

## 6. Fase 0 — Fondasi

**Tujuan:** master data dan izin siap, tanpa fitur perdin yang terlihat pengguna.

### 6.1 Migrasi kolom (`server/db/connection.js` → `migrateColumns()`)

Tambahkan di akhir `migrateColumns()`, mengikuti pola yang sudah ada:

```js
// --- Perdin: master anggota & divisi ---
const kolomMembers = cols("members");
if (!kolomMembers.has("employee_id")) {
  console.log("[db] Menambah kolom members.employee_id...");
  db.exec("ALTER TABLE members ADD COLUMN employee_id TEXT");
}
db.exec(
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_members_employee_id ON members(employee_id) WHERE employee_id IS NOT NULL AND employee_id <> ''"
);
if (!kolomMembers.has("is_finance")) {
  console.log("[db] Menambah kolom members.is_finance...");
  db.exec("ALTER TABLE members ADD COLUMN is_finance INTEGER NOT NULL DEFAULT 0");
}
if (!cols("divisions").has("vp_member_id")) {
  console.log("[db] Menambah kolom divisions.vp_member_id...");
  db.exec("ALTER TABLE divisions ADD COLUMN vp_member_id TEXT");
}
```

### 6.2 `server/db/members.js`

Di `massageMember`, sertakan:

```js
employee_id: m.employee_id ?? m[prefix + "employee_id"] ?? null,
is_finance: Number(m.is_finance ?? m[prefix + "is_finance"] ?? 0),
```

Pastikan daftar anggota publik (`GET /api/members`) **tidak** mengirim `employee_id` ke non-admin. Bila daftar memakai `massageMember` yang sama, hapus field itu di route list untuk pengguna yang bukan admin/helpdesk/HR.

### 6.3 `server/routes/members.js`

1. Di `PATCH /api/members/:id`, tambahkan `employee_id` dan `is_finance` ke `allowed`, **tetapi** tolak dengan 403 bila pemanggil bukan `is_admin` / `role = 'helpdesk'`:

```js
if (("is_finance" in req.body || "employee_id" in req.body) && !(req.user.is_admin || req.user.role === "helpdesk")) {
  return res.status(403).json({ error: "Hanya admin/helpdesk yang boleh mengubah NIK atau penanda Finance" });
}
```

2. Normalisasi `employee_id`: trim, string kosong → `null`. Tangkap error UNIQUE → 409 `"NIK sudah dipakai anggota lain"`.
3. Di `PATCH /api/divisions/:id`, izinkan `vp_member_id`; validasi anggota tersebut ada dan `level = 'Vice President'` atau `role = 'vp'`; `null` untuk mengosongkan.
4. `recordLog` untuk setiap perubahan (`entityType: "member"` / `"division"`), sudah menjadi pola di file ini.

### 6.4 Izin role-based (`server/db/roles.js`)

```js
/** Izin modul Perdin — idempoten, aman di DB lama. */
export function pastikanIzinPerdin() {
  const now = Date.now();
  const aksi = ["view", "create", "create_on_behalf", "export", "config"];
  const bawaan = {
    staff: ["view", "create"],
    intern: ["view"],
    manager: ["view", "create", "create_on_behalf"],
    vp: ["view", "create", "create_on_behalf", "export"],
    bod: ["view", "create", "create_on_behalf", "export"],
  };
  const cari = db.prepare("SELECT id FROM permissions WHERE module = 'perdin' AND action = ?");
  const tambah = db.prepare("INSERT INTO permissions (id, module, action, description, created_at) VALUES (?, 'perdin', ?, ?, ?)");
  const roleByKey = db.prepare("SELECT id FROM roles WHERE key = ?");
  const beri = db.prepare("INSERT OR IGNORE INTO role_permissions (role_id, permission_id, granted_at) VALUES (?, ?, ?)");

  db.transaction(() => {
    for (const a of aksi) {
      if (cari.get(a)) continue; // sudah ada: jangan timpa plotting admin
      const id = uid();
      tambah.run(id, a, `${a} perdin`, now);
      for (const [key, daftar] of Object.entries(bawaan)) {
        const role = roleByKey.get(key);
        if (role && daftar.includes(a)) beri.run(role.id, id, now);
      }
    }
  })();
}
```

Panggil di `initDb()` tepat setelah `initializeRolesAndPermissions();`.

Tambahkan juga label modul `perdin` → "Perjalanan Dinas" di `client/src/pages/RoleManagementPage.jsx` bila halaman itu memetakan nama modul ke label.

### 6.5 Konfigurasi (`server/db/systemConfig.js`)

```js
export function pastikanConfigPerdin() {
  const isi = [
    ["vp_project_required", "true", "VP project wajib", "D-1: VP project wajib diisi saat submit", "text"],
    ["skip_vp_if_pic_is_vp", "true", "Lewati VP bila PIC = VP", "D-2", "text"],
    ["allow_record_on_behalf", "false", "Izinkan Record Approval on Behalf", "D-3, aktifkan setelah SK", "text"],
    ["material_change_pct", "10", "Ambang perubahan material (%)", "D-4", "number"],
    ["sla_days", JSON.stringify({ pic_confirm: 2, hcga_review: 2, vp_review: 2, director_review: 3 }), "SLA per tahap (hari kerja)", "D-6", "json_object"],
    ["final_approver_ids", "[]", "Approver final (Dirut)", "ID anggota yang berwenang menyetujui tahap akhir", "json_array"],
    ["meal_rates", JSON.stringify(TARIF_MAKAN_V11), "Tarif uang makan", "Area × level (Rp per makan)", "json_object"],
    ["cost_categories", JSON.stringify(["Tiket pergi","Tiket pulang","Akomodasi","Transportasi","Konsumsi","Uang saku","Biaya lainnya"]), "Kategori biaya", "", "json_array"],
    ["holidays", "[]", "Hari libur", "Daftar tanggal YYYY-MM-DD", "json_array"],
  ];
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO system_config (category, key, value, label, description, type) VALUES ('perdin', ?, ?, ?, ?, ?)"
  );
  db.transaction(() => isi.forEach((r) => stmt.run(...r)))();
}
```

`TARIF_MAKAN_V11` ada di Lampiran C. Panggil di `initDb()` setelah `initializeSystemConfig();`.

Helper baca konfigurasi (taruh di `server/services/perdin-workflow.js`):

```js
export function configPerdin() {
  const rows = db.prepare("SELECT key, value, type FROM system_config WHERE category = 'perdin'").all();
  const c = {};
  for (const r of rows) {
    c[r.key] = r.type.startsWith("json") ? JSON.parse(r.value) : r.type === "number" ? Number(r.value) : r.value;
  }
  c.vp_project_required = c.vp_project_required !== "false";
  c.skip_vp_if_pic_is_vp = c.skip_vp_if_pic_is_vp !== "false";
  c.allow_record_on_behalf = c.allow_record_on_behalf === "true";
  return c;
}
```

### 6.6 UI master data

- Form edit anggota (cari form yang sudah menyimpan `jabatan` / `is_hr` di `TeamPage.jsx` atau `SettingsView.jsx`): tambah input **NIK / Employee ID** dan centang **Finance**. Keduanya hanya tampil untuk admin/helpdesk.
- Daftar divisi: tambah dropdown **VP divisi** berisi anggota level Vice President.

### 6.7 DoD Fase 0

- [ ] Server start di DB produksi hasil `pull-prod-db.sh` tanpa error; kolom dan izin baru muncul.
- [ ] Restart kedua kali tidak menambah izin/config ganda.
- [ ] Admin bisa mengisi NIK, centang Finance, memilih VP per divisi; HR non-admin mendapat 403 saat mengubah NIK/Finance.
- [ ] Halaman Level & Hak Akses menampilkan modul `perdin` dengan 5 aksi.
- [ ] `final_approver_ids` diisi minimal 1 anggota level Direksi di staging.
- [ ] Data master: semua anggota aktif punya NIK; 7 divisi punya VP (atau dicatat yang belum).

---

## 7. Fase 1 — MVP inti (P0)

**Tujuan:** pengajuan nyata bisa dibuat, diajukan, dan disetujui secara sah dengan audit lengkap. Dipilotkan pada 1 project.

### 7.1 Skema (`server/db/perdin.sql`)

Eksekusi di `initDb()` setelah `roles.sql`, dengan pola yang sama: `db.exec(readFileSync(join(__dirname, "perdin.sql"), "utf8"))`.

```sql
-- ============================================================
-- PERJALANAN DINAS (PERDIN)
-- Nominal: INTEGER rupiah. Tanggal: TEXT YYYY-MM-DD. Waktu: INTEGER epoch ms.
-- ============================================================

CREATE TABLE IF NOT EXISTS travel_requests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                 -- PD-2026-0001
  project_id TEXT,                           -- opsional → pm_workspaces.id
  program TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,                       -- nama kegiatan
  location TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT 'Luar Jawa–Bali', -- 'Luar Solo Raya' | 'Jawa–Bali' | 'Luar Jawa–Bali'
  start_date TEXT,
  end_date TEXT,
  purpose TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  pic_id TEXT NOT NULL,
  vp_project_id TEXT,
  on_behalf INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  finance_status TEXT NOT NULL DEFAULT 'not_applicable',
  version INTEGER NOT NULL DEFAULT 1,        -- versi untuk approval; naik saat dikembalikan/direvisi
  row_rev INTEGER NOT NULL DEFAULT 1,        -- optimistic lock; naik setiap tulis
  approved_total INTEGER,                    -- snapshot total terverifikasi saat Disetujui
  submitted_at INTEGER,
  stage_entered_at INTEGER,                  -- untuk SLA
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (status IN ('draft','pic_confirm','hcga_review','vp_review','director_review','approved','processing','completed','rejected','cancelled')),
  CHECK (finance_status IN ('not_applicable','unpaid','partial','paid')),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_tr_status ON travel_requests(status);
CREATE INDEX IF NOT EXISTS idx_tr_pic ON travel_requests(pic_id);
CREATE INDEX IF NOT EXISTS idx_tr_creator ON travel_requests(created_by);
CREATE INDEX IF NOT EXISTS idx_tr_start ON travel_requests(start_date);

CREATE TABLE IF NOT EXISTS travel_participants (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES travel_requests(id),
  member_id TEXT NOT NULL,
  departure_date TEXT,
  return_date TEXT,
  division_snapshot TEXT,                    -- diisi saat submit
  level_snapshot TEXT,
  allowance_status TEXT NOT NULL DEFAULT 'pending', -- pending | eligible | not_eligible
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (request_id, member_id),
  CHECK (return_date IS NULL OR departure_date IS NULL OR return_date >= departure_date)
);
CREATE INDEX IF NOT EXISTS idx_tp_member ON travel_participants(member_id);

CREATE TABLE IF NOT EXISTS travel_cost_items (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES travel_requests(id),
  category TEXT NOT NULL,
  service_date TEXT,
  description TEXT NOT NULL DEFAULT '',
  amount_requested INTEGER NOT NULL DEFAULT 0 CHECK (amount_requested >= 0),
  amount_verified INTEGER CHECK (amount_verified IS NULL OR amount_verified >= 0),
  amount_actual INTEGER CHECK (amount_actual IS NULL OR amount_actual >= 0),
  payment_method TEXT NOT NULL DEFAULT 'office' CHECK (payment_method IN ('office','transfer')),
  recipient_member_id TEXT,
  correction_reason TEXT NOT NULL DEFAULT '',
  hcga_note TEXT NOT NULL DEFAULT '',        -- catatan klarifikasi (mis. hotel Imam)
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tci_request ON travel_cost_items(request_id);

CREATE TABLE IF NOT EXISTS travel_cost_participants (
  cost_id TEXT NOT NULL REFERENCES travel_cost_items(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  PRIMARY KEY (cost_id, member_id)
);

CREATE TABLE IF NOT EXISTS travel_approvals (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  request_version INTEGER NOT NULL,
  stage TEXT NOT NULL,                       -- pic_confirm | hcga_review | vp_review | director_review
  decision TEXT NOT NULL,                    -- confirm | forward | approve | reject | return
  decision_maker_id TEXT NOT NULL,
  decision_maker_name TEXT NOT NULL,
  recorder_id TEXT NOT NULL,                 -- = decision_maker_id kecuali Record on Behalf
  recorder_name TEXT NOT NULL,
  decided_at INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL,
  evidence_attachment_id TEXT,
  comment TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_ta_request ON travel_approvals(request_id);

CREATE TABLE IF NOT EXISTS travel_events (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  reason TEXT NOT NULL DEFAULT '',
  sensitive INTEGER NOT NULL DEFAULT 0,      -- 1 = memuat nominal uang saku; disensor untuk yang tak berhak
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_te_request ON travel_events(request_id, created_at);

CREATE TABLE IF NOT EXISTS travel_payments (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  cost_id TEXT NOT NULL REFERENCES travel_cost_items(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  recipient_member_id TEXT NOT NULL,
  paid_at TEXT NOT NULL,                     -- tanggal transfer YYYY-MM-DD
  reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','void')),
  void_reason TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL,
  recorded_at INTEGER NOT NULL
);
-- Satu pembayaran aktif per baris biaya: cegah transfer ganda
CREATE UNIQUE INDEX IF NOT EXISTS idx_tpay_active ON travel_payments(cost_id) WHERE status = 'paid';

CREATE TABLE IF NOT EXISTS travel_attachments (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  kind TEXT NOT NULL,                        -- approval_evidence | receipt | other
  file_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  uploaded_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Append-only: tolak UPDATE/DELETE pada tabel audit
CREATE TRIGGER IF NOT EXISTS trg_te_no_update BEFORE UPDATE ON travel_events
BEGIN SELECT RAISE(ABORT, 'travel_events bersifat append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_te_no_delete BEFORE DELETE ON travel_events
BEGIN SELECT RAISE(ABORT, 'travel_events bersifat append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ta_no_update BEFORE UPDATE ON travel_approvals
BEGIN SELECT RAISE(ABORT, 'travel_approvals bersifat append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_ta_no_delete BEFORE DELETE ON travel_approvals
BEGIN SELECT RAISE(ABORT, 'travel_approvals bersifat append-only'); END;
-- Pembayaran hanya boleh berubah dari 'paid' ke 'void', tidak dihapus
CREATE TRIGGER IF NOT EXISTS trg_tpay_no_delete BEFORE DELETE ON travel_payments
BEGIN SELECT RAISE(ABORT, 'travel_payments tidak boleh dihapus'); END;
CREATE TRIGGER IF NOT EXISTS trg_tpay_only_void BEFORE UPDATE ON travel_payments
WHEN NOT (OLD.status = 'paid' AND NEW.status = 'void' AND NEW.amount = OLD.amount AND NEW.cost_id = OLD.cost_id)
BEGIN SELECT RAISE(ABORT, 'travel_payments hanya boleh dibatalkan (void)'); END;
```

### 7.2 Akses data (`server/db/perdin.js`)

Fungsi minimum (semua sinkron, `better-sqlite3`):

| Fungsi | Isi |
| --- | --- |
| `idBaru(prefix)` | `prefix + "_" + Date.now().toString(36) + crypto.randomUUID().slice(0, 8)` — jangan pakai `uid()` 7 karakter untuk data transaksi |
| `kodeBaru(tahun)` | Di dalam transaksi: `SELECT code FROM travel_requests WHERE code LIKE 'PD-<tahun>-%' ORDER BY code DESC LIMIT 1`, +1, pad 4 digit |
| `ambilPengajuan(id)` | Baris `travel_requests` (abaikan `deleted_at IS NOT NULL`) + peserta (join `members` untuk nama/divisi/level) + biaya + alokasi + approvals |
| `daftarPengajuan(filter, userId)` | Lihat 7.5 `GET /api/perdin` |
| `simpanDraft(req, payload, actor)` | Satu transaksi; `row_rev + 1`. Peserta: delete-insert. Biaya: **upsert per `id`** (baris lama dikirim dengan `id`, baris baru dengan `client_key`); baris yang tidak dikirim lagi dihapus, **kecuali** punya riwayat di `travel_payments` (termasuk void) → tolak 422 "Baris biaya sudah punya riwayat pembayaran". Alokasi `travel_cost_participants` delete-insert per baris. |
| `catatEvent({requestId, actor, action, before, after, reason, sensitive})` | Insert `travel_events` + `recordLog({actorId, action, entityType: "perdin", entityId, entityName: code, summary})` (summary tanpa nominal uang saku) |
| `catatApproval({...})` | Insert `travel_approvals` |
| `ubahStatus(req, statusBaru, actor, extra)` | Update `status`, `stage_entered_at = now`, `row_rev + 1`, plus kolom tambahan |
| `hitungTotal(reqLengkap)` | `{ diajukan, terverifikasi, kantor, transfer, realisasi, perKategori }`; terverifikasi = `amount_verified ?? amount_requested` |
| `hitungStatusKeuangan(requestId)` | Lihat 5.2; tulis ke `finance_status` |

Semua aksi tulis yang menyentuh lebih dari satu tabel dibungkus `db.transaction(...)()`.

### 7.3 Mesin status (`server/services/perdin-workflow.js`)

Struktur yang diharapkan:

```js
export const STATUS = { DRAFT: "draft", PIC: "pic_confirm", HCGA: "hcga_review", VP: "vp_review", DIRUT: "director_review",
  DISETUJUI: "approved", DIPROSES: "processing", SELESAI: "completed", DITOLAK: "rejected", DIBATALKAN: "cancelled" };
export const STATUS_FINAL = new Set(["completed", "rejected", "cancelled"]);
export const TAHAP_APPROVAL = new Set(["pic_confirm", "hcga_review", "vp_review", "director_review"]);

/** Tolak semua aksi tulis dari sesi impersonasi. */
export function tolakImpersonasi(user) {
  if (user.impersonated_by) throw httpError(403, "Aksi perdin tidak boleh dilakukan saat impersonasi");
}

/** Anti-self-approval: approver tidak boleh PIC atau pembuat. */
function bukanDiriSendiri(user, req) {
  if (user.id === req.pic_id || user.id === req.created_by)
    throw httpError(403, "Tidak boleh menyetujui pengajuan yang Anda buat atau Anda PIC-i");
}

/** Status sesudah HCGA meneruskan. */
export function tahapSetelahHcga(req, cfg) {
  const lewatiVp =
    (!req.vp_project_id && !cfg.vp_project_required) ||
    (cfg.skip_vp_if_pic_is_vp && req.vp_project_id && req.vp_project_id === req.pic_id);
  return lewatiVp ? STATUS.DIRUT : STATUS.VP;
}

/** Validasi kelengkapan sebelum submit. Mengembalikan array pesan error. */
export function validasiSubmit(req, cfg) { /* lihat daftar di bawah */ }

/** Jalankan keputusan. Melempar httpError bila tidak sah. */
export function putuskan({ user, req, stage, decision, comment, cfg, onBehalf }) { /* lihat tabel 5.3 */ }
```

**`validasiSubmit` wajib memeriksa:**

1. `title`, `pic_id`, `start_date`, `end_date` terisi; `end_date >= start_date`.
2. `vp_project_id` terisi bila `cfg.vp_project_required`.
3. Minimal 1 peserta dan 1 baris biaya.
4. Setiap peserta: `departure_date`/`return_date` terisi dan `return >= departure`.
5. Setiap baris `transfer`: `recipient_member_id` adalah salah satu peserta.
6. Setiap baris: `category` ada di `cfg.cost_categories`; `amount_requested` integer ≥ 0.
7. Bila `on_behalf = 1`: hanya pembuat yang submit, lalu status → `pic_confirm`.

**`putuskan` wajib memeriksa, berurutan:**

1. `tolakImpersonasi(user)`.
2. `req.status === stage`, selain itu 409 `"Tahap sudah berubah, muat ulang halaman"`.
3. `decision` valid untuk tahap itu (tabel 5.3).
4. Kewenangan aktor sesuai tahap; untuk `vp_review` dan `director_review` juga `bukanDiriSendiri`. Untuk `hcga_review` juga `bukanDiriSendiri` (HCGA tidak memverifikasi pengajuannya sendiri).
5. `reject` dan `return` wajib `comment` non-kosong (≥ 5 karakter).
6. Khusus `hcga_review` + `forward`: semua baris punya `amount_verified`, dan baris yang `amount_verified !== amount_requested` punya `correction_reason`.
7. Khusus `director_review` + `approve`: set `approved_total = total terverifikasi`.
8. `return` → status `draft`, `version + 1`.
9. Tulis `travel_approvals` (dengan `request_version` = versi **sebelum** dinaikkan) dan `travel_events` dalam satu transaksi.

Bila tidak ada approver final yang sah (semua anggota `final_approver_ids` adalah PIC/pembuat), `director_review` tidak bisa diputuskan; tampilkan pesan `"Tidak ada approver final yang sah untuk pengajuan ini — hubungi admin"`.

### 7.4 Akses dan serializer (`server/services/perdin-akses.js`)

```js
export function relasi(user, req) { /* tabel 5.4 */ }
export function bolehLihat(r) { return Object.values(r).some(Boolean); }
export function bolehLihatUangSaku(r) { return r.hcga || r.finance || r.approverFinal; } // TANPA admin
export function serialisasi(reqLengkap, user, cfg) { /* aturan di bawah */ }
```

**Aturan serializer (kontrol privasi utama):**

| Pemanggil | Biaya yang dikirim | Nominal uang saku | Lain-lain |
| --- | --- | --- | --- |
| HCGA, approver final | Semua baris | Ya | Semua event |
| Finance | Semua baris; UI memfokuskan baris transfer | Ya | Semua event |
| PIC, pembuat, VP project, admin/helpdesk | Semua baris | **Tidak**: baris `Uang saku` dikirim dengan `amount_* = null` dan `masked: true`; total kategori Uang saku dikirim sebagai agregat | Event `sensitive = 1` dikirim tanpa `before_json`/`after_json` |
| Peserta (tanpa relasi lain) | Hanya baris yang dialokasikan ke dirinya, **tanpa nominal sama sekali**, tanpa baris `Uang saku` | Tidak; hanya `allowance_status` dirinya | Hanya data peserta dirinya; tanpa event |
| VP divisi (FYI saja) | Tidak ada | Tidak | Header, jumlah peserta, status, total terverifikasi |

Serializer juga mengirim `izin` untuk UI: `{ bolehEdit, bolehSubmit, bolehBatal, keputusan: ["approve","reject","return"], bolehVerifikasi, bolehBayar, bolehSelesai, bolehRevisi }`. UI hanya membaca ini; server tetap memeriksa ulang.

Catatan: bila pengajuan hanya punya 1 peserta, agregat Uang saku = nominal per orang. Untuk kasus itu, sembunyikan juga agregatnya bagi pemanggil non-berhak.

### 7.5 API (`server/routes/perdin.js`)

Semua route memakai `requireAuth`. Format error `{ error: "<pesan Indonesia>" }`. Helper `httpError(status, msg)` dan wrapper `tangani(fn)` yang menerjemahkan error ke respons.

| Method & path | Fase | Syarat | Body / query | Respons |
| --- | --- | --- | --- | --- |
| `GET /api/perdin` | 1 | `perdin.view` atau punya relasi | `status, q, pic, member, division, project, from, to, inbox=1, page, limit` | `{ items: [{id, code, title, program, location, start_date, end_date, pic, peserta_count, total_terverifikasi?, status, finance_status, version}], total }` |
| `POST /api/perdin` | 1 | `perdin.create`; `pic_id ≠ user.id` butuh `perdin.create_on_behalf` | Draft lengkap (lihat bawah) | Pengajuan terserialisasi |
| `GET /api/perdin/:id` | 1 | relasi | — | Pengajuan terserialisasi + `izin` |
| `PUT /api/perdin/:id` | 1 | status `draft`; aktor = pembuat atau PIC | Draft lengkap + `row_rev` | Terserialisasi; 409 bila `row_rev` beda |
| `DELETE /api/perdin/:id` | 1 | status `draft`, `version = 1`, belum pernah submit; aktor = pembuat | — | Soft delete (`deleted_at`) |
| `POST /api/perdin/:id/submit` | 1 | lihat 5.3 | `{ row_rev }` | Terserialisasi; 422 + `errors: []` bila validasi gagal |
| `POST /api/perdin/:id/decision` | 1 | lihat 7.3 | `{ stage, decision, comment }` | Terserialisasi |
| `POST /api/perdin/:id/cancel` | 1 | PIC/pembuat, status belum final dan belum `approved` | `{ reason }` | Terserialisasi |
| `POST /api/perdin/:id/revise` | 1 | PIC; status `approved`/`processing`; belum ada pembayaran aktif | `{ reason }` | Status `draft`, `version + 1` |
| `GET /api/perdin/:id/events` | 1 | relasi (bukan peserta-saja) | — | Event tersensor sesuai serializer |
| `GET /api/perdin/meta` | 1 | login | — | `{ kategori, region, statusLabels, config publik }` (tanpa daftar approver) |
| `PUT /api/perdin/:id/costs/:costId/verify` | 2 | HCGA; status `hcga_review` | `{ amount_verified, correction_reason, hcga_note }` | Terserialisasi |
| `PUT /api/perdin/:id/costs/:costId/actual` | 2 | HCGA; status `processing` | `{ amount_actual }` | Terserialisasi |
| `PUT /api/perdin/:id/costs/:costId/booking` | 2 | HCGA; status `approved`/`processing` | `{ description, service_date, hcga_note }` (field non-material) | Terserialisasi |
| `PUT /api/perdin/:id/participants/:pid/allowance` | 2 | HCGA | `{ allowance_status }` | Terserialisasi |
| `POST /api/perdin/:id/start` | 2 | HCGA; status `approved` | — | Status `processing` |
| `POST /api/perdin/:id/complete` | 2 | HCGA; syarat di 5.3 | — | Status `completed` |
| `POST /api/perdin/:id/payments` | 2 | Finance; status `approved`/`processing` | `{ cost_id, amount, paid_at, reference }` | Terserialisasi |
| `POST /api/perdin/:id/payments/:payId/void` | 2 | Finance | `{ reason }` | Terserialisasi |
| `POST /api/perdin/:id/attachments` | 2 | relasi tulis (PIC/HCGA/Finance/recorder) | multipart `file`, `kind` | `{ id, original_name }` |
| `GET /api/perdin/:id/attachments/:attId` | 2 | relasi | — | Unduhan berkas |
| `POST /api/perdin/:id/decision` + `on_behalf_of` | 2 | `allow_record_on_behalf = true`; aktor HCGA; `evidence_attachment_id` wajib | `{ stage, decision, comment, on_behalf_of, decided_at, evidence_attachment_id }` | `recorder_id = user.id`, `decision_maker_id = on_behalf_of`; aturan kewenangan dicek terhadap `on_behalf_of` |
| `GET /api/perdin/:id/export.csv` | 2 | Finance, HCGA, atau `perdin.export` | — | CSV `;` + BOM, isi mengikuti serializer |
| `GET /api/perdin/export.csv` | 2 | Finance atau HCGA | filter sama dengan list | Rekap lintas pengajuan |
| `GET /api/perdin/:id/print` | 3 | relasi | — | PDF |
| `GET/PUT /api/perdin/config` | 3 | GET login (subset publik); PUT `perdin.config` | — | — |

**Payload draft (`POST` / `PUT`):**

```json
{
  "row_rev": 3,
  "program": "FL Kutai Timur",
  "title": "Puncak Acara Kutai Timur #2",
  "project_id": null,
  "location": "Kutai Timur",
  "region": "Luar Jawa–Bali",
  "start_date": "2026-11-21",
  "end_date": "2026-11-26",
  "purpose": "Puncak Acara Kutai Timur #2",
  "pic_id": "m_ririn",
  "vp_project_id": "m_vp_marketing",
  "participants": [
    { "member_id": "m_ririn", "departure_date": "2026-11-21", "return_date": "2026-11-26", "note": "" }
  ],
  "costs": [
    {
      "id": null,
      "client_key": "c1",
      "category": "Tiket pergi",
      "service_date": "2026-11-21",
      "description": "Super Air Jet | SUB–AAP | 08:50–11:30",
      "amount_requested": 2100000,
      "payment_method": "office",
      "recipient_member_id": null,
      "participant_ids": ["m_ririn"]
    }
  ]
}
```

Validasi server: `amount_requested` dibulatkan dengan `Math.round` dan ditolak bila negatif atau bukan angka; tanggal cocok `/^\d{4}-\d{2}-\d{2}$/`; `participant_ids` harus subset peserta; `on_behalf` dihitung server (`pic_id !== user.id`), tidak diterima dari body. Peserta, PIC, VP project harus ada di `members` dan bukan bot. Menghapus peserta otomatis melepas alokasinya dan mengosongkan `recipient_member_id` yang merujuk dia (perilaku prototipe).

**Kotak masuk (`inbox=1`):** pengajuan yang menunggu tindakan pengguna: `pic_confirm` & dia PIC; `hcga_review` & dia HCGA; `vp_review` & dia VP project; `director_review` & dia approver final; `approved`/`processing` & dia HCGA atau Finance dengan baris transfer belum dibayar.

**Daftar (`GET /api/perdin`) tanpa izin khusus** hanya mengembalikan pengajuan di mana pengguna punya relasi. HCGA, Finance, approver final, dan admin melihat semua (admin tetap tanpa nominal uang saku). Kolom `total_terverifikasi` ikut aturan serializer.

**Pasang router** di `server/app.js`:

```js
import perdinRoutes from "./routes/perdin.js";
// ...
app.use(perdinRoutes);
```

### 7.6 Client

**`client/src/api.js`** — tambahkan:

```js
// Perjalanan Dinas
perdinMeta: () => fetchJson("/api/perdin/meta"),
perdinList: (q = {}) => fetchJson("/api/perdin?" + new URLSearchParams(q)),
perdinGet: (id) => fetchJson(`/api/perdin/${id}`),
perdinCreate: (data) => fetchJson("/api/perdin", { method: "POST", body: JSON.stringify(data) }),
perdinUpdate: (id, data) => fetchJson(`/api/perdin/${id}`, { method: "PUT", body: JSON.stringify(data) }),
perdinDelete: (id) => fetchJson(`/api/perdin/${id}`, { method: "DELETE" }),
perdinSubmit: (id, row_rev) => fetchJson(`/api/perdin/${id}/submit`, { method: "POST", body: JSON.stringify({ row_rev }) }),
perdinDecision: (id, data) => fetchJson(`/api/perdin/${id}/decision`, { method: "POST", body: JSON.stringify(data) }),
perdinCancel: (id, reason) => fetchJson(`/api/perdin/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),
perdinRevise: (id, reason) => fetchJson(`/api/perdin/${id}/revise`, { method: "POST", body: JSON.stringify({ reason }) }),
perdinEvents: (id) => fetchJson(`/api/perdin/${id}/events`),
```

(Fase 2 menambah `perdinVerify`, `perdinActual`, `perdinBooking`, `perdinAllowance`, `perdinStart`, `perdinComplete`, `perdinPay`, `perdinVoidPay`, `perdinUpload`, `perdinCsvUrl`.)

**`client/src/lib/perdin.js`** — `LABEL_STATUS`, `LABEL_KEUANGAN`, `nadaStatus(status)` → tone `TTag`, `rupiahPenuh(n)` → `"Rp" + Math.round(n).toLocaleString("id-ID")`.

**Navigasi:**

- `client/src/App.jsx`: tambah `"perdin"` dan `"perdin-detail"` ke `NAV_IDS`; hash `perdin-detail:<id>` mengikuti pola `pm-workspace-detail:<id>`; item menu `{ id: "perdin", icon: Plane, label: "Perjalanan Dinas", permission: "perdin.view" }` (import `Plane` dari `lucide-react`); render `PerdinListPage` / `PerdinDetailPage` dengan `lazyPage`.
- `client/src/ui/AppShell.jsx`: tambah `"perdin"` ke `HALAMAN` dan cabang render `page === "perdin"` yang menerima `#perdin:<id>` untuk detail.
- Tampilkan menu bila `boleh(user, "perdin.view")` **atau** `user.is_hr` / `user.is_finance` (lewat `bolehModul`).

**`PerdinListPage.jsx`** (meniru tab Daftar Pengajuan v11):

- 3 kartu metrik (`TStatCard`): Total pengajuan, Dalam proses, Selesai — dihitung dari hasil list.
- Tab `TTabs`: **Perlu tindakan saya** (`inbox=1`), **Semua yang saya lihat**.
- Filter: pencarian (kode, kegiatan, PIC, peserta), status, periode (dari–sampai), dan di Fase 2: departemen, project.
- Tabel: Kode/Dibuat · Kegiatan/Lokasi · PIC · Peserta · Total terverifikasi · Status (`TTag`) · tombol Detail.
- Tombol **+ Buat Pengajuan** bila `perdin.create`.
- `TEmpty` untuk daftar kosong: "Belum ada pengajuan. Pilih “Buat Pengajuan” untuk mulai."

**`PerdinFormPage.jsx`** (bagian A–D prototipe):

- A. Identitas & Penugasan: program, nama kegiatan, lokasi, mulai, akhir, klasifikasi area, PIC (combobox dari `api.members()`, default diri sendiri; pilihan lain hanya bila `perdin.create_on_behalf`), VP project (combobox anggota level VP), tujuan. Field "Dibuat oleh" **dihapus**: server mengisi dari sesi.
- B. Peserta: combobox anggota; departemen dan level tampil read-only dari master; tanggal berangkat/kembali default = tanggal kegiatan.
- C. Rincian biaya: kategori, tanggal kebutuhan, metode (Kantor membayar langsung / Transfer ke karyawan), rincian, checkbox peserta pengguna, nominal pengajuan, penerima transfer (bila transfer). Kolom verifikasi dan realisasi **tidak** ada di form PIC (pindah ke tampilan HCGA). Baris kategori Uang saku: nominal tidak diisi PIC; label "Dihitung HCGA".
- D. Ringkasan langsung: total diajukan, kantor, transfer. Tombol **Simpan draft** dan **Ajukan** (submit). Tampilkan error validasi 422 per field.
- Kirim `row_rev`; bila 409, tampilkan "Pengajuan diubah orang lain. Muat ulang?".

**`PerdinDetailPage.jsx`:**

- Header: kode, kegiatan, status + status keuangan, lokasi, tanggal, PIC, dibuat oleh, versi; badge "Dikembalikan" + komentar terakhir bila relevan.
- Tampilan dipilih **dari respons server** (bukan selector peran): blok yang muncul bergantung pada field yang dikirim dan `izin`.
- Fase 1: ringkasan metrik (diajukan, terverifikasi, kantor, transfer), tabel peserta, rincian per kategori dalam accordion (`<details>`), panel keputusan (tombol sesuai `izin.keputusan`, komentar wajib untuk tolak/kembalikan, `TModal` konfirmasi), timeline riwayat dari `/events`, tombol Edit (bila `izin.bolehEdit`), Batalkan, Revisi.
- Tampilan peserta-saja: "Penugasan Saya" (nama, tujuan, berangkat, kembali, status, kelayakan uang saku) + "Fasilitas yang relevan" tanpa nominal.

**Activity Log:** `LABEL_ENTITAS.perdin = "Perjalanan Dinas"` di `ActivityLogPage.jsx`.

### 7.7 Fixture Kutim untuk staging (`server/scripts/seed-perdin-kutim.js`)

- Tolak berjalan bila `process.env.NODE_ENV === "production"` atau `DB_PATH` mengarah ke DB produksi.
- Cari 6 anggota staging berdasarkan nama (Lampiran B); bila tidak ada, buat anggota uji dengan email `@staging.test` dan level/divisi dari argumen, **bukan ditebak**.
- Buat 1 pengajuan dengan data Lampiran B melalui fungsi `server/db/perdin.js` (bukan SQL mentah) agar event tercatat dengan actor "Seeder staging".
- Cetak total di akhir dan pastikan: total Rp66.136.100, kantor Rp44.583.600, transfer Rp21.552.500.

Jalankan: `node server/scripts/seed-perdin-kutim.js`.

### 7.8 Uji otomatis (tambahan `server/scripts/smoke-test.js`)

Buat sesi uji dengan `createSession(memberId)` untuk: PIC (staff), pembuat on-behalf (manager), HCGA (`is_hr`), VP project, Dirut (di `final_approver_ids`), peserta biasa, staf lain tanpa relasi, admin. Lalu:

- [ ] Tanpa sesi `GET /api/perdin` → 401.
- [ ] Staf tanpa relasi `GET /api/perdin/:id` → 404.
- [ ] Manager membuat draft untuk PIC lain → `created_by ≠ pic_id`, `on_behalf = 1`; submit → `pic_confirm`.
- [ ] PIC submit tanpa peserta → 422 dengan pesan.
- [ ] PIC mencoba `decision` di `vp_review` saat dia juga `vp_project_id` → 403 (dan tahap VP seharusnya sudah dilewati).
- [ ] Admin impersonasi Dirut lalu `decision` → 403.
- [ ] `return` tanpa komentar → 422; dengan komentar → `draft`, `version` naik.
- [ ] `UPDATE travel_events SET action='x'` langsung di DB → error trigger.
- [ ] Dua `PUT` dengan `row_rev` sama → yang kedua 409.

### 7.9 DoD Fase 1 (gerbang pilot)

- [ ] AC-01, AC-02, AC-03, AC-09, AC-10, AC-11 lulus (Lampiran A).
- [ ] Semua uji 7.8 hijau di staging.
- [ ] Alur lengkap draft → Disetujui berhasil dengan 5 akun berbeda di staging.
- [ ] Activity Log global menampilkan entri "Perjalanan Dinas" tanpa nominal uang saku.
- [ ] Pilot 1 project berjalan minimal satu siklus pengajuan nyata.

---

## 8. Fase 2 — HCGA dan Finance (P1)

**Tujuan:** HCGA memverifikasi dan mencatat realisasi; Finance membayar dari rekap modul; rekap bisa difilter.

### 8.1 Verifikasi HCGA

- Endpoint `verify` (tabel 7.5). Aturan:
  - Hanya saat `hcga_review`.
  - `amount_verified` integer ≥ 0.
  - Bila `amount_verified !== amount_requested`, `correction_reason` wajib (≥ 5 karakter).
  - `amount_requested` **tidak pernah** diubah.
  - Event `verify_cost` dengan before/after; `sensitive = 1` bila kategori Uang saku.
- Baris Uang saku: HCGA mengisi `amount_verified` langsung (PIC tidak mengisi nominal); `amount_requested` tetap 0 dan alasan koreksi otomatis "Dihitung HCGA".
- `hcga_note` untuk klarifikasi tanpa mengubah angka (contoh: hotel Imam 21–22 Nov padahal berangkat 23 Nov).
- Tombol **Verifikasi semua sesuai pengajuan** untuk baris yang belum diverifikasi (mengisi `amount_verified = amount_requested`, satu transaksi, satu event).
- UI tampilan HCGA (meniru `hcgaView` v11): tabel Rincian · Pengajuan · Verifikasi (input) · Realisasi · Alasan/catatan; ringkasan selisih.

### 8.2 Kelayakan uang saku

- `PUT .../participants/:pid/allowance` → `eligible` / `not_eligible` / `pending`.
- Peserta dan PIC hanya melihat label kelayakan, tidak nominal.

### 8.3 Pemesanan dan realisasi

- `POST /start` (approved → processing) oleh HCGA.
- `booking` untuk field non-material selama `approved`/`processing`.
- Perubahan material (tambah/hapus peserta, ubah tanggal kegiatan, kenaikan total terverifikasi > `material_change_pct`% dari `approved_total`) **ditolak** dengan pesan "Perubahan material — PIC perlu mengajukan revisi", sehingga harus lewat `revise`.
- `actual` saat `processing`; event `actual_cost`.
- `POST /complete` dengan syarat 5.3.

### 8.4 Finance

- Tampilan Finance (meniru `financeView` v11): tabel baris transfer: Tanggal kebutuhan · Penerima · Keterangan · Nominal terverifikasi · Status bayar · Tanggal transfer · Referensi · aksi **Catat pembayaran**.
- Ringkasan total transfer per penerima + total transfer + total kantor (hanya angka).
- `payments` aturan:
  - status `approved` atau `processing`;
  - baris `payment_method = 'transfer'` dan sudah `amount_verified`;
  - `amount = amount_verified` (selisih ditolak, minta HCGA koreksi dulu);
  - `recipient_member_id` diambil dari baris biaya;
  - index unik mencegah pembayaran aktif kedua (tangkap error → 409 "Baris ini sudah dibayar");
  - baris `office` → 422 "Biaya ini dibayar kantor, bukan transfer".
- `void` wajib alasan; event `payment_void`.
- Setelah setiap pembayaran/void → `hitungStatusKeuangan`.
- CSV per pengajuan dan rekap lintas pengajuan: kolom `Kode;Tanggal Kebutuhan;Penerima;NIK Penerima;Keterangan;Nominal Verifikasi;Status;Tanggal Transfer;Referensi`, BOM UTF-8, pemisah `;`, escape tanda kutip seperti prototipe. NIK hanya untuk Finance/HCGA.

### 8.5 Lampiran dan Record Approval on Behalf

- Upload mengikuti pola `server/routes/pm-attachments.js`: multer, 10 MB, 1 berkas, whitelist ekstensi (pdf, jpg, jpeg, png, webp, heic), simpan di `uploads/perdin/`, nama acak. Unduh hanya untuk pemanggil yang punya relasi.
- Record on Behalf hanya bila `allow_record_on_behalf = true`; wajib `evidence_attachment_id` milik pengajuan yang sama dan `decided_at` (waktu keputusan sebenarnya). Kewenangan dicek terhadap `on_behalf_of`, bukan terhadap perekam. UI menampilkan "Dicatat oleh X atas keputusan Y pada <waktu>".

### 8.6 Rekap dan tampilan per peran

- Filter list lengkap: project, periode (overlap `start_date`–`end_date`), PIC, peserta, departemen (via `travel_participants` join `members.division_id`), status, status keuangan.
- Tampilan Dirut: 4 metrik + accordion per kelompok kategori (Transportasi = Tiket pergi + Tiket pulang + Transportasi; Akomodasi; Konsumsi; Uang saku; Biaya lainnya) seperti `categorySummaries` v11, detail baris hanya saat accordion dibuka.
- Tampilan VP project: ringkasan + peserta + total.

### 8.7 Uji otomatis tambahan

- [ ] Peserta `GET /:id` dan `/events` → tidak ada field nominal sama sekali; tidak ada baris Uang saku.
- [ ] Admin `GET /:id`, `/events`, `/export.csv` → baris Uang saku `masked`, tanpa nominal.
- [ ] HCGA ubah nominal tanpa alasan → 422; dengan alasan → `amount_requested` tetap.
- [ ] Finance bayar baris `office` → 422; bayar baris transfer dua kali → 409.
- [ ] Fixture Kutim: total, kantor, transfer sesuai Lampiran B.
- [ ] `complete` saat masih ada transfer belum dibayar → 422.

### 8.8 DoD Fase 2

- [ ] AC-04, AC-05, AC-06, AC-07, AC-08, AC-12, AC-13, AC-14 lulus.
- [ ] Rekonsiliasi satu bulan pilot: total transfer di modul = total transfer Finance (selisih Rp0).
- [ ] Mulai titik ini Finance hanya membayar perdin dari rekap modul.

---

## 9. Fase 3 — Lanjutan (P2)

### 9.1 Notifikasi

Pakai `createNotification(userId, type, title, message, link)` dari `server/routes/notifications.js`. `link = "#perdin-detail:<id>"`. Kirim **di luar** transaksi DB (setelah commit). Jangan memuat nominal di pesan.

| Kejadian | Penerima | `type` |
| --- | --- | --- |
| Draft on-behalf diajukan | PIC | `perdin_confirm_needed` |
| Masuk `hcga_review` | Semua `is_hr = 1` | `perdin_hcga_needed` |
| Masuk `vp_review` | VP project | `perdin_vp_needed` |
| Masuk `director_review` | Semua approver final yang sah | `perdin_director_needed` |
| Dikembalikan / ditolak | PIC + pembuat | `perdin_returned` / `perdin_rejected` |
| Disetujui | PIC, pembuat, peserta, Finance (bila ada transfer) | `perdin_approved` |
| Disetujui (FYI) | VP divisi setiap peserta (unik, kecuali VP project) | `perdin_fyi` |
| Pembayaran tercatat | Penerima transfer | `perdin_paid` |
| Selesai | PIC | `perdin_completed` |

### 9.2 Tarif uang makan dan hari libur

- Editor `meal_rates` dan `holidays` di halaman System Config yang ada (kategori `perdin`).
- Di tampilan HCGA, baris Konsumsi punya bantuan hitung: input **jumlah makan** per peserta × tarif (area pengajuan × level peserta) → mengisi `amount_verified` sebagai saran. Jumlah makan selalu diinput HCGA, tidak diturunkan dari durasi.
- Peringatan (bukan blokir) bila tanggal perjalanan peserta mencakup tanggal di `holidays`.

### 9.3 Cetak PDF

- Route `GET /api/perdin/:id/print` memakai `pdfDariHalaman({ url, cookieHeader })` dari `server/lib/cetak-html.js` terhadap halaman cetak client (mis. `#perdin-cetak:<id>`), mengikuti pola raport OKR.
- Isi mengikuti serializer pemanggil: PDF peserta tidak memuat nominal.

### 9.4 Pengingat SLA (`server/jobs/perdin-sla.js`)

- Mengikuti pola `server/jobs/deadline-notifier.js`; jalan sekali sehari.
- Untuk tiap pengajuan di tahap approval, hitung hari kerja sejak `stage_entered_at` (lewati Sabtu, Minggu, dan `holidays`). Bila melewati `sla_days[stage]`, kirim `perdin_sla_overdue` ke penanggung jawab tahap, maksimal sekali per hari per pengajuan.

### 9.5 Halaman panduan di Page Control / PenyalaHub

- Buat halaman konten "Perjalanan Dinas" (Page Control) berisi alur singkat, siapa menyetujui, dan tombol tautan `#perdin`.
- Tidak ada form atau transaksi di halaman konten.
- Perbarui panduan per peran di `docs/_panduan-role/` (staff, manager, vp, direksi, helpdesk) dengan bagian Perdin.

### 9.6 DoD Fase 3

- [ ] Setiap kejadian di 9.1 menghasilkan notifikasi ke penerima yang benar, tanpa nominal.
- [ ] PDF pengajuan bisa dicetak per peran.
- [ ] Job SLA berjalan di staging tanpa notifikasi ganda.
- [ ] Halaman panduan terbit dan menaut ke modul.

---

## 10. Rilis dan pasca-rilis

### 10.1 Urutan deploy per fase

1. Backup DB produksi (`backups-local` / prosedur `DEPLOY.md`).
2. Uji migrasi pada salinan DB produksi (`pull-prod-db.sh`), jalankan smoke test.
3. Deploy (`docker-compose.prod.yml`), cek log `[db] Menambah kolom ...` hanya muncul sekali.
4. Isi konfigurasi wajib: `final_approver_ids`, VP divisi, NIK, penanda Finance.
5. Jalankan smoke test terhadap produksi dengan akun uji yang tidak memproses data nyata.

### 10.2 Migrasi data prototipe v11

Data localStorage v11 tidak dimigrasi otomatis. Bila ada pengajuan berjalan, HCGA memasukkannya ulang lewat form; approval yang sudah diberikan di luar sistem dicatat dengan Record Approval on Behalf (setelah D-3 disahkan) dengan bukti terlampir, event `import` beralasan "Diimpor dari prototipe UAT v11".

### 10.3 CHANGELOG dan versi

- `package.json` → `2.2.0`.
- `CHANGELOG.md`, format yang sama dengan entri 2.1.x:

```markdown
## [2.2.0] - <tanggal rilis>

### Ditambahkan
- Modul Perjalanan Dinas: pengajuan multi-peserta, rincian biaya teralokasi, approval PIC → HCGA → VP → Dirut dengan anti-self-approval, audit append-only.
- Verifikasi HCGA, realisasi, dan pembayaran transfer Finance dengan pencegahan bayar ganda.
- Master anggota: NIK (employee_id), penanda Finance, VP per divisi.
```

### 10.4 Risiko yang dipantau

| Risiko | Indikator | Tindakan |
| --- | --- | --- |
| HR dapat menandai anggota lain sebagai HCGA (`is_hr`) lewat `PATCH /api/members/:id` | Perubahan `is_hr` di Activity Log | Tinjau bulanan; pertimbangkan membatasi `is_hr` ke admin/helpdesk |
| Lock SQLite saat jam sibuk | Error `SQLITE_BUSY` di log | Transaksi pendek; `busy_timeout` 5000 ms |
| Approver final tidak sah karena Dirut = PIC | Pengajuan macet di `director_review` | Tambah approver final kedua di konfigurasi |
| Pengguna tetap memakai spreadsheet | Jumlah pengajuan modul < perjalanan nyata | Finance hanya membayar dari modul setelah Fase 2 |

---

## 11. Lampiran

### Lampiran A — Acceptance criteria (dari PRD)

| ID | Kriteria | Fase |
| --- | --- | --- |
| AC-01 | Pengguna baru: tidak ada data demo; bisa membuat draft kosong dan melanjutkan | 1 |
| AC-02 | On-behalf: `created_by` ≠ `pic_id`; tidak masuk HCGA sebelum PIC konfirmasi | 1 |
| AC-03 | Kutim: 6 peserta, berangkat 21 & 23 Nov, pulang 26 Nov; sewa mobil Rp9.000.000 untuk 6 orang dihitung sekali | 1 |
| AC-04 | Kutim: total Rp66.136.100; kantor Rp44.583.600; transfer Rp21.552.500 | 2 |
| AC-05 | Peserta tidak menerima nominal uang saku siapa pun via API | 2 |
| AC-06 | Admin/helpdesk tanpa peran HCGA/Finance tidak menerima nominal uang saku, termasuk CSV | 2 |
| AC-07 | Dirut melihat total dan per kategori; detail saat dibuka | 2 |
| AC-08 | Koreksi HCGA wajib alasan; `amount_requested` tetap; realisasi terpisah | 2 |
| AC-09 | Self-approval dan approval saat impersonasi ditolak | 1 |
| AC-10 | Approval mencatat decision maker, recorder, waktu, versi; event tidak bisa diubah | 1 |
| AC-11 | Perubahan setelah Disetujui lewat revisi: status kembali ke Draft, versi naik, approval ulang | 1 |
| AC-12 | Finance mencatat bayar per penerima; bayar ganda dan bayar baris kantor ditolak | 2 |
| AC-13 | Rekap dan riwayat konsisten antar pengguna sesuai hak; filter lengkap | 2 |
| AC-14 | Hotel Imam 21–22 Nov tampil sebagai catatan klarifikasi HCGA, tidak dikoreksi otomatis | 2 |

### Lampiran B — Fixture Kutim (staging)

Pengajuan: **Puncak Acara Kutai Timur #2** · program FL Kutai Timur · lokasi Kutai Timur · region Luar Jawa–Bali · 21–26 Nov 2026 · PIC & pembuat Ririn Setyowati.

| Peserta | Berangkat | Kembali |
| --- | --- | --- |
| Ririn Setyowati | 2026-11-21 | 2026-11-26 |
| Imam Subchan | 2026-11-23 | 2026-11-26 |
| Rendy Langgeng Tri Yusniar | 2026-11-21 | 2026-11-26 |
| Sugih Dibyo Wicaksono | 2026-11-21 | 2026-11-26 |
| Yolla Panji Pratama | 2026-11-21 | 2026-11-26 |
| Khabib Bima Setiyawan | 2026-11-23 | 2026-11-26 |

| Kategori | Rincian | Peserta | Nominal | Metode | Penerima |
| --- | --- | --- | --- | --- | --- |
| Tiket pergi | Super Air Jet SUB–AAP 08:50–11:30 (tanggal = tanggal berangkat) | masing-masing, 6 baris | 6 × 2.100.000 | office | — |
| Tiket pulang | Batik Air AAP–SOC 13:00–18:45, 26 Nov | masing-masing, 6 baris | 6 × 3.583.600 | office | — |
| Akomodasi | Golden Season Samarinda, 21–22 Nov | Ririn, Imam, Sugih (3 baris) | 3 × 494.000 | office | — |
| Akomodasi | Royal Victoria Sangatta Utara, 22–26 Nov | Ririn, Imam, Sugih (3 baris) | 3 × 3.000.000 | office | — |
| Transportasi | Sewa mobil Solo–Surabaya, 20 Nov | Ririn | 1.000.000 | transfer | Ririn |
| Transportasi | Sewa mobil Samarinda–Kutim PP | 6 peserta (1 baris) | 9.000.000 | transfer | Ririn |
| Konsumsi | Konsumsi penugasan | Ririn 1.200.000 · Imam 840.000 · Rendy 1.200.000 · Sugih 1.200.000 · Yolla 800.000 · Khabib 840.000 | 6.080.000 | transfer | masing-masing |
| Uang saku | 2 hari, perlu verifikasi HCGA | Ririn 685.000 · Imam 100.000 · Rendy 585.000 · Sugih 535.000 · Yolla 335.000 · Khabib 232.500 | 2.472.500 | transfer | masing-masing |
| Biaya lainnya | Kas kecil karyawan | Ririn | 3.000.000 | transfer | Ririn |
| Biaya lainnya | Oleh-oleh dinas dan mitra | — | 0 | office | — |

Kontrol angka:

| Komponen | Hitungan | Total |
| --- | --- | --- |
| Kantor | 12.600.000 + 21.501.600 + 1.482.000 + 9.000.000 | **Rp44.583.600** |
| Transfer | 1.000.000 + 9.000.000 + 6.080.000 + 2.472.500 + 3.000.000 | **Rp21.552.500** |
| Total | kantor + transfer | **Rp66.136.100** |

Dua baris akomodasi Imam diberi `hcga_note`: "Perlu verifikasi: Imam berangkat 23 Nov." Di fixture, uang saku diisi sebagai `amount_verified` oleh akun HCGA uji (bukan oleh PIC), sesuai aturan 8.1.

Akibatnya metrik **Pengajuan awal** (jumlah `amount_requested`) fixture = Rp63.663.600, karena uang saku Rp2.472.500 tidak diajukan PIC. Angka AC-04 (Rp66.136.100) adalah **total terverifikasi**, yaitu `amount_verified ?? amount_requested`.

### Lampiran C — Tarif uang makan v11 (`meal_rates`, Rp per makan)

```json
{
  "Luar Solo Raya": { "Staff": 30000, "Manager": 40000, "Vice President": 50000, "Direksi": 50000 },
  "Jawa–Bali":      { "Staff": 30000, "Manager": 40000, "Vice President": 50000, "Direksi": 50000 },
  "Luar Jawa–Bali": { "Staff": 40000, "Manager": 40000, "Vice President": 60000, "Direksi": 60000 }
}
```

Key level memakai nilai `members.level` di Workspace (`Direksi`, bukan `Board of Directors` seperti di prototipe).

### Lampiran D — Daftar `action` event

`create`, `update_draft`, `delete_draft`, `submit`, `pic_confirm`, `forward`, `approve`, `reject`, `return`, `cancel`, `revise`, `verify_cost`, `allowance_status`, `booking_update`, `start_processing`, `actual_cost`, `payment_recorded`, `payment_void`, `attachment_added`, `complete`, `import`.
