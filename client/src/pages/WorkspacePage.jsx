import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { Plus, Edit3, Trash2, Folder } from "lucide-react";
import { C, FONT_B, FONT_D } from "../constants.js";
import { Avatar, Card, Button } from "../components/UI.jsx";
import { api } from "../api.js";

export function WorkspacePage({ currentUser, selectedWorkspace, onWorkspaceChange }) {
  const [workspaces, setWorkspaces] = useState([]);
  const [keyResults, setKeyResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: "", description: "", kr_id: "" });

  useEffect(() => {
    loadData();
    loadKeyResults();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const data = await api.getWorkspaces();
      setWorkspaces(data);
    } catch (e) {
      console.error("Failed to load workspaces:", e);
    }
    setLoading(false);
  }

  async function loadKeyResults() {
    try {
      // Get active period from settings
      const period = await api.getActiveOKRPeriod();
      if (!period) {
        setKeyResults([]);
        return;
      }

      const activePeriod = period;

      // Get KRs from active period
      const data = await api.getKeyResults({ period_id: activePeriod.id });

      // Filter to only KRs where current user is leader or assignee
      const filteredKRs = (data || []).filter(kr => {
        return kr.leader_id === currentUser.id || kr.assignee_id === currentUser.id;
      });

      setKeyResults(filteredKRs);
    } catch (e) {
      console.error("Failed to load key results:", e);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (!editingId && !form.kr_id) {
      showWarning("Pilih Key Result terlebih dahulu");
      return;
    }

    try {
      if (editingId) {
        await api.updateWorkspace(editingId, { name: form.name, description: form.description });
      } else {
        await api.createWorkspace(form);
      }
      await loadData();
      if (onWorkspaceChange) onWorkspaceChange();
      setShowForm(false);
      setEditingId(null);
      setForm({ name: "", description: "", kr_id: "" });
    } catch (e) {
      console.error("Failed to save workspace:", e);
      showError("Gagal menyimpan workspace: " + e.message);
    }
  }

  async function handleDelete(id) {
    const result = await showConfirm("Hapus workspace ini? Semua tasks di dalamnya akan ikut terhapus."); if (!result.isConfirmed) return;
    try {
      await api.deleteWorkspace(id);
      await loadData();
      if (onWorkspaceChange) onWorkspaceChange();
    } catch (e) {
      console.error("Failed to delete workspace:", e);
      showError("Gagal menghapus workspace: " + e.message);
    }
  }

  function startEdit(ws) {
    setEditingId(ws.id);
    setForm({ name: ws.name, description: ws.description || "", kr_id: ws.kr_id });
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm({ name: "", description: "", kr_id: "" });
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Memuat workspaces...
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto pb-10" style={{ background: C.paper, fontFamily: FONT_B }}>
      {/* Header */}
      <div className="sticky top-0 z-10 px-8 py-6" style={{ background: C.paper, borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[25px] font-extrabold tracking-tight" style={{ color: C.text }}>
              Workspace Management
            </h1>
            <p className="text-sm mt-1" style={{ color: C.mute }}>
              Kelola workspace untuk mengorganisir tasks berdasarkan OKR
            </p>
          </div>
          {!showForm && (
            <button
              onClick={() => setShowForm(true)}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80"
              style={{ background: C.flame, color: "#fff" }}>
              <Plus size={16} />
              Buat Workspace
            </button>
          )}
        </div>
      </div>

      <div className="px-6 py-5">
        {/* Form */}
        {showForm && (
          <Card className="mb-6">
            <form onSubmit={handleSubmit}>
              <h3 className="text-lg font-bold mb-4" style={{ color: C.text }}>
                {editingId ? "Edit Workspace" : "Buat Workspace Baru"}
              </h3>
              <div className="space-y-4">
                {!editingId && (
                  <div>
                    <label className="block text-sm font-semibold mb-1" style={{ color: C.text }}>
                      Key Result *
                    </label>
                    <select
                      value={form.kr_id}
                      onChange={(e) => setForm({ ...form, kr_id: e.target.value })}
                      className="w-full rounded-lg px-4 py-2 text-sm"
                      style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                      required>
                      <option value="">Pilih Key Result</option>
                      {keyResults.map((kr) => (
                        <option key={kr.id} value={kr.id}>
                          {kr.objective_name} → {kr.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs mt-1" style={{ color: C.mute }}>
                      Workspace akan dibagikan dengan tim di Key Result ini
                    </p>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-semibold mb-1" style={{ color: C.text }}>
                    Nama Workspace *
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Contoh: Project Alpha, Marketing Campaign"
                    className="w-full rounded-lg px-4 py-2 text-sm"
                    style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                    autoFocus
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1" style={{ color: C.text }}>
                    Deskripsi
                  </label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Deskripsi workspace (opsional)"
                    rows={3}
                    className="w-full rounded-lg px-4 py-2 text-sm"
                    style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button
                  type="submit"
                  className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80"
                  style={{ background: C.flame, color: "#fff" }}>
                  {editingId ? "Simpan Perubahan" : "Buat Workspace"}
                </button>
                <button
                  type="button"
                  onClick={cancelForm}
                  className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80"
                  style={{ background: C.line, color: C.mute }}>
                  Batal
                </button>
              </div>
            </form>
          </Card>
        )}

        {/* Workspaces List */}
        {workspaces.length === 0 ? (
          <Card>
            <div className="py-8 text-center" style={{ color: C.mute }}>
              Belum ada workspace. Klik "Buat Workspace" untuk memulai.
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workspaces.map((ws) => (
              <Card key={ws.id}>
                <div className="flex items-start gap-3">
                  <div className="rounded-lg p-2" style={{ background: C.flame + "15" }}>
                    <Folder size={20} style={{ color: C.flame }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-sm" style={{ color: C.text }}>
                      {ws.name}
                    </h3>
                    {ws.description && (
                      <p className="mt-1 text-xs line-clamp-2" style={{ color: C.mute }}>
                        {ws.description}
                      </p>
                    )}
                    <div className="mt-2 text-xs" style={{ color: C.mute }}>
                      <div className="font-semibold" style={{ color: C.flame }}>
                        {ws.objective_name}
                      </div>
                      <div className="truncate">→ {ws.kr_name}</div>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs" style={{ color: C.mute }}>
                      {ws.creator_short && (
                        <>
                          <Avatar user={{ short: ws.creator_short, color: ws.creator_color }} size={16} />
                          <span>Dibuat oleh {ws.creator_short}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
                  <button
                    onClick={() => startEdit(ws)}
                    className="flex-1 flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors hover:opacity-80"
                    style={{ background: C.line, color: C.text }}>
                    <Edit3 size={12} />
                    Edit
                  </button>
                  <button
                    onClick={() => handleDelete(ws.id)}
                    className="flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors hover:opacity-80"
                    style={{ background: C.red + "15", color: C.red }}>
                    <Trash2 size={12} />
                    Hapus
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div className="px-8 text-xs" style={{ color: C.mute }}>
        Workspace digunakan untuk mengelompokkan tasks yang terhubung ke Key Results dari OKR periode aktif.
        Pilih workspace dari sidebar untuk melihat "My Tasks" yang di-assign kepada Anda.
      </div>
    </div>
  );
}
