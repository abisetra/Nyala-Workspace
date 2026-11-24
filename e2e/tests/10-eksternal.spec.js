// Skenario 10 — Akun eksternal (mitra/vendor): hanya Workspace yang diikutinya.
import { test, expect } from "@playwright/test";
import { sesi, buka, sukses, laci, AKUN, KATA_SANDI } from "./bantuan.js";

test.describe.configure({ mode: "serial" });

const WS_UNDANG = "Proyek Bersama Mitra (E2E)";
const WS_PUBLIK = "Workspace Internal Publik (E2E)";
const id = {};
const SIDEBAR_EKSTERNAL = ["Workspaces", "Pengaturan"];
const MENU_TERLARANG = ["Dashboard", "OKR Monitoring", "Raport OKR", "Direct Messages", "Perjalanan Dinas", "Activity Log", "Level & Hak Akses", "Page Control"];

test.describe("Eksternal — disiapkan karyawan (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("E01 karyawan mengundang akun eksternal ke workspace privat; workspace publik lain tidak mengundangnya", async ({ page }) => {
    const a = await (await page.request.post("/api/pm/workspaces", {
      data: { name: WS_UNDANG, is_private: true, member_ids: [AKUN.eksternal.id, AKUN.manager.id] },
    })).json();
    id.undang = a.id;
    const kat = await (await page.request.post(`/api/pm/workspaces/${a.id}/categories`, { data: { name: "Deliverable" } })).json();
    const list = await (await page.request.post(`/api/pm/workspaces/${a.id}/lists`, { data: { name: "Desain", category_id: kat.id } })).json();
    id.list = list.id;
    await page.request.post(`/api/pm/lists/${list.id}/tasks`, { data: { name: "Kirim draf logo", assignee_ids: [AKUN.eksternal.id] } });

    const b = await (await page.request.post("/api/pm/workspaces", { data: { name: WS_PUBLIK, is_private: false } })).json();
    id.publik = b.id;
    expect(id.undang && id.publik).toBeTruthy();
  });

  test("E02 akun eksternal tidak muncul di pencarian anggota karyawan", async ({ page }) => {
    const r = await (await page.request.get("/api/search?q=Mitra")).json();
    expect(r.members.map((m) => m.id)).not.toContain(AKUN.eksternal.id);
  });
});

test.describe("Eksternal — pengalaman akun eksternal", () => {
  test("E03 login → langsung ke Workspaces; sidebar hanya Workspaces & Pengaturan", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("nama@nyalanesia.id").fill(AKUN.eksternal.email);
    await page.getByPlaceholder("••••••••").fill(KATA_SANDI);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page).toHaveURL(/#workspaces/);
    const sidebar = page.getByRole("complementary");
    for (const m of SIDEBAR_EKSTERNAL) await expect(sidebar.getByRole("button", { name: m, exact: true })).toBeVisible();
    for (const m of MENU_TERLARANG) await expect(sidebar.getByRole("button", { name: m, exact: true })).toHaveCount(0);
    // Tidak bisa membuat workspace baru.
    await expect(page.getByRole("main").getByRole("button", { name: "Workspace", exact: true })).toHaveCount(0);
  });
});

test.describe("Eksternal — dengan sesi akun eksternal", () => {
  test.use({ storageState: sesi("eksternal") });

  test("E04 hanya melihat workspace tempat ia diundang, bukan workspace publik lain", async ({ page }) => {
    await buka(page, "workspaces");
    const utama = page.getByRole("main");
    await expect(utama.getByText(WS_UNDANG, { exact: true })).toBeVisible();
    await expect(utama.getByText(WS_PUBLIK, { exact: true })).toHaveCount(0);
  });

  test("E05 bekerja di workspace: melihat task-nya, membuat task, dan berkomentar", async ({ page }) => {
    await buka(page, "workspaces");
    await page.getByRole("main").getByText(WS_UNDANG, { exact: true }).click();
    await page.getByRole("button", { name: /^My Tasks/ }).click();
    await expect(page.getByText("Kirim draf logo", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: /^Semua/ }).click();
    await page.getByTitle("Tambah task").first().click();
    await page.getByPlaceholder("Nama task").fill("Revisi warna logo");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Tersimpan");

    await page.getByText("Revisi warna logo", { exact: true }).first().click();
    await page.getByPlaceholder("Tulis komentar…").fill("Revisi sudah saya unggah.");
    await page.getByRole("button", { name: "Kirim", exact: true }).click();
    await expect(page.getByText("Revisi sudah saya unggah.")).toBeVisible();
  });

  test("E06 pemilih penanggung jawab hanya berisi rekan satu workspace", async ({ page }) => {
    const anggota = await (await page.request.get("/api/members")).json();
    const ids = anggota.map((m) => m.id).sort();
    expect(ids).toEqual([AKUN.eksternal.id, AKUN.manager.id, AKUN.staff.id].sort());
  });

  test("E07 tautan langsung ke halaman lain dialihkan ke Workspaces", async ({ page }) => {
    for (const hash of ["dashboard", "okr", "dm", "perdin", "raport-okr", "activity"]) {
      await page.goto(`/#${hash}`);
      await expect(page, `#${hash}`).toHaveURL(/#workspaces$/);
    }
  });

  test("E08 server menolak API di luar workspace (403) dan membuat workspace baru", async ({ page }) => {
    const ditolak = [
      ["GET", "/api/okr/periods"],
      ["GET", "/api/okr/key-results"],
      ["GET", "/api/dm-conversations"],
      ["GET", "/api/perdin"],
      ["GET", "/api/pages/sidebar"],
      ["GET", "/api/divisions"],
      ["GET", "/api/activity-log"],
      ["POST", "/api/pm/workspaces"],
      ["POST", "/api/dm-conversations"],
    ];
    for (const [metode, jalur] of ditolak) {
      const r = await page.request.fetch(jalur, { method: metode, data: metode === "POST" ? { name: "x", participant_id: AKUN.staff.id } : undefined });
      expect(r.status(), `${metode} ${jalur}`).toBe(403);
    }
    for (const jalur of ["/api/session", "/api/notifications", "/api/pm/workspaces", "/api/system-config/grouped"]) {
      const r = await page.request.get(jalur);
      expect(r.status(), jalur).toBe(200);
    }
  });

  test("E09 workspace publik yang tidak mengundangnya tetap tertutup lewat ID langsung", async ({ page }) => {
    expect((await page.request.get(`/api/pm/workspaces/${id.publik}`)).status()).toBe(403);
    expect((await page.request.get(`/api/pm/workspaces/${id.publik}/tasks`)).status()).toBe(403);
  });

  test("E10 pencarian hanya mengembalikan task/workspace miliknya, tanpa anggota & OKR", async ({ page }) => {
    const r = await (await page.request.get("/api/search?q=E2E")).json();
    expect(r.members).toEqual([]);
    expect(r.objectives).toEqual([]);
    expect(r.workspaces.map((w) => w.name)).toEqual([WS_UNDANG]);
  });

  test("E11 Pengaturan hanya berisi Profil, Notifikasi, dan Keamanan; profil bisa disimpan", async ({ page }) => {
    await buka(page, "settings:profil");
    const nav = page.getByRole("main");
    for (const tab of ["Profil", "Notifikasi", "Keamanan"]) await expect(nav.getByRole("button", { name: tab, exact: true })).toBeVisible();
    for (const tab of ["Periode OKR", "Anggota & Tim", "Master OKR Bulanan", "Data & Privasi"]) {
      await expect(nav.getByRole("button", { name: tab, exact: true })).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    expect(await sukses(page)).toBe("Profil disimpan");
  });
});

test.describe("Eksternal — dikelola Helpdesk", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("E12 membuat anggota baru bertanda eksternal dari Anggota & Tim", async ({ page }) => {
    await buka(page, "settings:tim");
    await page.getByRole("button", { name: "Tambah Anggota" }).click();
    const form = laci(page, "Tambah Anggota");
    await form.getByPlaceholder("John Doe").fill("Konsultan Lepas Uji");
    await form.getByPlaceholder("john", { exact: true }).fill("Konsultan");
    await form.getByPlaceholder("john@nyalanesia.id").fill("konsultan@uji.local");
    await form.getByRole("checkbox", { name: /Akun eksternal/ }).check();
    await form.getByRole("button", { name: "Simpan", exact: true }).click();

    await page.getByPlaceholder("Cari anggota (nama, username, email, level)...").fill("konsultan@uji.local");
    await expect(page.getByText("EKSTERNAL", { exact: true }).first()).toBeVisible();
    const daftar = await (await page.request.get("/api/members")).json();
    const baru = daftar.find((m) => m.email === "konsultan@uji.local");
    expect(Number(baru.is_external)).toBe(1);

    // bersihkan
    await page.request.delete(`/api/members/${baru.id}`);
  });

  test("E13 akun eksternal tidak muncul sebagai calon peserta perjalanan dinas", async ({ page }) => {
    await buka(page, "perdin");
    await page.getByRole("button", { name: "Buat Pengajuan" }).click();
    await expect(page.getByRole("checkbox", { name: new RegExp(`^${AKUN.staff.nama}`) })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Mitra Vendor Uji/ })).toHaveCount(0);
  });

  test("E14 Helpdesk tetap bisa membuka semua menu (penanda eksternal tidak berlaku untuk admin)", async ({ page }) => {
    const s = await (await page.request.get("/api/session")).json();
    expect(s.permissions).toContain("*");
    expect(Number(s.is_external)).toBe(0);
  });

});

test.describe("Eksternal — dikeluarkan dari OKR, perjalanan dinas, dan DM", () => {
  test.use({ storageState: sesi("helpdesk") });

  test("E16 server menolak akun eksternal sebagai leader/assignee Key Result (bulanan & tahunan)", async ({ page }) => {
    const percobaan = [
      ["POST", "/api/okr/key-results", { objective_id: "x", name: "KR uji", leader_id: AKUN.eksternal.id }],
      ["POST", "/api/okr/key-results", { objective_id: "x", name: "KR uji", leader_id: AKUN.staff.id, assignee_ids: [AKUN.eksternal.id] }],
      ["PATCH", "/api/okr/key-results/kr-apa-saja", { assignee_ids: [AKUN.manager.id, AKUN.eksternal.id] }],
      ["POST", "/api/okr-yearly/key-results", { objective_id: "x", name: "KR uji", leader_id: AKUN.eksternal.id }],
    ];
    for (const [metode, jalur, data] of percobaan) {
      const r = await page.request.fetch(jalur, { method: metode, data });
      expect(r.status(), `${metode} ${jalur}`).toBe(422);
      expect((await r.json()).error).toContain("Akun eksternal tidak bisa menjadi leader atau assignee OKR");
    }
  });

  test("E17 dashboard ranking & raport OKR tidak memuat akun eksternal", async ({ page }) => {
    const p = await (await page.request.get("/api/okr/periods/active")).json();
    test.skip(!p?.id, "butuh periode OKR aktif dari skenario 03");
    const perf = await (await page.request.get(`/api/okr/dashboard/performance?period_id=${p.id}`)).json();
    const daftar = JSON.stringify(perf);
    expect(daftar).not.toContain(AKUN.eksternal.id);
    await buka(page, "raport-okr");
    const opsi = page.locator("select").nth(1).locator("option", { hasText: AKUN.eksternal.nama });
    await expect(opsi).toHaveCount(0);
  });

  test("E18 akun eksternal tidak bisa dijadikan approver final perjalanan dinas", async ({ page }) => {
    const r = await page.request.put("/api/perdin/config", { data: { final_approver_ids: [AKUN.direksi.id, AKUN.eksternal.id] } });
    expect(r.status()).toBe(422);
    expect((await r.json()).error).toContain("Akun eksternal tidak bisa menjadi approver final");
  });

  test("E19 tanda eksternal tidak bisa digabung dengan HR/Finance (server & formulir)", async ({ page }) => {
    const { id: baru } = await (await page.request.post("/api/members", { data: { name: "Calon Eksternal Uji", short: "Calon" } })).json();
    try {
      expect((await page.request.patch(`/api/members/${baru}`, { data: { is_hr: 1 } })).ok()).toBeTruthy();
      const r = await page.request.patch(`/api/members/${baru}`, { data: { is_external: 1 } });
      expect(r.status()).toBe(422);

      await buka(page, "settings:tim");
      await page.getByPlaceholder("Cari anggota (nama, username, email, level)...").fill("Calon Eksternal");
      const kartu = page.locator("div").filter({ hasText: "@Calon" }).filter({ has: page.getByTitle("Edit", { exact: true }) }).last();
      await kartu.getByTitle("Edit", { exact: true }).click();
      const form = laci(page, "Edit Anggota");
      await expect(form.getByRole("checkbox", { name: /^HR/ })).toBeChecked();
      await form.getByRole("checkbox", { name: /Akun eksternal/ }).check();
      await expect(form.getByRole("checkbox", { name: /^HR/ })).not.toBeChecked();
      await expect(form.getByRole("checkbox", { name: /^HR/ })).toBeDisabled();
      await form.getByRole("button", { name: "Simpan", exact: true }).click();
      await expect(form).toBeHidden();
      const m = (await (await page.request.get("/api/members")).json()).find((x) => x.id === baru);
      expect([Number(m.is_external), Number(m.is_hr)]).toEqual([1, 0]);
    } finally {
      await page.request.delete(`/api/members/${baru}`);
    }
  });

  test("E20 anggota yang masih memegang KR aktif tidak bisa langsung dijadikan eksternal", async ({ page }) => {
    const krs = await (await page.request.get(`/api/okr/key-results?assignee_id=${AKUN.manager.id}`)).json();
    test.skip(!Array.isArray(krs) || krs.length === 0, "butuh KR aktif dari skenario 03");
    const r = await page.request.patch(`/api/members/${AKUN.manager.id}`, { data: { is_external: 1 } });
    expect(r.status()).toBe(409);
    expect((await r.json()).error).toContain("Key Result bulanan pada periode aktif");
    const m = (await (await page.request.get("/api/members")).json()).find((x) => x.id === AKUN.manager.id);
    expect(Number(m.is_external)).toBe(0);
  });
});

test.describe("Eksternal — dari sisi karyawan (Staff)", () => {
  test.use({ storageState: sesi("staff") });

  test("E21 akun eksternal tidak bisa menjadi peserta/PIC perjalanan dinas (server)", async ({ page }) => {
    const r = await page.request.post("/api/perdin", {
      data: {
        title: "Uji peserta eksternal", pic_id: AKUN.staff.id, start_date: "2026-12-01", end_date: "2026-12-02",
        participants: [{ member_id: AKUN.staff.id }, { member_id: AKUN.eksternal.id }], costs: [],
      },
    });
    expect(r.status()).toBe(422);
    expect(JSON.stringify(await r.json())).toContain("Akun eksternal tidak bisa menjadi PIC, VP project, atau peserta");
  });

  test("E22 karyawan tidak bisa mengirim Direct Message ke akun eksternal", async ({ page }) => {
    const r = await page.request.post("/api/dm-conversations", { data: { participant_id: AKUN.eksternal.id } });
    expect(r.status()).toBe(403);
    expect((await r.json()).error).toContain("Akun eksternal tidak bisa menerima Direct Message");
  });
});

test.describe("Eksternal — pembersihan oleh pemilik", () => {
  test.use({ storageState: sesi("staff") });
  test("E15 hapus workspace uji", async ({ page }) => {
    for (const w of [id.undang, id.publik]) {
      expect((await page.request.delete(`/api/pm/workspaces/${w}`)).ok()).toBeTruthy();
    }
  });
});
