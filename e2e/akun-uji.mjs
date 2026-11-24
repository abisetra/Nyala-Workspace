/**
 * Akun khusus pengujian E2E. Hanya berlaku di database uji (e2e/.data/),
 * dibuat ulang setiap kali `scripts/siapkan-db.mjs` dijalankan.
 * Domain `uji.local` sengaja tidak bisa menerima email.
 *
 * id mengacu ke anggota hasil seed (server/db/seed.js):
 *   u18 Lenang Manggala, u17 Khabib Bima Setiyawan, u33 Wildan Ibnu Chory,
 *   u12 Eka Indrayani, u25 Ririn Hani (HR / HCGA), u1 Abiyyu Setrayana.
 */
export const KATA_SANDI = "Uji-E2E-Nyala-2026";

export const AKUN = {
  helpdesk: { id: "u18", nama: "Lenang Manggala", email: "helpdesk@uji.local", role: "helpdesk", level: "Direksi", is_admin: true },
  direksi: { id: "u17", nama: "Khabib Bima Setiyawan", email: "direksi@uji.local", role: "bod", level: "Direksi" },
  vp: { id: "u33", nama: "Wildan Ibnu Chory", email: "vp@uji.local", role: "vp", level: "Vice President" },
  manager: { id: "u12", nama: "Eka Indrayani", email: "manager@uji.local", role: "manager", level: "Manager" },
  hr: { id: "u25", nama: "Ririn Hani", email: "hr@uji.local", role: "manager", level: "Manager", is_hr: true },
  staff: { id: "u1", nama: "Abiyyu Setrayana", email: "staff@uji.local", role: "staff", level: "Staff" },
  // Akun eksternal fiktif (mitra/vendor) — dibuat oleh siapkan-db.mjs.
  eksternal: { id: "ext_uji", nama: "Mitra Vendor Uji", email: "mitra@uji.local", role: "staff", level: "Staff", is_external: true, baru: true },
};

/**
 * Plotting Level & Hak Akses yang dipakai produksi (per 24 Nov 2026),
 * diterapkan ke database uji agar perilaku menu sama dengan aplikasi nyata.
 * Juga dipakai skenario H08 sebagai harapan plotting install baru.
 * Set E2E_PLOTTING_BAWAAN=1 untuk menjalankan suite dengan plotting bawaan.
 */
const DASAR = ["dashboard.view", "direct_messages.send", "direct_messages.view", "monitoring.view", "okr_monthly.view", "settings.view"];
export const PLOTTING_HAK_AKSES = {
  intern: [...DASAR, "perdin.view", "pm_workspace.view"],
  staff: [...DASAR, "master_okr.view", "okr_yearly.view", "perdin.create", "perdin.view", "pm_workspace.create", "pm_workspace.view", "team.view"],
  manager: [...DASAR, "master_okr.view", "okr_monthly.edit", "okr_yearly.view", "perdin.create", "perdin.create_on_behalf", "perdin.view", "pm_workspace.create", "pm_workspace.edit", "pm_workspace.view", "team.view"],
  vp: [...DASAR, "master_okr.view", "okr_monthly.edit", "okr_yearly.view", "perdin.create", "perdin.create_on_behalf", "perdin.export", "perdin.view", "pm_workspace.create", "pm_workspace.edit", "pm_workspace.view", "team.view"],
  bod: [...DASAR, "data_privacy.view", "master_okr.edit", "master_okr.view", "okr_monthly.edit", "okr_yearly.edit", "okr_yearly.view", "page_control.edit", "perdin.create", "perdin.create_on_behalf", "perdin.export", "perdin.view", "pm_workspace.create", "pm_workspace.delete", "pm_workspace.edit", "pm_workspace.view", "settings.edit", "team.view"],
};
