/**
 * Setiap menu/halaman punya izin di Level & Hak Akses (2.6.0).
 *
 * Modul baru:
 *   raport_okr.view / raport_okr.send  — menu Raport OKR & kirim raport via DM
 *   page_control.edit                  — menu Page Control (sebelumnya menumpang settings.edit)
 *
 * Pemberian bawaan disusun supaya akses yang BERLAKU SEKARANG tidak berubah:
 *   - page_control.edit  → level yang sudah punya settings.edit (dulu syarat Page Control)
 *   - data_privacy.view  → level yang sudah punya settings.edit (dulu tab Data & Privasi
 *                          tampil untuk Direksi; kini mengikuti izin ini)
 *   - activity_log.view  → DICABUT dari semua level. Menu & API Activity Log selama ini
 *                          khusus admin/helpdesk dan mengabaikan izin ini; tanpa pencabutan,
 *                          Staff s.d. Direksi tiba-tiba bisa membaca seluruh log.
 *   - raport_okr.*       → tidak diberikan ke level mana pun (tetap HR/admin/helpdesk).
 * Admin/helpdesk tetap melewati semua izin; HR tetap boleh Raport & Page Control.
 */
import { randomUUID } from "node:crypto";

const IZIN_BARU = [
  ["raport_okr", "view", "Lihat menu Raport OKR"],
  ["raport_okr", "send", "Kirim raport OKR ke anggota lewat DM"],
  ["page_control", "edit", "Kelola halaman konten (Page Control)"],
];

export function naik(db) {
  const now = Date.now();
  const cari = db.prepare("SELECT id FROM permissions WHERE module = ? AND action = ?");
  const tambah = db.prepare(
    "INSERT INTO permissions (id, module, action, description, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const pastikan = (modul, aksi, ket) => {
    const ada = cari.get(modul, aksi);
    if (ada) return ada.id;
    const id = "perm_" + randomUUID().replace(/-/g, "").slice(0, 12);
    tambah.run(id, modul, aksi, ket, now);
    return id;
  };

  for (const [modul, aksi, ket] of IZIN_BARU) pastikan(modul, aksi, ket);

  const beri = db.prepare(
    "INSERT OR IGNORE INTO role_permissions (role_id, permission_id, granted_at) VALUES (?, ?, ?)"
  );
  const settingsEdit = cari.get("settings", "edit");
  if (settingsEdit) {
    const levelPengelola = db
      .prepare("SELECT role_id FROM role_permissions WHERE permission_id = ?")
      .all(settingsEdit.id)
      .map((r) => r.role_id);
    const pageControl = pastikan("page_control", "edit", "Kelola halaman konten (Page Control)");
    const dataView = cari.get("data_privacy", "view")?.id;
    for (const roleId of levelPengelola) {
      beri.run(roleId, pageControl, now);
      if (dataView) beri.run(roleId, dataView, now);
    }
  }

  const activity = cari.get("activity_log", "view");
  if (activity) db.prepare("DELETE FROM role_permissions WHERE permission_id = ?").run(activity.id);
}
