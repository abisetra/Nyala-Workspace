import React, { useState, useEffect } from "react";
import { Settings, User, Bell, Shield, Database, Palette, Target, Users, Zap, Calendar, Edit2, Save, X, Sliders } from "lucide-react";
import { C, FONT_B, FONT_D } from "../constants.js";
import { Card, Avatar } from "../components/UI.jsx";
import { api } from "../api.js";
import { MasterOKRPage } from "./MasterOKRPage.jsx";
import { MasterOKRYearlyPage } from "./MasterOKRYearlyPage.jsx";
import { TeamPage } from "./TeamPage.jsx";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { useConfig } from "../contexts/ConfigContext.jsx";

export function SettingsPage({ currentUser, onMemberUpdate }) {
  const [activeTab, setActiveTab] = useState("profile");
  const [thresholds, setThresholds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const { config, reloadConfig } = useConfig();

  // System Config state
  const [systemConfigs, setSystemConfigs] = useState([]);
  const [editingConfig, setEditingConfig] = useState(null);
  const [editingValue, setEditingValue] = useState("");

  // Profile edit state
  const [editProfile, setEditProfile] = useState({
    name: "",
    email: "",
    short: ""
  });

  // Password change state
  const [passwordForm, setPasswordForm] = useState({
    oldPassword: "",
    newPassword: "",
    confirmPassword: ""
  });

  // Notification settings state
  const [notifSettings, setNotifSettings] = useState({
    deadline_days: [1, 3, 7]
  });

  // OKR Period state
  const [okrPeriod, setOkrPeriod] = useState(null);
  const [allPeriods, setAllPeriods] = useState([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [editingPeriodId, setEditingPeriodId] = useState(null);
  const [editingRevenue, setEditingRevenue] = useState(0);
  const [editingRestructureStart, setEditingRestructureStart] = useState("");
  const [editingRestructureEnd, setEditingRestructureEnd] = useState("");

  // Data & Privacy state (Admin only)
  const [exportLoading, setExportLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [allMembers, setAllMembers] = useState([]);

  useEffect(() => {
    if (currentUser) {
      setEditProfile({
        name: currentUser.name || "",
        email: currentUser.email || "",
        short: currentUser.short || ""
      });

      // Parse deadline days from user settings
      if (currentUser.notif_deadline_days) {
        const days = currentUser.notif_deadline_days.split(',').map(d => parseInt(d)).filter(d => !isNaN(d));
        setNotifSettings({ deadline_days: days });
      }
    }
  }, [currentUser]);

  useEffect(() => {
    if (activeTab === "thresholds") {
      loadThresholds();
    }
    if (activeTab === "okr_period") {
      loadOKRPeriod();
    }
    if (activeTab === "data" && (currentUser.role === "admin" || currentUser.role === "direksi")) {
      loadMembers();
    }
    if (activeTab === "system_config") {
      loadSystemConfigs();
    }
  }, [activeTab]);

  async function handleUpdateProfile() {
    if (!editProfile.name || !editProfile.email || !editProfile.short) {
      showWarning("Semua field harus diisi");
      return;
    }
    setSaving(true);
    try {
      await api.updateProfile(editProfile);
      showSuccess("Profil berhasil diperbarui");
      if (onMemberUpdate) {
        await onMemberUpdate(currentUser.id);
      }
    } catch (e) {
      console.error("Failed to update profile:", e);
      showError("Gagal memperbarui profil: " + e.message);
    }
    setSaving(false);
  }

  async function handleChangePassword() {
    if (!passwordForm.oldPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
      showWarning("Semua field password harus diisi");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showWarning("Password baru dan konfirmasi tidak cocok");
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      showWarning("Password baru minimal 6 karakter");
      return;
    }
    setSaving(true);
    try {
      await api.changePassword({
        old_password: passwordForm.oldPassword,
        new_password: passwordForm.newPassword
      });
      showSuccess("Password berhasil diubah");
      setPasswordForm({
        oldPassword: "",
        newPassword: "",
        confirmPassword: ""
      });
    } catch (e) {
      console.error("Failed to change password:", e);
      showError("Gagal mengubah password: " + e.message);
    }
    setSaving(false);
  }

  async function handleUpdateNotifications() {
    setSaving(true);
    try {
      await api.updateNotificationSettings({
        deadline_days: notifSettings.deadline_days
      });
      showSuccess("Pengaturan notifikasi berhasil disimpan");
      if (onMemberUpdate) {
        await onMemberUpdate(currentUser.id);
      }
    } catch (e) {
      console.error("Failed to update notification settings:", e);
      showError("Gagal menyimpan pengaturan notifikasi: " + e.message);
    }
    setSaving(false);
  }

  function toggleDeadlineDay(day) {
    const days = notifSettings.deadline_days;
    if (days.includes(day)) {
      setNotifSettings({ deadline_days: days.filter(d => d !== day) });
    } else {
      setNotifSettings({ deadline_days: [...days, day].sort((a, b) => a - b) });
    }
  }

  async function loadThresholds() {
    setLoading(true);
    try {
      const data = await api.getThresholds();
      setThresholds(data);
    } catch (e) {
      console.error("Failed to load thresholds:", e);
    }
    setLoading(false);
  }

  async function handleUpdateThreshold(id, updates) {
    try {
      await api.updateThreshold(id, updates);
      await loadThresholds();
    } catch (e) {
      console.error("Failed to update threshold:", e);
      showError("Gagal mengupdate threshold");
    }
  }

  async function loadOKRPeriod() {
    setLoading(true);
    try {
      const [activePeriod, periods] = await Promise.all([
        api.getActiveOKRPeriod(),
        api.getPeriods({ show_hidden: true }) // Load all periods including hidden
      ]);

      setOkrPeriod(activePeriod);
      setAllPeriods(periods);

      if (activePeriod) {
        setSelectedPeriodId(activePeriod.id);
      } else if (periods.length > 0) {
        setSelectedPeriodId(periods[0].id);
      }
    } catch (e) {
      console.error("Failed to load OKR period:", e);
    }
    setLoading(false);
  }

  async function handleSaveOKRPeriod() {
    if (!selectedPeriodId) {
      showWarning("Pilih periode terlebih dahulu");
      return;
    }

    setSaving(true);
    try {
      await api.setActiveOKRPeriod(selectedPeriodId);
      showSuccess("Periode OKR aktif berhasil disimpan");
      await loadOKRPeriod();
    } catch (e) {
      console.error("Failed to save OKR period:", e);
      showError("Gagal menyimpan periode OKR: " + e.message);
    }
    setSaving(false);
  }

  async function handleTogglePeriodVisibility(periodId, currentlyHidden) {
    try {
      await api.updatePeriod(periodId, { is_hidden: !currentlyHidden });
      await loadOKRPeriod();
    } catch (e) {
      console.error("Failed to toggle period visibility:", e);
      showError("Gagal mengubah visibility periode: " + e.message);
    }
  }

  async function handleUpdatePeriodRevenue(periodId) {
    try {
      await api.updatePeriod(periodId, {
        revenue_target: parseFloat(editingRevenue) || 0,
        restructure_start_date: editingRestructureStart || null,
        restructure_end_date: editingRestructureEnd || null
      });
      setEditingPeriodId(null);
      setEditingRevenue(0);
      setEditingRestructureStart("");
      setEditingRestructureEnd("");
      await loadOKRPeriod();
    } catch (e) {
      console.error("Failed to update period:", e);
      showError("Gagal mengupdate periode: " + e.message);
    }
  }

  function startEditRevenue(period) {
    setEditingPeriodId(period.id);
    setEditingRevenue(period.revenue_target || 0);
    setEditingRestructureStart(period.restructure_start_date || "");
    setEditingRestructureEnd(period.restructure_end_date || "");
  }

  async function loadMembers() {
    try {
      const members = await api.members();
      setAllMembers(members);
    } catch (e) {
      console.error("Failed to load members:", e);
    }
  }

  async function handleBackupDatabase() {
    const result = await showConfirm("Apakah Anda yakin ingin backup database? File akan didownload ke komputer Anda.");
    if (!result.isConfirmed) {
      return;
    }

    setExportLoading(true);
    try {
      const response = await fetch("/api/admin/backup-database", {
        credentials: "include"
      });

      if (!response.ok) {
        throw new Error("Backup gagal");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nyalaos-backup-${new Date().toISOString().split('T')[0]}.db`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      showSuccess("Backup database berhasil didownload");
    } catch (e) {
      console.error("Failed to backup database:", e);
      showError("Gagal backup database: " + e.message);
    }
    setExportLoading(false);
  }

  async function handleImportDatabase(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const result = await showConfirm(
      "PERINGATAN: Import database akan mengganti semua data yang ada!\n\n" +
      "Backup otomatis akan dibuat sebelum import.\n" +
      "Server akan restart setelah import selesai.\n\n" +
      "Lanjutkan?"
    );
    if (!result.isConfirmed) {
      e.target.value = ""; // Reset input
      return;
    }

    setExportLoading(true);
    try {
      const formData = new FormData();
      formData.append("database", file);

      const response = await fetch("/api/admin/restore-database", {
        method: "POST",
        credentials: "include",
        body: formData
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Import gagal");
      }

      showSuccess("Database berhasil diimport! Server akan restart dalam beberapa detik...");

      // Wait for server to restart, then reload page
      setTimeout(() => {
        window.location.reload();
      }, 3000);
    } catch (e) {
      console.error("Failed to import database:", e);
      showError("Gagal import database: " + e.message);
      setExportLoading(false);
    }
    e.target.value = ""; // Reset input
  }

  async function handleExportData(userId = null) {
    const exportType = userId ? "user" : "all";
    const confirmMsg = userId
      ? "Export data untuk user yang dipilih?"
      : "Export SEMUA data sistem?";

    const result = await showConfirm(confirmMsg);
    if (!result.isConfirmed) {
      return;
    }

    setExportLoading(true);
    try {
      const url = userId
        ? `/api/admin/export-data?user_id=${userId}`
        : "/api/admin/export-data";

      const response = await fetch(url, {
        credentials: "include"
      });

      if (!response.ok) {
        throw new Error("Export gagal");
      }

      const data = await response.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;

      const filename = userId
        ? `nyalaos-export-user-${userId}-${new Date().toISOString().split('T')[0]}.json`
        : `nyalaos-export-all-${new Date().toISOString().split('T')[0]}.json`;

      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(downloadUrl);
      document.body.removeChild(a);

      showSuccess("Data berhasil di-export");
    } catch (e) {
      console.error("Failed to export data:", e);
      showError("Gagal export data: " + e.message);
    }
    setExportLoading(false);
  }

  async function loadSystemConfigs() {
    setLoading(true);
    try {
      const data = await api.getSystemConfig();
      setSystemConfigs(data);
    } catch (e) {
      console.error("Failed to load system configs:", e);
      showError("Gagal memuat konfigurasi sistem");
    }
    setLoading(false);
  }

  async function handleUpdateSystemConfig(id, value) {
    try {
      await api.updateSystemConfig(id, value);
      showSuccess("Konfigurasi berhasil diperbarui");
      await loadSystemConfigs();
      await reloadConfig(); // Reload global config context
    } catch (e) {
      console.error("Failed to update system config:", e);
      showError("Gagal memperbarui konfigurasi: " + e.message);
    }
  }

  function startEditConfig(configItem) {
    setEditingConfig(configItem.id);
    setEditingValue(configItem.value);
  }

  async function saveEditConfig(id) {
    try {
      await handleUpdateSystemConfig(id, editingValue);
      setEditingConfig(null);
      setEditingValue("");
    } catch (e) {
      // Error already handled in handleUpdateSystemConfig
    }
  }

  const tabs = [
    { id: "profile", icon: User, label: "Profil" },
    { id: "notifications", icon: Bell, label: "Notifikasi" },
    { id: "okr_period", icon: Calendar, label: "Periode OKR Aktif", adminOnly: true },
    { id: "system_config", icon: Sliders, label: "Konfigurasi Sistem", adminOnly: true },
    { id: "okr_yearly", icon: Target, label: "Master OKR Tahunan", minRole: "vp" },
    { id: "okr_monthly", icon: Calendar, label: "Master OKR Bulanan", minRole: "manager" },
    { id: "team", icon: Users, label: "Anggota & Tim", adminOnly: true },
    // { id: "automations", icon: Zap, label: "Automations", adminOnly: true },
    { id: "thresholds", icon: Palette, label: "Threshold Performa", adminOnly: true },
    { id: "data", icon: Database, label: "Data & Privasi", adminOnly: true },
    { id: "security", icon: Shield, label: "Keamanan" },
  ];

  const isAdminOrHelpdesk = currentUser?.is_admin || currentUser?.role === 'helpdesk';
  const userRole = currentUser?.role || 'staff';

  // Role hierarchy: staff < manager < vp < bod < admin
  const roleHierarchy = {
    staff: 0,
    manager: 1,
    vp: 2,
    bod: 3,
    helpdesk: 3,
    admin: 4
  };

  const visibleTabs = tabs.filter(tab => {
    // Admin-only tabs
    if (tab.adminOnly) return isAdminOrHelpdesk || userRole === 'bod';

    // Role-based OKR tabs
    if (tab.minRole) {
      const userLevel = roleHierarchy[userRole] || 0;
      const requiredLevel = roleHierarchy[tab.minRole] || 0;
      return userLevel >= requiredLevel || isAdminOrHelpdesk || userRole === 'bod';
    }

    // All other tabs visible to everyone
    return true;
  });

  return (
    <div className="flex h-full overflow-hidden" style={{ background: C.paper, fontFamily: FONT_B }}>
      {/* Sidebar Tabs */}
      <aside className="w-64 shrink-0 overflow-y-auto" style={{ background: C.card, borderRight: `1px solid ${C.line}` }}>
        <div className="px-6 py-6">
          <div className="flex items-center gap-2 mb-6">
            <Settings size={20} style={{ color: C.flame }} />
            <h1 className="text-xl font-bold" style={{ color: C.text, fontFamily: FONT_D }}>
              Pengaturan
            </h1>
          </div>

          <div className="space-y-1">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors"
                style={
                  activeTab === tab.id
                    ? { background: C.flame + "15", color: C.flame }
                    : { color: C.mute }
                }>
                <tab.icon size={18} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-8 py-8">
          {/* Profile Tab */}
          {activeTab === "profile" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Profil Pengguna
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Informasi akun dan preferensi personal Anda
                </p>
              </div>

              <Card>
                <div className="flex items-center gap-4 mb-6">
                  <Avatar user={currentUser} size={64} />
                  <div>
                    <div className="text-xl font-bold" style={{ color: C.text }}>
                      {currentUser?.name}
                    </div>
                    <div className="text-sm" style={{ color: C.mute }}>
                      @{currentUser?.short}
                    </div>
                    {isAdminOrHelpdesk && (
                      <div className="mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold" style={{ background: C.flame + "15", color: C.flame }}>
                        {currentUser?.role === 'helpdesk' ? 'Helpdesk' : 'Administrator'}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      value={editProfile.name}
                      onChange={(e) => setEditProfile({ ...editProfile, name: e.target.value })}
                      className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                      style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>
                      Email
                    </label>
                    <input
                      type="email"
                      value={editProfile.email}
                      onChange={(e) => setEditProfile({ ...editProfile, email: e.target.value })}
                      className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                      style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>
                      Nama Singkat
                    </label>
                    <input
                      type="text"
                      value={editProfile.short}
                      onChange={(e) => setEditProfile({ ...editProfile, short: e.target.value })}
                      className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                      style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={handleUpdateProfile}
                      disabled={saving}
                      className="rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{ background: C.flame }}>
                      {saving ? "Menyimpan..." : "Simpan Perubahan"}
                    </button>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* Notifications Tab */}
          {activeTab === "notifications" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Notifikasi
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Kelola preferensi notifikasi Anda
                </p>
              </div>

              <Card>
                <h3 className="font-semibold text-sm mb-3" style={{ color: C.text }}>
                  Pengingat Deadline Task
                </h3>
                <p className="text-xs mb-4" style={{ color: C.mute }}>
                  Pilih berapa hari sebelum deadline Anda ingin menerima notifikasi pengingat
                </p>

                <div className="space-y-3">
                  {[
                    { day: 1, label: "H-1 (1 hari sebelum deadline)" },
                    { day: 3, label: "H-3 (3 hari sebelum deadline)" },
                    { day: 7, label: "H-7 (1 minggu sebelum deadline)" },
                  ].map((option) => (
                    <label
                      key={option.day}
                      className="flex items-center gap-3 rounded-lg px-4 py-3 cursor-pointer transition-colors hover:bg-white/5"
                      style={{ border: `1px solid ${C.line}` }}>
                      <input
                        type="checkbox"
                        checked={notifSettings.deadline_days.includes(option.day)}
                        onChange={() => toggleDeadlineDay(option.day)}
                        className="h-4 w-4 rounded cursor-pointer"
                        style={{ accentColor: C.flame }}
                      />
                      <div className="flex-1">
                        <div className="font-medium text-sm" style={{ color: C.text }}>
                          {option.label}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="mt-6 flex justify-end">
                  <button
                    onClick={handleUpdateNotifications}
                    disabled={saving}
                    className="rounded-lg px-6 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    style={{ background: `linear-gradient(135deg,${C.ember},${C.amber})` }}>
                    {saving ? "Menyimpan..." : "Simpan Pengaturan"}
                  </button>
                </div>
              </Card>
            </div>
          )}

          {/* OKR Period Tab (Admin Only) */}
          {activeTab === "okr_period" && isAdminOrHelpdesk && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Periode OKR Aktif
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Konfigurasi bulan dan tahun OKR yang sedang berjalan
                </p>
              </div>

              {loading ? (
                <div className="flex justify-center py-8" style={{ color: C.mute }}>
                  Memuat data...
                </div>
              ) : (
                <Card>
                  <div className="space-y-6">
                    <div className="rounded-lg p-4" style={{ background: C.flame + "08", border: `1px solid ${C.flame}33` }}>
                      <div className="flex items-center gap-2 mb-2">
                        <Calendar size={18} style={{ color: C.flame }} />
                        <span className="font-bold" style={{ color: C.flame }}>
                          Info Penting
                        </span>
                      </div>
                      <p className="text-sm" style={{ color: C.text }}>
                        Pengaturan ini menentukan periode OKR mana yang aktif dan ditampilkan di dashboard.
                        Pastikan periode yang dipilih sesuai dengan bulan pelaporan yang sedang berjalan.
                      </p>
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                        Pilih Periode OKR
                      </label>
                      <select
                        value={selectedPeriodId}
                        onChange={(e) => setSelectedPeriodId(e.target.value)}
                        className="w-full rounded-lg px-3 py-2.5 text-sm outline-none"
                        style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
                        {allPeriods.length === 0 && (
                          <option value="">Tidak ada periode tersedia</option>
                        )}
                        {allPeriods.map((period) => (
                          <option key={period.id} value={period.id}>
                            {period.name} ({period.start_date} - {period.due_date})
                          </option>
                        ))}
                      </select>
                    </div>

                    {okrPeriod && (
                      <div className="rounded-lg p-4" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                        <div className="text-sm font-semibold mb-1" style={{ color: C.text }}>
                          Periode Aktif Saat Ini
                        </div>
                        <div className="text-2xl font-bold" style={{ color: C.flame, fontFamily: FONT_D }}>
                          {okrPeriod.name}
                        </div>
                        <div className="text-xs mt-1" style={{ color: C.mute }}>
                          {okrPeriod.start_date} - {okrPeriod.due_date}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-4">
                      <button
                        onClick={handleSaveOKRPeriod}
                        disabled={saving || !selectedPeriodId}
                        className="rounded-lg px-6 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                        style={{ background: `linear-gradient(135deg,${C.ember},${C.amber})` }}>
                        {saving ? "Menyimpan..." : "Simpan Periode OKR"}
                      </button>
                    </div>
                  </div>
                </Card>
              )}

              {/* Period Visibility Management */}
              {!loading && (
                <Card>
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-lg font-bold mb-1" style={{ color: C.text }}>
                        Kelola Visibility Periode
                      </h3>
                      <p className="text-sm" style={{ color: C.mute }}>
                        Sembunyikan periode yang tidak aktif dari dropdown di halaman OKR
                      </p>
                    </div>

                    <div className="space-y-2">
                      {allPeriods.length === 0 ? (
                        <div className="text-center py-8" style={{ color: C.mute }}>
                          Tidak ada periode tersedia
                        </div>
                      ) : (
                        allPeriods.map((period) => (
                          <div
                            key={period.id}
                            className="flex items-center justify-between p-3 rounded-lg"
                            style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                            <div className="flex-1">
                              <div className="font-semibold text-sm" style={{ color: C.text }}>
                                {period.name}
                              </div>
                              <div className="text-xs" style={{ color: C.mute }}>
                                {period.start_date} - {period.due_date}
                                {period.status === 'active' && (
                                  <span className="ml-2 px-2 py-0.5 rounded text-xs font-semibold" style={{ background: C.flame + '20', color: C.flame }}>
                                    Aktif
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-1">
                                <div className="text-xs font-bold" style={{ color: C.mute }}>Rp</div>
                                {editingPeriodId === period.id ? (
                                  <input
                                    type="number"
                                    value={editingRevenue}
                                    onChange={(e) => setEditingRevenue(e.target.value)}
                                    min="0"
                                    step="1000000"
                                    placeholder="0"
                                    className="w-48 rounded px-2 py-1 text-xs outline-none"
                                    style={{
                                      background: C.card,
                                      border: `1px solid ${C.line}`,
                                      color: C.text
                                    }}
                                  />
                                ) : (
                                  <span className="text-xs font-semibold" style={{ color: C.text }}>
                                    Revenue: Rp {(period.revenue_target || 0).toLocaleString('id-ID')}
                                  </span>
                                )}
                              </div>
                              {editingPeriodId === period.id && (
                                <div className="mt-2 space-y-2">
                                  <div className="text-xs font-semibold" style={{ color: C.text }}>
                                    Periode Restrukturisasi OKR:
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="date"
                                      value={editingRestructureStart}
                                      onChange={(e) => setEditingRestructureStart(e.target.value)}
                                      className="w-36 rounded px-2 py-1 text-xs outline-none"
                                      style={{
                                        background: C.card,
                                        border: `1px solid ${C.line}`,
                                        color: C.text
                                      }}
                                    />
                                    <span className="text-xs" style={{ color: C.mute }}>s/d</span>
                                    <input
                                      type="date"
                                      value={editingRestructureEnd}
                                      onChange={(e) => setEditingRestructureEnd(e.target.value)}
                                      className="w-36 rounded px-2 py-1 text-xs outline-none"
                                      style={{
                                        background: C.card,
                                        border: `1px solid ${C.line}`,
                                        color: C.text
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                              {editingPeriodId !== period.id && period.restructure_start_date && period.restructure_end_date && (
                                <div className="mt-1 text-xs" style={{ color: C.mute }}>
                                  Restrukturisasi: {period.restructure_start_date} - {period.restructure_end_date}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {editingPeriodId === period.id ? (
                                <>
                                  <button
                                    onClick={() => handleUpdatePeriodRevenue(period.id)}
                                    className="px-3 py-1.5 rounded text-xs font-semibold transition-opacity hover:opacity-80"
                                    style={{ background: C.green + '20', color: C.green, border: `1px solid ${C.green}40` }}>
                                    <Save size={14} />
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingPeriodId(null);
                                      setEditingRevenue(0);
                                      setEditingRestructureStart("");
                                      setEditingRestructureEnd("");
                                    }}
                                    className="px-3 py-1.5 rounded text-xs font-semibold transition-opacity hover:opacity-80"
                                    style={{ background: C.red + '20', color: C.red, border: `1px solid ${C.red}40` }}>
                                    <X size={14} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => startEditRevenue(period)}
                                  className="px-3 py-1.5 rounded text-xs font-semibold transition-opacity hover:opacity-80"
                                  style={{ background: C.blue + '20', color: C.blue, border: `1px solid ${C.blue}40` }}>
                                  <Edit2 size={14} />
                                </button>
                              )}
                              <button
                                onClick={() => handleTogglePeriodVisibility(period.id, period.is_hidden)}
                                className="px-4 py-1.5 rounded text-xs font-semibold transition-opacity hover:opacity-80"
                                style={{
                                  background: period.is_hidden ? C.line : C.ember + '20',
                                  color: period.is_hidden ? C.mute : C.ember,
                                  border: `1px solid ${period.is_hidden ? C.line : C.ember + '40'}`
                                }}>
                                {period.is_hidden ? 'Tampilkan' : 'Sembunyikan'}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* Thresholds Tab (Admin Only) */}
          {activeTab === "thresholds" && isAdminOrHelpdesk && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Threshold Performa
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Konfigurasi batas nilai untuk status performa
                </p>
              </div>

              {loading ? (
                <div className="flex justify-center py-8" style={{ color: C.mute }}>
                  Memuat data...
                </div>
              ) : (
                <Card>
                  <div className="space-y-4">
                    {thresholds.map((threshold) => (
                      <div
                        key={threshold.id}
                        className="rounded-lg p-4"
                        style={{ background: C.paper, border: `2px solid ${threshold.color}15` }}>
                        <div className="mb-3 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div
                              className="h-3 w-3 rounded-full"
                              style={{ background: threshold.color }}
                            />
                            <span className="font-bold" style={{ color: threshold.color }}>
                              {threshold.label}
                            </span>
                          </div>
                          <div className="text-xs font-mono" style={{ color: C.mute }}>
                            {threshold.status}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                              Min (%)
                            </label>
                            <input
                              type="number"
                              defaultValue={threshold.min_percent}
                              onBlur={(e) => {
                                const val = parseFloat(e.target.value);
                                if (val !== threshold.min_percent) {
                                  handleUpdateThreshold(threshold.id, { min_percent: val });
                                }
                              }}
                              className="w-full rounded px-2 py-1.5 text-sm font-semibold"
                              style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                              Max (%)
                            </label>
                            <input
                              type="number"
                              defaultValue={threshold.max_percent}
                              onBlur={(e) => {
                                const val = parseFloat(e.target.value);
                                if (val !== threshold.max_percent) {
                                  handleUpdateThreshold(threshold.id, { max_percent: val });
                                }
                              }}
                              className="w-full rounded px-2 py-1.5 text-sm font-semibold"
                              style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}
                            />
                          </div>
                        </div>

                        <div className="mt-3">
                          <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                            Label
                          </label>
                          <input
                            type="text"
                            defaultValue={threshold.label}
                            onBlur={(e) => {
                              const val = e.target.value;
                              if (val !== threshold.label) {
                                handleUpdateThreshold(threshold.id, { label: val });
                              }
                            }}
                            className="w-full rounded px-2 py-1.5 text-sm font-semibold"
                            style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* System Config Tab (Admin Only) */}
          {activeTab === "system_config" && isAdminOrHelpdesk && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Konfigurasi Sistem
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Kelola konstanta dan konfigurasi dinamis sistem (OKR, Monitoring, Approval)
                </p>
              </div>

              {loading ? (
                <div className="flex justify-center py-8" style={{ color: C.mute }}>
                  Memuat data...
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Only show OKR category (performance is in Threshold tab) */}
                  {["okr"].map((category) => {
                    const categoryConfigs = systemConfigs.filter((c) => c.category === category);
                    if (categoryConfigs.length === 0) return null;

                    return (
                      <Card key={category}>
                        <div className="mb-4">
                          <h3 className="text-lg font-bold" style={{ color: C.text }}>
                            Konfigurasi OKR
                          </h3>
                        </div>

                        <div className="space-y-4">
                          {categoryConfigs.map((configItem) => (
                            <div
                              key={configItem.id}
                              className="rounded-lg p-4"
                              style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                              <div className="mb-2 flex items-center justify-between">
                                <div>
                                  <div className="font-bold text-sm" style={{ color: C.text }}>
                                    {configItem.label}
                                  </div>
                                  {configItem.description && (
                                    <div className="text-xs mt-0.5" style={{ color: C.mute }}>
                                      {configItem.description}
                                    </div>
                                  )}
                                  <div className="text-xs font-mono mt-1" style={{ color: C.mute }}>
                                    {configItem.category}.{configItem.key}
                                  </div>
                                </div>
                                {editingConfig === configItem.id ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => saveEditConfig(configItem.id)}
                                      className="rounded p-1.5 transition-colors hover:bg-green-500/10"
                                      style={{ color: C.green }}
                                      title="Simpan">
                                      <Save size={16} />
                                    </button>
                                    <button
                                      onClick={() => {
                                        setEditingConfig(null);
                                        setEditingValue("");
                                      }}
                                      className="rounded p-1.5 transition-colors hover:bg-red-500/10"
                                      style={{ color: C.red }}
                                      title="Batal">
                                      <X size={16} />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => startEditConfig(configItem)}
                                    className="rounded p-1.5 transition-colors hover:bg-blue-500/10"
                                    style={{ color: C.blue }}
                                    title="Edit">
                                    <Edit2 size={16} />
                                  </button>
                                )}
                              </div>

                              <div className="mt-3">
                                {editingConfig === configItem.id ? (
                                  configItem.type === "json_array" ? (
                                    <textarea
                                      value={editingValue}
                                      onChange={(e) => setEditingValue(e.target.value)}
                                      rows={6}
                                      className="w-full rounded px-3 py-2 text-xs font-mono"
                                      style={{
                                        background: C.card,
                                        border: `1px solid ${C.line}`,
                                        color: C.text
                                      }}
                                      placeholder='["item1", "item2", "item3"]'
                                    />
                                  ) : configItem.type === "json_object" ? (
                                    <textarea
                                      value={editingValue}
                                      onChange={(e) => setEditingValue(e.target.value)}
                                      rows={8}
                                      className="w-full rounded px-3 py-2 text-xs font-mono"
                                      style={{
                                        background: C.card,
                                        border: `1px solid ${C.line}`,
                                        color: C.text
                                      }}
                                      placeholder='[{"value": "key", "label": "Label", "color": "#hexcode"}]'
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      value={editingValue}
                                      onChange={(e) => setEditingValue(e.target.value)}
                                      className="w-full rounded px-3 py-2 text-sm"
                                      style={{
                                        background: C.card,
                                        border: `1px solid ${C.line}`,
                                        color: C.text
                                      }}
                                    />
                                  )
                                ) : (
                                  <div
                                    className="rounded px-3 py-2 text-xs font-mono overflow-auto max-h-48"
                                    style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}>
                                    {configItem.type === "json_array" || configItem.type === "json_object"
                                      ? JSON.stringify(JSON.parse(configItem.value), null, 2)
                                      : configItem.value}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Master OKR Tahunan Tab */}
          {/* Master OKR Tahunan Tab */}
          {activeTab === "okr_yearly" && (roleHierarchy[userRole] >= roleHierarchy['vp'] || isAdminOrHelpdesk || userRole === 'bod') && (
            <MasterOKRYearlyPage currentUser={currentUser} readOnly={userRole === 'staff'} />
          )}

          {/* Master OKR Bulanan Tab */}
          {activeTab === "okr_monthly" && (roleHierarchy[userRole] >= roleHierarchy['manager'] || isAdminOrHelpdesk || userRole === 'bod') && (
            <MasterOKRPage currentUser={currentUser} readOnly={userRole === 'staff'} />
          )}

          {/* Team Management Tab */}
          {activeTab === "team" && isAdminOrHelpdesk && (
            <TeamPage currentUser={currentUser} onMemberUpdate={onMemberUpdate} />
          )}

          {/* Automations Tab
          {activeTab === "automations" && isAdminOrHelpdesk && (
            <AutomationsPage currentUser={currentUser} />
          )} */}

          {/* Security Tab */}
          {activeTab === "security" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Keamanan
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Kelola keamanan akun Anda
                </p>
              </div>

              <Card>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-bold mb-3" style={{ color: C.text }}>
                      Ubah Password
                    </h3>
                    <div className="space-y-3">
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>
                          Password Lama
                        </label>
                        <input
                          type="password"
                          value={passwordForm.oldPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, oldPassword: e.target.value })}
                          placeholder="••••••••"
                          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                          style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>
                          Password Baru
                        </label>
                        <input
                          type="password"
                          value={passwordForm.newPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                          placeholder="••••••••"
                          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                          style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>
                          Konfirmasi Password Baru
                        </label>
                        <input
                          type="password"
                          value={passwordForm.confirmPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                          placeholder="••••••••"
                          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                          style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                        />
                      </div>
                      <button
                        onClick={handleChangePassword}
                        disabled={saving}
                        className="rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{ background: C.flame }}>
                        {saving ? "Mengubah..." : "Update Password"}
                      </button>
                    </div>
                  </div>

                  <div className="pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
                    <h3 className="text-sm font-bold mb-3" style={{ color: C.text }}>
                      Sesi Aktif
                    </h3>
                    <div className="rounded-lg p-3" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-semibold" style={{ color: C.text }}>
                            Sesi Saat Ini
                          </div>
                          <div className="mt-0.5 text-xs" style={{ color: C.mute }}>
                            Browser: Chrome • IP: 127.0.0.1
                          </div>
                        </div>
                        <div className="rounded px-2 py-1 text-xs font-semibold" style={{ background: C.green + "15", color: C.green }}>
                          Aktif
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* Data & Privacy Tab (Admin Only) */}
          {activeTab === "data" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-2" style={{ color: C.text }}>
                  Data & Privasi
                </h2>
                <p className="text-sm" style={{ color: C.mute }}>
                  Kelola backup database dan export data sistem
                </p>
              </div>

              <Card>
                <div className="space-y-6">
                  {/* Backup Database */}
                  <div>
                    <h3 className="text-sm font-bold mb-2" style={{ color: C.text }}>
                      Backup Database
                    </h3>
                    <p className="mb-3 text-xs" style={{ color: C.mute }}>
                      Download file database SQLite lengkap sebagai backup
                    </p>
                    <button
                      onClick={handleBackupDatabase}
                      disabled={exportLoading}
                      className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-90"
                      style={{
                        background: C.flame + "15",
                        color: C.flame,
                        opacity: exportLoading ? 0.5 : 1,
                        cursor: exportLoading ? 'not-allowed' : 'pointer'
                      }}>
                      {exportLoading ? "Memproses..." : "Backup Database"}
                    </button>
                  </div>

                  {/* Import Database */}
                  <div className="pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
                    <h3 className="text-sm font-bold mb-2" style={{ color: C.text }}>
                      Import Database
                    </h3>
                    <p className="mb-3 text-xs" style={{ color: C.mute }}>
                      Restore database dari file backup .sqlite (Server akan restart otomatis)
                    </p>
                    <input
                      type="file"
                      accept=".sqlite,.db"
                      onChange={handleImportDatabase}
                      disabled={exportLoading}
                      className="text-sm"
                      style={{ color: C.text }}
                    />
                  </div>

                  {/* Export All Data */}
                  <div className="pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
                    <h3 className="text-sm font-bold mb-2" style={{ color: C.text }}>
                      Export Semua Data
                    </h3>
                    <p className="mb-3 text-xs" style={{ color: C.mute }}>
                      Export seluruh data sistem dalam format JSON (OKR, Task, Members, dll)
                    </p>
                    <button
                      onClick={() => handleExportData(null)}
                      disabled={exportLoading}
                      className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-90"
                      style={{
                        background: C.card,
                        border: `1px solid ${C.line}`,
                        color: C.text,
                        opacity: exportLoading ? 0.5 : 1,
                        cursor: exportLoading ? 'not-allowed' : 'pointer'
                      }}>
                      {exportLoading ? "Memproses..." : "Export Semua Data"}
                    </button>
                  </div>

                  {/* Export Per User */}
                  <div className="pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
                    <h3 className="text-sm font-bold mb-2" style={{ color: C.text }}>
                      Export Data Per User
                    </h3>
                    <p className="mb-3 text-xs" style={{ color: C.mute }}>
                      Export data spesifik untuk satu user (OKR, Task, Activity yang terkait)
                    </p>
                    <div className="flex gap-3">
                      <select
                        value={selectedUserId}
                        onChange={(e) => setSelectedUserId(e.target.value)}
                        className="flex-1 rounded-lg px-3 py-2 text-sm"
                        style={{
                          background: C.card,
                          border: `1px solid ${C.line}`,
                          color: C.text
                        }}>
                        <option value="">Pilih User...</option>
                        {allMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.email || m.short})
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleExportData(selectedUserId)}
                        disabled={exportLoading || !selectedUserId}
                        className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-90"
                        style={{
                          background: C.card,
                          border: `1px solid ${C.line}`,
                          color: C.text,
                          opacity: (exportLoading || !selectedUserId) ? 0.5 : 1,
                          cursor: (exportLoading || !selectedUserId) ? 'not-allowed' : 'pointer'
                        }}>
                        {exportLoading ? "Memproses..." : "Export"}
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
