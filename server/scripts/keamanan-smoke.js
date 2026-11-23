/**
 * Uji regresi keamanan (audit Fase A, rilis 2.2.1): memastikan celah yang
 * sudah ditutup tidak terbuka lagi. Fokus pada uji NEGATIF — "pengguna X
 * TIDAK boleh melakukan Y" — karena sebagian besar temuan audit berupa izin
 * yang terlalu longgar.
 *
 * Butuh server berjalan + database hasil scripts/fixture-uji.js (CI), atau
 * salinan DB produksi. Jangan jalankan terhadap database produksi asli:
 * skrip ini membuat & menghapus data uji.
 *
 *   DB_PATH=/tmp/ci.sqlite SMOKE_BASE=http://localhost:5170 node scripts/keamanan-smoke.js
 */
import { createSession } from "../db/sessions.js";
import { db } from "../db/connection.js";

const BASE = process.env.SMOKE_BASE || "http://localhost:5170";
let gagal = 0;
let lulus = 0;

// Target "akun admin" dipilih dari data, bukan id tetap: status Super Admin
// bisa berubah lewat Level & Hak Akses (u17 belum tentu admin).
const ADMIN_TARGET =
  db.prepare("SELECT id FROM members WHERE is_admin = 1 AND is_bot = 0 AND id <> 'u25' ORDER BY id LIMIT 1").get()?.id ||
  "helpdesk_acc";

const sesi = {};
for (const id of ["u1", "u2", "u3", "u25", "helpdesk_acc"]) sesi[id] = createSession(id);

const req = (path, { as, method = "GET", body } = {}) =>
  fetch(BASE + path, {
    method,
    headers: {
      ...(as ? { Cookie: `nyalaos_session=${sesi[as]}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

async function cek(nama, fn) {
  try {
    await fn();
    lulus++;
    console.log("  ✓", nama);
  } catch (e) {
    gagal++;
    console.log("  ✗", nama, "—", e.message);
  }
}
const harus = (c, m) => {
  if (!c) throw new Error(m);
};
const status = async (r, kode) => harus(r.status === kode, `status ${r.status}, harus ${kode}`);

console.log("[keamanan-smoke] mulai");

// S-2 ---------------------------------------------------------------------
await cek("S-2 ID sesi 256 bit (43 karakter base64url)", () =>
  harus(/^[A-Za-z0-9_-]{43}$/.test(sesi.u1), "format: " + sesi.u1)
);

// S-1 ---------------------------------------------------------------------
for (const p of ["..%2Fserver%2Fdb%2Fnyalaos.sqlite", "..%2F..%2Fetc%2Fpasswd", "pm-attachments%2Fx.pdf", "%2E%2E%2Fpackage.json"]) {
  await cek(`S-1 traversal lampiran ${p} → 404`, async () => status(await req("/api/attachments/" + p, { as: "u1" }), 404));
}
await cek("S-1 staff tidak boleh hapus berkas lampiran → 403", async () =>
  status(await req("/api/attachments/abc1234-1.png", { as: "u1", method: "DELETE" }), 403)
);

// S-4 ---------------------------------------------------------------------
const emailUji = db.prepare("SELECT email FROM members WHERE email IS NOT NULL AND is_bot = 0 LIMIT 1").get()?.email || "x@y.z";
await cek("S-4 login dengan password angka → 400 (bukan crash)", async () =>
  status(await req("/api/session/login", { method: "POST", body: { email: emailUji, password: 123456 } }), 400)
);
await cek("S-4 login dengan objek → 400", async () =>
  status(await req("/api/session/login", { method: "POST", body: { email: { $ne: 1 }, password: [1] } }), 400)
);
await cek("S-4 server tetap hidup", async () => status(await req("/api/session", { as: "u1" }), 200));

// S-3 (u25 = HR non-admin) -------------------------------------------------
await cek("S-3 HR beri role helpdesk → 403", async () =>
  status(await req("/api/members/u3", { as: "u25", method: "PATCH", body: { role: "helpdesk" } }), 403)
);
await cek("S-3 HR naikkan level diri sendiri → 403", async () =>
  status(await req("/api/members/u25", { as: "u25", method: "PATCH", body: { role: "bod" } }), 403)
);
await cek("S-3 HR ubah akun admin → 403", async () =>
  status(await req(`/api/members/${ADMIN_TARGET}`, { as: "u25", method: "PATCH", body: { password: "abcdef123" } }), 403)
);
await cek("S-3 HR beri penanda HR → 403", async () =>
  status(await req("/api/members/u3", { as: "u25", method: "PATCH", body: { is_hr: 1 } }), 403)
);
await cek("S-3 HR buat akun helpdesk → 403", async () =>
  status(await req("/api/members", { as: "u25", method: "POST", body: { name: "X", short: "X", role: "helpdesk" } }), 403)
);
await cek("S-3 HR simpan form tanpa perubahan sensitif → 200", async () => {
  const m = db.prepare("SELECT * FROM members WHERE id = 'u3'").get();
  const r = await req("/api/members/u3", {
    as: "u25",
    method: "PATCH",
    body: { name: m.name, role: m.role, is_hr: Number(m.is_hr || 0), is_finance: Number(m.is_finance || 0), employee_id: m.employee_id || "", jabatan: m.jabatan || "" },
  });
  await status(r, 200);
});

// S-6: workspace publik milik u1; u2 bukan anggota -------------------------
let wsId;
await cek("S-6 siapkan workspace publik", async () => {
  const r = await req("/api/pm/workspaces", { as: "u1", method: "POST", body: { name: "Uji keamanan", is_private: 0 } });
  harus(r.ok, "buat workspace " + r.status);
  wsId = (await r.json()).id;
});
const cat = await (await req(`/api/pm/workspaces/${wsId}/categories`, { as: "u1", method: "POST", body: { name: "K" } })).json();
const lst = await (await req(`/api/pm/workspaces/${wsId}/lists`, { as: "u1", method: "POST", body: { name: "L", category_id: cat.id } })).json();
const tsk = await (await req(`/api/pm/lists/${lst.id}/tasks`, { as: "u1", method: "POST", body: { name: "T" } })).json();
await cek("S-6 non-anggota boleh baca task publik → 200", async () => status(await req(`/api/pm/tasks/${tsk.id}`, { as: "u2" }), 200));
await cek("S-6 non-anggota ubah task → 403", async () =>
  status(await req(`/api/pm/tasks/${tsk.id}`, { as: "u2", method: "PATCH", body: { name: "x" } }), 403)
);
await cek("S-6 non-anggota komentar → 403", async () =>
  status(await req(`/api/pm/tasks/${tsk.id}/comments`, { as: "u2", method: "POST", body: { content: "x" } }), 403)
);
await cek("S-6 non-anggota buat task di list → 403", async () =>
  status(await req(`/api/pm/lists/${lst.id}/tasks`, { as: "u2", method: "POST", body: { name: "x" } }), 403)
);
await cek("S-6 non-anggota hapus kategori → 403", async () =>
  status(await req(`/api/pm/categories/${cat.id}`, { as: "u2", method: "DELETE" }), 403)
);
await cek("B-3 pemilik bisa edit komentarnya sendiri", async () => {
  const k = await (await req(`/api/pm/tasks/${tsk.id}/comments`, { as: "u1", method: "POST", body: { content: "awal" } })).json();
  await status(await req(`/api/pm/comments/${k.id}`, { as: "u1", method: "PATCH", body: { content: "diubah" } }), 200);
  const isi = db.prepare("SELECT content FROM pm_task_comments WHERE id = ?").get(k.id)?.content;
  harus(isi === "diubah", "isi komentar: " + isi);
});

// S-5: sanitasi isi halaman -----------------------------------------------
let halId;
await cek("S-5 isi halaman berbahaya disanitasi saat simpan", async () => {
  const r = await req("/api/pages", {
    as: "helpdesk_acc",
    method: "POST",
    body: {
      title: "Uji keamanan " + Date.now(),
      content: '<p>aman</p><img src=x onerror=alert(1)><iframe srcdoc="<script>alert(1)</script>"></iframe><a href="javascript:alert(1)">t</a>',
      status: "draft",
    },
  });
  harus(r.ok, "status " + r.status);
  halId = (await r.json()).id;
  const isi = db.prepare("SELECT content FROM content_pages WHERE id = ?").get(halId).content;
  harus(!/onerror|srcdoc|javascript:/i.test(isi), "tersimpan mentah: " + isi);
});

// S-10: daftar anggota & divisi tidak boleh terbuka tanpa login --------------
await cek("GET /api/members tanpa login ditolak", async () => {
  const r = await req("/api/members");
  harus(r.status === 401, "status " + r.status);
});

await cek("GET /api/divisions tanpa login ditolak", async () => {
  const r = await req("/api/divisions");
  harus(r.status === 401, "status " + r.status);
});

// S-9: konfigurasi kategori perdin (daftar approver final) hanya untuk
// HR/helpdesk/admin ---------------------------------------------------------
await cek("system-config menyembunyikan kategori perdin dari staf", async () => {
  const r = await req("/api/system-config", { as: "u3" });
  harus(r.ok, "status " + r.status);
  const rows = await r.json();
  const perdin = (rows || []).filter((c) => c.category === "perdin");
  harus(perdin.length === 0, "bocor " + perdin.length + " baris perdin");
});

await cek("system-config penuh untuk helpdesk", async () => {
  const r = await req("/api/system-config", { as: "helpdesk_acc" });
  harus(r.ok, "status " + r.status);
  const rows = await r.json();
  harus((rows || []).some((c) => c.category === "perdin"), "kategori perdin tidak ada");
});

// Bersih-bersih ------------------------------------------------------------
if (wsId) await req(`/api/pm/workspaces/${wsId}`, { as: "u1", method: "DELETE" });
if (halId) db.prepare("DELETE FROM content_pages WHERE id = ?").run(halId);
for (const sid of Object.values(sesi)) db.prepare("DELETE FROM sessions WHERE id = ?").run(sid);

console.log(`[keamanan-smoke] selesai: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
