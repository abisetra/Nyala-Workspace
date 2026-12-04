import React, { useState, useEffect } from "react";
import { showSuccess, showError, showConfirm, showWarning } from "../utils/alert.js";
import { Plus, Pencil, Trash2, X } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, Drawer, Input, NumberInput, Select, Avatar, AssigneeStack } from "../components/UI.jsx";
import { ChecklistEditor } from "../components/ChecklistEditor.jsx";
import { api } from "../api.js";
import { TIPE_OKR, tipeNormal, labelTipe, normalisasiKr, persenKr, daftarChecklist, krTidakBerlaku, krBerlaku, LABEL_NA } from "../ui/monitoring.js";
import { useConfig } from "../contexts/ConfigContext.jsx";
import { bolehModul } from "../lib/izin.js";
import { formatPersen } from "../lib/rupiah.js";

/** Angka murni (boleh desimal pakai titik/koma). Kosong dianggap belum diisi. */
const angkaValid = (v) =>
  v === "" || v === null || v === undefined || /^-?\d+([.,]\d+)?$/.test(String(v).trim());
const keAngka = (v) => Number(String(v ?? "").trim().replace(",", "."));

/** Cek kolom angka objective; mengembalikan pesan error pertama atau null. */
function cekAngkaObjective(o) {
  for (const [kunci, label] of [["bobot", "Bobot"], ["qty_target", "Target"]]) {
    if (!angkaValid(o?.[kunci])) return `${label} harus berupa angka (tidak boleh huruf atau simbol)`;
  }
  const bobot = keAngka(o?.bobot);
  if (String(o?.bobot ?? "").trim() !== "" && !(bobot > 0)) return "Bobot harus lebih dari 0";
  return null;
}

/** Input angka objective: tampilkan pesan merah langsung bila bukan angka. */
function FieldAngkaObjective({ kunci, label, state, setState }) {
  const nilai = state?.[kunci];
  const salah = !angkaValid(nilai);
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>{label}</label>
      <Input
        value={String(nilai ?? "")}
        onChange={(v) => setState({ ...state, [kunci]: v })}
        inputMode="decimal"
        autoComplete="off"
        style={salah ? { borderColor: C.red } : undefined}
      />
      {salah && (
        <div className="mt-1 text-xs" style={{ color: C.red }}>{label} harus berupa angka</div>
      )}
    </div>
  );
}

export function MasterOKRPage({ currentUser, readOnly = false }) {
  // HR dan admin/helpdesk boleh menambah/mengubah struktur OKR.
  // Admin/helpdesk/HR atau pemegang izin hasil plotting Level & Hak Akses.
  const bolehEditStruktur = bolehModul(currentUser, "master_okr.edit", "okr_monthly.edit");
  const { config } = useConfig();
  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [objectives, setObjectives] = useState([]);
  const [keyResults, setKeyResults] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingKR, setEditingKR] = useState(null);
  const [showEditKRModal, setShowEditKRModal] = useState(false);
  const [showObjectiveModal, setShowObjectiveModal] = useState(false);
  const [newObjective, setNewObjective] = useState({ name: "", description: "", leader_id: "", assignee_ids: [], bobot: 1, qty_target: 0, qty_result: 0 });
  const [editingObjective, setEditingObjective] = useState(null);
  const [showEditObjectiveModal, setShowEditObjectiveModal] = useState(false);
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [newPeriod, setNewPeriod] = useState({ name: "", month: "", year: new Date().getFullYear(), start_date: "", due_date: "" });
  const [showKRModal, setShowKRModal] = useState(false);
  const [selectedObjectiveId, setSelectedObjectiveId] = useState(null);
  const [showAssigneeModal, setShowAssigneeModal] = useState(false);
  const [selectedKRForAssignee, setSelectedKRForAssignee] = useState(null);
  // Target pemilihan assignee: "new" (form tambah) atau "edit" (form ubah).
  // Tanpa ini, perbandingan referensi objek gagal setelah klik pertama
  // sehingga pilihan kedua dan seterusnya tidak masuk ke state form.
  const [assigneeTarget, setAssigneeTarget] = useState("new");
  const [leaderTarget, setLeaderTarget] = useState("new");
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [showLeaderModal, setShowLeaderModal] = useState(false);
  const [selectedKRForLeader, setSelectedKRForLeader] = useState(null);
  const [leaderSearch, setLeaderSearch] = useState("");
  const [saving, setSaving] = useState(false);
  // "periode" | "baru" | "edit" -> sorot field tanggal yang belum diisi.
  const [tanggalKurang, setTanggalKurang] = useState(null);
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
    qty_target_w2: 0,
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
      // Get active period from settings
      const activePeriod = await api.getActiveOKRPeriod();

      const [periodsData, membersData] = await Promise.all([
        api.getPeriods(),
        api.members(),
      ]);
      setPeriods(periodsData);
      // Akun eksternal (mitra/vendor) tidak ikut OKR.
      setMembers((membersData || []).filter((m) => !Number(m.is_external) && Number(m.is_active ?? 1) !== 0));

      // Use the active period from settings, or fallback to first period
      if (activePeriod) {
        setSelectedPeriod(activePeriod);
      } else if (periodsData.length > 0) {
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
        api.getObjectives({ period_id: selectedPeriod.id }),
        api.getKeyResults({ period_id: selectedPeriod.id }),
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
          await api.updatePeriod(period.id, { status: 'inactive' });
        }
      }
      // Set selected period to active
      await api.updatePeriod(periodId, { status: 'active' });
      await loadData();
      showSuccess("Periode aktif berhasil diubah");
    } catch (e) {
      showError("Gagal mengubah periode aktif: " + e.message);
    }
  }

  async function handleCreateObjective() {
    if (!newObjective.name.trim()) {
      showError("Nama objective tidak boleh kosong");
      return;
    }
    const salahAngka = cekAngkaObjective(newObjective);
    if (salahAngka) {
      showError(salahAngka);
      return;
    }
    setSaving(true);
    try {
      await api.createObjective({
        ...newObjective,
        bobot: keAngka(newObjective.bobot) || 1,
        qty_target: keAngka(newObjective.qty_target) || 0,
        period_id: selectedPeriod.id,
      });
      setShowObjectiveModal(false);
      setNewObjective({ name: "", description: "" });
      loadOKRData();
    } catch (e) {
      showError("Gagal membuat objective: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatePeriod() {
    if (!newPeriod.name.trim()) {
      showError("Nama periode tidak boleh kosong");
      return;
    }
    if (!newPeriod.start_date || !newPeriod.due_date) {
      setTanggalKurang("periode");
      showWarning("Tanggal mulai dan selesai periode belum diisi");
      return;
    }
    setSaving(true);
    try {
      await api.createPeriod(newPeriod);
      setShowPeriodModal(false);
      setNewPeriod({ name: "", month: "", year: new Date().getFullYear(), start_date: "", due_date: "" });
      loadData();
    } catch (e) {
      showError("Gagal membuat periode: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateKR() {
    if (!newKR.name.trim()) {
      showError("Nama Key Result tidak boleh kosong");
      return;
    }
    if (!newKR.leader_id) {
      showError("Leader harus dipilih");
      return;
    }
    if (!newKR.start_date || !newKR.due_date) {
      setTanggalKurang("baru");
      showWarning("Tanggal mulai dan selesai Key Result belum diisi");
      return;
    }
    if (!cekWaktu(newKR)) return;
    setSaving(true);
    try {
      await api.createKeyResult({
        ...normalisasiKr({ ...newKR, objective_id: selectedObjectiveId }),
        // nilai angka dinormalkan saat simpan (input boleh kosong saat mengetik)
        bobot: Number(newKR.bobot) || 1,
      });
      setShowKRModal(false);
      setTanggalKurang(null);
      setNewKR({
        name: "",
        leader_id: "",
        assignee_ids: [],
        start_date: "",
        due_date: "",
        bobot: 1,
        tipe_okr: "Kuantitas",
        qty_target: 0,
        qty_target_w2: 0,
        monitoring: "kick off",
        approval_status: "diajukan"
      });
      setSelectedObjectiveId(null);
      loadOKRData();
    } catch (e) {
      showError("Gagal membuat key result: " + e.message);
    } finally {
      setSaving(false);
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
    if (!kr.name.trim()) {
      showError("Nama Key Result tidak boleh kosong");
      return;
    }
    if (!kr.leader_id) {
      showError("Leader harus dipilih");
      return;
    }
    if (!kr.start_date || !kr.due_date) {
      setTanggalKurang("edit");
      showWarning("Tanggal mulai dan selesai Key Result belum diisi");
      return;
    }
    if (!cekWaktu(kr)) return;
    if (kr.qty_target === "" || kr.qty_target === null || kr.qty_target === undefined || !Number.isFinite(Number(kr.qty_target))) {
      showError("Target harus diisi");
      return;
    }
    setSaving(true);
    try {
      await api.updateKeyResult(kr.id, {
        ...normalisasiKr(kr),
        bobot: Number(kr.bobot) || 1,
      });
      setEditingKR(null);
      setShowEditKRModal(false);
      setTanggalKurang(null);
      loadOKRData();
    } catch (e) {
      showError("Gagal update KR: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteKR(id, krName) {
    const result = await showConfirm(`Hapus Key Result "${krName}"?\n\nData yang dihapus tidak dapat dikembalikan.`); if (!result.isConfirmed) return;
    try {
      await api.deleteKeyResult(id);
      loadOKRData();
    } catch (e) {
      showError("Gagal hapus KR: " + e.message);
    }
  }

  async function handleDeleteObjective(id, objName) {
    const result = await showConfirm(`Hapus Objective "${objName}" beserta semua Key Result-nya?\n\nData yang dihapus tidak dapat dikembalikan.`); if (!result.isConfirmed) return;
    try {
      await api.deleteObjective(id);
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
          <div className="text-sm">Klik "Tambah Periode" untuk membuat periode bulanan</div>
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
    } else if (assigneeTarget === "edit-obj") {
      setEditingObjective((prev) => (prev ? { ...prev, assignee_ids: ids } : prev));
    } else if (assigneeTarget === "new-obj") {
      setNewObjective((prev) => ({ ...prev, assignee_ids: ids }));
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
              MASTER OKR BULANAN
            </div>
            <h1 className="mt-1 text-2xl font-bold" style={{ color: C.text }}>
              Manajemen OKR Bulanan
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
          const sumKrResult = krs.length
            ? Math.round(krs.reduce((n, kr) => n + (Number(kr.qty_result) || 0), 0) * 100) / 100
            : Number(obj.qty_result || 0);
          const objTarget = Number(obj.qty_target) || 0;
          // KR bertarget 0 = N/A: tidak ikut rata-rata. Bila semua N/A, objective ikut N/A.
          const krsAktif = krBerlaku(krs);
          const objNa = krs.length ? krsAktif.length === 0 : krTidakBerlaku(obj);
          const avgKrPctResult = objNa
            ? 0
            : krsAktif.length
              ? Math.round((krsAktif.reduce((n, kr) => n + persenKr(kr, 2), 0) / krsAktif.length) * 100) / 100
              : persenKr(obj, 2);
          const leaderName = members.find((m) => String(m.id) === String(obj.leader_id))?.name || obj.leader_name || null;
          const objAssigneeIds = Array.isArray(obj.assignee_ids)
            ? obj.assignee_ids
            : String(obj.assignee_ids || "").split(",").filter(Boolean);
          const objAssigneeNames = objAssigneeIds
            .map((id) => members.find((m) => String(m.id) === String(id))?.short || members.find((m) => String(m.id) === String(id))?.name)
            .filter(Boolean);

          return (
            <Card key={obj.id}>
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
                    {obj.name}
                  </div>
                  {obj.description && (
                    <div className="mt-1 text-sm" style={{ color: C.mute }}>
                      {obj.description}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: C.mute }}>
                    <span>Leader: <strong style={{ color: C.text }}>{leaderName || "—"}</strong></span>
                    <span>Assignee: <strong style={{ color: C.text }}>{objAssigneeNames.length ? objAssigneeNames.join(", ") : "—"}</strong></span>
                    <span>Bobot: <strong style={{ color: C.text }}>{obj.bobot ?? 1}</strong></span>
                    <span>Target: <strong style={{ color: C.text }}>{obj.qty_target ?? 0}</strong></span>
                    <span>Result (Σ KR): <strong style={{ color: C.text }}>{sumKrResult}</strong></span>
                    <span>% Result (rata-rata KR): <strong style={{ color: C.flame }}>{objNa ? LABEL_NA : `${avgKrPctResult.toFixed(2).replace(".", ",")}%`}</strong>{krsAktif.length < krs.length && !objNa ? <span> · {krs.length - krsAktif.length} KR N/A tidak dihitung</span> : null}</span>
                  </div>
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
                      onClick={() => {
                        setEditingObjective({
                          id: obj.id,
                          name: obj.name || "",
                          description: obj.description || "",
                          leader_id: obj.leader_id || "",
                          assignee_ids: objAssigneeIds,
                          bobot: obj.bobot ?? 1,
                          qty_target: obj.qty_target ?? 0,
                          qty_result: obj.qty_result ?? 0,
                          sumKrResult,
                          avgKrPctResult,
                          objNa,
                          krCount: krs.length,
                        });
                        setShowEditObjectiveModal(true);
                      }}
                      className="rounded-lg p-2 transition-colors hover:bg-blue-50"
                      title="Edit Objective (Leader, Assignee, Target, Bobot)">
                      <Pencil size={16} style={{ color: C.accent }} />
                    </button>
                    <button
                      onClick={() => handleDeleteObjective(obj.id, obj.name)}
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
                      return (
                        <tr key={kr.id} style={{ borderTop: `1px solid ${C.line}` }}>
                          <td className="px-2 py-2" style={{ color: C.text }}>
                            {kr.name}
                          </td>
                          <td className="px-2 py-2">
                            {kr.leader_short || "-"}
                          </td>
                          <td className="px-2 py-2">
                            <AssigneeStack
                              names={(kr.assignees || []).map((a) => a.name || a.short)}
                              colors={(kr.assignees || []).map((a) => a.color)}
                            />
                          </td>
                          <td className="px-2 py-2">
                            {kr.start_date || "-"}
                          </td>
                          <td className="px-2 py-2">
                            {kr.due_date || "-"}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold">
                            {kr.bobot}
                          </td>
                          <td className="px-2 py-2">
                            {labelTipe(kr.tipe_okr)}
                            <br />
                            {kr.capping_point}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold">
                            {kr.qty_target}
                          </td>
                          <td className="px-2 py-2 text-right font-bold" style={{ color: C.flame }}>
                            {kr.qty_result}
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
                            <span style={{ color: (config?.okr?.monitoring_status || []).find((s) => s.value === kr.monitoring)?.color }}>
                              {(config?.okr?.monitoring_status || []).find((s) => s.value === kr.monitoring)?.label || kr.monitoring}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <span style={{ color: (config?.okr?.approval_status || []).find((s) => s.value === kr.approval_status)?.color }}>
                              {(config?.okr?.approval_status || []).find((s) => s.value === kr.approval_status)?.label || kr.approval_status}
                            </span>
                          </td>
                          {!readOnly && (
                            <td className="px-2 py-2">
                              <div className="flex gap-1">
                                <button
                                  onClick={() => {
                                    setEditingKR({
                                      ...kr,
                                      checklist: daftarChecklist(kr),
                                      assignee_ids: kr.assignee_ids || (kr.assignee_id ? [kr.assignee_id] : [])
                                    });
                                    setShowEditKRModal(true);
                                  }}
                                  className="rounded p-1 hover:bg-orange-50"
                                  title="Edit">
                                  <Pencil size={14} style={{ color: C.mute }} />
                                </button>
                                <button
                                  onClick={() => handleDeleteKR(kr.id, kr.name)}
                                  className="rounded p-1 hover:bg-red-50"
                                  title="Hapus">
                                  <Trash2 size={14} style={{ color: C.mute }} />
                                </button>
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
                autoFocus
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
            <div className="grid grid-cols-2 gap-3">
              {[["bobot", "Bobot"], ["qty_target", "Target"]].map(([kunci, label]) => (
                <FieldAngkaObjective key={kunci} kunci={kunci} label={label} state={newObjective} setState={setNewObjective} />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Leader
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setLeaderTarget("new-obj");
                    setSelectedKRForLeader({ leader_id: newObjective.leader_id || "" });
                    setShowLeaderModal(true);
                  }}
                  className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-50"
                  style={{ border: `1px solid ${C.line}`, color: newObjective.leader_id ? C.text : C.mute }}>
                  {newObjective.leader_id
                    ? members.find((m) => m.id === newObjective.leader_id)?.name || "Pilih leader"
                    : "Pilih leader"}
                </button>
                {newObjective.leader_id && (() => {
                  const leader = members.find((m) => m.id === newObjective.leader_id);
                  return leader ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Avatar user={leader} size={28} />
                      <div>
                        <div className="text-xs font-semibold" style={{ color: C.text }}>{leader.name}</div>
                        <div className="text-xs" style={{ color: C.mute }}>{leader.division_name || "No division"}</div>
                      </div>
                    </div>
                  ) : null;
                })()}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Assignees
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAssigneeTarget("new-obj");
                    setSelectedKRForAssignee({ assignee_ids: newObjective.assignee_ids || [] });
                    setShowAssigneeModal(true);
                  }}
                  className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-50"
                  style={{ border: `1px solid ${C.line}`, color: (newObjective.assignee_ids || []).length > 0 ? C.text : C.mute }}>
                  {(newObjective.assignee_ids || []).length > 0
                    ? `${newObjective.assignee_ids.length} anggota dipilih`
                    : "Pilih assignees"}
                </button>
                {(newObjective.assignee_ids || []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {newObjective.assignee_ids.map((id) => {
                      const m = members.find((x) => x.id === id);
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
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => setShowObjectiveModal(false)} disabled={saving}>
                Batal
              </Button>
              <Button onClick={handleCreateObjective} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Edit Objective Drawer */}
      {showEditObjectiveModal && editingObjective && (
        <Drawer
          title="Edit Objective"
          onClose={() => {
            setShowEditObjectiveModal(false);
            setEditingObjective(null);
          }}>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Objective
              </label>
              <Input
                value={editingObjective.name}
                onChange={(v) => setEditingObjective({ ...editingObjective, name: v })}
                autoFocus
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Deskripsi
              </label>
              <textarea
                value={editingObjective.description}
                onChange={(e) => setEditingObjective({ ...editingObjective, description: e.target.value })}
                rows={3}
                className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[["bobot", "Bobot"], ["qty_target", "Target"]].map(([kunci, label]) => (
                <FieldAngkaObjective key={kunci} kunci={kunci} label={label} state={editingObjective} setState={setEditingObjective} />
              ))}
            </div>
            {editingObjective.krCount > 0 && (
              <div className="rounded-lg px-3 py-2 text-xs" style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
                Otomatis dari {editingObjective.krCount} KR turunan: <strong>Result = {editingObjective.sumKrResult}</strong> · <strong>% Result (Rata-rata) = {editingObjective.objNa ? LABEL_NA : `${Number(editingObjective.avgKrPctResult || 0).toFixed(2).replace(".", ",")}%`}</strong>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Leader
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setLeaderTarget("edit-obj");
                    setSelectedKRForLeader({ leader_id: editingObjective.leader_id || "" });
                    setShowLeaderModal(true);
                  }}
                  className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-50"
                  style={{ border: `1px solid ${C.line}`, color: editingObjective.leader_id ? C.text : C.mute }}>
                  {editingObjective.leader_id
                    ? members.find((m) => m.id === editingObjective.leader_id)?.name || "Pilih leader"
                    : "Pilih leader"}
                </button>
                {editingObjective.leader_id && (() => {
                  const leader = members.find((m) => m.id === editingObjective.leader_id);
                  return leader ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Avatar user={leader} size={28} />
                      <div>
                        <div className="text-xs font-semibold" style={{ color: C.text }}>{leader.name}</div>
                        <div className="text-xs" style={{ color: C.mute }}>{leader.division_name || "No division"}</div>
                      </div>
                    </div>
                  ) : null;
                })()}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Assignees
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAssigneeTarget("edit-obj");
                    setSelectedKRForAssignee({ assignee_ids: editingObjective.assignee_ids || [] });
                    setShowAssigneeModal(true);
                  }}
                  className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-50"
                  style={{ border: `1px solid ${C.line}`, color: (editingObjective.assignee_ids || []).length > 0 ? C.text : C.mute }}>
                  {(editingObjective.assignee_ids || []).length > 0
                    ? `${editingObjective.assignee_ids.length} anggota dipilih`
                    : "Pilih assignees"}
                </button>
                {(editingObjective.assignee_ids || []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {editingObjective.assignee_ids.map((id) => {
                      const m = members.find((x) => x.id === id);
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
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="secondary" onClick={() => { setShowEditObjectiveModal(false); setEditingObjective(null); }} disabled={saving}>
                Batal
              </Button>
              <Button
                disabled={saving}
                onClick={async () => {
                  if (!editingObjective.name?.trim()) return showError("Nama objective wajib diisi");
                  const salahAngka = cekAngkaObjective(editingObjective);
                  if (salahAngka) return showError(salahAngka);
                  try {
                    setSaving(true);
                    await api.updateObjective(editingObjective.id, {
                      name: editingObjective.name.trim(),
                      description: editingObjective.description || "",
                      leader_id: editingObjective.leader_id || null,
                      assignee_ids: editingObjective.assignee_ids || [],
                      bobot: keAngka(editingObjective.bobot) || 1,
                      qty_target: keAngka(editingObjective.qty_target) || 0,
                      qty_result: Number(editingObjective.qty_result) || 0,
                    });
                    setShowEditObjectiveModal(false);
                    setEditingObjective(null);
                    showSuccess("Objective diperbarui");
                    await loadOKRData();
                  } catch (err) {
                    showError("Gagal memperbarui objective: " + err.message);
                  } finally {
                    setSaving(false);
                  }
                }}>
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </Button>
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
                placeholder="cth. Agustus 2026"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Bulan
                </label>
                <Select
                  value={newPeriod.month}
                  onChange={(v) => setNewPeriod({ ...newPeriod, month: v })}
                  options={[
                    { value: "Januari", label: "Januari" },
                    { value: "Februari", label: "Februari" },
                    { value: "Maret", label: "Maret" },
                    { value: "April", label: "April" },
                    { value: "Mei", label: "Mei" },
                    { value: "Juni", label: "Juni" },
                    { value: "Juli", label: "Juli" },
                    { value: "Agustus", label: "Agustus" },
                    { value: "September", label: "September" },
                    { value: "Oktober", label: "Oktober" },
                    { value: "November", label: "November" },
                    { value: "Desember", label: "Desember" },
                  ]}
                  placeholder="Pilih bulan"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Tahun
                </label>
                <Input
                  type="number"
                  value={newPeriod.year}
                  onChange={(v) => setNewPeriod({ ...newPeriod, year: parseInt(v) || 2026 })}
                />
              </div>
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
              <Button variant="secondary" onClick={() => setShowPeriodModal(false)} disabled={saving}>
                Batal
              </Button>
              <Button onClick={handleCreatePeriod} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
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
                autoFocus
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Leader
              </label>
              <button
                type="button"
                onClick={() => {
                  setLeaderTarget("new");
                  setSelectedKRForLeader({ ...newKR });
                  setShowLeaderModal(true);
                }}
                className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-50"
                style={{ border: `1px solid ${C.line}`, color: newKR.leader_id ? C.text : C.mute }}>
                {newKR.leader_id
                  ? members.find(m => m.id === newKR.leader_id)?.name || "Pilih leader"
                  : "Pilih leader"}
              </button>
              {newKR.leader_id && (() => {
                const leader = members.find(m => m.id === newKR.leader_id);
                return leader ? (
                  <div className="mt-2 flex items-center gap-2">
                    <Avatar user={leader} size={28} />
                    <div>
                      <div className="text-xs font-semibold" style={{ color: C.text }}>{leader.name}</div>
                      <div className="text-xs" style={{ color: C.mute }}>{leader.division_name || "No division"}</div>
                    </div>
                  </div>
                ) : null;
              })()}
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
                onChange={(v) => {
                  setNewKR((prev) => ({ ...prev, start_date: v }));
                  if (v) setTanggalKurang((k) => (k === "baru" ? null : k));
                }}
                style={tanggalKurang === "baru" && !newKR.start_date ? { borderColor: C.red } : undefined}
              />
              {tanggalKurang === "baru" && !newKR.start_date && (
                <p className="mt-1 text-[11px]" style={{ color: C.red }}>Wajib diisi</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tanggal Selesai
              </label>
              <Input
                type="date"
                value={newKR.due_date}
                onChange={(v) => {
                  setNewKR((prev) => ({ ...prev, due_date: v }));
                  if (v) setTanggalKurang((k) => (k === "baru" ? null : k));
                }}
                style={tanggalKurang === "baru" && !newKR.due_date ? { borderColor: C.red } : undefined}
              />
              {tanggalKurang === "baru" && !newKR.due_date && (
                <p className="mt-1 text-[11px]" style={{ color: C.red }}>Wajib diisi</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Bobot
              </label>
              <NumberInput
               
                min="1"
                max="5"
                value={newKR.bobot}
                onChange={(v) => setNewKR((prev) => ({ ...prev, bobot: v }))}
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Target (QTY){newKR.tipe_okr === "1 Atau 0" ? " — maksimal 1" : " — boleh minus"}
                </label>
                <NumberInput
                  izinkanMinus
                  max={newKR.tipe_okr === "1 Atau 0" ? 1 : undefined}
                  value={newKR.qty_target}
                  onChange={(v) =>
                    setNewKR((prev) => ({
                      ...prev,
                      qty_target:
                        prev.tipe_okr === "1 Atau 0" ? Math.min(1, Math.max(0, Number(v) || 0)) : v,
                    }))
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Target W2 (Minggu 2) — opsional
                </label>
                <NumberInput
                  min={0}
                  value={newKR.qty_target_w2 ?? 0}
                  onChange={(v) =>
                    setNewKR((prev) => ({ ...prev, qty_target_w2: Number(v) || 0 }))
                  }
                />
              </div>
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
              <Button variant="secondary" onClick={() => setShowKRModal(false)} disabled={saving}>
                Batal
              </Button>
              <Button onClick={handleCreateKR} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Edit KR Modal */}
      {showEditKRModal && editingKR && (
        <Drawer
          title="Edit Key Result"
          onClose={() => {
            setShowEditKRModal(false);
            setEditingKR(null);
          }}>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Nama Key Result
              </label>
              <Input
                value={editingKR.name}
                onChange={(v) => setEditingKR({ ...editingKR, name: v })}
                placeholder="Contoh: Meningkatkan penjualan produk X"
                autoFocus
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Leader
              </label>
              <button
                type="button"
                onClick={() => {
                  setLeaderTarget("edit");
                  setSelectedKRForLeader({ ...editingKR });
                  setShowLeaderModal(true);
                }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-gray-50"
                style={{ border: `1px solid ${C.line}`, color: editingKR.leader_id ? C.text : C.mute }}>
                {editingKR.leader_id
                  ? members.find(m => m.id === editingKR.leader_id)?.name || "Pilih leader"
                  : "Pilih leader"}
              </button>
              {editingKR.leader_id && (() => {
                const leader = members.find(m => m.id === editingKR.leader_id);
                return leader ? (
                  <div className="mt-2 flex items-center gap-2">
                    <Avatar user={leader} size={28} />
                    <div>
                      <div className="text-xs font-semibold" style={{ color: C.text }}>{leader.name}</div>
                      <div className="text-xs" style={{ color: C.mute }}>{leader.division_name || "No division"}</div>
                    </div>
                  </div>
                ) : null;
              })()}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Assignees
              </label>
              <button
                onClick={() => {
                  setAssigneeTarget("edit");
                  setSelectedKRForAssignee({ ...editingKR });
                  setShowAssigneeModal(true);
                }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-gray-50"
                style={{ border: `1px solid ${C.line}`, color: C.text }}>
                {(editingKR.assignee_ids || []).length === 0
                  ? "Pilih assignees..."
                  : `${(editingKR.assignee_ids || []).length} anggota dipilih`}
              </button>
              {(editingKR.assignee_ids || []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {(editingKR.assignee_ids || []).map((id) => {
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
                value={editingKR.start_date || ""}
                onChange={(v) => {
                  setEditingKR((prev) => ({ ...prev, start_date: v }));
                  if (v) setTanggalKurang((k) => (k === "edit" ? null : k));
                }}
                style={tanggalKurang === "edit" && !editingKR.start_date ? { borderColor: C.red } : undefined}
              />
              {tanggalKurang === "edit" && !editingKR.start_date && (
                <p className="mt-1 text-[11px]" style={{ color: C.red }}>Wajib diisi</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tanggal Selesai
              </label>
              <Input
                type="date"
                value={editingKR.due_date || ""}
                onChange={(v) => {
                  setEditingKR((prev) => ({ ...prev, due_date: v }));
                  if (v) setTanggalKurang((k) => (k === "edit" ? null : k));
                }}
                style={tanggalKurang === "edit" && !editingKR.due_date ? { borderColor: C.red } : undefined}
              />
              {tanggalKurang === "edit" && !editingKR.due_date && (
                <p className="mt-1 text-[11px]" style={{ color: C.red }}>Wajib diisi</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Bobot
              </label>
              <NumberInput
               
                min="1"
                max="5"
                value={editingKR.bobot}
                onChange={(v) => {
                  const val = parseFloat(v) || 1;
                  setEditingKR({ ...editingKR, bobot: Math.min(5, Math.max(1, val)) });
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Tipe OKR
              </label>
              <Select
                value={tipeNormal(editingKR.tipe_okr)}
                onChange={(v) => setEditingKR({ ...editingKR, tipe_okr: v })}
                options={TIPE_OKR.map((t) => ({ value: t.id, label: t.label }))}
              />
            </div>
            {(["Kuantitas", "%progress", "%check", "waktu", "1 Atau 0"].includes(tipeNormal(editingKR.tipe_okr))) && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Capping Point (batas maksimum capaian)
                </label>
                <Select
                  value={editingKR.capping_point || "unlimited"}
                  onChange={(v) => setEditingKR({ ...editingKR, capping_point: v })}
                  options={(config?.okr?.capping_options || []).map((c) => ({ value: c, label: c }))}
                />
              </div>
            )}
            {editingKR.tipe_okr === "waktu" && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Deadline (hari)
                </label>
                <NumberInput
                  value={editingKR.durasi_hari ?? 0}
                  onChange={(v) => setEditingKR({ ...editingKR, durasi_hari: v })}
                />
              </div>
            )}
            {editingKR.tipe_okr === "%check" && (
              <ChecklistEditor
                items={editingKR.checklist}
                onChange={(checklist) => setEditingKR({ ...editingKR, checklist })}
              />
            )}
            {editingKR.tipe_okr !== "waktu" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Target (QTY){editingKR.tipe_okr === "1 Atau 0" ? " — maksimal 1" : ""}
                </label>
                <NumberInput
                  izinkanMinus
                  max={editingKR.tipe_okr === "1 Atau 0" ? 1 : undefined}
                  value={editingKR.qty_target}
                  onChange={(v) =>
                    setEditingKR((prev) => ({
                      ...prev,
                      qty_target:
                        prev.tipe_okr === "1 Atau 0" ? Math.min(1, Math.max(0, Number(v) || 0)) : v,
                    }))
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                  Target W2 (Minggu 2) — opsional
                </label>
                <NumberInput
                  min={0}
                  value={editingKR.qty_target_w2 ?? 0}
                  onChange={(v) =>
                    setEditingKR((prev) => ({ ...prev, qty_target_w2: Number(v) || 0 }))
                  }
                />
              </div>
            </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                {editingKR.tipe_okr === "waktu"
                  ? "Realisasi Penyelesaian (Hari)"
                  : `Result (QTY)${editingKR.tipe_okr === "1 Atau 0" ? " — 0 atau 1" : ""}`}
              </label>
              <NumberInput
                max={editingKR.tipe_okr === "1 Atau 0" ? 1 : undefined}
                value={editingKR.qty_result ?? 0}
                onChange={(v) =>
                  setEditingKR({
                    ...editingKR,
                    qty_result: editingKR.tipe_okr === "1 Atau 0" ? Math.min(1, Number(v) || 0) : v,
                  })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Monitoring Status
              </label>
              <Select
                value={editingKR.monitoring}
                onChange={(v) => setEditingKR({ ...editingKR, monitoring: v })}
                options={(config?.okr?.monitoring_status || []).map((s) => ({ value: s.value, label: s.label }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                Approval Status
              </label>
              <Select
                value={editingKR.approval_status}
                onChange={(v) => setEditingKR({ ...editingKR, approval_status: v })}
                options={(config?.okr?.approval_status || []).map((s) => ({ value: s.value, label: s.label }))}
              />
            </div>
            <div className="col-span-2 flex justify-end gap-2 pt-4">
              <Button
                variant="secondary"
                onClick={() => {
                  setShowEditKRModal(false);
                  setEditingKR(null);
                }}
                disabled={saving}>
                Batal
              </Button>
              <Button onClick={() => handleUpdateKR(editingKR)} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Leader Selection Modal */}
      {showLeaderModal && selectedKRForLeader && (
        <Drawer
          title="Pilih Leader"
          onClose={() => {
            setShowLeaderModal(false);
            setSelectedKRForLeader(null);
            setLeaderSearch("");
          }}>
          <div className="space-y-3">
            <div className="text-sm" style={{ color: C.mute }}>
              Pilih satu anggota sebagai leader untuk Key Result ini.
            </div>
            <div>
              <Input
                value={leaderSearch}
                onChange={(v) => setLeaderSearch(v)}
                placeholder="Cari nama anggota..."
                autoFocus
              />
            </div>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {(() => {
                const filteredMembers = members
                  .filter(m => !m.is_bot)
                  .filter(m => {
                    if (!leaderSearch) return true;
                    const search = leaderSearch.toLowerCase();
                    return m.name.toLowerCase().includes(search) ||
                           (m.division_name || "").toLowerCase().includes(search);
                  });

                if (filteredMembers.length === 0) {
                  return (
                    <div className="py-8 text-center text-sm" style={{ color: C.mute }}>
                      Tidak ada anggota yang sesuai dengan pencarian "{leaderSearch}"
                    </div>
                  );
                }

                return filteredMembers.map((m) => {
                  const isSelected = selectedKRForLeader.leader_id === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        if (leaderTarget === "edit") {
                          setEditingKR((prev) => (prev ? { ...prev, leader_id: m.id } : prev));
                        } else if (leaderTarget === "edit-obj") {
                          setEditingObjective((prev) => (prev ? { ...prev, leader_id: m.id } : prev));
                        } else if (leaderTarget === "new-obj") {
                          setNewObjective((prev) => ({ ...prev, leader_id: m.id }));
                        } else {
                          setNewKR((prev) => ({ ...prev, leader_id: m.id }));
                        }
                        setSelectedKRForLeader({ ...selectedKRForLeader, leader_id: m.id });
                        setShowLeaderModal(false);
                        setSelectedKRForLeader(null);
                        setLeaderSearch("");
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
                });
              })()}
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
              Pilih satu atau lebih anggota sebagai assignee.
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
              {(() => {
                const filteredMembers = members
                  .filter(m => !m.is_bot)
                  .filter(m => {
                    if (!assigneeSearch) return true;
                    const search = assigneeSearch.toLowerCase();
                    return m.name.toLowerCase().includes(search) ||
                           (m.division_name || "").toLowerCase().includes(search);
                  });

                if (filteredMembers.length === 0) {
                  return (
                    <div className="py-8 text-center text-sm" style={{ color: C.mute }}>
                      Tidak ada anggota yang sesuai dengan pencarian "{assigneeSearch}"
                    </div>
                  );
                }

                return filteredMembers.map((m) => {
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
                        } else if (assigneeTarget === "edit-obj") {
                          setEditingObjective((prev) => (prev ? { ...prev, assignee_ids: newIds } : prev));
                        } else if (assigneeTarget === "new-obj") {
                          setNewObjective((prev) => ({ ...prev, assignee_ids: newIds }));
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
                });
              })()}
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
