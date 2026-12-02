/**
 * Pemeriksaan izin di sisi klien — mengikuti hasil plotting
 * "Level & Hak Akses" (role_permissions) yang dikirim /api/session.
 */
export function boleh(user, izin) {
  if (!user || !izin) return false;
  const daftar = user.permissions || [];
  return daftar.includes("*") || daftar.includes(izin);
}

/**
 * Admin/helpdesk/anggota HR selalu boleh, atau siapa pun yang punya salah satu
 * izin yang diminta. Dipakai untuk tombol edit agar plotting role benar-benar
 * menggerakkan UI, bukan hanya nama role.
 */
export function bolehModul(user, ...izin) {
  if (!user) return false;
  if (user.is_admin || user.role === "helpdesk" || Number(user.is_hr) === 1) return true;
  return izin.some((i) => boleh(user, i));
}

export function bolehKelolaPengumuman(user) {
  if (!user) return false;
  const role = String(user.role || "").toLowerCase();
  const level = String(user.level || "").toLowerCase();
  return Boolean(
    user.is_admin ||
    role === "helpdesk" ||
    Number(user.is_hr) === 1 ||
    role === "vp" ||
    level === "vice president" ||
    role === "bod" ||
    role === "direksi" ||
    level === "direksi"
  );
}

/**
 * Peta halaman → izin (satu sumber untuk sidebar, routing AppShell, dan uji).
 * Setiap halaman di aplikasi punya baris di sini sehingga semuanya bisa diatur
 * dari menu Level & Hak Akses. `hr: true` = anggota bertanda HR selalu boleh
 * (sama dengan penjaga server requireAdminOrHrOrPermission).
 * Admin/helpdesk selalu boleh (izin `*`).
 */
export const IZIN_HALAMAN = {
  "tugas-saya": null,
  pengumuman: { pengumuman: true },
  dashboard: { izin: "dashboard.view" },
  "divisi-saya": null,
  okr: { izin: "monitoring.view" },
  "raport-okr": { izin: "raport_okr.view", hr: true },
  workspaces: { izin: "pm_workspace.view" },
  agenda: null,
  kalender: null,
  karyawan: null,
  dm: { izin: "direct_messages.view" },
  perdin: { izin: "perdin.view" },
  "perdin-konfigurasi": { izin: "perdin.config", hr: true },
  activity: { izin: "activity_log.view" },
  "role-management": { izin: "role_management.view" },
  pages: { izin: "page_control.edit", hr: true },
  whatsapp: { izin: "whatsapp.manage", hr: true },
  // Pengaturan (profil, notifikasi, keamanan) & halaman konten selalu terbuka;
  // tab admin di dalam Pengaturan diatur di SettingsView.
  settings: null,
  halaman: null,
};

/**
 * Akun eksternal (mitra/vendor): hanya Workspace + Pengaturan pribadi.
 * Penanda ini tidak berlaku untuk admin/helpdesk (sama dengan server).
 */
export function akunEksternal(user) {
  return !!user && Number(user.is_external) === 1 && !user.is_admin && user.role !== "helpdesk";
}
export const HALAMAN_EKSTERNAL = ["workspaces", "settings"];

/** Fitur WhatsApp hanya aktif di dev (hidden di production kecuali diaktifkan server). */
export function fiturWhatsAppAktif(user) {
  if (user?.features?.whatsapp !== undefined) return Boolean(user.features.whatsapp);
  if (typeof window !== "undefined") {
    const h = window.location.hostname;
    return h === "localhost" || h === "127.0.0.1";
  }
  return false;
}

/** Boleh membuka halaman `id`? Halaman tak terdaftar = boleh (mis. sub-halaman). */
export function bolehHalaman(user, id) {
  if (!user) return false;
  if (id === "whatsapp" && !fiturWhatsAppAktif(user)) return false;
  if (akunEksternal(user)) return HALAMAN_EKSTERNAL.includes(id);
  const aturan = IZIN_HALAMAN[id];
  if (!aturan) return true;
  if (aturan.pengumuman) return bolehKelolaPengumuman(user);
  if (user.is_admin || user.role === "helpdesk") return true;
  if (aturan.hr && Number(user.is_hr) === 1) return true;
  return boleh(user, aturan.izin);
}
