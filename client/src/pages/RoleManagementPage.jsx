import React, { useState, useEffect } from "react";
import { showError, showConfirm } from "../utils/alert.js";
import { Shield, Plus, Edit2, Trash2, Save } from "lucide-react";
import { C } from "../constants.js";
import { api } from "../api.js";

export function RoleManagementPage({ currentUser }) {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState({});
  const [selectedRole, setSelectedRole] = useState(null);
  const [rolePermissions, setRolePermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  // Super admin (is_admin) melewati seluruh plotting izin.
  const [anggota, setAnggota] = useState([]);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [sibukAdmin, setSibukAdmin] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);

  // Form states
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState(new Set());

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      const [rolesData, permsData, membersData] = await Promise.all([
        api.getRoles(),
        api.getPermissions(),
        api.members().catch(() => [])
      ]);
      setRoles(rolesData || []);
      setPermissions(permsData || {});
      // Akun eksternal tidak boleh dijadikan Super Admin.
      setAnggota((membersData || []).filter((m) => !m.is_bot && !Number(m.is_external) && Number(m.is_active ?? 1) !== 0));
    } catch (err) {
      console.error("Failed to load data:", err);
      showError("Gagal memuat data: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  const daftarSuperAdmin = anggota.filter((m) => m.is_admin);
  const bolehAturSuperAdmin = currentUser?.role === "helpdesk" || !!currentUser?.is_admin;

  async function ubahSuperAdmin(member, aktif) {
    setSibukAdmin(member.id);
    try {
      await api.updateMember(member.id, { is_admin: aktif ? 1 : 0 });
      await loadData();
    } catch (e) {
      showError(e.message || "Gagal mengubah super admin");
    } finally {
      setSibukAdmin(null);
    }
  }

  async function handleCreateRole() {
    if (!formName.trim()) {
      showError("Nama role harus diisi");
      return;
    }

    try {
      await api.createRole({
        name: formName,
        description: formDescription
      });
      setShowCreateModal(false);
      setFormName("");
      setFormDescription("");
      await loadData();
    } catch (err) {
      showError("Gagal membuat role: " + err.message);
    }
  }

  async function handleUpdateRole() {
    if (!selectedRole || !formName.trim()) {
      showError("Nama role harus diisi");
      return;
    }

    try {
      await api.updateRole(selectedRole.id, {
        name: formName,
        description: formDescription
      });
      setShowEditModal(false);
      setSelectedRole(null);
      setFormName("");
      setFormDescription("");
      await loadData();
    } catch (err) {
      showError("Gagal mengupdate role: " + err.message);
    }
  }

  async function handleDeleteRole(role) {
    const result = await showConfirm(`Hapus role "${role.name}"? Tindakan ini tidak dapat dibatalkan.`);
    if (!result.isConfirmed) {
      return;
    }

    try {
      await api.deleteRole(role.id);
      await loadData();
    } catch (err) {
      showError("Gagal menghapus role: " + err.message);
    }
  }

  async function handleOpenPermissions(role) {
    setSelectedRole(role);
    try {
      const perms = await api.getRolePermissions(role.id);
      setRolePermissions(perms || []);
      setSelectedPermissions(new Set(perms.map(p => p.id)));
      setShowPermissionsModal(true);
    } catch (err) {
      showError("Gagal memuat permissions: " + err.message);
    }
  }

  async function handleSavePermissions() {
    if (!selectedRole) return;

    try {
      await api.setRolePermissions(selectedRole.id, Array.from(selectedPermissions));
      setShowPermissionsModal(false);
      setSelectedRole(null);
      setSelectedPermissions(new Set());
      await loadData();
    } catch (err) {
      showError("Gagal menyimpan permissions: " + err.message);
    }
  }

  function togglePermission(permId) {
    const newSet = new Set(selectedPermissions);
    if (newSet.has(permId)) {
      newSet.delete(permId);
    } else {
      newSet.add(permId);
    }
    setSelectedPermissions(newSet);
  }

  // Nama modul + menu/halaman yang dikendalikannya. Urutan = urutan tampil.
  // Peta halaman → izin ada di lib/izin.js (IZIN_HALAMAN) dan tab Pengaturan.
  const MODUL = [
    ["dashboard", "Dashboard", "Menu Dashboard"],
    ["monitoring", "OKR Monitoring", "Menu OKR Monitoring & ambang performa"],
    ["okr_monthly", "OKR Bulanan", "Data OKR bulanan; Edit = tab Periode OKR & Master OKR Bulanan"],
    ["okr_yearly", "OKR Tahunan", "Data OKR tahunan; Edit = tab Master OKR Tahunan"],
    ["master_okr", "Master OKR", "Edit = tab Master OKR Bulanan"],
    ["raport_okr", "Raport OKR", "Menu Raport OKR; Kirim = kirim raport lewat DM (HR selalu boleh)"],
    ["pm_workspace", "Workspaces", "Menu Workspaces"],
    ["direct_messages", "Direct Messages", "Menu Direct Messages; Kirim = mengirim pesan & lampiran"],
    ["perdin", "Perjalanan Dinas", "Menu Perjalanan Dinas; Konfigurasi = submenu Konfigurasi (HR selalu boleh)"],
    ["team", "Anggota & Tim", "Edit = tab Anggota & Tim di Pengaturan (HR selalu boleh)"],
    ["settings", "Pengaturan Sistem", "Edit = tab Konfigurasi Sistem & Threshold Performa"],
    ["data_privacy", "Data & Privasi", "Lihat = tab Data & Privasi; Backup berisi SELURUH database"],
    ["page_control", "Page Control", "Menu Page Control (HR selalu boleh)"],
    ["activity_log", "Activity Log", "Menu Activity Log (riwayat semua perubahan)"],
    ["role_management", "Level & Hak Akses", "Menu ini"],
  ];
  const moduleNames = Object.fromEntries(MODUL.map(([k, nama]) => [k, nama]));
  const moduleKet = Object.fromEntries(MODUL.map(([k, , ket]) => [k, ket]));
  const urutanModul = (a, b) => {
    const ia = MODUL.findIndex(([k]) => k === a);
    const ib = MODUL.findIndex(([k]) => k === b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  };

  const actionNames = {
    view: "Lihat",
    create: "Buat",
    edit: "Edit",
    delete: "Hapus",
    send: "Kirim",
    export: "Ekspor",
    backup: "Backup",
    create_on_behalf: "Buat atas nama orang lain",
    config: "Konfigurasi",
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper }}>
        <div className="text-lg font-medium" style={{ color: C.mute }}>Memuat data...</div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ background: C.paper }}>
      {/* Header */}
      <div className="shrink-0 px-6 pb-4 pt-5" style={{ borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: C.text }}>
              Level &amp; Hak Akses
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: C.mute }}>
              Level menentukan akses sekaligus jabatan. Atur apa yang boleh dilakukan tiap level.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {bolehAturSuperAdmin && (
              <button
                onClick={() => setShowAdminModal(true)}
                className="ui-btn ui-btn-secondary"
                style={{ padding: "9px 14px" }}>
                <Shield size={15} />
                Super Admin
              </button>
            )}
            <button
              onClick={() => {
                setFormName("");
                setFormDescription("");
                setShowCreateModal(true);
              }}
              className="ui-btn ui-btn-primary"
              style={{ padding: "9px 14px" }}>
              <Plus size={15} />
              Buat Level Baru
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="grid gap-2.5">
          {roles.map(role => (
            <div
              key={role.id}
              className="ui-card transition-all"
              style={{ padding: 16 }}>
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-4">
                  <div
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px]"
                    style={{ background: C.flame + "14" }}>
                    <Shield size={18} style={{ color: C.flame }} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
                        {role.name}
                      </h3>
                      {role.is_system === 1 && (
                        <span
                          className="rounded-full px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-wide"
                          style={{ background: C.paper, color: C.mute }}>
                          System
                        </span>
                      )}
                    </div>
                    {role.description && (
                      <p className="mt-1 text-sm" style={{ color: C.mute }}>
                        {role.description}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className="rounded-md px-1.5 py-[2px] text-[10px] font-bold"
                        style={{ background: C.blue + "14", color: C.blue }}>
                        {role.permission_count} permission
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleOpenPermissions(role)}
                    className="ui-btn ui-btn-secondary ui-btn-sm"
                    style={{ color: C.flame }}
                    title="Atur permission role ini">
                    <Edit2 size={13} />
                    <span className="text-[11px] font-semibold">Kelola</span>
                  </button>
                  {role.is_system === 0 && (
                    <>
                      <button
                        onClick={() => {
                          setSelectedRole(role);
                          setFormName(role.name);
                          setFormDescription(role.description || "");
                          setShowEditModal(true);
                        }}
                        className="ui-btn ui-btn-ghost ui-btn-sm"
                        style={{ color: C.blue }}
                        title="Edit role">
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteRole(role)}
                        className="ui-btn ui-btn-ghost ui-btn-sm"
                        style={{ color: C.red }}
                        title="Hapus role">
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}

          {roles.length === 0 && (
            <div className="py-16 text-center">
              <Shield size={48} className="mx-auto mb-4" style={{ color: C.mute, opacity: 0.5 }} />
              <p className="text-lg font-semibold" style={{ color: C.text }}>Belum ada role</p>
              <p className="mt-1 text-sm" style={{ color: C.mute }}>
                Klik tombol "Buat Level Baru" untuk menambahkan level
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Create Role Modal */}
      {showAdminModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(9,12,18,.52)", backdropFilter: "blur(3px)" }}>
          <div
            className="w-full max-w-xl animate-slide-up rounded-card border p-5 shadow-pop"
            style={{ background: C.card, borderColor: C.line }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>
                  Super Admin
                </h2>
                <p className="mt-1 text-[12px]" style={{ color: C.mute }}>
                  Akun super admin melewati seluruh plotting Level &amp; Hak Akses. Minimal satu akun harus tetap ada.
                </p>
              </div>
              <button onClick={() => setShowAdminModal(false)} className="ui-btn ui-btn-ghost" style={{ padding: "6px 10px" }}>
                Tutup
              </button>
            </div>

            <div className="mt-4 max-h-[60vh] overflow-y-auto rounded-lg border" style={{ borderColor: C.line }}>
              {anggota
                .slice()
                .sort((a, b) => Number(b.is_admin) - Number(a.is_admin) || String(a.name).localeCompare(String(b.name)))
                .map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-3 px-3 py-2.5"
                    style={{ borderBottom: `1px solid ${C.line}` }}>
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold"
                      style={{ background: (m.color || C.flame) + "22", color: m.color || C.flame }}>
                      {(m.short || m.name || "?").slice(0, 2)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-semibold" style={{ color: C.text }}>{m.name}</div>
                      <div className="text-[11px]" style={{ color: C.mute }}>
                        {m.level || m.role}{m.is_hr ? " · HR" : ""}
                      </div>
                    </div>
                    {m.role === "helpdesk" ? (
                      <span
                        className="rounded-full px-2.5 py-1 text-[10.5px] font-bold"
                        style={{ background: C.flame + "16", color: C.flame, border: `1px solid ${C.flame}44` }}
                        title="Level Helpdesk selalu punya akses penuh; ubah levelnya lewat Anggota & Tim bila perlu.">
                        Level Helpdesk · akses penuh
                      </span>
                    ) : (
                      <button
                        onClick={() => ubahSuperAdmin(m, !m.is_admin)}
                        disabled={sibukAdmin === m.id}
                        className="ui-btn"
                        style={{
                          padding: "6px 12px",
                          background: m.is_admin ? C.green + "18" : C.surface3,
                          color: m.is_admin ? C.green : C.mute,
                          border: `1px solid ${m.is_admin ? C.green + "55" : C.line}`,
                        }}>
                        {sibukAdmin === m.id ? "…" : m.is_admin ? "Super Admin" : "Anggota biasa"}
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
        style={{ background: "rgba(9,12,18,.52)", backdropFilter: "blur(3px)" }}>
          <div className="w-full max-w-lg animate-slide-up rounded-card border p-5 shadow-pop"
          style={{ background: C.card, borderColor: C.line }}>
            <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>Buat Level Baru</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold" style={{ color: C.text }}>
                  Nama Role *
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Marketing Team"
                  className="ui-input mt-1"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold" style={{ color: C.text }}>
                  Deskripsi
                </label>
                <textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Deskripsi role..."
                  rows={3}
                  className="ui-input mt-1 resize-none"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setFormName("");
                  setFormDescription("");
                }}
                className="rounded-lg px-4 py-2 font-semibold transition-colors"
                style={{ color: C.mute, border: `1px solid ${C.line}` }}>
                Batal
              </button>
              <button
                onClick={handleCreateRole}
                className="rounded-lg px-4 py-2 font-semibold text-white transition-all"
                style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                Buat Level
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Role Modal */}
      {showEditModal && selectedRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
        style={{ background: "rgba(9,12,18,.52)", backdropFilter: "blur(3px)" }}>
          <div className="w-full max-w-lg animate-slide-up rounded-card border p-5 shadow-pop"
          style={{ background: C.card, borderColor: C.line }}>
            <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>Edit Role</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold" style={{ color: C.text }}>
                  Nama Role *
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="ui-input mt-1"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold" style={{ color: C.text }}>
                  Deskripsi
                </label>
                <textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  rows={3}
                  className="ui-input mt-1 resize-none"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => {
                  setShowEditModal(false);
                  setSelectedRole(null);
                  setFormName("");
                  setFormDescription("");
                }}
                className="rounded-lg px-4 py-2 font-semibold transition-colors"
                style={{ color: C.mute, border: `1px solid ${C.line}` }}>
                Batal
              </button>
              <button
                onClick={handleUpdateRole}
                className="rounded-lg px-4 py-2 font-semibold text-white transition-all"
                style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permissions Modal */}
      {showPermissionsModal && selectedRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
        style={{ background: "rgba(9,12,18,.52)", backdropFilter: "blur(3px)" }}>
          <div className="w-full max-w-3xl rounded-2xl p-6" style={{ background: C.card, maxHeight: "90vh" }}>
            <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>
              Permissions untuk: {selectedRole.name}
            </h2>
            <p className="mt-1 text-sm" style={{ color: C.mute }}>
              Pilih permissions yang ingin diberikan ke role ini
            </p>

            <div className="mt-6 max-h-[60vh] space-y-6 overflow-y-auto pr-2">
              {Object.entries(permissions).sort(([a], [b]) => urutanModul(a, b)).map(([module, perms]) => (
                <div key={module}>
                  <h3 className="font-bold" style={{ color: C.text }}>
                    {moduleNames[module] || module}
                  </h3>
                  {moduleKet[module] && (
                    <p className="mb-3 mt-0.5 text-xs" style={{ color: C.mute }}>
                      {moduleKet[module]}
                    </p>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2">
                    {perms.map(perm => (
                      <label
                        key={perm.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg p-3 transition-colors hover:bg-white/5"
                        style={{ border: `1px solid ${selectedPermissions.has(perm.id) ? C.flame : C.line}` }}>
                        <input
                          type="checkbox"
                          checked={selectedPermissions.has(perm.id)}
                          onChange={() => togglePermission(perm.id)}
                          className="h-4 w-4"
                          style={{ accentColor: C.flame }}
                        />
                        <span className="text-sm font-medium" style={{ color: C.text }}>
                          {actionNames[perm.action] || perm.action}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between border-t pt-4" style={{ borderColor: C.line }}>
              <div className="text-sm" style={{ color: C.mute }}>
                {selectedPermissions.size} permissions dipilih
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setShowPermissionsModal(false);
                    setSelectedRole(null);
                    setSelectedPermissions(new Set());
                  }}
                  className="rounded-lg px-4 py-2 font-semibold transition-colors"
                  style={{ color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleSavePermissions}
                  className="flex items-center gap-2 rounded-lg px-4 py-2 font-semibold text-white transition-all"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  <Save size={16} />
                  Simpan Permissions
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
