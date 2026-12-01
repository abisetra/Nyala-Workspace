import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showConfirm } from "../utils/alert.js";
import { Plus, Trash2, Pencil, Users, Building2, X, Search } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Button, Drawer, Input, Avatar } from "../components/UI.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { api } from "../api.js";

export function TeamPage({ currentUser, onMemberUpdate }) {
  // HR boleh menambah & mengubah anggota (hapus anggota tetap admin).
  const bolehKelolaAnggota =
    !!(currentUser?.is_admin || currentUser?.role === "helpdesk" || Number(currentUser?.is_hr) === 1);
  const [members, setMembers] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [showDivisionModal, setShowDivisionModal] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [editingDivision, setEditingDivision] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("aktif"); // aktif | nonaktif | semua
  const [memberForm, setMemberForm] = useState({
    name: "",
    short: "",
    color: "#94A3B8",
    division_id: "",
    email: "",
    password: "",
    role: "staff",
    jabatan: "",
  });
  const [divisionForm, setDivisionForm] = useState({
    name: "",
    color: "#94A3B8",
    vp_member_id: "",
  });

  const PALETTE = ["#E8590C", "#0EA5E9", "#8B5CF6", "#16A34A", "#F59F00", "#DC2626", "#94A3B8"];
  const LEVELS = ["Direksi", "Vice President", "Manager", "Staff"];
  const [roleOptions, setRoleOptions] = useState([]);

  function getRoleBadge(role) {
    const badges = {
      admin: { bg: C.flame + "20", color: C.flame, label: "ADMIN" },
      helpdesk: { bg: "#0EA5E9" + "20", color: "#0EA5E9", label: "HELPDESK" },
      bod: { bg: "#8B5CF6" + "20", color: "#8B5CF6", label: "DIREKSI" },
      direksi: { bg: "#8B5CF6" + "20", color: "#8B5CF6", label: "DIREKSI" },
      vp: { bg: "#06B6D4" + "20", color: "#06B6D4", label: "VP" },
      manager: { bg: "#16A34A" + "20", color: "#16A34A", label: "MANAGER" },
      staff: { bg: "#94A3B8" + "20", color: "#94A3B8", label: "STAFF" },
      intern: { bg: "#F59F00" + "20", color: "#F59F00", label: "INTERN" },
    };
    let badge = badges[role];
    if (!badge && role && role !== "karyawan") {
      // Custom role dari Role Management — tampilkan badge generik
      const custom = roleOptions.find((r) => r.key === role);
      badge = { bg: "#64748B" + "20", color: "#64748B", label: (custom?.name || role).toUpperCase() };
    }
    if (!badge) return null;
    return (
      <span className="px-1.5 py-0.5 text-xs font-bold rounded shrink-0" style={{ background: badge.bg, color: badge.color }}>
        {badge.label}
      </span>
    );
  }

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [membersData, divisionsData, rolesData] = await Promise.all([
        api.members(),
        api.getDivisions(),
        api.getRoles().catch(() => []),
      ]);
      setMembers(membersData.filter((m) => !m.is_bot));
      setDivisions(divisionsData);
      // Urutkan dari kasta tertinggi (Helpdesk) ke terendah.
      const urutanLevel = ["helpdesk", "bod", "vp", "manager", "staff", "intern"];
      setRoleOptions(
        (rolesData || [])
          .filter((r) => r.key)
          .sort(
            (a, b) =>
              (urutanLevel.indexOf(a.key) + 1 || 99) - (urutanLevel.indexOf(b.key) + 1 || 99)
          )
          .map((r) => ({ value: r.key, label: r.name }))
      );
    } catch (e) {
      console.error("Failed to load team data:", e);
    }
    setLoading(false);
  }

  function openAddMember() {
    setEditingMember(null);
    setMemberForm({
      name: "",
      short: "",
      color: PALETTE[0],
      division_id: "",
      level: "Staff",
      email: "",
      password: "",
      role: "staff",
      jabatan: "",
      employee_id: "",
      is_hr: 0,
      is_direksi: 0,
      is_finance: 0,
      is_final_approver: 0,
      is_external: 0,
      is_active: 1,
    });
    setShowMemberModal(true);
  }

  function openEditMember(m) {
    setEditingMember(m);
    setMemberForm({
      name: m.name,
      short: m.short,
      color: m.color,
      division_id: m.division_id || "",
      email: m.email || "",
      password: "",
      role: m.role || "staff",
      jabatan: m.jabatan || "",
      employee_id: m.employee_id || "",
      is_hr: Number(m.is_hr || 0),
      is_direksi: Number(m.is_direksi || 0),
      is_finance: Number(m.is_finance || 0),
      is_final_approver: Number(m.is_final_approver || 0),
      is_external: Number(m.is_external || 0),
      is_active: Number(m.is_active ?? 1),
    });
    setShowMemberModal(true);
  }

  async function handleSaveMember() {
    if (!memberForm.name.trim() || !memberForm.short.trim()) {
      showWarning("Nama dan panggilan wajib diisi");
      return;
    }

    try {
      if (editingMember) {
        await api.updateMember(editingMember.id, memberForm);
        // If callback exists and we're editing current user, trigger reload
        if (onMemberUpdate) {
          onMemberUpdate(editingMember.id);
        }
      } else {
        // POST /api/members hanya menyimpan data dasar; NIK dan peran modul
        // (HR/Finance/approver final) dikirim lewat PATCH setelah anggota dibuat.
        const dibuat = await api.createMember(memberForm);
        if (dibuat?.id) {
          await api.updateMember(dibuat.id, {
            employee_id: memberForm.employee_id || "",
            is_hr: Number(memberForm.is_hr) || 0,
            is_direksi: Number(memberForm.is_direksi) || 0,
            is_finance: Number(memberForm.is_finance) || 0,
            is_final_approver: Number(memberForm.is_final_approver) || 0,
          });
        }
      }
      setShowMemberModal(false);
      loadData();
    } catch (e) {
      showError("Gagal menyimpan member: " + e.message);
    }
  }

  async function handleDeleteMember(m) {
    const result = await showConfirm(`Hapus anggota ${m.name}?`); if (!result.isConfirmed) return;
    try {
      await api.deleteMember(m.id);
      loadData();
    } catch (e) {
      showError("Gagal hapus member: " + e.message);
    }
  }

  function openAddDivision() {
    setEditingDivision(null);
    setDivisionForm({ name: "", color: PALETTE[0], vp_member_id: "" });
    setShowDivisionModal(true);
  }

  function openEditDivision(d) {
    setEditingDivision(d);
    setDivisionForm({ name: d.name, color: d.color, vp_member_id: d.vp_member_id || "" });
    setShowDivisionModal(true);
  }

  async function handleSaveDivision() {
    if (!divisionForm.name.trim()) {
      showWarning("Nama divisi wajib diisi");
      return;
    }

    try {
      if (editingDivision) {
        await api.updateDivision(editingDivision.id, divisionForm);
      } else {
        await api.createDivision(divisionForm);
      }
      setShowDivisionModal(false);
      loadData();
    } catch (e) {
      showError("Gagal menyimpan divisi: " + e.message);
    }
  }

  async function handleDeleteDivision(d) {
    const result = await showConfirm(`Hapus divisi ${d.name}? Anggota akan menjadi tanpa divisi.`); if (!result.isConfirmed) return;
    try {
      await api.deleteDivision(d.id);
      loadData();
    } catch (e) {
      showError("Gagal hapus divisi: " + e.message);
    }
  }

  async function handleImpersonate(m) {
    const result = await showConfirm(`Login sebagai ${m.name}? Anda akan mengakses sistem sebagai user ini.`); if (!result.isConfirmed) return;
    try {
      const user = await api.impersonate(m.id);
      window.location.reload();
    } catch (e) {
      showError("Gagal impersonate: " + e.message);
    }
  }

  const jumlahAktif = members.filter((m) => Number(m.is_active ?? 1) !== 0).length;
  const jumlahNonaktif = members.length - jumlahAktif;

  // Filter members based on active status and search query
  const filteredMembers = members.filter((m) => {
    const aktif = Number(m.is_active ?? 1) !== 0;
    if (statusFilter === "aktif" && !aktif) return false;
    if (statusFilter === "nonaktif" && aktif) return false;
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      m.name.toLowerCase().includes(query) ||
      m.short.toLowerCase().includes(query) ||
      m.email?.toLowerCase().includes(query) ||
      m.level.toLowerCase().includes(query)
    );
  });

  const groupedMembers = {};
  filteredMembers.forEach((m) => {
    const key = m.division_id || "no_division";
    if (!groupedMembers[key]) groupedMembers[key] = [];
    groupedMembers[key].push(m);
  });

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Memuat data tim...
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
              Anggota & Divisi
            </h1>
            <p className="mt-1 text-sm" style={{ color: C.mute }}>
              Kelola anggota tim dan struktur divisi organisasi
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={openAddDivision} icon={<Building2 size={16} />}>
              Tambah Divisi
            </Button>
            <Button onClick={openAddMember} icon={<Plus size={16} />}>
              Tambah Anggota
            </Button>
          </div>
        </div>
      </div>

      <div className="px-8 py-6 space-y-8">
        {/* Divisions Section */}
        <div>
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 size={20} style={{ color: C.flame }} />
              <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>Divisi</h2>
            </div>
            <div className="text-sm" style={{ color: C.mute }}>
              {divisions.length} divisi
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {divisions.map((d) => (
              <div
                key={d.id}
                className="rounded-lg p-4"
                style={{ background: C.card, border: `2px solid ${d.color}30` }}>
                <div className="flex items-start justify-between mb-3">
                  <div
                    className="h-12 w-12 rounded-lg flex items-center justify-center text-white font-bold text-lg"
                    style={{ background: d.color }}>
                    {d.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => openEditDivision(d)}
                      className="rounded p-1.5 hover:bg-gray-100 transition-colors"
                      title="Edit">
                      <Pencil size={14} style={{ color: C.mute }} />
                    </button>
                    <button
                      onClick={() => handleDeleteDivision(d)}
                      className="rounded p-1.5 hover:bg-red-50 transition-colors"
                      title="Hapus">
                      <Trash2 size={14} style={{ color: C.mute }} />
                    </button>
                  </div>
                </div>
                <div className="font-bold text-base mb-1" style={{ color: C.text }}>
                  {d.name}
                </div>
                <div className="text-xs" style={{ color: C.mute }}>
                  {d.member_count || 0} anggota
                </div>
              </div>
            ))}
            {divisions.length === 0 && (
              <div className="col-span-4 rounded-lg p-8 text-center" style={{ background: C.card, border: `1px dashed ${C.line}` }}>
                <Building2 size={32} className="mx-auto mb-2 opacity-30" style={{ color: C.mute }} />
                <p className="text-sm" style={{ color: C.mute }}>
                  Belum ada divisi. Klik "Tambah Divisi" untuk membuat.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Members Section */}
        <div>
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={20} style={{ color: C.flame }} />
              <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>Anggota Tim</h2>
            </div>
            <div className="text-sm" style={{ color: C.mute }}>
              {filteredMembers.length} dari {members.length} anggota
            </div>
          </div>

          {/* Search Box & Status Filter */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-md">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: C.mute }}
              />
              <input
                type="text"
                placeholder="Cari anggota (nama, username, email, level)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-lg text-sm"
                style={{
                  background: C.card,
                  border: `1px solid ${C.line}`,
                  color: C.text,
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-gray-100 rounded transition-colors"
                  title="Clear search">
                  <X size={14} style={{ color: C.mute }} />
                </button>
              )}
            </div>

            <div className="inline-flex rounded-lg border p-0.5 text-xs font-semibold" style={{ borderColor: C.line, background: C.card }}>
              {[
                { key: "aktif", label: `Aktif (${jumlahAktif})` },
                { key: "nonaktif", label: `Nonaktif (${jumlahNonaktif})` },
                { key: "semua", label: `Semua (${members.length})` },
              ].map((opsi) => (
                <button
                  key={opsi.key}
                  type="button"
                  onClick={() => setStatusFilter(opsi.key)}
                  className="rounded-md px-3 py-1.5 transition-colors"
                  style={{
                    background: statusFilter === opsi.key ? C.text : "transparent",
                    color: statusFilter === opsi.key ? "#fff" : C.mute,
                  }}>
                  {opsi.label}
                </button>
              ))}
            </div>
          </div>

          {divisions.map((d) => {
            const divMembers = groupedMembers[d.id] || [];
            if (divMembers.length === 0) return null;

            return (
              <div key={d.id} className="mb-6">
                <div
                  className="mb-3 px-3 py-1.5 rounded-lg font-bold text-sm inline-flex items-center gap-2"
                  style={{ background: d.color + "15", color: d.color }}>
                  <div className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                  {d.name}
                  <span className="text-xs opacity-70">({divMembers.length})</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {divMembers.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-lg px-4 py-3 hover:shadow-sm transition-shadow"
                      style={{ background: C.card, border: `1px solid ${C.line}` }}>
                      <div className="flex items-start gap-3">
                        <Avatar user={m} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <div className="font-bold truncate text-sm" style={{ color: C.text }}>{m.name}</div>
                            {getRoleBadge(m.role)}
                            {Number(m.is_active ?? 1) === 0 ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{ background: "#FEE2E2", color: "#991B1B" }}
                                title="Karyawan nonaktif — tidak dapat dipilih pada pengajuan baru, riwayat lama tetap tersimpan">
                                NONAKTIF
                              </span>
                            ) : null}
                            {Number(m.is_external) === 1 ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{ background: "#FCE7F3", color: "#9D174D" }}
                                title="Akun eksternal — hanya bisa mengakses workspace yang diikutinya">
                                EKSTERNAL
                              </span>
                            ) : null}
                            {m.is_hr ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{ background: "#FEF3C7", color: "#92400E" }}
                                title="Anggota HR — verifikator HCGA perjalanan dinas">
                                HR
                              </span>
                            ) : null}
                            {m.is_finance ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{ background: "#E0F2FE", color: "#075985" }}
                                title="Finance — mencatat pembayaran perjalanan dinas">
                                FIN
                              </span>
                            ) : null}
                            {m.is_final_approver ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{ background: "#EDE9FE", color: "#5B21B6" }}
                                title="Direksi — approver final perjalanan dinas, tidak ikut klasemen">
                                DIR
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs mb-1" style={{ color: C.mute }}>
                            @{m.short} · {m.level}
                          </div>
                          {m.email && (
                            <div className="text-xs truncate" style={{ color: C.mute }}>{m.email}</div>
                          )}
                          <div className="flex gap-1 mt-2">
                            {bolehKelolaAnggota && m.id !== currentUser.id && (
                              <button
                                onClick={() => handleImpersonate(m)}
                                className="rounded px-2 py-1 text-xs font-medium hover:bg-blue-50 transition-colors"
                                style={{ color: "#0EA5E9" }}
                                title="Login sebagai user ini">
                                <Users size={12} className="inline mr-1" />
                                Impersonate
                              </button>
                            )}
                            <button
                              onClick={() => openEditMember(m)}
                              className="rounded p-1 hover:bg-gray-100 transition-colors"
                              title="Edit">
                              <Pencil size={12} style={{ color: C.mute }} />
                            </button>
                            <button
                              onClick={() => handleDeleteMember(m)}
                              className="rounded p-1 hover:bg-red-50 transition-colors"
                              title="Hapus">
                              <Trash2 size={12} style={{ color: C.mute }} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Members without division */}
          {groupedMembers.no_division && groupedMembers.no_division.length > 0 && (
            <div className="mb-6">
              <div
                className="mb-3 px-3 py-1.5 rounded-lg font-bold text-sm inline-flex items-center gap-2"
                style={{ background: C.card, border: `1px solid ${C.line}`, color: C.mute }}>
                <div className="h-2 w-2 rounded-full" style={{ background: C.mute }} />
                Tanpa Divisi
                <span className="text-xs opacity-70">({groupedMembers.no_division.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {groupedMembers.no_division.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg px-4 py-3 hover:shadow-sm transition-shadow"
                    style={{ background: C.card, border: `1px solid ${C.line}` }}>
                    <div className="flex items-start gap-3">
                      <Avatar user={m} size={44} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <div className="font-bold truncate text-sm" style={{ color: C.text }}>{m.name}</div>
                          {getRoleBadge(m.role)}
                          {Number(m.is_active ?? 1) === 0 ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ background: "#FEE2E2", color: "#991B1B" }}
                              title="Karyawan nonaktif — tidak dapat dipilih pada pengajuan baru, riwayat lama tetap tersimpan">
                              NONAKTIF
                            </span>
                          ) : null}
                          {Number(m.is_external) === 1 ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ background: "#FCE7F3", color: "#9D174D" }}
                              title="Akun eksternal — hanya bisa mengakses workspace yang diikutinya">
                              EKSTERNAL
                            </span>
                          ) : null}
                          {m.is_hr ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ background: "#FEF3C7", color: "#92400E" }}
                              title="Anggota HR — verifikator HCGA perjalanan dinas">
                              HR
                            </span>
                          ) : null}
                          {m.is_finance ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ background: "#E0F2FE", color: "#075985" }}
                              title="Finance — mencatat pembayaran perjalanan dinas">
                              FIN
                            </span>
                          ) : null}
                          {m.is_final_approver ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ background: "#EDE9FE", color: "#5B21B6" }}
                              title="Direksi — approver final perjalanan dinas, tidak ikut klasemen">
                              DIR
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs mb-1" style={{ color: C.mute }}>
                          @{m.short} · {m.level}
                        </div>
                        {m.email && (
                          <div className="text-xs truncate" style={{ color: C.mute }}>{m.email}</div>
                        )}
                        <div className="flex gap-1 mt-2">
                        {bolehKelolaAnggota && m.id !== currentUser.id && (
                            <button
                              onClick={() => handleImpersonate(m)}
                              className="rounded px-2 py-1 text-xs font-medium hover:bg-blue-50 transition-colors"
                              style={{ color: "#0EA5E9" }}
                              title="Login sebagai user ini">
                              <Users size={12} className="inline mr-1" />
                              Impersonate
                            </button>
                          )}
                          <button
                            onClick={() => openEditMember(m)}
                            className="rounded p-1 hover:bg-gray-100 transition-colors"
                            title="Edit">
                            <Pencil size={12} style={{ color: C.mute }} />
                          </button>
                          <button
                            onClick={() => handleDeleteMember(m)}
                            className="rounded p-1 hover:bg-red-50 transition-colors"
                            title="Hapus">
                            <Trash2 size={12} style={{ color: C.mute }} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {members.length === 0 && (
            <div className="rounded-lg p-8 text-center" style={{ background: C.card, border: `1px dashed ${C.line}` }}>
              <Users size={32} className="mx-auto mb-2 opacity-30" style={{ color: C.mute }} />
              <p className="text-sm" style={{ color: C.mute }}>
                Belum ada anggota. Klik "Tambah Anggota" untuk membuat.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Member Modal */}
      {showMemberModal && (
        <Drawer
          title={editingMember ? "Edit Anggota" : "Tambah Anggota"}
          onClose={() => setShowMemberModal(false)}>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Lengkap
              </label>
              <Input
                value={memberForm.name}
                onChange={(v) => setMemberForm({ ...memberForm, name: v })}
                placeholder="John Doe"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Panggilan / Username
              </label>
              <Input
                value={memberForm.short}
                onChange={(v) => setMemberForm({ ...memberForm, short: v })}
                placeholder="john"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Email
              </label>
              <Input
                type="email"
                value={memberForm.email}
                onChange={(v) => setMemberForm({ ...memberForm, email: v })}
                placeholder="john@nyalanesia.id"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Password {editingMember && "(kosongkan jika tidak diubah)"}
              </label>
              <Input
                type="password"
                value={memberForm.password}
                onChange={(v) => setMemberForm({ ...memberForm, password: v })}
                placeholder="••••••••"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <FormDropdown
                  label="Divisi"
                  value={memberForm.division_id || ""}
                  onChange={(v) => setMemberForm({ ...memberForm, division_id: v })}
                  searchable={divisions.length >= 6}
                  options={[
                    { value: "", label: "Tanpa Divisi" },
                    ...divisions.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                  placeholder="Tanpa Divisi"
                />
              </div>
            </div>
            <div>
              <FormDropdown
                label="Level"
                value={memberForm.role || ""}
                onChange={(v) => setMemberForm({ ...memberForm, role: v })}
                options={
                  roleOptions.length > 0
                    ? roleOptions.map((r) => ({ value: r.value, label: r.label }))
                    : [{ value: memberForm.role, label: memberForm.role }]
                }
                placeholder="Pilih level…"
              />
              <div className="mt-1.5 text-xs" style={{ color: C.mute }}>
                Level menentukan akses sekaligus jenjang. Daftar level diatur di menu
                Role Management.
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Jabatan
              </label>
              <Input
                value={memberForm.jabatan || ""}
                onChange={(v) => setMemberForm((prev) => ({ ...prev, jabatan: v }))}
                placeholder="cth. Web Developer"
              />
              <div className="mt-1.5 text-xs" style={{ color: C.mute }}>
                Dipakai sebagai identitas pada raport OKR.
              </div>
            </div>
            {bolehKelolaAnggota && editingMember && editingMember.id !== currentUser?.id && (
              <label
                className="flex cursor-pointer items-start gap-2 rounded-lg p-3 text-sm transition-colors"
                style={{
                  color: C.text,
                  background: Number(memberForm.is_active ?? 1) === 0 ? "#FEF2F2" : C.paper,
                  border: `1px solid ${Number(memberForm.is_active ?? 1) === 0 ? "#FCA5A5" : C.line}`,
                }}>
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={Number(memberForm.is_active ?? 1) === 0}
                  onChange={(e) =>
                    setMemberForm((prev) => ({ ...prev, is_active: e.target.checked ? 0 : 1 }))
                  }
                  style={{ accentColor: "#DC2626" }}
                />
                <span>
                  Nonaktifkan karyawan (status nonaktif)
                  <span className="block text-xs" style={{ color: C.mute }}>
                    Karyawan nonaktif tidak dapat masuk ke sistem maupun dipilih pada pengajuan Perjalanan Dinas baru.
                    Seluruh data dan riwayat penugasan sebelumnya tetap tersimpan untuk kebutuhan administrasi dan audit.
                  </span>
                </span>
              </label>
            )}
            {bolehKelolaAnggota && (
              <label
                className="flex cursor-pointer items-start gap-2 rounded-lg p-3 text-sm transition-colors"
                style={{
                  color: C.text,
                  background: Number(memberForm.is_external) === 1 ? "#FDF2F8" : C.paper,
                  border: `1px solid ${Number(memberForm.is_external) === 1 ? "#F9A8D4" : C.line}`,
                }}>
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={Number(memberForm.is_external) === 1}
                  onChange={(e) => {
                    const v = e.target.checked ? 1 : 0;
                    // Akun eksternal tidak boleh memegang peran OKR/perjalanan dinas.
                    setMemberForm((prev) => ({
                      ...prev,
                      is_external: v,
                      ...(v ? { is_hr: 0, is_finance: 0, is_final_approver: 0 } : {}),
                    }));
                  }}
                  style={{ accentColor: "#DB2777" }}
                />
                <span>
                  Akun eksternal (hanya Workspace)
                  <span className="block text-xs" style={{ color: C.mute }}>
                    Untuk mitra, vendor, atau freelancer. Hanya bisa membuka workspace tempat ia diundang sebagai anggota,
                    beserta pengaturan pribadinya. Tidak bisa melihat OKR, Direct Messages, Perjalanan Dinas, daftar karyawan,
                    maupun membuat workspace baru. Tidak berlaku untuk level Helpdesk.
                  </span>
                </span>
              </label>
            )}
            {bolehKelolaAnggota && (currentUser?.is_admin || currentUser?.role === "helpdesk") && (
              <div className="rounded-lg p-3" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                <div className="mb-2 text-xs font-semibold" style={{ color: C.mute }}>
                  Peran &amp; Akses
                </div>

                <div className="space-y-2">
                  <label
                    className="flex items-start gap-2 rounded-lg p-2.5 text-sm transition-colors"
                    style={{
                      color: C.text,
                      background: Number(memberForm.is_hr) === 1 ? "#FFFBEB" : "transparent",
                      border: `1px solid ${Number(memberForm.is_hr) === 1 ? "#FCD34D" : "transparent"}`,
                      opacity: Number(memberForm.is_external) === 1 ? 0.5 : 1,
                      cursor: Number(memberForm.is_external) === 1 ? "not-allowed" : "pointer",
                    }}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={Number(memberForm.is_hr) === 1}
                      disabled={Number(memberForm.is_external) === 1}
                      onChange={(e) => setMemberForm((prev) => ({ ...prev, is_hr: e.target.checked ? 1 : 0 }))}
                      style={{ accentColor: "#D97706" }}
                    />
                    <span>
                      HR
                      <span className="block text-xs" style={{ color: C.mute }}>
                        Mengelola periode &amp; master OKR, mengedit semua KR, dan menjadi verifikator HCGA perjalanan dinas.
                      </span>
                    </span>
                  </label>

                  <label
                    className="flex items-start gap-2 rounded-lg p-2.5 text-sm transition-colors"
                    style={{
                      color: C.text,
                      background: Number(memberForm.is_direksi) === 1 ? "#FFF7ED" : "transparent",
                      border: `1px solid ${Number(memberForm.is_direksi) === 1 ? "#FDBA74" : "transparent"}`,
                      cursor: "pointer",
                    }}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={Number(memberForm.is_direksi) === 1}
                      onChange={(e) => setMemberForm((prev) => ({ ...prev, is_direksi: e.target.checked ? 1 : 0 }))}
                      style={{ accentColor: "#EA580C" }}
                    />
                    <span>
                      Flag Direksi
                      <span className="block text-xs" style={{ color: C.mute }}>
                        Tidak ikut klasemen performa. Berada di divisi Board of Directors saja tidak cukup.
                      </span>
                    </span>
                  </label>

<label
                    className="flex items-start gap-2 rounded-lg p-2.5 text-sm transition-colors"
                    style={{
                      color: C.text,
                      background: Number(memberForm.is_finance) === 1 ? "#F0F9FF" : "transparent",
                      border: `1px solid ${Number(memberForm.is_finance) === 1 ? "#7DD3FC" : "transparent"}`,
                      opacity: Number(memberForm.is_external) === 1 ? 0.5 : 1,
                      cursor: Number(memberForm.is_external) === 1 ? "not-allowed" : "pointer",
                    }}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={Number(memberForm.is_finance) === 1}
                      disabled={Number(memberForm.is_external) === 1}
                      onChange={(e) => setMemberForm((prev) => ({ ...prev, is_finance: e.target.checked ? 1 : 0 }))}
                      style={{ accentColor: "#0284C7" }}
                    />
                    <span>
                      Finance
                      <span className="block text-xs" style={{ color: C.mute }}>
                        Mencatat pembayaran transfer perjalanan dinas dan melihat nominal uang saku.
                      </span>
                    </span>
                  </label>

                  <label
                    className="flex items-start gap-2 rounded-lg p-2.5 text-sm transition-colors"
                    style={{
                      color: C.text,
                      background: Number(memberForm.is_final_approver) === 1 ? "#F5F3FF" : "transparent",
                      border: `1px solid ${Number(memberForm.is_final_approver) === 1 ? "#C4B5FD" : "transparent"}`,
                      opacity: Number(memberForm.is_external) === 1 ? 0.5 : 1,
                      cursor: Number(memberForm.is_external) === 1 ? "not-allowed" : "pointer",
                    }}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={Number(memberForm.is_final_approver) === 1}
                      disabled={Number(memberForm.is_external) === 1}
                      onChange={(e) => setMemberForm((prev) => ({ ...prev, is_final_approver: e.target.checked ? 1 : 0 }))}
                      style={{ accentColor: "#7C3AED" }}
                    />
                    <span>
                      Direksi
                      <span className="block text-xs" style={{ color: C.mute }}>
                        Menyetujui tahap akhir perjalanan dinas dan tidak ikut klasemen performa (flag Direksi).
                      </span>
                    </span>
                  </label>
                </div>

                <div className="mt-4">
                  <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                    NIK / Employee ID
                  </label>
                  <Input
                    value={memberForm.employee_id || ""}
                    onChange={(v) => setMemberForm((prev) => ({ ...prev, employee_id: v }))}
                    placeholder="cth. NYK-0021"
                  />
                  <div className="mt-1.5 text-xs" style={{ color: C.mute }}>
                    Dipakai pada rekap transfer Finance dan tidak ditampilkan ke anggota lain.
                  </div>
                </div>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Warna Avatar
              </label>
              <div className="flex gap-2">
                {PALETTE.map((color) => (
                  <button
                    key={color}
                    onClick={() => setMemberForm({ ...memberForm, color })}
                    className="h-10 w-10 rounded-lg transition-transform hover:scale-110"
                    style={{
                      background: color,
                      border: memberForm.color === color ? `3px solid ${C.text}` : "none",
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => setShowMemberModal(false)}>
                Batal
              </Button>
              <Button onClick={handleSaveMember}>Simpan</Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Division Modal */}
      {showDivisionModal && (
        <Drawer
          title={editingDivision ? "Edit Divisi" : "Tambah Divisi"}
          onClose={() => setShowDivisionModal(false)}>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Divisi
              </label>
              <Input
                value={divisionForm.name}
                onChange={(v) => setDivisionForm({ ...divisionForm, name: v })}
                placeholder="Engineering"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Warna
              </label>
              <div className="flex gap-2">
                {PALETTE.map((color) => (
                  <button
                    key={color}
                    onClick={() => setDivisionForm({ ...divisionForm, color })}
                    className="h-10 w-10 rounded-lg transition-transform hover:scale-110"
                    style={{
                      background: color,
                      border: divisionForm.color === color ? `3px solid ${C.text}` : "none",
                    }}
                  />
                ))}
              </div>
            </div>
            <div>
              <FormDropdown
                label="VP Divisi"
                value={divisionForm.vp_member_id || ""}
                onChange={(v) => setDivisionForm({ ...divisionForm, vp_member_id: v })}
                searchable
                options={[
                  { value: "", label: "Belum ditentukan" },
                  ...members
                    .filter((m) => m.role === "vp" && !m.is_bot && !Number(m.is_external) && Number(m.is_active ?? 1) !== 0)
                    .map((m) => ({ value: m.id, label: m.name, user: m })),
                ]}
                placeholder="Belum ditentukan"
              />
              <div className="mt-1.5 text-xs" style={{ color: C.mute }}>
                Dipakai modul Perdin sebagai penerima informasi (FYI) pengajuan peserta divisi ini.
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => setShowDivisionModal(false)}>
                Batal
              </Button>
              <Button onClick={handleSaveDivision}>Simpan</Button>
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
}
