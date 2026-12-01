import { Router } from "express";
import { uid } from "../utils.js";
import { db } from "../db/connection.js";
import { listMembers, listDivisions, keterlibatanAktif } from "../db/members.js";
import { listActivityLog, countActivityLog, daftarEntityLog, recordLog } from "../db/activity.js";
import { requireAuth, requireAdmin, requirePermission, requireAdminOrHr, requireAdminOrHrOrPermission, requireAdminOrHelpdesk, aksesEksternal } from "../middleware/auth.js";
import bcrypt from "bcryptjs";
import { cabutSesiLain } from "../db/sessions.js";
import { SESSION_COOKIE } from "../config.js";

const router = Router();

// ---------- Activity log ----------
router.get("/api/activity-log", requireAuth, requirePermission("activity_log", "view"), (req, res) => {
  const { limit = 50, offset = 0, actorId, entityType, q, dari, sampai } = req.query;
  const filter = {
    limit: Math.min(200, Number(limit) || 50),
    offset: Number(offset) || 0,
    actorId: actorId || null,
    entityType: entityType || null,
    q: q ? String(q).trim().slice(0, 80) : null,
    from: dari ? Number(dari) : null,
    to: sampai ? Number(sampai) : null,
  };
  res.json({ items: listActivityLog(filter), total: countActivityLog(filter) });
});

// Daftar jenis entitas + jumlahnya (untuk dropdown filter).
router.get("/api/activity-log/entity", requireAuth, requirePermission("activity_log", "view"), (req, res) => {
  res.json(daftarEntityLog());
});

// Ekspor CSV sesuai filter aktif (maks 10.000 baris terbaru).
router.get("/api/activity-log/export.csv", requireAuth, requirePermission("activity_log", "view"), (req, res) => {
  const { actorId, entityType, q, dari, sampai } = req.query;
  const filter = {
    limit: 10000,
    offset: 0,
    actorId: actorId || null,
    entityType: entityType || null,
    q: q ? String(q).trim().slice(0, 80) : null,
    from: dari ? Number(dari) : null,
    to: sampai ? Number(sampai) : null,
  };
  const rows = listActivityLog(filter);
  const sel = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const isi = ["Waktu,Pelaku,Aksi,Tipe,Objek,Ringkasan"];
  for (const r of rows) {
    isi.push([
      sel(new Date(r.created_at).toLocaleString("id-ID")),
      sel(r.actor_name),
      sel(r.action),
      sel(r.entity_type),
      sel(r.entity_name),
      sel(r.summary),
    ].join(","));
  }
  const tanggal = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="activity-log-${tanggal}.csv"`);
  res.send("\uFEFF" + isi.join("\n")); // BOM agar Excel membaca UTF-8
});

// ---------- Members & Divisions (admin-managed) ----------
// NOTE: GET /api/members sengaja publik karena dashboard dirender sebelum user
// login (butuh grid member & leaderboard). Tapi endpoint publik TIDAK boleh
// membocorkan kredensial: password_hash sudah dibuang di listMembers(), dan
// email hanya dikirim kalau sesinya valid.
// Mutations stay admin-guarded below.
router.get("/api/members", requireAuth, (req, res) => {
  const includeBot = req.query.include_bot !== "false";
  const includeInactive = req.query.include_inactive === "true" || req.query.include_inactive === "1";
  let rows = listMembers({ includeBot, includeInactive });
  // Akun eksternal hanya melihat dirinya dan rekan di workspace yang sama
  // (dibutuhkan untuk memilih penanggung jawab task), bukan seluruh karyawan.
  if (aksesEksternal(req.user)) {
    const rekan = new Set(
      db
        .prepare(
          `SELECT DISTINCT x.member_id AS id FROM (
             SELECT wm.workspace_id, wm.member_id FROM pm_workspace_members wm
             UNION SELECT w.id, w.owner_id FROM pm_workspaces w
           ) x
           WHERE x.workspace_id IN (
             SELECT workspace_id FROM pm_workspace_members WHERE member_id = ?
             UNION SELECT id FROM pm_workspaces WHERE owner_id = ?
           )`
        )
        .all(req.user.id, req.user.id)
        .map((r) => r.id)
    );
    rekan.add(req.user.id);
    rows = rows.filter((m) => rekan.has(m.id));
  }
  // NIK hanya untuk admin/helpdesk; anggota lain tidak butuh data kepegawaian.
  const bolehNik = !!req.user && (req.user.is_admin || req.user.role === "helpdesk");
  let approverFinal = [];
  if (bolehNik) {
    try {
      const cfgr = db
        .prepare("SELECT value FROM system_config WHERE category = 'perdin' AND key = 'final_approver_ids'")
        .get();
      approverFinal = cfgr ? JSON.parse(cfgr.value) : [];
      if (!Array.isArray(approverFinal)) approverFinal = [];
    } catch {
      approverFinal = [];
    }
  }
  const bersih = rows.map((m) => ({
    ...m,
    email: req.user ? m.email : null,
    employee_id: bolehNik ? m.employee_id : undefined,
    is_final_approver: bolehNik ? (approverFinal.includes(m.id) ? 1 : 0) : undefined,
  }));
  res.json(bersih);
});

router.post("/api/members", requireAdminOrHrOrPermission("team", "edit"), async (req, res) => {
  const { name, short, init, color, division_id, level, email, password, role, jabatan, is_external } = req.body || {};
  if (!name || !short) return res.status(400).json({ error: "name & short required" });
  if (password !== undefined && password !== null && password !== "" && typeof password !== "string") {
    return res.status(400).json({ error: "password harus berupa teks" });
  }
  const id = uid();
  // Level tunggal: `role` (key) & `level` (nama) selalu ditulis bersamaan.
  const levelRow =
    db.prepare("SELECT key, name FROM roles WHERE key = ? OR name = ?").get(role || "", level || "") ||
    db.prepare("SELECT key, name FROM roles WHERE key = 'staff'").get();
  const safeRole = levelRow.key;
  const safeLevel = levelRow.name;

  // HR / pemegang team.edit tidak boleh membuat akun helpdesk (yang melewati
  // seluruh pengecekan izin).
  const aktorAdmin = !!(req.user.is_admin || req.user.role === "helpdesk");
  if (!aktorAdmin && safeRole === "helpdesk") {
    return res.status(403).json({ error: "Hanya admin/helpdesk yang boleh membuat akun helpdesk" });
  }

  let passwordHash = null;
  if (password) {
    passwordHash = await bcrypt.hash(password, 10);
  }

  db.prepare(`INSERT INTO members (id, name, short, init, color, division_id, is_bot, level, email, password_hash, role, created_at, jabatan, is_external)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, name, short, init || short.slice(0, 2).toUpperCase(), color || "#94A3B8", division_id || null, safeLevel, email || null, passwordHash, safeRole, Date.now(), jabatan || null, is_external ? 1 : 0);

  recordLog({
    actorId: req.user.id,
    action: "create",
    entityType: "member",
    entityId: id,
    entityName: name,
    summary: `Membuat member baru: ${name} (${short})`
  });

  res.status(201).json({ id });
});

/**
 * Batas untuk HR / pemegang izin team.edit yang bukan admin/helpdesk.
 * Dibandingkan dengan nilai saat ini (bukan sekadar ada di body), karena form
 * anggota selalu mengirim seluruh field termasuk yang tidak berubah.
 * Mengembalikan pesan penolakan, atau null bila boleh.
 */
function cekBatasEditNonAdmin(aktor, targetId, body) {
  const target = db
    .prepare("SELECT id, role, is_admin, is_hr, is_finance, employee_id FROM members WHERE id = ?")
    .get(targetId);
  if (!target) return null; // 404 ditangani alur biasa

  if (Number(target.is_admin) === 1 || target.role === "helpdesk") {
    return "Akun admin/helpdesk hanya bisa diubah oleh admin/helpdesk";
  }
  if (body.is_admin !== undefined) {
    return "Hanya helpdesk yang boleh mengatur super admin";
  }

  const berubahBool = (k) => body[k] !== undefined && (body[k] ? 1 : 0) !== (Number(target[k]) ? 1 : 0);
  const nikBaru = body.employee_id === undefined ? undefined : String(body.employee_id ?? "").trim() || null;
  const nikBerubah = nikBaru !== undefined && nikBaru !== (target.employee_id ?? null);

  let approverBerubah = false;
  if (body.is_final_approver !== undefined) {
    let daftar = [];
    try {
      const baris = db
        .prepare("SELECT value FROM system_config WHERE category = 'perdin' AND key = 'final_approver_ids'")
        .get();
      daftar = baris ? JSON.parse(baris.value) : [];
    } catch {
      daftar = [];
    }
    const sekarang = Array.isArray(daftar) && daftar.includes(targetId);
    approverBerubah = !!body.is_final_approver !== sekarang;
  }

  if (nikBerubah || berubahBool("is_finance") || approverBerubah) {
    return "Hanya admin/helpdesk yang boleh mengubah NIK, penanda Finance, atau approver final";
  }
  if (berubahBool("is_hr")) {
    return "Hanya admin/helpdesk yang boleh mengubah penanda HR";
  }

  const diriSendiri = targetId === aktor.id;
  const nilaiPeran = body.role ?? body.level;
  if (nilaiPeran !== undefined) {
    const peranBaru = db
      .prepare("SELECT key FROM roles WHERE key = ? OR name = ?")
      .get(nilaiPeran, nilaiPeran)?.key;
    if (peranBaru === "helpdesk") {
      return "Hanya admin/helpdesk yang boleh memberi peran helpdesk";
    }
    if (diriSendiri && peranBaru && peranBaru !== target.role) {
      return "Tidak bisa mengubah level akun sendiri";
    }
  }
  if (diriSendiri && body.password) {
    return "Ganti password sendiri lewat menu Profil";
  }
  return null;
}

router.patch("/api/members/:id", requireAdminOrHrOrPermission("team", "edit"), async (req, res) => {
  const allowed = ["name", "short", "init", "color", "division_id", "level", "email", "password", "role", "is_hr", "jabatan", "employee_id", "is_finance", "is_external", "is_active"];
  const sets = [];
  const vals = [];

  // NIK dan penanda Finance adalah data kepegawaian sensitif (dipakai modul
  // Perdin) -> hanya admin/helpdesk, walau HR punya izin team.edit.
  const aktorAdmin = !!(req.user.is_admin || req.user.role === "helpdesk");
  if (!aktorAdmin) {
    const tolak = cekBatasEditNonAdmin(req.user, req.params.id, req.body || {});
    if (tolak) return res.status(403).json({ error: tolak });
  }

  // Akun eksternal hanya bagian dari Workspace: tidak boleh sekaligus memegang
  // peran OKR/perjalanan dinas (HR, Finance, approver final).
  {
    const kini = db.prepare("SELECT is_external, is_hr, is_finance FROM members WHERE id = ?").get(req.params.id);
    if (kini) {
      const nilai = (k) => (req.body[k] !== undefined ? (req.body[k] ? 1 : 0) : Number(kini[k]) ? 1 : 0);
      let approver = false;
      if (req.body.is_final_approver !== undefined) approver = !!req.body.is_final_approver;
      else {
        try {
          const baris = db.prepare("SELECT value FROM system_config WHERE category = 'perdin' AND key = 'final_approver_ids'").get();
          approver = (baris ? JSON.parse(baris.value) : []).includes(req.params.id);
        } catch {
          approver = false;
        }
      }
      if (nilai("is_external") === 1 && (nilai("is_hr") || nilai("is_finance") || approver)) {
        return res.status(422).json({
          error: "Akun eksternal tidak bisa sekaligus bertanda HR, Finance, atau Approver final. Hapus tanda tersebut lebih dulu.",
        });
      }
      // Baru dijadikan eksternal: pastikan tidak lagi memegang OKR/perdin aktif.
      if (nilai("is_external") === 1 && !Number(kini.is_external)) {
        const terlibat = keterlibatanAktif(req.params.id);
        if (terlibat.length) {
          return res.status(409).json({
            error: `Anggota ini masih terlibat di ${terlibat.join(", ")}. Alihkan ke anggota lain dulu sebelum menandainya sebagai akun eksternal.`,
          });
        }
      }
    }
  }

  for (const k of allowed) {
    if (req.body[k] === undefined) continue;

    if (k === "password") {
      // Hash password if provided
      if (req.body[k] && typeof req.body[k] !== "string") {
        return res.status(400).json({ error: "password harus berupa teks" });
      }
      if (req.body[k]) {
        const passwordHash = await bcrypt.hash(req.body[k], 10);
        sets.push("password_hash=?");
        vals.push(passwordHash);
      }
    } else if (k === "is_hr") {
      sets.push("is_hr=?");
      vals.push(req.body[k] ? 1 : 0);
    } else if (k === "is_finance") {
      sets.push("is_finance=?");
      vals.push(req.body[k] ? 1 : 0);
    } else if (k === "is_external") {
      sets.push("is_external=?");
      vals.push(req.body[k] ? 1 : 0);
    } else if (k === "is_active") {
      const mauAktif = req.body[k] ? 1 : 0;
      if (mauAktif === 0 && req.params.id === req.user.id) {
        return res.status(400).json({ error: "Tidak bisa menonaktifkan akun sendiri" });
      }
      sets.push("is_active=?");
      vals.push(mauAktif);
    } else if (k === "employee_id") {
      // String kosong = mengosongkan NIK (bukan string kosong di DB, karena
      // index unik mengabaikan nilai kosong).
      const v = String(req.body[k] ?? "").trim();
      sets.push("employee_id=?");
      vals.push(v === "" ? null : v);
    } else if (k === "level" || k === "role") {
      // Terima key ("bod") maupun nama ("Direksi"); simpan keduanya sekaligus.
      const baris =
        db.prepare("SELECT key, name FROM roles WHERE key = ? OR name = ?").get(req.body[k], req.body[k]) ||
        db.prepare("SELECT key, name FROM roles WHERE key = 'staff'").get();
      sets.push("role=?", "level=?");
      vals.push(baris.key, baris.name);
    } else if (k === "division_id") {
      // Handle division_id - convert empty string to null
      const v = req.body[k] || null;
      // Validate division exists if not null
      if (v !== null) {
        const divExists = db.prepare("SELECT id FROM divisions WHERE id = ?").get(v);
        if (!divExists) {
          return res.status(400).json({ error: "Division not found" });
        }
      }
      sets.push(`${k}=?`);
      vals.push(v);
    } else {
      sets.push(`${k}=?`);
      vals.push(req.body[k]);
    }
  }

  // Super Admin (is_admin) melewati seluruh plotting izin. Hanya helpdesk
  // atau super admin yang boleh mengubahnya, dan minimal satu harus tersisa.
  if (req.body.is_admin !== undefined) {
    if (!(req.user.role === "helpdesk" || req.user.is_admin)) {
      return res.status(403).json({ error: "Hanya helpdesk yang boleh mengatur super admin" });
    }
    const mau = req.body.is_admin ? 1 : 0;
    const target = db.prepare("SELECT is_admin FROM members WHERE id = ?").get(req.params.id);
    if (mau === 0 && target && Number(target.is_admin) === 1) {
      const sisa = db
        .prepare("SELECT COUNT(*) c FROM members WHERE is_admin = 1 AND is_bot = 0 AND id <> ?")
        .get(req.params.id).c;
      if (sisa === 0) {
        return res.status(400).json({ error: "Minimal harus ada satu super admin." });
      }
    }
    sets.push("is_admin=?");
    vals.push(mau);
  }

  // Approver final Perdin disimpan sebagai daftar id di system_config, bukan
  // kolom members — supaya bisa diatur admin tanpa migrasi.
  if (req.body.is_final_approver !== undefined) {
    const baris = db
      .prepare("SELECT id, value FROM system_config WHERE category = 'perdin' AND key = 'final_approver_ids'")
      .get();
    let daftar = [];
    try {
      daftar = baris ? JSON.parse(baris.value) : [];
    } catch {
      daftar = [];
    }
    if (!Array.isArray(daftar)) daftar = [];

    const mau = !!req.body.is_final_approver;
    const ada = daftar.includes(req.params.id);
    if (mau && !ada) daftar.push(req.params.id);
    if (!mau && ada) daftar = daftar.filter((x) => x !== req.params.id);

    const nilai = JSON.stringify(daftar);
    if (baris) db.prepare("UPDATE system_config SET value = ? WHERE id = ?").run(nilai, baris.id);
    else
      db.prepare(
        "INSERT INTO system_config (category, key, value, label, description, type) VALUES ('perdin','final_approver_ids',?,?,?,'json_array')"
      ).run(nilai, "Approver final (Dirut)", "ID anggota yang berwenang menyetujui tahap akhir");
  }

  if (!sets.length) return res.json({ ok: true });
  vals.push(req.params.id);

  const member = db.prepare("SELECT name FROM members WHERE id = ?").get(req.params.id);

  try {
    db.prepare(`UPDATE members SET ${sets.join(", ")} WHERE id=?`).run(...vals);
  } catch (err) {
    if (err.code === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed: members.employee_id/.test(err.message || "")) {
      return res.status(409).json({ error: "NIK sudah dipakai anggota lain" });
    }
    if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return res.status(400).json({ error: "Foreign key constraint failed. Please check division_id or role values." });
    }
    throw err;
  }

  // Password direset = sesi lama anggota itu dicabut (kecuali sesi aktor ini).
  if (typeof req.body.password === "string" && req.body.password) {
    cabutSesiLain(req.params.id, req.cookies?.[SESSION_COOKIE] || null);
  }
  // Akun dinonaktifkan = cabut semua sesi aktifnya agar tidak bisa mengakses lagi.
  if (req.body.is_active !== undefined && !req.body.is_active) {
    db.prepare("DELETE FROM sessions WHERE member_id = ?").run(req.params.id);
  }

  const ringkasan =
    req.body.is_active !== undefined && sets.length === 1
      ? req.body.is_active
        ? `Mengaktifkan kembali karyawan: ${member?.name || req.params.id}`
        : `Menonaktifkan karyawan: ${member?.name || req.params.id}`
      : `Mengupdate member: ${member?.name || req.params.id}`;

  recordLog({
    actorId: req.user.id,
    action: "update",
    entityType: "member",
    entityId: req.params.id,
    entityName: member?.name,
    summary: ringkasan
  });

  res.json({ ok: true });
});

router.delete("/api/members/:id", requireAdminOrHrOrPermission("team", "edit"), (req, res) => {
  if (req.params.id === "bot") return res.status(400).json({ error: "cannot delete bot" });

  const member = db
    .prepare("SELECT name, role, is_admin FROM members WHERE id = ?")
    .get(req.params.id);

  // HR boleh menambah & menghapus anggota, tetapi bukan akun admin/helpdesk
  // dan bukan akunnya sendiri.
  const aktorAdmin = !!req.user.is_admin || req.user.role === "helpdesk";
  if (!aktorAdmin && member) {
    if (req.params.id === req.user.id) {
      return res.status(403).json({ error: "Tidak bisa menghapus akun sendiri" });
    }
    if (member.is_admin || member.role === "helpdesk") {
      return res.status(403).json({ error: "Hanya admin yang dapat menghapus admin/helpdesk" });
    }
  }
  // Bila anggota punya riwayat Perjalanan Dinas, jangan dihapus permanen —
  // arahkan untuk menonaktifkan agar riwayat administrasi & audit tetap utuh.
  const riwayatPerdin = db
    .prepare(
      `SELECT COUNT(*) n FROM travel_requests r
        WHERE r.pic_id = ? OR r.created_by = ? OR r.vp_project_id = ?
           OR EXISTS (SELECT 1 FROM travel_participants tp WHERE tp.request_id = r.id AND tp.member_id = ?)
           OR EXISTS (SELECT 1 FROM travel_payments tpay WHERE tpay.request_id = r.id AND tpay.recipient_member_id = ?)`
    )
    .get(req.params.id, req.params.id, req.params.id, req.params.id, req.params.id).n;
  if (riwayatPerdin > 0) {
    return res.status(409).json({
      error: `Anggota ini memiliki ${riwayatPerdin} riwayat perjalanan dinas. Gunakan fitur Nonaktifkan Karyawan agar data & riwayat audit tetap tersimpan.`,
    });
  }

  db.prepare("DELETE FROM members WHERE id=?").run(req.params.id);

  if (member) {
    recordLog({
      actorId: req.user.id,
      action: "delete",
      entityType: "member",
      entityId: req.params.id,
      entityName: member.name,
      summary: `Menghapus member: ${member.name}`
    });
  }

  res.json({ ok: true });
});

router.get("/api/divisions", requireAuth, (req, res) => res.json(listDivisions()));

router.post("/api/divisions", requireAdminOrHrOrPermission("team", "edit"), (req, res) => {
  const { name, color, vp_member_id } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });

  // VP divisi opsional, tetapi kalau diisi harus anggota berlevel Vice President.
  const vp = vp_member_id || null;
  if (vp) {
    const org = db.prepare("SELECT level, role FROM members WHERE id = ?").get(vp);
    if (!org) return res.status(400).json({ error: "Anggota tidak ditemukan" });
    if (org.level !== "Vice President" && org.role !== "vp") {
      return res.status(400).json({ error: "VP divisi harus anggota berlevel Vice President" });
    }
  }

  const id = uid();
  db.prepare("INSERT INTO divisions (id, name, color, vp_member_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, name, color || "#94A3B8", vp, Date.now());
  res.status(201).json({ id });
});

router.patch("/api/divisions/:id", requireAdminOrHrOrPermission("team", "edit"), (req, res) => {
  const allowed = ["name", "color"];
  const sets = [], vals = [];
  for (const k of allowed) if (req.body[k] !== undefined) { sets.push(`${k}=?`); vals.push(req.body[k]); }

  // VP divisi (dipakai Perdin untuk FYI): boleh kosong, kalau diisi harus
  // anggota berlevel Vice President.
  if (req.body.vp_member_id !== undefined) {
    const v = req.body.vp_member_id || null;
    if (v !== null) {
      const org = db.prepare("SELECT id, name, level, role FROM members WHERE id = ?").get(v);
      if (!org) return res.status(400).json({ error: "Anggota tidak ditemukan" });
      if (org.level !== "Vice President" && org.role !== "vp") {
        return res.status(400).json({ error: "VP divisi harus anggota berlevel Vice President" });
      }
    }
    sets.push("vp_member_id=?");
    vals.push(v);
  }
  // Super Admin (is_admin) melewati seluruh plotting izin. Hanya helpdesk
  // atau super admin yang boleh mengubahnya, dan minimal satu harus tersisa.
  if (req.body.is_admin !== undefined) {
    if (!(req.user.role === "helpdesk" || req.user.is_admin)) {
      return res.status(403).json({ error: "Hanya helpdesk yang boleh mengatur super admin" });
    }
    const mau = req.body.is_admin ? 1 : 0;
    const target = db.prepare("SELECT is_admin FROM members WHERE id = ?").get(req.params.id);
    if (mau === 0 && target && Number(target.is_admin) === 1) {
      const sisa = db
        .prepare("SELECT COUNT(*) c FROM members WHERE is_admin = 1 AND is_bot = 0 AND id <> ?")
        .get(req.params.id).c;
      if (sisa === 0) {
        return res.status(400).json({ error: "Minimal harus ada satu super admin." });
      }
    }
    sets.push("is_admin=?");
    vals.push(mau);
  }

  if (!sets.length) return res.json({ ok: true });
  vals.push(req.params.id);
  db.prepare(`UPDATE divisions SET ${sets.join(", ")} WHERE id=?`).run(...vals);
  res.json({ ok: true });
});

router.delete("/api/divisions/:id", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM divisions WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

export default router;
