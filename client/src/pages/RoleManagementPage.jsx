import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { Shield, Plus, Edit2, Trash2, Save, X, Check } from "lucide-react";
import { C, FONT_B, FONT_D } from "../constants.js";
import { api } from "../api.js";

export function RoleManagementPage({ currentUser }) {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState({});
  const [selectedRole, setSelectedRole] = useState(null);
  const [rolePermissions, setRolePermissions] = useState([]);
  const [loading, setLoading] = useState(true);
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
      const [rolesData, permsData] = await Promise.all([
        api.getRoles(),
        api.getPermissions()
      ]);
      setRoles(rolesData || []);
      setPermissions(permsData || {});
    } catch (err) {
      console.error("Failed to load data:", err);
      showError("Gagal memuat data: " + err.message);
    } finally {
      setLoading(false);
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

  // Module display names
  const moduleNames = {
    dashboard: "Dashboard",
    okr_monthly: "OKR Monthly",
    okr_yearly: "OKR Yearly",
    master_okr: "Master OKR",
    monitoring: "Monitoring",
    pm_workspace: "PM Workspace",
    direct_messages: "Direct Messages",
    team: "Team Management",
    activity_log: "Activity Log",
    settings: "Settings",
    data_privacy: "Data & Privacy",
    role_management: "Role Management"
  };

  const actionNames = {
    view: "View",
    create: "Create",
    edit: "Edit",
    delete: "Delete",
    send: "Send",
    export: "Export",
    backup: "Backup"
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
      <div className="shrink-0 px-8 py-6" style={{ borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[25px] font-extrabold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
              Role & Permission Management
            </h1>
            <p className="mt-2 text-sm" style={{ color: C.mute }}>
              Kelola role dan permission untuk Nyala Workspace
            </p>
          </div>
          <button
            onClick={() => {
              setFormName("");
              setFormDescription("");
              setShowCreateModal(true);
            }}
            className="flex items-center gap-2 rounded-lg px-4 py-2.5 font-semibold text-white transition-all hover:shadow-lg"
            style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
            <Plus size={18} />
            Buat Role Baru
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-8">
        <div className="grid gap-4">
          {roles.map(role => (
            <div
              key={role.id}
              className="rounded-xl p-6 transition-all hover:shadow-md"
              style={{ background: C.card, border: `1px solid ${C.line}` }}>
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-4">
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                    style={{ background: C.flame + "15" }}>
                    <Shield size={24} style={{ color: C.flame }} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
                        {role.name}
                      </h3>
                      {role.is_system === 1 && (
                        <span
                          className="rounded-full px-2 py-0.5 text-xs font-semibold"
                          style={{ background: C.mute + "20", color: C.mute }}>
                          System Role
                        </span>
                      )}
                    </div>
                    {role.description && (
                      <p className="mt-1 text-sm" style={{ color: C.mute }}>
                        {role.description}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-4 text-xs" style={{ color: C.mute }}>
                      <span>{role.permission_count} permissions</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleOpenPermissions(role)}
                    className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors"
                    style={{ color: C.flame, border: `1px solid ${C.flame}30` }}
                    title="Edit Permissions">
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
                        className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:bg-blue-50"
                        style={{ color: C.blue, border: `1px solid ${C.blue}30` }}
                        title="Edit Role">
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={() => handleDeleteRole(role)}
                        className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:bg-red-50"
                        style={{ color: C.red, border: `1px solid ${C.red}30` }}
                        title="Delete Role">
                        <Trash2 size={16} />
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
                Klik tombol "Buat Role Baru" untuk menambahkan role
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Create Role Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl p-6" style={{ background: C.card }}>
            <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>Buat Role Baru</h2>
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
                  className="mt-1 w-full rounded-lg border px-4 py-2.5 outline-none"
                  style={{
                    background: C.paper,
                    border: `1px solid ${C.line}`,
                    color: C.text,
                    fontFamily: FONT_B
                  }}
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
                  className="mt-1 w-full rounded-lg border px-4 py-2.5 outline-none resize-none"
                  style={{
                    background: C.paper,
                    border: `1px solid ${C.line}`,
                    color: C.text,
                    fontFamily: FONT_B
                  }}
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
                Buat Role
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Role Modal */}
      {showEditModal && selectedRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl p-6" style={{ background: C.card }}>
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
                  className="mt-1 w-full rounded-lg border px-4 py-2.5 outline-none"
                  style={{
                    background: C.paper,
                    border: `1px solid ${C.line}`,
                    color: C.text,
                    fontFamily: FONT_B
                  }}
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
                  className="mt-1 w-full rounded-lg border px-4 py-2.5 outline-none resize-none"
                  style={{
                    background: C.paper,
                    border: `1px solid ${C.line}`,
                    color: C.text,
                    fontFamily: FONT_B
                  }}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-2xl p-6" style={{ background: C.card, maxHeight: "90vh" }}>
            <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>
              Permissions untuk: {selectedRole.name}
            </h2>
            <p className="mt-1 text-sm" style={{ color: C.mute }}>
              Pilih permissions yang ingin diberikan ke role ini
            </p>

            <div className="mt-6 max-h-[60vh] space-y-6 overflow-y-auto pr-2">
              {Object.entries(permissions).map(([module, perms]) => (
                <div key={module}>
                  <h3 className="mb-3 font-bold" style={{ color: C.text }}>
                    {moduleNames[module] || module}
                  </h3>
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
