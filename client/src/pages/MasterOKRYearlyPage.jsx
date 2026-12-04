import React, { useState, useEffect } from "react";
import { showSuccess, showError, showConfirm } from "../utils/alert.js";
import { Plus, Pencil, Trash2, Save, X } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, Drawer, Input, NumberInput, Select, Avatar, AssigneeStack } from "../components/UI.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { ChecklistEditor } from "../components/ChecklistEditor.jsx";
import { api } from "../api.js";
import { TIPE_OKR, tipeNormal, normalisasiKr, persenKr, daftarChecklist, krTidakBerlaku, LABEL_NA } from "../ui/monitoring.js";
import { useConfig } from "../contexts/ConfigContext.jsx";
import { bolehModul } from "../lib/izin.js";
import { formatPersen } from "../lib/rupiah.js";

export function MasterOKRYearlyPage({ currentUser, readOnly = false }) {
  // HR dan admin/helpdesk boleh menambah/mengubah struktur OKR.
  const bolehEditStruktur = bolehModul(currentUser, "master_okr.edit", "okr_yearly.edit");
  const { config } = useConfig();
  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [objectives, setObjectives] = useState([]);
  const [keyResults, setKeyResults] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingKR, setEditingKR] = useState(null);
  const [showObjectiveModal, setShowObjectiveModal] = useState(false);
  const [newObjective, setNewObjective] = useState({ name: "", description: "" });
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [newPeriod, setNewPeriod] = useState({ name: "", year: new Date().getFullYear(), start_date: "", due_date: "" });
  const [showKRModal, setShowKRModal] = useState(false);
  const [selectedObjectiveId, setSelectedObjectiveId] = useState(null);
  const [showAssigneeModal, setShowAssigneeModal] = useState(false);
  const [selectedKRForAssignee, setSelectedKRForAssignee] = useState(null);
  // "new" = form tambah, "edit" = form ubah (target pemilihan assignee).
  const [assigneeTarget, setAssigneeTarget] = useState("new");
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [newKR, setNewKR] = useState({
    name: "",
    leader_id: "",
    assignee_ids: [],
    start_date: "",
    due_date: "",
    bobot: 1,
    tipe_okr: "Kuantitas",
    capping_point: "unlimited",
    qty_target: 0,
    monitoring: "kick off",
    approval_status: "diajukan"
  });

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (selectedPeriod) {
      loadOKRData();
    }
  }, [selectedPeriod]);

  async function loadData() {
    setLoading(true);
    try {
      const [periodsData, membersData] = await Promise.all([
        api.getYearlyPeriods(),
        api.members(),
      ]);
      setPeriods(periodsData);
      // Akun eksternal (mitra/vendor) tidak ikut OKR.
      setMembers((membersData || []).filter((m) => !Number(m.is_external) && Number(m.is_active ?? 1) !== 0));

      if (periodsData.length > 0) {
        setSelectedPeriod(periodsData[0]);
      }
    } catch (e) {
      console.error("Failed to load data:", e);
    }
    setLoading(false);
  }

  async function loadOKRData() {
    try {
      const [objData, krData] = await Promise.all([
        api.getYearlyObjectives({ period_id: selectedPeriod.id }),
        api.getYearlyKeyResults({ period_id: selectedPeriod.id }),
      ]);
      setObjectives(objData);
      setKeyResults(krData);
    } catch (e) {
      console.error("Failed to load OKR data:", e);
    }
  }

  async function handleSetActivePeriod(periodId) {
    try {
      // Set all periods to inactive first
      for (const period of periods) {
        if (period.status === 'active') {
          await api.updateYearlyPeriod(period.id, { status: 'inactive' });
        }
      }
      // Set selected period to active
      await api.updateYearlyPeriod(periodId, { status: 'active' });
      await loadData();
      showSuccess("Periode aktif berhasil diubah");
    } catch (e) {
      showError("Gagal mengubah periode aktif: " + e.message);
    }
  }

  async function handleCreateObjective() {
    try {
      await api.createYearlyObjective({ ...newObjective, period_id: selectedPeriod.id });
      setShowObjectiveModal(false);
      setNewObjective({ name: "", description: "" });
      loadOKRData();
    } catch (e) {
      showError("Gagal membuat objective: " + e.message);
    }
  }

  async function handleCreatePeriod() {
    try {
      await api.createYearlyPeriod(newPeriod);
      setShowPeriodModal(false);
      setNewPeriod({ name: "", year: new Date().getFullYear(), start_date: "", due_date: "" });
      loadData();
    } catch (e) {
      showError("Gagal membuat periode: " + e.message);
    }
  }

  async function handleCreateKR() {
    if (!cekWaktu(newKR)) return;
    try {
      await api.createYearlyKeyResult({
        ...normalisasiKr({ ...newKR, objective_id: selectedObjectiveId }),
        bobot: Number(newKR.bobot) || 1,
      });
      setShowKRModal(false);
      setNewKR({
        name: "",
        leader_id: "",
        assignee_ids: [],
        start_date: "",
        due_date: "",
        bobot: 1,
        tipe_okr: "Kuantitas",
        qty_target: 0,
        monitoring: "kick off",
        approval_status: "diajukan"
      });
      setSelectedObjectiveId(null);
      loadOKRData();
    } catch (e) {
      showError("Gagal membuat key result: " + e.message);
    }
  }

  function cekWaktu(kr) {
    if (String(kr.tipe_okr || "").toLowerCase() !== "waktu") return true;
    const target = Number(kr.durasi_hari ?? kr.qty_target ?? 0);
    if (!(target > 0)) {
      showError("Target penyelesaian (hari) harus lebih dari 0");
      return false;
    }
    const realisasi = kr.qty_result;
    const adaIsi = realisasi !== "" && realisasi !== null && realisasi !== undefined;
    if (adaIsi && !(Number(realisasi) > 0)) {
      showError("Realisasi penyelesaian (hari) harus lebih dari 0");
      return false;
    }
    return true;
  }

  async function handleUpdateKR(kr) {
    if (!cekWaktu(kr)) return;
    try {
      await api.updateYearlyKeyResult(kr.id, {
        ...normalisasiKr(kr),
        bobot: Number(kr.bobot) || 1,
      });
      setEditingKR(null);
      loadOKRData();
    } catch (e) {
      showError("Gagal update KR: " + e.message);
    }
  }

  async function handleDeleteKR(id) {
    const result = await showConfirm("Hapus Key Result ini?"); if (!result.isConfirmed) return;
    try {
      await api.deleteYearlyKeyResult(id);
      loadOKRData();
    } catch (e) {
      showError("Gagal hapus KR: " + e.message);
    }
  }

  async function handleDeleteObjective(id) {
    const result = await showConfirm("Hapus Objective ini beserta semua Key Result-nya?"); if (!result.isConfirmed) return;
    try {
      await api.deleteYearlyObjective(id);
      loadOKRData();
    } catch (e) {
      showError("Gagal hapus objective: " + e.message);
    }
  }

  const groupedKRs = {};
  keyResults.forEach((kr) => {
    if (!groupedKRs[kr.objective_id]) {
      groupedKRs[kr.objective_id] = [];
    }
    groupedKRs[kr.objective_id].push(kr);
  });

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Memuat Master OKR...
      </div>
    );
  }

  if (!selectedPeriod) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper, color: C.mute }}>
        <div className="text-center">
          <div className="mb-2 text-lg font-semibold">Belum Ada Periode OKR</div>
          <div className="text-sm">Klik "Tambah Periode" untuk membuat periode tahunan</div>
        </div>
      </div>
    );
  }

  /**
   * Tutup picker assignee sambil memastikan pilihan terakhir benar-benar
   * masuk ke form (bukan tertimpa state lama).
   */
  function selesaikanAssignee() {
    const ids = (selectedKRForAssignee?.assignee_ids || []).slice();
    if (assigneeTarget === "edit") {
      setEditingKR((prev) => (prev ? { ...prev, assignee_ids: ids } : prev));
    } else {
      setNewKR((prev) => ({ ...prev, assignee_ids: ids }));
    }
    setShowAssigneeModal(false);
    setSelectedKRForAssignee(null);
    setAssigneeSearch("");
  }

  return (
    <div className="flex-1 overflow-y-auto pb-10" style={{ background: C.paper, fontFamily: FONT_B }}>
      {/* Header */}
      <div className="sticky top-0 z-10 px-8 py-6" style={{ background: C.paper, borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold tracking-widest" style={{ color: C.mute }}>
              MASTER OKR TAHUNAN
            </div>
            <h1 className="mt-1 text-2xl font-bold" style={{ color: C.text }}>
              Manajemen OKR Tahunan
            </h1>
          </div>
          <div className="flex gap-2">
            {!readOnly && bolehEditStruktur && (
              <Button
                onClick={() => {
                  window.location.hash = "settings:periode";
                }}
                variant="secondary"
                icon={<Plus size={16} />}
                title="Periode dibuat di Pengaturan → Periode OKR">
                Kelola Periode
              </Button>
            )}
            <div className="flex items-center gap-2">
              <Select
                value={selectedPeriod?.id || ""}
                onChange={(val) => {
                  const period = periods.find((p) => p.id === val);
                  setSelectedPeriod(period);
                  if (period) loadOKRData();
                }}
                options={periods.map((p) => ({
                  value: p.id,
                  label: p.status === 'active' ? `${p.name} ⭐` : p.name
                }))}
                placeholder="Pilih periode"
              />
              {!readOnly && currentUser?.is_admin && selectedPeriod?.status !== 'active' && (
                <Button
                  onClick={() => handleSetActivePeriod(selectedPeriod.id)}
                  variant="secondary"
                  small>
                  Set Aktif
                </Button>
              )}
            </div>
            {!readOnly ? (
              <Button onClick={() => setShowObjectiveModal(true)} icon={<Plus size={16} />}>
                Tambah Objective
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="px-8 py-6 space-y-6">
        {objectives.map((obj) => {
          const krs = groupedKRs[obj.id] || [];
          return (
            <Card key={obj.id}>
              <div className="mb-4 flex items-start justify-between">
                <div className="flex-1">
                  <div className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
                    {obj.name}
                  </div>
                  {obj.description && (
                    <div className="mt-1 text-sm" style={{ color: C.mute }}>
                      {obj.description}
                    </div>
                  )}
                </div>
                {!readOnly && (
                  <div className="flex gap-2">
                    <Button
                      small
                      onClick={() => {
                        setSelectedObjectiveId(obj.id);
                        setShowKRModal(true);
                      }}
                      icon={<Plus size={14} />}>
                      Tambah KR
                    </Button>
                    <button
                      onClick={() => handleDeleteObjective(obj.id)}
                      className="rounded-lg p-2 transition-colors hover:bg-red-50"
                      title="Hapus Objective">
                      <Trash2 size={16} style={{ color: C.red }} />
                    </button>
                  </div>
                )}
              </div>

              {/* Key Results Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
                  <thead>
                    <tr style={{ background: C.paper }}>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Key Result</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Leader</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Assignee</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Start</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Due</th>
                      <th className="px-2 py-2 text-right font-semibold" style={{ color: C.mute }}>Bobot</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Tipe</th>
                      <th className="px-2 py-2 text-right font-semibold" style={{ color: C.mute }}>Target</th>
                      <th className="px-2 py-2 text-right font-semibold" style={{ color: C.mute }}>Result</th>
                      <th className="px-2 py-2 text-right font-semibold" style={{ color: C.mute }}>% Result</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Monitoring</th>
                      <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Approval</th>
                      {!readOnly && <th className="px-2 py-2 text-left font-semibold" style={{ color: C.mute }}>Aksi</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {krs.map((kr) => {
                      const isEditing = editingKR?.id === kr.id;
                      const editData = isEditing ? editingKR : kr;
                      const assigneeIds = isEditing
                        ? (editData.assignee_ids || [])
                        : (kr.assignee_ids || (kr.assignees || []).map((a) => a.id));
                      const assigneeRows = assigneeIds
                        .map((id) => members.find((m) => m.id === id))
                        .filter(Boolean);

                      return (
                        <tr key={kr.id} style={{ borderTop: `1px solid ${C.line}` }}>
                          <td className="px-2 py-2" style={{ color: C.text }}>
                            {isEditing ? (
                              <Input value={editData.name} onChange={(v) => setEditingKR((prev) => ({ ...prev, name: v }))} />
                            ) : (
                              kr.name
                            )}
                          </td>
                          <td className="px-2 py-2">
                            {isEditing ? (
                              <FormDropdown
                                value={editData.leader_id || ""}
                                onChange={(v) => setEditingKR((prev) => ({ ...prev, leader_id: v }))}
                                searchable
                                className="text-xs"
                                style={{ height: 32, padding: "4px 8px" }}
                                options={[
                                  { value: "", label: "-" },
                                  ...members.map((m) => ({ value: m.id, label: m.short, sub: m.name, user: m })),
                                ]}
                              />
                            ) : (
                              kr.leader_short || "-"
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-2">
                              <AssigneeStack
                                names={assigneeRows.map((m) => m.name)}
                                colors={assigneeRows.map((m) => m.color)}
                              />
                              {isEditing && (
                                <button
                                  onClick={() => {
                                    setAssigneeTarget("edit");
                                    setSelectedKRForAssignee({ ...editData });
                                    setShowAssigneeModal(true);
                                  }}
                                  className="rounded p-1 hover:bg-orange-50"
                                  title="Ubah assignees">
                                  <Pencil size={12} style={{ color: C.flame }} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            {isEditing ? (
                              <Input type="date" value={editData.start_date || ""} onChange={(v) => setEditingKR((prev) => ({ ...prev, start_date: v }))} />
                            ) : (
                              kr.start_date || "-"
                            )}
                          </td>
                          <td className="px-2 py-2">
                            {isEditing ? (
                              <Input type="date" value={editData.due_date || ""} onChange={(v) => setEditingKR((prev) => ({ ...prev, due_date: v }))} />
                            ) : (
                              kr.due_date || "-"
                            )}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold">
                            {isEditing ? (
                              <NumberInput min="1" max="5" value={editData.bobot} onChange={(v) => {
                                const val = parseFloat(v) || 1;
                                setEditingKR((prev) => ({ ...prev, bobot: Math.min(5, Math.max(1, val)) }));
                              }} />
                            ) : (
                              kr.bobot
                            )}
                          </td>
                          <td className="px-2 py-2">
                            {isEditing ? (
                              <FormDropdown
                                value={editData.tipe_okr}
                                onChange={(v) => setEditingKR((prev) => ({ ...prev, tipe_okr: v }))}
                                className="text-xs"
                                style={{ height: 32, padding: "4px 8px" }}
                                options={(config?.okr?.types || []).map((t) => ({ value: t, label: t }))}
                              />
                            ) : (
                              kr.tipe_okr
                            )}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold">
                            {isEditing ? (
                              <NumberInput value={editData.qty_target} onChange={(v) => setEditingKR((prev) => ({ ...prev, qty_target: v }))} />
                            ) : (
                              kr.qty_target
                            )}
                          </td>
                          <td className="px-2 py-2 text-right font-bold" style={{ color: C.flame }}>
                            {isEditing ? (
                              <NumberInput min={-999999} value={editData.qty_result ?? 0} onChange={(v) => setEditingKR((prev) => ({ ...prev, qty_result: v }))} />
                            ) : (
                              kr.qty_result
                            )}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold">
                            {(() => {
                              // Aturan sama dengan tampilan modern (ui/monitoring.js).
                              if (krTidakBerlaku(kr)) {
                                return <span style={{ color: C.mute }} title="Target 0: KR tidak berlaku periode ini (tidak dihitung)">{LABEL_NA}</span>;
                              }
                              const percentFinal = persenKr(kr);

                              let color = C.mute;
                              if (percentFinal >= 100) color = '#16A34A';
                              else if (percentFinal >= 50) color = '#F59E0B';
                              else color = '#DC2626';
                              return <span style={{ color }}>{formatPersen(percentFinal)}</span>;
                            })()}
                          </td>
                          <td className="px-2 py-2">
                            {isEditing ? (
                              <FormDropdown
                                value={editData.monitoring}
                                onChange={(v) => setEditingKR((prev) => ({ ...prev, monitoring: v }))}
                                className="text-xs"
                                style={{ height: 32, padding: "4px 8px" }}
                                options={(config?.okr?.monitoring_status || []).map((s) => ({
                                  value: s.value,
                                  label: s.label,
                                }))}
                              />
                            ) : (
                              <span style={{ color: (config?.okr?.monitoring_status || []).find((s) => s.value === kr.monitoring)?.color }}>
                                {(config?.okr?.monitoring_status || []).find((s) => s.value === kr.monitoring)?.label || kr.monitoring}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            {isEditing ? (
                              <FormDropdown
                                value={editData.approval_status}
                                onChange={(v) => setEditingKR((prev) => ({ ...prev, approval_status: v }))}
                                className="text-xs"
                                style={{ height: 32, padding: "4px 8px" }}
                                options={(config?.okr?.approval_status || []).map((s) => ({
                                  value: s.value,
                                  label: s.label,
                                }))}
                              />
                            ) : (
                              <span style={{ color: (config?.okr?.approval_status || []).find((s) => s.value === kr.approval_status)?.color }}>
                                {(config?.okr?.approval_status || []).find((s) => s.value === kr.approval_status)?.label || kr.approval_status}
                              </span>
                            )}
                          </td>
                          {!readOnly && (
                            <td className="px-2 py-2">
                              <div className="flex gap-1">
                                {isEditing ? (
                                  <>
                                    <button
                                      onClick={() => handleUpdateKR(editData)}
                                      className="rounded p-1 hover:bg-green-50"
                                      title="Simpan">
                                      <Save size={14} style={{ color: C.green }} />
                                    </button>
                                    <button
                                      onClick={() => setEditingKR(null)}
                                      className="rounded p-1 hover:bg-gray-50"
                                      title="Batal">
                                      <X size={14} style={{ color: C.mute }} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => setEditingKR({
                                        ...kr,
                                        checklist: daftarChecklist(kr),
                                        assignee_ids: kr.assignee_ids || (kr.assignee_id ? [kr.assignee_id] : [])
                                      })}
                                      className="rounded p-1 hover:bg-orange-50"
                                      title="Edit">
                                      <Pencil size={14} style={{ color: C.mute }} />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteKR(kr.id)}
                                      className="rounded p-1 hover:bg-red-50"
                                      title="Hapus">
                                      <Trash2 size={14} style={{ color: C.mute }} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}

        {objectives.length === 0 && (
          <Card>
            <div className="py-8 text-center" style={{ color: C.mute }}>
              Belum ada objective untuk periode ini. Klik "Tambah Objective" untuk membuat.
            </div>
          </Card>
        )}
      </div>

      {/* Objective Modal */}
      {showObjectiveModal && (
        <Drawer title="Tambah Objective" onClose={() => setShowObjectiveModal(false)}>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Objective
              </label>
              <Input
                value={newObjective.name}
                onChange={(v) => setNewObjective({ ...newObjective, name: v })}
                placeholder="cth. Meningkatkan revenue perusahaan"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Deskripsi
              </label>
              <textarea
                value={newObjective.description}
                onChange={(e) => setNewObjective({ ...newObjective, description: e.target.value })}
                placeholder="Deskripsi singkat objective"
                rows={3}
                className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
              />
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => setShowObjectiveModal(false)}>
                Batal
              </Button>
              <Button onClick={handleCreateObjective}>Simpan</Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Period Modal */}
      {showPeriodModal && (
        <Drawer title="Tambah Periode OKR" onClose={() => setShowPeriodModal(false)}>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Periode
              </label>
              <Input
                value={newPeriod.name}
                onChange={(v) => setNewPeriod({ ...newPeriod, name: v })}
                placeholder="cth. Tahun 2026"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tahun
              </label>
              <NumberInput
               
                value={newPeriod.year}
                onChange={(v) => setNewPeriod({ ...newPeriod, year: parseInt(v) || 2026 })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Tanggal Mulai
                </label>
                <Input
                  type="date"
                  value={newPeriod.start_date}
                  onChange={(v) => setNewPeriod({ ...newPeriod, start_date: v })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Tanggal Selesai
                </label>
                <Input
                  type="date"
                  value={newPeriod.due_date}
                  onChange={(v) => setNewPeriod({ ...newPeriod, due_date: v })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => setShowPeriodModal(false)}>
                Batal
              </Button>
              <Button onClick={handleCreatePeriod}>Simpan</Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Key Result Modal */}
      {showKRModal && (
        <Drawer title="Tambah Key Result" onClose={() => setShowKRModal(false)} width={760}>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Key Result
              </label>
              <Input
                value={newKR.name}
                onChange={(v) => setNewKR((prev) => ({ ...prev, name: v }))}
                placeholder="cth. Closing 20 deals baru"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Leader
              </label>
              <Select
                value={newKR.leader_id}
                onChange={(v) => setNewKR((prev) => ({ ...prev, leader_id: v }))}
                options={members.map((m) => ({ value: m.id, label: m.name }))}
                placeholder="Pilih leader"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Assignees
              </label>
              <button
                type="button"
                onClick={() => {
                  setAssigneeTarget("new");
                  setSelectedKRForAssignee({ ...newKR });
                  setShowAssigneeModal(true);
                }}
                className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-50"
                style={{ border: `1px solid ${C.line}`, color: newKR.assignee_ids.length > 0 ? C.text : C.mute }}>
                {newKR.assignee_ids.length > 0
                  ? `${newKR.assignee_ids.length} anggota dipilih`
                  : "Pilih assignees"}
              </button>
              {newKR.assignee_ids.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {newKR.assignee_ids.map((id) => {
                    const m = members.find(x => x.id === id);
                    return m ? (
                      <span
                        key={id}
                        className="rounded-full px-2 py-0.5 text-xs font-medium"
                        style={{ background: m.color + "15", color: m.color }}>
                        {m.short}
                      </span>
                    ) : null;
                  })}
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tanggal Mulai
              </label>
              <Input
                type="date"
                value={newKR.start_date}
                onChange={(v) => setNewKR((prev) => ({ ...prev, start_date: v }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tanggal Selesai
              </label>
              <Input
                type="date"
                value={newKR.due_date}
                onChange={(v) => setNewKR((prev) => ({ ...prev, due_date: v }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Bobot
              </label>
              <NumberInput
               
                min="1"
                max="5"
                value={newKR.bobot}
                onChange={(v) => {
                  const val = parseFloat(v) || 1;
                  setNewKR((prev) => ({ ...prev, bobot: Math.min(5, Math.max(1, val)) }));
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tipe OKR
              </label>
              <Select
                value={tipeNormal(newKR.tipe_okr)}
                onChange={(v) => setNewKR((prev) => ({ ...prev, tipe_okr: v }))}
                options={TIPE_OKR.map((t) => ({ value: t.id, label: t.label }))}
              />
            </div>
            {(["Kuantitas", "%progress", "%check", "waktu", "1 Atau 0"].includes(tipeNormal(newKR.tipe_okr))) && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Capping Point (batas maksimum capaian)
                </label>
                <Select
                  value={newKR.capping_point}
                  onChange={(v) => setNewKR((prev) => ({ ...prev, capping_point: v }))}
                  options={(config?.okr?.capping_options || []).map((c) => ({ value: c, label: c }))}
                />
              </div>
            )}
            {newKR.tipe_okr === "waktu" && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Target Penyelesaian (Hari)
                </label>
                <NumberInput
                  value={newKR.durasi_hari ?? 0}
                  onChange={(v) =>
                    setNewKR((prev) => ({ ...prev, durasi_hari: v, qty_target: Number(v) || 0 }))
                  }
                />
                <p className="mt-1 text-[11px]" style={{ color: C.mute }}>
                  Capaian = target hari ÷ realisasi hari. Makin cepat selesai, makin tinggi capaian.
                </p>
              </div>
            )}
            {newKR.tipe_okr === "%check" && (
              <ChecklistEditor
                items={newKR.checklist}
                onChange={(checklist) => setNewKR((prev) => ({ ...prev, checklist }))}
              />
            )}
            {newKR.tipe_okr !== "waktu" && (
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Target (QTY){newKR.tipe_okr === "1 Atau 0" ? " — maksimal 1" : " — boleh minus"}
              </label>
              <NumberInput
                izinkanMinus
                max={newKR.tipe_okr === "1 Atau 0" ? 1 : undefined}
                value={newKR.qty_target}
                onChange={(v) =>
                  setNewKR({
                    ...newKR,
                    qty_target: newKR.tipe_okr === "1 Atau 0" ? Math.min(1, Math.max(0, Number(v) || 0)) : v,
                  })
                }
              />
            </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                {newKR.tipe_okr === "waktu"
                  ? "Realisasi Penyelesaian (Hari)"
                  : `Capaian (hasil)${newKR.tipe_okr === "1 Atau 0" ? " — 0 atau 1" : ""}`}
              </label>
              <NumberInput
                min={newKR.tipe_okr === "1 Atau 0" ? 0 : -999999}
                max={newKR.tipe_okr === "1 Atau 0" ? 1 : undefined}
                value={newKR.qty_result ?? 0}
                onChange={(v) =>
                  setNewKR((prev) => ({
                    ...prev,
                    qty_result: prev.tipe_okr === "1 Atau 0" ? Math.min(1, Math.max(0, Number(v) || 0)) : v,
                  }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Monitoring Status
              </label>
              <Select
                value={newKR.monitoring}
                onChange={(v) => setNewKR((prev) => ({ ...prev, monitoring: v }))}
                options={(config?.okr?.monitoring_status || []).map((s) => ({ value: s.value, label: s.label }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Approval Status
              </label>
              <Select
                value={newKR.approval_status}
                onChange={(v) => setNewKR((prev) => ({ ...prev, approval_status: v }))}
                options={(config?.okr?.approval_status || []).map((s) => ({ value: s.value, label: s.label }))}
              />
            </div>
            <div className="col-span-2 flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => setShowKRModal(false)}>
                Batal
              </Button>
              <Button onClick={handleCreateKR}>Simpan</Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Assignee Selection Modal */}
      {showAssigneeModal && selectedKRForAssignee && (
        <Drawer
          title="Pilih Assignees"
          onClose={() => {
            setShowAssigneeModal(false);
            setSelectedKRForAssignee(null);
            setAssigneeSearch("");
          }}>
          <div className="space-y-3">
            <div className="text-sm" style={{ color: C.mute }}>
              Pilih satu atau lebih anggota sebagai assignee untuk Key Result ini.
            </div>
            <div>
              <Input
                value={assigneeSearch}
                onChange={(v) => setAssigneeSearch(v)}
                placeholder="Cari nama anggota..."
                autoFocus
              />
            </div>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {members.filter(m => !m.is_bot).filter((m) => {
                if (!assigneeSearch) return true;
                const s = assigneeSearch.toLowerCase();
                return m.name.toLowerCase().includes(s) ||
                  (m.division_name || "").toLowerCase().includes(s);
              }).map((m) => {
                const isSelected = (selectedKRForAssignee.assignee_ids || []).includes(m.id);
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      const currentIds = selectedKRForAssignee.assignee_ids || [];
                      const newIds = isSelected
                        ? currentIds.filter(id => id !== m.id)
                        : [...currentIds, m.id];

                      if (assigneeTarget === "edit") {
                        setEditingKR((prev) =>
                          prev ? { ...prev, checklist: daftarChecklist(prev), assignee_ids: newIds } : prev
                        );
                      } else {
                        setNewKR((prev) => ({ ...prev, checklist: daftarChecklist(prev), assignee_ids: newIds }));
                      }
                      setSelectedKRForAssignee((prev) => ({ ...(prev || {}), assignee_ids: newIds }));
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-gray-50"
                    style={{
                      border: `2px solid ${isSelected ? m.color : C.line}`,
                      background: isSelected ? m.color + "08" : "transparent",
                    }}>
                    <Avatar user={m} size={32} />
                    <div className="flex-1">
                      <div className="font-semibold text-sm" style={{ color: C.text }}>
                        {m.name}
                      </div>
                      <div className="text-xs" style={{ color: C.mute }}>
                        {m.division_name || "No division"}
                      </div>
                    </div>
                    {isSelected && (
                      <div
                        className="rounded-full px-2 py-1 text-xs font-semibold"
                        style={{ background: m.color, color: "white" }}>
                        ✓
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between items-center pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
              <div className="text-sm font-medium" style={{ color: C.mute }}>
                {(selectedKRForAssignee.assignee_ids || []).length} anggota dipilih
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowAssigneeModal(false);
                    setSelectedKRForAssignee(null);
                    setAssigneeSearch("");
                  }}>
                  Batal
                </Button>
                <Button onClick={selesaikanAssignee}>Selesai</Button>
              </div>
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
}
