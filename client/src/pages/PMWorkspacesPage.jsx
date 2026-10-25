import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { Plus, Folder, Users, Lock, Globe, ChevronRight, Search, Grid, List as ListIcon, MoreVertical, Archive, Trash2, Settings, X, UserPlus, RotateCcw } from "lucide-react";
import { C, FONT_B, FONT_D } from "../constants.js";
import { api } from "../api.js";
import { Avatar } from "../components/UI.jsx";

export function PMWorkspacesPage({ currentUser, onSelectWorkspace }) {
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("grid"); // grid or list
  const [filterStatus, setFilterStatus] = useState("active"); // active or archived
  const [openMenuId, setOpenMenuId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedWorkspace, setSelectedWorkspace] = useState(null);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [allMembers, setAllMembers] = useState([]);
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [settingsForm, setSettingsForm] = useState({
    name: "",
    description: "",
    color: "#E8590C",
    icon: "📁"
  });
  const [form, setForm] = useState({
    name: "",
    description: "",
    color: "#E8590C",
    icon: "📁",
    is_private: false
  });

  useEffect(() => {
    loadWorkspaces();
  }, [filterStatus]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (openMenuId && !e.target.closest('.relative')) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [openMenuId]);

  async function loadWorkspaces() {
    try {
      const data = await api.getPMWorkspaces(filterStatus);
      setWorkspaces(data || []);
    } catch (err) {
      console.error("Failed to load workspaces:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate() {
    if (!form.name.trim()) return;
    try {
      await api.createPMWorkspace(form);
      setShowCreate(false);
      setForm({ name: "", description: "", color: "#E8590C", icon: "📁", is_private: false });
      loadWorkspaces();
    } catch (err) {
      showError("Gagal membuat workspace: " + err.message);
    }
  }

  async function handleArchive(wsId, e) {
    e.stopPropagation();
    setOpenMenuId(null);
    const result = await showConfirm("Arsipkan workspace ini? Workspace akan disembunyikan dari daftar."); if (!result.isConfirmed) return;

    try {
      await api.updatePMWorkspace(wsId, { status: 'archived' });
      loadWorkspaces();
    } catch (err) {
      showError("Gagal mengarsipkan workspace: " + err.message);
    }
  }

  async function handleRestore(wsId, e) {
    e.stopPropagation();
    setOpenMenuId(null);
    const result = await showConfirm("Pulihkan workspace ini kembali ke active?"); if (!result.isConfirmed) return;

    try {
      await api.updatePMWorkspace(wsId, { status: 'active' });
      loadWorkspaces();
    } catch (err) {
      showError("Gagal memulihkan workspace: " + err.message);
    }
  }

  async function handleDelete(wsId, e) {
    e.stopPropagation();
    setOpenMenuId(null);
    const result = await showConfirm("Hapus workspace ini secara permanen? Semua data akan hilang dan tidak dapat dikembalikan."); if (!result.isConfirmed) return;

    try {
      await api.deletePMWorkspace(wsId);
      loadWorkspaces();
    } catch (err) {
      showError("Gagal menghapus workspace: " + err.message);
    }
  }

  async function handleOpenSettings(ws, e) {
    e.stopPropagation();
    setOpenMenuId(null);

    // Check if user is the creator
    if (ws.created_by !== currentUser.id) {
      showWarning("Hanya pembuat workspace yang dapat mengubah pengaturan");
      return;
    }

    setSelectedWorkspace(ws);
    setSettingsForm({
      name: ws.name,
      description: ws.description || "",
      color: ws.color || "#E8590C",
      icon: ws.icon || "📁"
    });

    // Load members
    try {
      const [members, all] = await Promise.all([
        api.getPMWorkspaceMembers(ws.id),
        api.members()
      ]);
      setWorkspaceMembers(members || []);
      setAllMembers((all || []).filter(m => !m.is_bot));
    } catch (err) {
      console.error("Failed to load members:", err);
    }

    setShowSettings(true);
  }

  async function handleSaveSettings() {
    if (!settingsForm.name.trim()) return;

    try {
      await api.updatePMWorkspace(selectedWorkspace.id, settingsForm);
      setShowSettings(false);
      loadWorkspaces();
    } catch (err) {
      showError("Gagal menyimpan pengaturan: " + err.message);
    }
  }

  async function handleAddMembers() {
    if (selectedMemberIds.length === 0) return;

    try {
      // Add all selected members
      for (const memberId of selectedMemberIds) {
        await api.addPMWorkspaceMember(selectedWorkspace.id, { member_id: memberId });
      }

      // Reload members
      const members = await api.getPMWorkspaceMembers(selectedWorkspace.id);
      setWorkspaceMembers(members || []);
      setShowAddMember(false);
      setMemberSearch("");
      setSelectedMemberIds([]);
    } catch (err) {
      showError("Gagal menambah member: " + err.message);
    }
  }

  function toggleMemberSelection(memberId) {
    setSelectedMemberIds(prev =>
      prev.includes(memberId)
        ? prev.filter(id => id !== memberId)
        : [...prev, memberId]
    );
  }

  async function handleRemoveMember(memberId) {
    const result = await showConfirm("Hapus member dari workspace?"); if (!result.isConfirmed) return;

    try {
      await api.removePMWorkspaceMember(selectedWorkspace.id, memberId);

      // Reload members
      const members = await api.getPMWorkspaceMembers(selectedWorkspace.id);
      setWorkspaceMembers(members || []);
    } catch (err) {
      showError("Gagal menghapus member: " + err.message);
    }
  }

  const filteredWorkspaces = workspaces.filter(ws =>
    ws.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    ws.description?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper }}>
        <div className="text-lg font-medium" style={{ color: C.mute }}>Memuat workspaces...</div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ background: C.paper }}>
      {/* Header */}
      <div className="shrink-0" style={{ background: C.card, borderBottom: `1px solid ${C.line}` }}>
        <div className="px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold" style={{ fontFamily: FONT_D, color: C.text }}>
                Project Management
              </h1>
              <p className="mt-1 text-sm" style={{ color: C.mute }}>
                Kelola proyek, task, dan kolaborasi tim Anda
              </p>
            </div>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 rounded-lg px-4 py-2.5 font-semibold text-white transition-opacity hover:opacity-90"
              style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
              <Plus size={18} />
              Workspace Baru
            </button>
          </div>

          {/* Status Filter Tabs */}
          <div className="mt-6 flex gap-2">
            <button
              onClick={() => setFilterStatus("active")}
              className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
              style={filterStatus === "active"
                ? { background: C.flame + "20", color: C.flame, border: `1px solid ${C.flame}` }
                : { background: C.paper, color: C.mute, border: `1px solid ${C.line}` }
              }>
              Active
            </button>
            <button
              onClick={() => setFilterStatus("archived")}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
              style={filterStatus === "archived"
                ? { background: C.flame + "20", color: C.flame, border: `1px solid ${C.flame}` }
                : { background: C.paper, color: C.mute, border: `1px solid ${C.line}` }
              }>
              <Archive size={14} />
              Archived
            </button>
          </div>

          {/* Search & View Toggle */}
          <div className="mt-4 flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.mute }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari workspace..."
                className="w-full rounded-lg border py-2 pl-10 pr-4 text-sm outline-none transition-colors focus:border-opacity-100"
                style={{
                  background: C.paper,
                  border: `1px solid ${C.line}`,
                  color: C.text,
                  fontFamily: FONT_B
                }}
              />
            </div>
            <div className="flex gap-1 rounded-lg p-1" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
              <button
                onClick={() => setViewMode("grid")}
                className="rounded p-1.5 transition-colors"
                style={viewMode === "grid" ? { background: C.flame + "20", color: C.flame } : { color: C.mute }}
                title="Grid View">
                <Grid size={16} />
              </button>
              <button
                onClick={() => setViewMode("list")}
                className="rounded p-1.5 transition-colors"
                style={viewMode === "list" ? { background: C.flame + "20", color: C.flame } : { color: C.mute }}
                title="List View">
                <ListIcon size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="px-8 py-6">
          {filteredWorkspaces.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div
                className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl"
                style={{ background: C.mute + "15" }}>
                <Folder size={40} style={{ color: C.mute }} />
              </div>
              <h3 className="text-lg font-semibold" style={{ color: C.text }}>
                {searchQuery ? "Workspace tidak ditemukan" : "Belum ada workspace"}
              </h3>
              <p className="mt-2 max-w-md text-sm" style={{ color: C.mute }}>
                {searchQuery
                  ? "Coba kata kunci lain atau buat workspace baru"
                  : "Buat workspace pertama Anda untuk mulai mengelola proyek dan kolaborasi tim"}
              </p>
              {!searchQuery && (
                <button
                  onClick={() => setShowCreate(true)}
                  className="mt-6 rounded-lg px-6 py-3 font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Buat Workspace Pertama
                </button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  onClick={() => onSelectWorkspace(ws)}
                  className="group rounded-xl p-6 cursor-pointer transition-all hover:shadow-lg"
                  style={{ background: C.card, border: `1px solid ${C.line}` }}>
                  <div className="flex items-start gap-4">
                    <div
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-2xl"
                      style={{ background: ws.color + "20" }}>
                      {ws.icon || "📁"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold leading-tight" style={{ color: C.text, fontFamily: FONT_D }}>
                            {ws.name}
                          </h3>
                          {ws.unread_count > 0 && (
                            <span
                              className="flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-bold text-white"
                              style={{ background: C.red }}>
                              {ws.unread_count > 99 ? '99+' : ws.unread_count}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {ws.created_by === currentUser.id && (
                            <div className="relative">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(openMenuId === ws.id ? null : ws.id);
                                }}
                                className="rounded p-1 transition-colors hover:bg-gray-100"
                                style={{ color: C.mute }}>
                                <MoreVertical size={16} />
                              </button>
                              {openMenuId === ws.id && (
                                <div
                                  className="absolute right-0 top-full mt-1 z-10 min-w-[160px] rounded-lg shadow-lg py-1"
                                  style={{ background: C.card, border: `1px solid ${C.line}` }}>
                                  {filterStatus === "active" && (
                                    <>
                                      <button
                                        onClick={(e) => handleOpenSettings(ws, e)}
                                        className="flex w-full items-center gap-2 px-4 py-2 text-sm transition-colors hover:bg-gray-50"
                                        style={{ color: C.text }}>
                                        <Settings size={14} />
                                        Pengaturan
                                      </button>
                                      <button
                                        onClick={(e) => handleArchive(ws.id, e)}
                                        className="flex w-full items-center gap-2 px-4 py-2 text-sm transition-colors hover:bg-gray-50"
                                        style={{ color: C.text }}>
                                        <Archive size={14} />
                                        Arsipkan
                                      </button>
                                    </>
                                  )}
                                  {filterStatus === "archived" && (
                                    <button
                                      onClick={(e) => handleRestore(ws.id, e)}
                                      className="flex w-full items-center gap-2 px-4 py-2 text-sm transition-colors hover:bg-green-50"
                                      style={{ color: C.green }}>
                                      <RotateCcw size={14} />
                                      Pulihkan
                                    </button>
                                  )}
                                  <button
                                    onClick={(e) => handleDelete(ws.id, e)}
                                    className="flex w-full items-center gap-2 px-4 py-2 text-sm transition-colors hover:bg-red-50"
                                    style={{ color: C.red }}>
                                    <Trash2 size={14} />
                                    Hapus
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                          <ChevronRight
                            size={18}
                            className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                            style={{ color: C.mute }}
                          />
                        </div>
                      </div>
                      {ws.description && (
                        <p className="mt-2 line-clamp-2 text-sm" style={{ color: C.mute }}>
                          {ws.description}
                        </p>
                      )}
                      <div className="mt-4 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Avatar user={{ name: ws.owner_name, short: ws.owner_short, color: ws.owner_color }} size={24} />
                          <span className="text-xs font-medium" style={{ color: C.mute }}>
                            {ws.owner_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium"
                          style={{ background: ws.is_private ? C.mute + "15" : C.green + "15", color: ws.is_private ? C.mute : C.green }}>
                          {ws.is_private ? <Lock size={12} /> : <Globe size={12} />}
                          {ws.is_private ? "Private" : "Public"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  onClick={() => onSelectWorkspace(ws)}
                  className="group flex w-full items-center gap-4 rounded-lg p-4 cursor-pointer transition-all hover:shadow-md"
                  style={{ background: C.card, border: `1px solid ${C.line}` }}>
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-xl"
                    style={{ background: ws.color + "20" }}>
                    {ws.icon || "📁"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      <h3 className="font-bold" style={{ color: C.text, fontFamily: FONT_D }}>
                        {ws.name}
                      </h3>
                      {ws.unread_count > 0 && (
                        <span
                          className="flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-bold text-white"
                          style={{ background: C.red }}>
                          {ws.unread_count > 99 ? '99+' : ws.unread_count}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium"
                        style={{ background: ws.is_private ? C.mute + "15" : C.green + "15", color: ws.is_private ? C.mute : C.green }}>
                        {ws.is_private ? <Lock size={10} /> : <Globe size={10} />}
                        {ws.is_private ? "Private" : "Public"}
                      </div>
                    </div>
                    {ws.description && (
                      <p className="mt-1 text-sm" style={{ color: C.mute }}>
                        {ws.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Avatar user={{ name: ws.owner_name, short: ws.owner_short, color: ws.owner_color }} size={28} />
                      <span className="text-sm font-medium" style={{ color: C.mute }}>
                        {ws.owner_name}
                      </span>
                    </div>
                    <ChevronRight
                      size={20}
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                      style={{ color: C.mute }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: "rgba(22,27,38,.8)" }}
            onClick={() => setShowCreate(false)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="w-full max-w-lg rounded-2xl shadow-2xl"
              style={{ background: C.card }}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h2 className="text-xl font-bold" style={{ fontFamily: FONT_D, color: C.text }}>
                  Buat Workspace Baru
                </h2>
                <p className="mt-1 text-sm" style={{ color: C.mute }}>
                  Workspace untuk mengelola proyek dan kolaborasi tim
                </p>
              </div>
              <div className="space-y-5 px-6 py-6">
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Nama Workspace *
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors focus:border-opacity-100"
                    style={{
                      background: C.paper,
                      border: `1.5px solid ${C.line}`,
                      color: C.text,
                      fontFamily: FONT_B
                    }}
                    placeholder="Nama workspace"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Deskripsi
                  </label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors focus:border-opacity-100"
                    style={{
                      background: C.paper,
                      border: `1.5px solid ${C.line}`,
                      color: C.text,
                      fontFamily: FONT_B
                    }}
                    rows={3}
                    placeholder="Deskripsi workspace (opsional)"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                      Warna
                    </label>
                    <input
                      type="color"
                      value={form.color}
                      onChange={(e) => setForm({ ...form, color: e.target.value })}
                      className="h-11 w-full cursor-pointer rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                      Icon (emoji)
                    </label>
                    <input
                      type="text"
                      value={form.icon}
                      onChange={(e) => setForm({ ...form, icon: e.target.value })}
                      className="w-full rounded-lg border px-3 py-2 text-center text-2xl outline-none"
                      style={{ background: C.paper, border: `1.5px solid ${C.line}` }}
                      maxLength={2}
                    />
                  </div>
                </div>
                <div>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg p-3 transition-colors hover:bg-white/5"
                    style={{ border: `1px solid ${C.line}` }}>
                    <input
                      type="checkbox"
                      checked={form.is_private}
                      onChange={(e) => setForm({ ...form, is_private: e.target.checked })}
                      className="h-4 w-4 cursor-pointer rounded"
                      style={{ accentColor: C.flame }}
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Lock size={14} style={{ color: C.text }} />
                        <span className="text-sm font-semibold" style={{ color: C.text }}>
                          Private Workspace
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs" style={{ color: C.mute }}>
                        Workspace pribadi, tidak perlu menambahkan member
                      </p>
                    </div>
                  </label>
                </div>
              </div>
              <div className="flex gap-3 px-6 py-5" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowCreate(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold transition-colors"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!form.name.trim()}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white transition-opacity disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Buat Workspace
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Settings Modal */}
      {showSettings && selectedWorkspace && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: "rgba(22,27,38,.85)" }}
            onClick={() => setShowSettings(false)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="w-full max-w-2xl rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
              style={{ background: C.card, border: `1px solid ${C.line}` }}
              onClick={(e) => e.stopPropagation()}>
              <div className="px-6 py-5 sticky top-0 z-10" style={{ background: C.card, borderBottom: `1px solid ${C.line}` }}>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-2xl font-bold" style={{ color: C.text, fontFamily: FONT_D }}>
                      Pengaturan Workspace
                    </h2>
                    <p className="text-sm mt-1" style={{ color: C.mute }}>
                      Ubah nama, deskripsi, dan kelola member
                    </p>
                  </div>
                  <button
                    onClick={() => setShowSettings(false)}
                    className="rounded-lg p-2 transition-colors hover:bg-gray-100"
                    style={{ color: C.mute }}>
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="px-6 py-6 space-y-6">
                {/* Workspace Details */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold" style={{ color: C.text, fontFamily: FONT_D }}>
                    Detail Workspace
                  </h3>
                  <div>
                    <label className="block text-sm font-semibold mb-2" style={{ color: C.text }}>
                      Nama Workspace
                    </label>
                    <input
                      type="text"
                      value={settingsForm.name}
                      onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                      placeholder="Masukkan nama workspace"
                      className="w-full rounded-lg px-4 py-2.5 text-sm transition-colors focus:outline-none focus:ring-2"
                      style={{
                        background: C.paper,
                        border: `1.5px solid ${C.line}`,
                        color: C.text,
                        fontFamily: FONT_B
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-2" style={{ color: C.text }}>
                      Deskripsi
                    </label>
                    <textarea
                      value={settingsForm.description}
                      onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                      placeholder="Deskripsi workspace (opsional)"
                      rows={3}
                      className="w-full rounded-lg px-4 py-2.5 text-sm transition-colors resize-none focus:outline-none focus:ring-2"
                      style={{
                        background: C.paper,
                        border: `1.5px solid ${C.line}`,
                        color: C.text,
                        fontFamily: FONT_B
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-2" style={{ color: C.text }}>
                      Warna Workspace
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={settingsForm.color}
                        onChange={(e) => setSettingsForm({ ...settingsForm, color: e.target.value })}
                        className="h-10 w-16 cursor-pointer rounded border-0"
                      />
                      <div
                        className="flex-1 rounded-lg px-4 py-2"
                        style={{ background: settingsForm.color, color: '#fff', fontFamily: FONT_B }}>
                        Contoh warna workspace
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-2" style={{ color: C.text }}>
                      Icon Workspace (emoji)
                    </label>
                    <input
                      type="text"
                      value={settingsForm.icon}
                      onChange={(e) => setSettingsForm({ ...settingsForm, icon: e.target.value })}
                      placeholder="📁"
                      className="w-full rounded-lg px-4 py-2.5 text-sm transition-colors focus:outline-none focus:ring-2"
                      style={{
                        background: C.paper,
                        border: `1.5px solid ${C.line}`,
                        color: C.text,
                        fontFamily: FONT_B
                      }}
                      maxLength={2}
                    />
                  </div>
                </div>

                {/* Members Section */}
                <div className="space-y-4" style={{ borderTop: `1px solid ${C.line}`, paddingTop: '1.5rem' }}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold" style={{ color: C.text, fontFamily: FONT_D }}>
                      Team Members
                    </h3>
                    <button
                      onClick={() => setShowAddMember(true)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:opacity-90"
                      style={{ background: C.flame + "15", color: C.flame }}>
                      <UserPlus size={16} />
                      Tambah Member
                    </button>
                  </div>
                  {workspaceMembers.length > 0 ? (
                    <div className="space-y-2">
                      {workspaceMembers.map((member) => (
                        <div
                          key={member.id}
                          className="flex items-center justify-between rounded-lg p-3 transition-colors hover:bg-white/5"
                          style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                          <div className="flex items-center gap-3">
                            <Avatar user={member} size={40} />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-sm" style={{ color: C.text }}>
                                  {member.name}
                                </span>
                                {member.division_name && (
                                  <span
                                    className="text-xs px-2 py-0.5 rounded"
                                    style={{
                                      background: C.flame + "15",
                                      color: C.flame,
                                      fontWeight: 500
                                    }}>
                                    {member.division_name}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs" style={{ color: C.mute }}>
                                {member.email || member.short}
                              </div>
                            </div>
                          </div>
                          {member.id !== selectedWorkspace.created_by && (
                            <button
                              onClick={() => handleRemoveMember(member.id)}
                              className="rounded-lg p-2 transition-colors hover:bg-red-50"
                              style={{ color: C.red }}>
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg p-8 text-center" style={{ background: C.paper, border: `1px dashed ${C.line}` }}>
                      <UserPlus size={32} style={{ color: C.mute, opacity: 0.3 }} className="mx-auto mb-3" />
                      <p className="text-sm font-medium" style={{ color: C.mute }}>
                        Belum ada member
                      </p>
                      <p className="text-xs mt-1" style={{ color: C.mute, opacity: 0.7 }}>
                        Tambahkan member untuk kolaborasi
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3 px-6 py-5 sticky bottom-0" style={{ background: C.card, borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowSettings(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold transition-colors"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleSaveSettings}
                  disabled={!settingsForm.name.trim()}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white transition-opacity disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Simpan Perubahan
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Add Member Modal */}
      {showAddMember && (
        <>
          <div
            className="fixed inset-0 z-50"
            style={{ background: "rgba(22,27,38,.9)" }}
            onClick={() => {
              setShowAddMember(false);
              setSelectedMemberIds([]);
              setMemberSearch("");
            }}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="w-full max-w-md rounded-2xl shadow-2xl"
              style={{ background: C.card, border: `1px solid ${C.line}` }}
              onClick={(e) => e.stopPropagation()}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h3 className="text-xl font-bold" style={{ color: C.text, fontFamily: FONT_D }}>
                  Tambah Member
                </h3>
                <p className="text-sm mt-1" style={{ color: C.mute }}>
                  Pilih member untuk ditambahkan ke workspace
                </p>
              </div>
              <div className="px-6 py-4">
                <div className="relative mb-4">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.mute }} />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Cari member..."
                    className="w-full rounded-lg border py-2 pl-10 pr-4 text-sm outline-none transition-colors focus:border-opacity-100"
                    style={{
                      background: C.paper,
                      border: `1px solid ${C.line}`,
                      color: C.text,
                      fontFamily: FONT_B
                    }}
                  />
                </div>
                <div className="max-h-80 overflow-y-auto space-y-1">
                  {allMembers
                    .filter(m => !workspaceMembers.some(wm => wm.id === m.id))
                    .filter(m =>
                      memberSearch === "" ||
                      m.name.toLowerCase().includes(memberSearch.toLowerCase()) ||
                      m.short?.toLowerCase().includes(memberSearch.toLowerCase()) ||
                      m.email?.toLowerCase().includes(memberSearch.toLowerCase())
                    )
                    .map((member) => {
                      const isSelected = selectedMemberIds.includes(member.id);
                      return (
                        <label
                          key={member.id}
                          className="flex items-center gap-3 p-3 rounded-lg transition-colors cursor-pointer hover:bg-white/5"
                          style={{
                            border: `1px solid ${isSelected ? C.flame : 'transparent'}`,
                            background: isSelected ? C.flame + "10" : "transparent"
                          }}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleMemberSelection(member.id)}
                            className="h-4 w-4 cursor-pointer rounded"
                            style={{ accentColor: C.flame }}
                          />
                          <Avatar user={member} size={36} />
                          <div className="text-left flex-1">
                            <div className="font-semibold text-sm" style={{ color: C.text }}>
                              {member.name}
                            </div>
                            <div className="text-xs" style={{ color: C.mute }}>
                              {member.short}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>
              <div className="flex gap-3 px-6 py-5" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => {
                    setShowAddMember(false);
                    setSelectedMemberIds([]);
                    setMemberSearch("");
                  }}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold transition-colors"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleAddMembers}
                  disabled={selectedMemberIds.length === 0}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white transition-opacity disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Pilih ({selectedMemberIds.length})
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
