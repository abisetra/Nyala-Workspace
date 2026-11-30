/**
 * Halaman utama pasca-login: "Tugas Saya" (#tugas-saya).
 * Full fitur:
 * - Banner Perlu Perhatian (tugas terlambat/hari ini, agenda hari ini, KR PROBLEM)
 * - Agenda mendatang (sinkron dengan Kalender)
 * - Daftar Tugas Saya lintas workspace + tautan KR (Initiatives) + Subtugas berjenjang
 * - Nilai Performa Saya + tier badge + teks konsekuensi/reward
 * - Key Result Saya + hitungan Initiatives + Check-in Mingguan M1–M4 + tambah Initiative langsung
 * - Kinerja Tugas bulanan + 7 Hari Terakhir
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Target,
  Clock,
  MapPin,
  ArrowUpRight,
  Check,
  ExternalLink,
  X,
  CornerDownRight,
  ListChecks,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TInput, TTextarea, TSelect, TDrawer } from "../ui/kit.jsx";
import { DatePicker } from "../components/DatePicker.jsx";
import { AgendaModal } from "../components/AgendaModal.jsx";
import { formatPersen } from "../lib/rupiah.js";
import { monitoringMeta } from "../ui/monitoring.js";
import { showError, showSuccess } from "../utils/alert.js";

const BULAN_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const BULAN_PENUH = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function formatTanggalSingkat(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${BULAN_ID[m - 1]}`;
}

function formatTanggalLengkap(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${BULAN_PENUH[m - 1]} ${y}`;
}

const STATUS_TUGAS = [
  { id: "todo", label: "Belum Mulai" },
  { id: "in_progress", label: "Dikerjakan" },
  { id: "review", label: "Ditinjau" },
  { id: "blocked", label: "Tertahan" },
  { id: "done", label: "Selesai" },
];

const PRIORITAS_TUGAS = [
  { id: "low", label: "Rendah" },
  { id: "medium", label: "Sedang" },
  { id: "high", label: "Tinggi" },
  { id: "urgent", label: "Mendesak" },
];

const MONITORING_OPTS = [
  "kick off",
  "on track",
  "problem",
  "for review",
  "tertinggal",
  "sucsess!",
  "postponed",
];

export function TugasSayaPage({ t, currentUser, onNavigate, onOpenWorkspace }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tampilSelesai, setTampilSelesai] = useState(false);

  // Modal & Drawer states
  const [modalAgenda, setModalAgenda] = useState(null);
  const [modalTugasBaru, setModalTugasBaru] = useState(false);
  const [drawerTask, setDrawerTask] = useState(null);
  const [drawerKr, setDrawerKr] = useState(null);

  // Form state: Tugas baru
  const [formTask, setFormTask] = useState({
    name: "",
    workspace_id: "",
    list_id: "",
    due_date: "",
    priority: "medium",
    kr_id: "",
    description: "",
  });
  const [busyTask, setBusyTask] = useState(false);

  // Form state: Edit task drawer + Subtugas
  const [editTask, setEditTask] = useState(null);
  const [savingTask, setSavingTask] = useState(false);
  const [subtasks, setSubtasks] = useState([]);
  const [loadingSubtasks, setLoadingSubtasks] = useState(false);
  const [newSubtaskName, setNewSubtaskName] = useState("");
  const [addingSubtask, setAddingSubtask] = useState(false);

  // Form state: KR Detail + Check-in Mingguan (M1–M4) + Initiatives
  const [krDetail, setKrDetail] = useState(null);
  const [loadingKrDetail, setLoadingKrDetail] = useState(false);
  const [checkinForm, setCheckinForm] = useState({
    week: 1,
    qty_result: 0,
    monitoring: "on track",
    note: "",
  });
  const [savingCheckin, setSavingCheckin] = useState(false);
  const [initForm, setInitForm] = useState({
    name: "",
    workspace_id: "",
    list_id: "",
    due_date: "",
  });
  const [addingInit, setAddingInit] = useState(false);

  const muat = useCallback(async () => {
    try {
      const res = await api.getSaya();
      setData(res);
    } catch (e) {
      showError("Gagal memuat Tugas Saya: " + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const today = data?.today || new Date().toISOString().slice(0, 10);
  const workspacesLists = data?.workspaces_lists || [];
  const tasks = data?.tasks || [];
  const agendas = data?.agendas || [];
  const keyResults = data?.key_results || [];
  const activeKrs = data?.active_krs || [];
  const performance = data?.performance || null;
  const taskMetrics = data?.task_metrics || {
    month_total: 0,
    month_done: 0,
    completion_rate: 0,
    ontime_eligible: 0,
    ontime_done: 0,
    ontime_rate: 0,
    done_last_7_days: 0,
    active_count: 0,
  };

  // Kelompokkan tugas berdasarkan tenggat
  const kelompokTugas = useMemo(() => {
    const terlambat = [];
    const hariIni = [];
    const mendatang = [];
    const tanpaTenggat = [];
    const selesai = [];

    for (const item of tasks) {
      if (item.status === "done") {
        selesai.push(item);
        continue;
      }
      if (!item.due_date) {
        tanpaTenggat.push(item);
      } else if (item.due_date < today) {
        terlambat.push(item);
      } else if (item.due_date === today) {
        hariIni.push(item);
      } else {
        mendatang.push(item);
      }
    }
    return { terlambat, hariIni, mendatang, tanpaTenggat, selesai };
  }, [tasks, today]);

  const krProblem = useMemo(
    () => keyResults.filter((k) => String(k.monitoring || "").toLowerCase() === "problem"),
    [keyResults]
  );

  const agendaHariIni = useMemo(
    () =>
      agendas.filter(
        (a) => a.start_date <= today && (a.end_date || a.start_date) >= today
      ),
    [agendas, today]
  );

  const tugasPerluPerhatian = [...kelompokTugas.terlambat, ...kelompokTugas.hariIni];
  const adaPerhatian =
    tugasPerluPerhatian.length > 0 || krProblem.length > 0 || agendaHariIni.length > 0;

  async function toggleSelesaiTask(task, e) {
    e?.stopPropagation();
    const nextStatus = task.status === "done" ? "todo" : "done";
    try {
      await api.updatePMTask(task.id, { status: nextStatus });
      muat();
      if (drawerTask && drawerTask.id === task.id) {
        setEditTask((p) => (p ? { ...p, status: nextStatus } : p));
      }
    } catch (err) {
      showError("Gagal memperbarui status tugas: " + err.message);
    }
  }

  function bukaModalTugasBaru() {
    const firstWs = workspacesLists.find((w) => w.lists && w.lists.length > 0) || workspacesLists[0];
    setFormTask({
      name: "",
      workspace_id: firstWs?.id || "",
      list_id: firstWs?.lists?.[0]?.id || "",
      due_date: today,
      priority: "medium",
      kr_id: "",
      description: "",
    });
    setModalTugasBaru(true);
  }

  async function simpanTugasBaru(e) {
    e.preventDefault();
    if (!formTask.name.trim()) return showError("Judul tugas wajib diisi");
    if (!formTask.list_id) return showError("Pilih Workspace dan List terlebih dahulu");
    try {
      setBusyTask(true);
      await api.createPMTask(formTask.list_id, {
        name: formTask.name.trim(),
        description: formTask.description.trim() || null,
        due_date: formTask.due_date || null,
        priority: formTask.priority || "medium",
        kr_id: formTask.kr_id || null,
        assignee_id: currentUser?.id,
        assignee_ids: currentUser?.id ? [currentUser.id] : [],
      });
      setModalTugasBaru(false);
      showSuccess("Tugas ditambahkan");
      muat();
    } catch (err) {
      showError("Gagal membuat tugas: " + err.message);
    } finally {
      setBusyTask(false);
    }
  }

  async function muatSubtugas(taskId) {
    try {
      setLoadingSubtasks(true);
      const list = await api.getTaskSubtasks(taskId);
      setSubtasks(Array.isArray(list) ? list : []);
    } catch {
      setSubtasks([]);
    } finally {
      setLoadingSubtasks(false);
    }
  }

  function bukaDrawerTask(task) {
    setDrawerTask(task);
    setEditTask({
      name: task.name || "",
      status: task.status || "todo",
      priority: task.priority || "medium",
      start_date: task.start_date || "",
      due_date: task.due_date || "",
      kr_id: task.kr_id || "",
      description: task.description || "",
    });
    setNewSubtaskName("");
    muatSubtugas(task.id);
  }

  async function simpanEditTask(e) {
    e.preventDefault();
    if (!drawerTask || !editTask?.name?.trim()) return;
    try {
      setSavingTask(true);
      await api.updatePMTask(drawerTask.id, {
        name: editTask.name.trim(),
        status: editTask.status,
        priority: editTask.priority,
        start_date: editTask.start_date || null,
        due_date: editTask.due_date || null,
        kr_id: editTask.kr_id || null,
        description: editTask.description || "",
      });
      showSuccess("Tugas diperbarui");
      setDrawerTask(null);
      muat();
    } catch (err) {
      showError("Gagal menyimpan tugas: " + err.message);
    } finally {
      setSavingTask(false);
    }
  }

  async function tambahSubtugas(e) {
    e?.preventDefault();
    if (!drawerTask || !newSubtaskName.trim()) return;
    try {
      setAddingSubtask(true);
      await api.createTaskSubtask(drawerTask.id, {
        name: newSubtaskName.trim(),
        assignee_ids: currentUser?.id ? [currentUser.id] : [],
      });
      setNewSubtaskName("");
      await muatSubtugas(drawerTask.id);
      muat();
    } catch (err) {
      showError("Gagal menambah subtugas: " + err.message);
    } finally {
      setAddingSubtask(false);
    }
  }

  async function toggleSubtask(sub) {
    const nextStatus = sub.status === "done" ? "todo" : "done";
    try {
      await api.updatePMTask(sub.id, { status: nextStatus });
      await muatSubtugas(drawerTask.id);
      muat();
    } catch (err) {
      showError("Gagal mengubah status subtugas: " + err.message);
    }
  }

  async function muatKrDetail(krId, fallbackKr = null) {
    try {
      setLoadingKrDetail(true);
      const det = await api.getKrDetail(krId);
      setKrDetail(det);
      const cks = det?.checkins || [];
      // Pilih minggu berikutnya yang belum di-check-in (1..4), atau minggu terakhir (4)
      const existingWeeks = new Set(cks.map((c) => Number(c.week)));
      const nextWeek = [1, 2, 3, 4].find((w) => !existingWeeks.has(w)) || 4;
      const matched = cks.find((c) => Number(c.week) === nextWeek);
      setCheckinForm({
        week: nextWeek,
        qty_result: matched ? matched.qty_result : det?.kr?.qty_result ?? fallbackKr?.qty_result ?? 0,
        monitoring: matched ? matched.monitoring : det?.kr?.monitoring || fallbackKr?.monitoring || "on track",
        note: matched ? matched.note || "" : "",
      });
    } catch (err) {
      showError("Gagal memuat detail Key Result: " + err.message);
    } finally {
      setLoadingKrDetail(false);
    }
  }

  function bukaDrawerKr(kr) {
    setDrawerKr(kr);
    setKrDetail(null);
    const firstWs = workspacesLists.find((w) => w.lists && w.lists.length > 0) || workspacesLists[0];
    setInitForm({
      name: "",
      workspace_id: firstWs?.id || "",
      list_id: firstWs?.lists?.[0]?.id || "",
      due_date: today,
    });
    muatKrDetail(kr.id, kr);
  }

  function pilihMingguCheckin(week) {
    const matched = (krDetail?.checkins || []).find((c) => Number(c.week) === week);
    setCheckinForm({
      week,
      qty_result: matched ? matched.qty_result : krDetail?.kr?.qty_result ?? drawerKr?.qty_result ?? 0,
      monitoring: matched ? matched.monitoring : krDetail?.kr?.monitoring || drawerKr?.monitoring || "on track",
      note: matched ? matched.note || "" : "",
    });
  }

  async function simpanCheckin(e) {
    e.preventDefault();
    if (!drawerKr) return;
    try {
      setSavingCheckin(true);
      await api.saveKrCheckin(drawerKr.id, {
        week: Number(checkinForm.week),
        qty_result: Number(checkinForm.qty_result) || 0,
        monitoring: checkinForm.monitoring,
        note: checkinForm.note,
      });
      showSuccess(`Check-in M${checkinForm.week} tersimpan`);
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal menyimpan check-in: " + err.message);
    } finally {
      setSavingCheckin(false);
    }
  }

  async function tambahInitiative(e) {
    e.preventDefault();
    if (!drawerKr || !initForm.name.trim()) return;
    if (!initForm.list_id) return showError("Pilih Workspace & List terlebih dahulu");
    try {
      setAddingInit(true);
      await api.createPMTask(initForm.list_id, {
        name: initForm.name.trim(),
        due_date: initForm.due_date || null,
        priority: "medium",
        kr_id: drawerKr.id,
        assignee_id: currentUser?.id,
        assignee_ids: currentUser?.id ? [currentUser.id] : [],
      });
      setInitForm((p) => ({ ...p, name: "" }));
      showSuccess("Initiative ditambahkan");
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal menambah initiative: " + err.message);
    } finally {
      setAddingInit(false);
    }
  }

  async function toggleInitiativeDone(ini) {
    const nextStatus = ini.status === "done" ? "todo" : "done";
    try {
      await api.updatePMTask(ini.id, { status: nextStatus });
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal mengubah status initiative: " + err.message);
    }
  }

  const namaPendek = currentUser?.short || String(currentUser?.name || "Saya").split(" ")[0];
  const labelPeriode = data?.period
    ? `${data.period.name}${String(data.period.name || "").includes(String(data.period.year)) ? "" : " " + data.period.year}`
    : "Periode Aktif";

  const selectedWsObj = workspacesLists.find((w) => w.id === formTask.workspace_id);
  const listsForWs = selectedWsObj?.lists || [];
  const initWsObj = workspacesLists.find((w) => w.id === initForm.workspace_id);
  const initListsForWs = initWsObj?.lists || [];

  const renderTaskRow = (item) => {
    const done = item.status === "done";
    const overdue = !done && item.due_date && item.due_date < today;
    const isToday = !done && item.due_date === today;
    const subTotal = Number(item.subtask_total || 0);
    const subDone = Number(item.subtask_done || 0);

    return (
      <div
        key={item.id}
        onClick={() => bukaDrawerTask(item)}
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          padding: "10px 14px",
          borderTop: `1px solid ${t.border}`,
          cursor: "pointer",
          transition: "background 0.12s",
          opacity: done ? 0.65 : 1,
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = t.subtle)}
        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
      >
        <button
          type="button"
          aria-label="Tandai selesai"
          onClick={(e) => toggleSelesaiTask(item, e)}
          style={{
            marginTop: 2,
            width: 18,
            height: 18,
            borderRadius: 5,
            border: `1.5px solid ${done ? "#16A34A" : t.borderStrong}`,
            background: done ? "#16A34A" : "transparent",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          {done && <Check size={12} strokeWidth={3} />}
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 13.5,
              fontWeight: 600,
              color: t.text,
              textDecoration: done ? "line-through" : "none",
              wordBreak: "break-word",
            }}
          >
            {item.name}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 3, fontSize: 11.5, color: t.textMuted }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 99,
                  background: item.workspace_color || t.accent,
                }}
              />
              {item.workspace_name}
            </span>
            {item.list_name && (
              <>
                <span>·</span>
                <span>{item.list_name}</span>
              </>
            )}
            {subTotal > 0 && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  padding: "1px 6px",
                  borderRadius: 99,
                  background: t.subtle,
                  border: `1px solid ${t.border}`,
                  fontSize: 10.5,
                  fontWeight: 600,
                  color: t.textSecondary,
                }}
              >
                <ListChecks size={10} /> {subDone}/{subTotal} subtugas
              </span>
            )}
            {item.parent_id && item.parent_name && (
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  const parentTask = tasks.find((x) => x.id === item.parent_id);
                  if (parentTask) bukaDrawerTask(parentTask);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  color: t.textSecondary,
                  fontSize: 11,
                }}
              >
                <CornerDownRight size={11} /> subtugas dari <strong style={{ color: t.text }}>{item.parent_name}</strong>
              </span>
            )}
          </div>

          {item.kr_name && (
            <div style={{ marginTop: 4 }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  color: t.accent,
                  background: t.accentSoft,
                  padding: "2px 7px",
                  borderRadius: 6,
                }}
              >
                <Target size={10} /> KR · {item.kr_name}
              </span>
            </div>
          )}
        </div>

        {item.due_date && (
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              padding: "3px 8px",
              borderRadius: 99,
              whiteSpace: "nowrap",
              background: overdue
                ? t.mode === "dark" ? "rgba(220,38,38,0.2)" : "#FEE2E2"
                : isToday
                ? t.mode === "dark" ? "rgba(217,119,6,0.2)" : "#FEF3C7"
                : t.subtle,
              color: overdue ? "#DC2626" : isToday ? "#B45309" : t.textSecondary,
            }}
          >
            {formatTanggalSingkat(item.due_date)}
          </span>
        )}
      </div>
    );
  };

  if (loading && !data) {
    return (
      <div style={{ padding: 24, color: t.textMuted, fontSize: 13 }}>
        Memuat Tugas Saya…
      </div>
    );
  }

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", maxWidth: 1360, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
      {/* HEADER */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: t.textMuted, marginBottom: 2 }}>
            {formatTanggalLengkap(today)}
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: t.text, letterSpacing: "-0.02em" }}>
            Tugas {namaPendek}
          </h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <TButton
            t={t}
            size="sm"
            variant="default"
            onClick={() => setModalAgenda({ agenda: null, defaultDate: today })}
          >
            <Calendar size={14} /> + Agenda
          </TButton>
          <TButton
            t={t}
            size="sm"
            variant="primary"
            onClick={bukaModalTugasBaru}
            disabled={workspacesLists.length === 0}
            title={workspacesLists.length === 0 ? "Buat workspace terlebih dahulu di menu Workspaces" : "Tambah tugas baru"}
            style={{ boxShadow: "none" }}
          >
            <Plus size={14} /> Tugas baru
          </TButton>
        </div>
      </div>

      {/* BANNER PERLU PERHATIAN */}
      {adaPerhatian && (
        <TCard t={t} style={{ padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: t.text, marginBottom: 10 }}>
            <AlertTriangle size={14} color="#D97706" />
            <span>Perlu perhatian</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            {tugasPerluPerhatian.length > 0 && (
              <div
                style={{
                  borderLeft: "3px solid #D97706",
                  background: t.mode === "dark" ? "rgba(217,119,6,0.12)" : "#FFFBEB",
                  borderRadius: t.radius.md,
                  padding: "10px 12px",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: t.mode === "dark" ? "#FBBF24" : "#92400E", marginBottom: 6 }}>
                  {kelompokTugas.terlambat.length > 0
                    ? `${kelompokTugas.terlambat.length} tugas terlambat`
                    : ""}
                  {kelompokTugas.terlambat.length > 0 && kelompokTugas.hariIni.length > 0 ? " · " : ""}
                  {kelompokTugas.hariIni.length > 0
                    ? `${kelompokTugas.hariIni.length} bertenggat hari ini`
                    : ""}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {tugasPerluPerhatian.slice(0, 3).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => bukaDrawerTask(item)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        border: 0,
                        background: "transparent",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: t.text,
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                      <span style={{ fontSize: 11, color: item.due_date < today ? "#DC2626" : "#B45309", flexShrink: 0 }}>
                        {formatTanggalSingkat(item.due_date)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {agendaHariIni.length > 0 && (
              <div
                style={{
                  borderLeft: `3px solid ${t.accent}`,
                  background: t.accentSoft,
                  borderRadius: t.radius.md,
                  padding: "10px 12px",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: t.accent, marginBottom: 6 }}>
                  {agendaHariIni.length} agenda hari ini
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {agendaHariIni.slice(0, 3).map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => setModalAgenda({ agenda: ag, defaultDate: ag.start_date })}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        border: 0,
                        background: "transparent",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: t.text,
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ag.title}</span>
                      {ag.start_time && (
                        <span style={{ fontSize: 11, color: t.accent, flexShrink: 0 }}>{ag.start_time}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {krProblem.length > 0 && (
              <div
                style={{
                  borderLeft: "3px solid #DC2626",
                  background: t.mode === "dark" ? "rgba(220,38,38,0.14)" : "#FEF2F2",
                  borderRadius: t.radius.md,
                  padding: "10px 12px",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: t.mode === "dark" ? "#FCA5A5" : "#B91C1C", marginBottom: 6 }}>
                  {krProblem.length} Key Result berstatus PROBLEM
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {krProblem.slice(0, 3).map((kr) => (
                    <button
                      key={kr.id}
                      type="button"
                      onClick={() => bukaDrawerKr(kr)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        border: 0,
                        background: "transparent",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: t.text,
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{kr.name}</span>
                      <span style={{ fontSize: 11, color: "#DC2626", flexShrink: 0 }}>
                        {formatPersen(kr.percent_final)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </TCard>
      )}

      {/* GRID 2 KOLOM UTAMA */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: 16,
          alignItems: "start",
        }}
      >
        {/* KOLOM KIRI: AGENDA + DAFTAR TUGAS */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          {/* KARTU AGENDA SAYA */}
          <TCard t={t} style={{ overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Calendar size={15} color={t.accent} />
                <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Agenda mendatang</span>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>{agendas.length} jadwal</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.("kalender")}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.accent,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                }}
              >
                Buka Kalender <ArrowUpRight size={13} />
              </button>
            </div>

            {agendas.length === 0 ? (
              <div style={{ padding: "14px 16px 18px", borderTop: `1px solid ${t.border}`, fontSize: 12.5, color: t.textMuted, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <span>Belum ada agenda dalam 14 hari ke depan.</span>
                <TButton t={t} size="sm" variant="default" onClick={() => setModalAgenda({ agenda: null, defaultDate: today })}>
                  + Buat Agenda
                </TButton>
              </div>
            ) : (
              <div>
                {agendas.slice(0, 6).map((ag) => {
                  const isToday = ag.start_date <= today && (ag.end_date || ag.start_date) >= today;
                  return (
                    <div
                      key={ag.id}
                      onClick={() => setModalAgenda({ agenda: ag, defaultDate: ag.start_date })}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 10,
                        padding: "10px 14px",
                        borderTop: `1px solid ${t.border}`,
                        cursor: "pointer",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = t.subtle)}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <span
                        style={{
                          width: 4,
                          alignSelf: "stretch",
                          minHeight: 32,
                          borderRadius: 99,
                          background: ag.color || t.accent,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: t.text }}>{ag.title}</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 3, fontSize: 11.5, color: t.textMuted }}>
                          {ag.start_time && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <Clock size={11} /> {ag.start_time}
                              {ag.end_time ? `–${ag.end_time}` : ""}
                            </span>
                          )}
                          {ag.location && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <MapPin size={11} /> {ag.location}
                            </span>
                          )}
                          {ag.scope === "all" && (
                            <span style={{ padding: "1px 6px", borderRadius: 99, background: t.accentSoft, color: t.accent, fontSize: 10.5, fontWeight: 600 }}>
                              Semua tim
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          padding: "3px 8px",
                          borderRadius: 99,
                          whiteSpace: "nowrap",
                          background: isToday ? t.accentSoft : t.subtle,
                          color: isToday ? t.accent : t.textSecondary,
                        }}
                      >
                        {isToday ? "Hari ini" : formatTanggalSingkat(ag.start_date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </TCard>

          {/* KELOMPOK TUGAS: TERLAMBAT */}
          {kelompokTugas.terlambat.length > 0 && (
            <TCard t={t} style={{ overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: "#DC2626" }}>Terlambat</span>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.terlambat.length} tugas</span>
              </div>
              {kelompokTugas.terlambat.map(renderTaskRow)}
            </TCard>
          )}

          {/* KELOMPOK TUGAS: HARI INI */}
          <TCard t={t} style={{ overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
              <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Hari ini</span>
              <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.hariIni.length} tugas</span>
            </div>
            {kelompokTugas.hariIni.length === 0 ? (
              <div style={{ padding: "14px 16px", borderTop: `1px solid ${t.border}`, fontSize: 12.5, color: t.textMuted }}>
                Tidak ada tugas bertenggat hari ini.
              </div>
            ) : (
              kelompokTugas.hariIni.map(renderTaskRow)
            )}
          </TCard>

          {/* KELOMPOK TUGAS: MENDATANG */}
          {kelompokTugas.mendatang.length > 0 && (
            <TCard t={t} style={{ overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Mendatang</span>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.mendatang.length} tugas</span>
              </div>
              {kelompokTugas.mendatang.map(renderTaskRow)}
            </TCard>
          )}

          {/* KELOMPOK TUGAS: TANPA TENGGAT */}
          {kelompokTugas.tanpaTenggat.length > 0 && (
            <TCard t={t} style={{ overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Tanpa tenggat</span>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.tanpaTenggat.length} tugas</span>
              </div>
              {kelompokTugas.tanpaTenggat.map(renderTaskRow)}
            </TCard>
          )}

          {/* TUGAS SELESAI */}
          {kelompokTugas.selesai.length > 0 && (
            <TCard t={t} style={{ overflow: "hidden" }}>
              <button
                type="button"
                onClick={() => setTampilSelesai((v) => !v)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "11px 14px",
                  border: 0,
                  background: "transparent",
                  cursor: "pointer",
                  color: t.textSecondary,
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 700 }}>Selesai ({kelompokTugas.selesai.length})</span>
                <span style={{ fontSize: 11.5, color: t.accent, fontWeight: 600 }}>
                  {tampilSelesai ? "Sembunyikan" : "Tampilkan"}
                </span>
              </button>
              {tampilSelesai && kelompokTugas.selesai.slice(0, 15).map(renderTaskRow)}
            </TCard>
          )}
        </div>

        {/* KOLOM KANAN: PERFORMA, KEY RESULT, KINERJA TUGAS, 7 HARI */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          {/* NILAI PERFORMA SAYA */}
          <TCard t={t} style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: t.textSecondary }}>
                Nilai performa saya · {labelPeriode}
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.("raport-okr")}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.accent,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                Raport <ArrowUpRight size={12} />
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 30, fontWeight: 800, color: t.text, letterSpacing: "-0.02em" }}>
                {formatPersen(performance?.performance_percent || 0)}
              </span>
              <span
                style={{
                  padding: "3px 10px",
                  borderRadius: 99,
                  fontSize: 11.5,
                  fontWeight: 700,
                  background: `${performance?.status_color || "#94A3B8"}20`,
                  color: performance?.status_color || t.textSecondary,
                }}
              >
                {performance?.status_label || "Belum dinilai"}
              </span>
            </div>
            {performance?.status_consequence && (
              <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 600, color: performance?.status_color || t.textSecondary }}>
                {performance.status_consequence}
              </div>
            )}
            {performance?.rank && (
              <div style={{ marginTop: 4, fontSize: 12, color: t.textMuted }}>
                Peringkat <strong style={{ color: t.text }}>#{performance.rank}</strong> dari {performance.total_ranked} karyawan dinilai
              </div>
            )}
          </TCard>

          {/* KEY RESULT SAYA */}
          <TCard t={t} style={{ overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Target size={14} color={t.accent} />
                <span style={{ fontSize: 13, fontWeight: 700, color: t.text }}>
                  Key Result saya · {labelPeriode}
                </span>
              </div>
              <span style={{ fontSize: 11.5, color: t.textMuted }}>{keyResults.length} KR</span>
            </div>

            {keyResults.length === 0 ? (
              <div style={{ padding: 16, fontSize: 12.5, color: t.textMuted }}>
                Belum ada Key Result yang ditugaskan kepada Anda pada periode ini.
              </div>
            ) : (
              <div>
                {keyResults.map((kr) => {
                  const pct = Math.min(100, Math.max(0, Number(kr.percent_final || 0)));
                  const mon = monitoringMeta(kr.monitoring);
                  const isProb = String(kr.monitoring || "").toLowerCase() === "problem";
                  const iniDone = Number(kr.initiatives_done || 0);
                  const iniTotal = Number(kr.initiatives_total || 0);
                  const ckCount = Number(kr.checkins_count || 0);

                  return (
                    <div
                      key={kr.id}
                      onClick={() => bukaDrawerKr(kr)}
                      style={{
                        padding: "11px 16px",
                        borderBottom: `1px solid ${t.border}`,
                        cursor: "pointer",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = t.subtle)}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: t.text, lineHeight: 1.35 }}>
                          {kr.name}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 800, color: t.text, flexShrink: 0 }}>
                          {formatPersen(kr.percent_final)}
                        </span>
                      </div>

                      <div style={{ height: 6, borderRadius: 99, background: t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB", overflow: "hidden", marginTop: 7 }}>
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 99,
                            background: isProb ? "#DC2626" : pct >= 95 ? "#16A34A" : t.accent,
                          }}
                        />
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: t.textMuted, flexWrap: "wrap" }}>
                          <span>Initiatives {iniDone}/{iniTotal}</span>
                          {kr.is_leader && (
                            <span style={{ color: t.accent, fontWeight: 700 }}>· Anda leader</span>
                          )}
                          {kr.monitoring && (
                            <span
                              style={{
                                padding: "1px 6px",
                                borderRadius: 99,
                                fontSize: 10.5,
                                fontWeight: 700,
                                background: isProb
                                  ? t.mode === "dark" ? "rgba(220,38,38,0.2)" : "#FEE2E2"
                                  : t.subtle,
                                color: isProb ? "#DC2626" : mon?.color || t.textSecondary,
                              }}
                            >
                              {mon?.label || kr.monitoring}
                            </span>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 99,
                            background: ckCount > 0 ? t.accentSoft : t.subtle,
                            color: ckCount > 0 ? t.accent : t.textSecondary,
                            border: `1px solid ${ckCount > 0 ? t.accent + "40" : t.border}`,
                          }}
                        >
                          Check-in {ckCount}/4
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ padding: "10px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => onNavigate?.("okr")}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.accent,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                Buka OKR Monitoring <ArrowUpRight size={13} />
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.("karyawan")}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.textSecondary,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Lihat Klasemen
              </button>
            </div>
          </TCard>

          {/* KINERJA TUGAS */}
          <TCard t={t} style={{ padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 12 }}>
              Kinerja tugas · {labelPeriode}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, color: t.textMuted }}>Penyelesaian tugas</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: t.text, marginTop: 2 }}>
                  {String(taskMetrics.completion_rate).replace(".", ",")}%
                </div>
                <div style={{ height: 6, borderRadius: 99, background: t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB", overflow: "hidden", margin: "6px 0" }}>
                  <div style={{ width: `${Math.min(100, taskMetrics.completion_rate)}%`, height: "100%", background: "#16A34A", borderRadius: 99 }} />
                </div>
                <div style={{ fontSize: 11, color: t.textMuted }}>
                  {taskMetrics.month_done} dari {taskMetrics.month_total} tugas selesai
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: t.textMuted }}>Ketepatan waktu</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: t.text, marginTop: 2 }}>
                  {String(taskMetrics.ontime_rate).replace(".", ",")}%
                </div>
                <div style={{ height: 6, borderRadius: 99, background: t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB", overflow: "hidden", margin: "6px 0" }}>
                  <div style={{ width: `${Math.min(100, taskMetrics.ontime_rate)}%`, height: "100%", background: "#2F5BEA", borderRadius: 99 }} />
                </div>
                <div style={{ fontSize: 11, color: t.textMuted }}>
                  {taskMetrics.ontime_done} dari {taskMetrics.ontime_eligible} bertenggat tepat waktu
                </div>
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: 11, color: t.textMuted, lineHeight: 1.45 }}>
              Dihitung dari tugas dan subtugas bertenggat di bulan ini (tanpa tenggat: yang dibuat bulan ini).
            </div>
          </TCard>

          {/* 7 HARI TERAKHIR */}
          <TCard t={t} style={{ padding: 16, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: t.textMuted }}>7 hari terakhir</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 4 }}>
                <span style={{ fontSize: 28, fontWeight: 800, color: t.text }}>
                  {taskMetrics.done_last_7_days}
                </span>
                <span style={{ fontSize: 13, color: t.textSecondary }}>tugas selesai</span>
              </div>
            </div>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: t.accentSoft,
                color: t.accent,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CheckCircle2 size={20} />
            </div>
          </TCard>
        </div>
      </div>

      {/* MODAL AGENDA */}
      {modalAgenda && (
        <AgendaModal
          t={t}
          agenda={modalAgenda.agenda}
          defaultDate={modalAgenda.defaultDate}
          currentUser={currentUser}
          onClose={() => setModalAgenda(null)}
          onSaved={muat}
        />
      )}

      {/* MODAL + TUGAS BARU */}
      {modalTugasBaru && (
        <div
          onClick={(e) => e.target === e.currentTarget && setModalTugasBaru(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 80,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 490,
              background: t.card,
              color: t.text,
              borderRadius: t.radius.lg,
              border: `1px solid ${t.border}`,
              boxShadow: "0 20px 50px rgba(0,0,0,0.22)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: `1px solid ${t.border}` }}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Tugas Baru</span>
              <button
                type="button"
                onClick={() => setModalTugasBaru(false)}
                style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={simpanTugasBaru} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  Judul Tugas *
                </label>
                <TInput
                  t={t}
                  value={formTask.name}
                  onChange={(e) => setFormTask((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Apa yang perlu diselesaikan?"
                  autoFocus
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Workspace *
                  </label>
                  <TSelect
                    t={t}
                    value={formTask.workspace_id}
                    onChange={(e) => {
                      const wsId = e.target.value;
                      const ws = workspacesLists.find((w) => w.id === wsId);
                      setFormTask((p) => ({ ...p, workspace_id: wsId, list_id: ws?.lists?.[0]?.id || "" }));
                    }}
                  >
                    {workspacesLists.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </TSelect>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    List *
                  </label>
                  <TSelect
                    t={t}
                    value={formTask.list_id}
                    onChange={(e) => setFormTask((p) => ({ ...p, list_id: e.target.value }))}
                  >
                    {listsForWs.length === 0 ? (
                      <option value="">(Belum ada list)</option>
                    ) : (
                      listsForWs.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.category_name ? `${l.category_name} / ${l.name}` : l.name}
                        </option>
                      ))
                    )}
                  </TSelect>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Tenggat
                  </label>
                  <DatePicker value={formTask.due_date} onChange={(v) => setFormTask((p) => ({ ...p, due_date: v }))} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Prioritas
                  </label>
                  <TSelect
                    t={t}
                    value={formTask.priority}
                    onChange={(e) => setFormTask((p) => ({ ...p, priority: e.target.value }))}
                  >
                    {PRIORITAS_TUGAS.map((pr) => (
                      <option key={pr.id} value={pr.id}>{pr.label}</option>
                    ))}
                  </TSelect>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  Tautkan ke Key Result (Initiatives)
                </label>
                <TSelect
                  t={t}
                  value={formTask.kr_id}
                  onChange={(e) => setFormTask((p) => ({ ...p, kr_id: e.target.value }))}
                >
                  <option value="">— Tidak ditautkan —</option>
                  {activeKrs.map((kr) => (
                    <option key={kr.id} value={kr.id}>
                      {kr.name}
                    </option>
                  ))}
                </TSelect>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  Deskripsi
                </label>
                <TTextarea
                  t={t}
                  rows={2}
                  value={formTask.description}
                  onChange={(e) => setFormTask((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Catatan tambahan (opsional)…"
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 6 }}>
                <TButton t={t} type="button" variant="ghost" onClick={() => setModalTugasBaru(false)}>
                  Batal
                </TButton>
                <TButton t={t} type="submit" variant="primary" disabled={busyTask || !formTask.list_id}>
                  {busyTask ? "Menyimpan…" : "Tambah Tugas"}
                </TButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DRAWER DETAIL & EDIT TUGAS + SUBTUGAS + TAUTAN KR */}
      {drawerTask && editTask && (
        <TDrawer
          t={t}
          open={Boolean(drawerTask)}
          onClose={() => setDrawerTask(null)}
          title={drawerTask.workspace_name ? `${drawerTask.workspace_name} · ${drawerTask.list_name || ""}` : "Detail Tugas"}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <form onSubmit={simpanEditTask} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  Judul Tugas
                </label>
                <TInput
                  t={t}
                  value={editTask.name}
                  onChange={(e) => setEditTask((p) => ({ ...p, name: e.target.value }))}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Status
                  </label>
                  <TSelect
                    t={t}
                    value={editTask.status}
                    onChange={(e) => setEditTask((p) => ({ ...p, status: e.target.value }))}
                  >
                    {STATUS_TUGAS.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </TSelect>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Prioritas
                  </label>
                  <TSelect
                    t={t}
                    value={editTask.priority}
                    onChange={(e) => setEditTask((p) => ({ ...p, priority: e.target.value }))}
                  >
                    {PRIORITAS_TUGAS.map((pr) => (
                      <option key={pr.id} value={pr.id}>{pr.label}</option>
                    ))}
                  </TSelect>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Tanggal Mulai
                  </label>
                  <DatePicker value={editTask.start_date} onChange={(v) => setEditTask((p) => ({ ...p, start_date: v }))} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Tenggat
                  </label>
                  <DatePicker value={editTask.due_date} onChange={(v) => setEditTask((p) => ({ ...p, due_date: v }))} />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  Key Result (Initiatives)
                </label>
                <TSelect
                  t={t}
                  value={editTask.kr_id}
                  onChange={(e) => setEditTask((p) => ({ ...p, kr_id: e.target.value }))}
                >
                  <option value="">— Tidak ditautkan —</option>
                  {activeKrs.map((kr) => (
                    <option key={kr.id} value={kr.id}>{kr.name}</option>
                  ))}
                </TSelect>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  Deskripsi
                </label>
                <TTextarea
                  t={t}
                  rows={3}
                  value={editTask.description}
                  onChange={(e) => setEditTask((p) => ({ ...p, description: e.target.value }))}
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 6 }}>
                <TButton
                  t={t}
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const wsId = drawerTask.workspace_id;
                    setDrawerTask(null);
                    onOpenWorkspace?.(wsId);
                  }}
                >
                  <ExternalLink size={13} /> Buka di Workspace
                </TButton>
                <TButton t={t} type="submit" variant="primary" disabled={savingTask}>
                  {savingTask ? "Menyimpan…" : "Simpan Perubahan"}
                </TButton>
              </div>
            </form>

            {/* SEKSI SUBTUGAS */}
            <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: t.text, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <ListChecks size={14} color={t.accent} /> Subtugas ({subtasks.filter((s) => s.status === "done").length}/{subtasks.length})
                </span>
              </div>

              {loadingSubtasks ? (
                <div style={{ fontSize: 12, color: t.textMuted }}>Memuat subtugas…</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                  {subtasks.map((sub) => {
                    const done = sub.status === "done";
                    return (
                      <div
                        key={sub.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 10px",
                          borderRadius: t.radius.sm,
                          background: t.subtle,
                          border: `1px solid ${t.border}`,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSubtask(sub)}
                          style={{
                            width: 17,
                            height: 17,
                            borderRadius: 4,
                            border: `1.5px solid ${done ? "#16A34A" : t.borderStrong}`,
                            background: done ? "#16A34A" : "transparent",
                            color: "#fff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          {done && <Check size={11} strokeWidth={3} />}
                        </button>
                        <span
                          style={{
                            flex: 1,
                            fontSize: 12.5,
                            fontWeight: 500,
                            color: done ? t.textMuted : t.text,
                            textDecoration: done ? "line-through" : "none",
                          }}
                        >
                          {sub.name}
                        </span>
                      </div>
                    );
                  })}
                  {subtasks.length === 0 && (
                    <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada subtugas.</div>
                  )}
                </div>
              )}

              <form onSubmit={tambahSubtugas} style={{ display: "flex", gap: 6 }}>
                <TInput
                  t={t}
                  value={newSubtaskName}
                  onChange={(e) => setNewSubtaskName(e.target.value)}
                  placeholder="+ Tambah subtugas baru…"
                  style={{ flex: 1 }}
                />
                <TButton t={t} type="submit" variant="ghost" disabled={addingSubtask || !newSubtaskName.trim()}>
                  Tambah
                </TButton>
              </form>
            </div>
          </div>
        </TDrawer>
      )}

      {/* DRAWER DETAIL KR + CHECK-IN MINGGUAN (M1–M4) + INITIATIVES */}
      {drawerKr && (
        <TDrawer
          t={t}
          open={Boolean(drawerKr)}
          onClose={() => setDrawerKr(null)}
          title="Detail Key Result & Check-in"
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Ringkasan KR */}
            <div style={{ padding: 12, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
              <div style={{ fontSize: 11, color: t.textMuted, marginBottom: 2 }}>
                {krDetail?.kr?.objective_name || drawerKr.objective_name}
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>
                {krDetail?.kr?.name || drawerKr.name}
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: t.textSecondary }}>
                <span>Bobot: <strong>{krDetail?.kr?.bobot ?? drawerKr.bobot}</strong></span>
                <span>Target: <strong>{krDetail?.kr?.qty_target ?? drawerKr.qty_target}</strong></span>
                <span>Result: <strong>{krDetail?.kr?.qty_result ?? drawerKr.qty_result}</strong></span>
                <span>Capaian: <strong style={{ color: t.accent }}>{formatPersen(krDetail?.kr?.percent_final ?? drawerKr.percent_final)}</strong></span>
              </div>
            </div>

            {/* CHECK-IN MINGGUAN M1–M4 */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 8 }}>
                Check-in Mingguan (M1–M4)
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 12 }}>
                {[1, 2, 3, 4].map((w) => {
                  const ck = (krDetail?.checkins || []).find((c) => Number(c.week) === w);
                  const active = Number(checkinForm.week) === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => pilihMingguCheckin(w)}
                      style={{
                        padding: "8px 6px",
                        borderRadius: t.radius.md,
                        border: `1.5px solid ${active ? t.accent : ck ? "#16A34A80" : t.border}`,
                        background: active ? t.accentSoft : ck ? (t.mode === "dark" ? "rgba(22,163,74,0.12)" : "#F0FDF4") : t.card,
                        cursor: "pointer",
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: active ? t.accent : t.text }}>
                        M{w}
                      </div>
                      <div style={{ fontSize: 10.5, color: ck ? "#16A34A" : t.textMuted, marginTop: 2, fontWeight: 600 }}>
                        {ck ? ck.qty_result : "Belum"}
                      </div>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={simpanCheckin} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: t.radius.md, border: `1px solid ${t.border}`, background: t.card }}>
                <div style={{ display: "grid", gridTemplateColumns: "90px 1fr 1fr", gap: 8 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                      Minggu
                    </label>
                    <TSelect
                      t={t}
                      value={checkinForm.week}
                      onChange={(e) => pilihMingguCheckin(Number(e.target.value))}
                    >
                      <option value={1}>M1</option>
                      <option value={2}>M2</option>
                      <option value={3}>M3</option>
                      <option value={4}>M4</option>
                    </TSelect>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                      Result terbaru
                    </label>
                    <TInput
                      t={t}
                      type="number"
                      step="any"
                      value={checkinForm.qty_result}
                      onChange={(e) => setCheckinForm((p) => ({ ...p, qty_result: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                      Monitoring
                    </label>
                    <TSelect
                      t={t}
                      value={checkinForm.monitoring}
                      onChange={(e) => setCheckinForm((p) => ({ ...p, monitoring: e.target.value }))}
                    >
                      {MONITORING_OPTS.map((m) => (
                        <option key={m} value={m}>{monitoringMeta(m)?.label || m}</option>
                      ))}
                    </TSelect>
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Catatan Check-in M{checkinForm.week}
                  </label>
                  <TTextarea
                    t={t}
                    rows={2}
                    value={checkinForm.note}
                    onChange={(e) => setCheckinForm((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Apa perkembangan atau kendala minggu ini?"
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <TButton t={t} type="submit" variant="primary" disabled={savingCheckin}>
                    {savingCheckin ? "Menyimpan…" : `Simpan Check-in M${checkinForm.week}`}
                  </TButton>
                </div>
              </form>

              {/* Riwayat Check-in */}
              {!loadingKrDetail && (krDetail?.checkins || []).length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
                  {(krDetail.checkins || []).map((ck) => (
                    <div
                      key={ck.id}
                      style={{
                        padding: "8px 10px",
                        borderRadius: t.radius.sm,
                        background: t.subtle,
                        border: `1px solid ${t.border}`,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: t.text }}>
                        <span>Minggu {ck.week} · Result: {ck.qty_result}</span>
                        <span style={{ fontSize: 11, color: t.textMuted }}>{ck.monitoring}</span>
                      </div>
                      {ck.note && <div style={{ color: t.textSecondary, marginTop: 3 }}>{ck.note}</div>}
                      <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 3 }}>
                        Oleh {ck.updated_by_short || ck.updated_by_name}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* INITIATIVES (TUGAS YANG TERTAUT KE KR INI) */}
            <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 8 }}>
                Initiatives ({(krDetail?.initiatives || []).filter((i) => i.status === "done").length}/{(krDetail?.initiatives || []).length})
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                {(krDetail?.initiatives || []).map((ini) => {
                  const done = ini.status === "done";
                  return (
                    <div
                      key={ini.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "7px 10px",
                        borderRadius: t.radius.sm,
                        background: t.subtle,
                        border: `1px solid ${t.border}`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleInitiativeDone(ini)}
                        style={{
                          width: 17,
                          height: 17,
                          borderRadius: 4,
                          border: `1.5px solid ${done ? "#16A34A" : t.borderStrong}`,
                          background: done ? "#16A34A" : "transparent",
                          color: "#fff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        {done && <Check size={11} strokeWidth={3} />}
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: done ? t.textMuted : t.text, textDecoration: done ? "line-through" : "none" }}>
                          {ini.name}
                        </div>
                        <div style={{ fontSize: 11, color: t.textMuted }}>
                          {ini.workspace_name}{ini.list_name ? ` · ${ini.list_name}` : ""}
                          {ini.due_date ? ` · ${formatTanggalSingkat(ini.due_date)}` : ""}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {!loadingKrDetail && (krDetail?.initiatives || []).length === 0 && (
                  <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada tugas initiative yang ditautkan ke KR ini.</div>
                )}
              </div>

              {/* Form cepat tambah Initiative */}
              {workspacesLists.length > 0 && (
                <form onSubmit={tambahInitiative} style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
                  <TInput
                    t={t}
                    value={initForm.name}
                    onChange={(e) => setInitForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="+ Rincian tugas initiative baru…"
                  />
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <TSelect
                      t={t}
                      value={initForm.workspace_id}
                      onChange={(e) => {
                        const wsId = e.target.value;
                        const ws = workspacesLists.find((w) => w.id === wsId);
                        setInitForm((p) => ({ ...p, workspace_id: wsId, list_id: ws?.lists?.[0]?.id || "" }));
                      }}
                    >
                      {workspacesLists.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </TSelect>
                    <TSelect
                      t={t}
                      value={initForm.list_id}
                      onChange={(e) => setInitForm((p) => ({ ...p, list_id: e.target.value }))}
                    >
                      {initListsForWs.length === 0 ? (
                        <option value="">(Belum ada list)</option>
                      ) : (
                        initListsForWs.map((l) => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))
                      )}
                    </TSelect>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ flex: 1 }}>
                      <DatePicker value={initForm.due_date} onChange={(v) => setInitForm((p) => ({ ...p, due_date: v }))} />
                    </div>
                    <TButton t={t} type="submit" variant="primary" disabled={addingInit || !initForm.name.trim() || !initForm.list_id}>
                      {addingInit ? "Menambah…" : "+ Tambah"}
                    </TButton>
                  </div>
                </form>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, borderTop: `1px solid ${t.border}` }}>
              <TButton
                t={t}
                type="button"
                variant="ghost"
                onClick={() => {
                  setDrawerKr(null);
                  onNavigate?.("okr");
                }}
              >
                <ExternalLink size={13} /> Buka di OKR Monitoring
              </TButton>
              <TButton t={t} type="button" variant="ghost" onClick={() => setDrawerKr(null)}>
                Tutup
              </TButton>
            </div>
          </div>
        </TDrawer>
      )}
    </div>
    </div>
  );
}
