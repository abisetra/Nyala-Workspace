/**
 * Halaman utama pasca-login: "Tugas Saya" (#tugas-saya).
 * Full fitur:
 * - Banner Perlu Perhatian (tugas/initiative terlambat/hari ini, agenda hari ini, KR PROBLEM)
 * - Agenda mendatang (sinkron dengan Kalender)
 * - Daftar Tugas & Initiative KR milik user (+ Subtugas 1 level, tambah langsung tanpa perlu Workspace)
 * - Nilai Performa Saya + tier badge + teks konsekuensi/reward
 * - Key Result Saya + hitungan Initiatives + Check-in Mingguan M1–M4 + kelola Initiative & Subtugas langsung di tiap KR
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
  Trash2,
  Megaphone,
  Pencil,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Trophy,
  Star,
  Sparkles,
  XCircle,
  Users,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TInput, TTextarea, TSelect, TDrawer } from "../ui/kit.jsx";
import { DatePicker } from "../components/DatePicker.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { AssigneePicker } from "../components/AssigneePicker.jsx";
import { AgendaModal } from "../components/AgendaModal.jsx";
import { AchievementModal } from "../components/AchievementModal.jsx";
import { AgendaRsvpControl, AgendaDeclineInline } from "../components/AgendaRsvpControl.jsx";
import { KrExtrasSection } from "../components/KrExtrasSection.jsx";
import { RichText } from "../components/RichText.jsx";
import { formatPersen } from "../lib/rupiah.js";
import { getAchievementTierMeta } from "../lib/achievementTier.js";
import { monitoringMeta } from "../ui/monitoring.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";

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
  const [modalAchievement, setModalAchievement] = useState(false);
  const [modalTugasBaru, setModalTugasBaru] = useState(false);
  const [agendaPage, setAgendaPage] = useState(1);
  const AGENDA_PER_PAGE = 3;
  const [drawerTask, setDrawerTask] = useState(null);
  const [drawerKr, setDrawerKr] = useState(null);

  // Form state: Tugas / Initiative baru
  const [formTask, setFormTask] = useState({
    mode: "kr_initiative", // "kr_initiative" | "pm"
    name: "",
    kr_id: "",
    workspace_id: "",
    list_id: "",
    due_date: "",
    priority: "medium",
    description: "",
  });
  const [busyTask, setBusyTask] = useState(false);

  // Form state: Edit task/initiative drawer + Subtugas
  const [editTask, setEditTask] = useState(null);
  const [savingTask, setSavingTask] = useState(false);
  const [subtasks, setSubtasks] = useState([]);
  const [loadingSubtasks, setLoadingSubtasks] = useState(false);
  const [newSubtaskName, setNewSubtaskName] = useState("");
  const [addingSubtask, setAddingSubtask] = useState(false);

  // Form state: KR Detail + Check-in Mingguan (M1–M4) + Initiatives & Subtugas
  const [krDetail, setKrDetail] = useState(null);
  const [loadingKrDetail, setLoadingKrDetail] = useState(false);
  const [checkinForm, setCheckinForm] = useState({
    week: 1,
    qty_result: 0,
    monitoring: "on track",
    note: "",
  });
  const [savingCheckin, setSavingCheckin] = useState(false);
  const [initForm, setInitForm] = useState({ title: "", due_date: "" });
  const [addingInit, setAddingInit] = useState(false);
  const [subInitDrafts, setSubInitDrafts] = useState({}); // { [initId]: string }
  const [members, setMembers] = useState([]);
  const [newSubtaskAssigneeId, setNewSubtaskAssigneeId] = useState(currentUser?.id || "");
  const [expandedSubs, setExpandedSubs] = useState({}); // { [taskKey]: Array | "loading" }

  async function toggleExpandSubs(item, e) {
    e?.stopPropagation?.();
    const key = `${item.source || "pm"}-${item.id}`;
    if (expandedSubs[key]) {
      setExpandedSubs((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    setExpandedSubs((prev) => ({ ...prev, [key]: "loading" }));
    try {
      let rows = [];
      if (item.source === "kr_initiative") {
        const det = await api.getKrDetail(item.kr_id);
        const found = (det?.initiatives || []).find((x) => x.id === item.id);
        rows = found?.subtasks || [];
      } else {
        const res = await api.getTaskSubtasks(item.id);
        rows = Array.isArray(res) ? res : [];
      }
      setExpandedSubs((prev) => ({ ...prev, [key]: rows }));
    } catch (err) {
      setExpandedSubs((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      showError("Gagal memuat subtugas: " + err.message);
    }
  }

  async function toggleInlineSub(parentItem, sub, e) {
    e?.stopPropagation?.();
    const key = `${parentItem.source || "pm"}-${parentItem.id}`;
    const nextStatus = sub.status === "done" ? "todo" : "done";
    try {
      if (parentItem.source === "kr_initiative") {
        await api.updateKrInitiative(sub.id, { status: nextStatus });
      } else {
        await api.updatePMTask(sub.id, { status: nextStatus });
      }
      setExpandedSubs((prev) => {
        const cur = prev[key];
        if (!Array.isArray(cur)) return prev;
        return { ...prev, [key]: cur.map((s) => (s.id === sub.id ? { ...s, status: nextStatus } : s)) };
      });
      muat();
    } catch (err) {
      showError("Gagal mengubah status subtugas: " + err.message);
    }
  }

  useEffect(() => {
    api
      .members()
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.members || [];
        setMembers(
          list.filter(
            (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && Number(m.is_external ?? 0) === 0
          )
        );
      })
      .catch(() => setMembers([]));
  }, []);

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
  const announcements = data?.announcements || [];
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

  // Kelompokkan tugas & initiative berdasarkan tenggat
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
    () => agendas.filter((a) => a.start_date <= today && (a.end_date || a.start_date) >= today),
    [agendas, today]
  );

  const tugasPerluPerhatian = [...kelompokTugas.terlambat, ...kelompokTugas.hariIni];
  const adaPerhatian =
    tugasPerluPerhatian.length > 0 || krProblem.length > 0 || agendaHariIni.length > 0;

  const [busyRsvpId, setBusyRsvpId] = useState(null);
  const [declineAgendaId, setDeclineAgendaId] = useState(null);
  const [declineAgendaReason, setDeclineAgendaReason] = useState("");

  async function kirimRsvpAgenda(ag, status, reason = "") {
    try {
      setBusyRsvpId(ag.id);
      const updated = await api.rsvpAgenda(ag.id, { status, reason });
      setData((prev) =>
        prev
          ? {
              ...prev,
              agendas:
                status === "declined"
                  ? (prev.agendas || []).filter((x) => x.id !== ag.id)
                  : (prev.agendas || []).map((x) => (x.id === ag.id ? { ...x, ...updated } : x)),
            }
          : prev
      );
      setDeclineAgendaId(null);
      setDeclineAgendaReason("");
      showSuccess(status === "attending" ? "Tercatat: Hadir" : "Tercatat: Tidak hadir");
    } catch (err) {
      showError("Gagal mengirim konfirmasi: " + err.message);
    } finally {
      setBusyRsvpId(null);
    }
  }

  async function tandaiPengumumanDibaca(ann) {
    try {
      await api.markAnnouncementRead(ann.id);
      setData((prev) =>
        prev
          ? { ...prev, announcements: (prev.announcements || []).filter((x) => x.id !== ann.id) }
          : prev
      );
    } catch (err) {
      showError("Gagal menandai pengumuman dibaca: " + err.message);
    }
  }

  async function toggleSelesaiTask(task, e) {
    e?.stopPropagation();
    const nextStatus = task.status === "done" ? "todo" : "done";
    try {
      if (task.source === "kr_initiative") {
        await api.updateKrInitiative(task.id, { status: nextStatus });
      } else {
        await api.updatePMTask(task.id, { status: nextStatus });
      }
      muat();
      if (drawerTask && drawerTask.id === task.id) {
        setEditTask((p) => (p ? { ...p, status: nextStatus } : p));
      }
    } catch (err) {
      showError("Gagal memperbarui status: " + err.message);
    }
  }

  function bukaModalTugasBaru() {
    const firstWs = workspacesLists.find((w) => w.lists && w.lists.length > 0) || workspacesLists[0];
    const defaultKr = keyResults[0]?.id || activeKrs[0]?.id || "";
    const defaultMode = defaultKr ? "kr_initiative" : firstWs ? "pm" : "kr_initiative";
    setFormTask({
      mode: defaultMode,
      name: "",
      kr_id: defaultKr,
      workspace_id: firstWs?.id || "",
      list_id: firstWs?.lists?.[0]?.id || "",
      due_date: today,
      priority: "medium",
      assignee_id: currentUser?.id || "",
      description: "",
    });
    setModalTugasBaru(true);
  }

  async function simpanTugasBaru(e) {
    e.preventDefault();
    if (!formTask.name.trim()) return showError("Judul wajib diisi");
    try {
      setBusyTask(true);
      const chosenAssignee = formTask.assignee_id || currentUser?.id || null;
      if (formTask.mode === "kr_initiative") {
        if (!formTask.kr_id) return showError("Pilih Key Result tujuan terlebih dahulu");
        await api.createKrInitiative(formTask.kr_id, {
          title: formTask.name.trim(),
          description: formTask.description.trim() || null,
          due_date: formTask.due_date || null,
          priority: formTask.priority || "medium",
          assignee_id: chosenAssignee,
        });
        showSuccess("Initiative ditambahkan ke Key Result");
      } else {
        if (!formTask.list_id) return showError("Pilih Workspace dan List terlebih dahulu");
        await api.createPMTask(formTask.list_id, {
          name: formTask.name.trim(),
          description: formTask.description.trim() || null,
          due_date: formTask.due_date || null,
          priority: formTask.priority || "medium",
          kr_id: formTask.kr_id || null,
          assignee_id: chosenAssignee,
          assignee_ids: chosenAssignee ? [chosenAssignee] : [],
        });
        showSuccess("Tugas ditambahkan ke Workspace");
      }
      setModalTugasBaru(false);
      muat();
    } catch (err) {
      showError("Gagal menyimpan: " + err.message);
    } finally {
      setBusyTask(false);
    }
  }

  async function muatSubtugas(task) {
    if (task.parent_id) {
      setSubtasks([]);
      return;
    }
    try {
      setLoadingSubtasks(true);
      if (task.source === "kr_initiative") {
        const det = await api.getKrDetail(task.kr_id);
        const found = (det?.initiatives || []).find((i) => i.id === task.id);
        setSubtasks(found?.subtasks || []);
      } else {
        const list = await api.getTaskSubtasks(task.id);
        setSubtasks(Array.isArray(list) ? list : []);
      }
    } catch {
      setSubtasks([]);
    } finally {
      setLoadingSubtasks(false);
    }
  }

  function bukaDrawerTask(task) {
    setDrawerTask(task);
    const initAssigneeIds = Array.isArray(task.assignees) && task.assignees.length
      ? [...new Set(task.assignees.map((a) => String(a.id)).filter(Boolean))]
      : task.assignee_ids
      ? [...new Set(String(task.assignee_ids).split(",").map((s) => s.trim()).filter(Boolean))]
      : task.assignee_id
      ? [String(task.assignee_id)]
      : [];
    setEditTask({
      name: task.name || task.title || "",
      status: task.status || "todo",
      priority: task.priority || "medium",
      start_date: task.start_date || "",
      due_date: task.due_date || "",
      kr_id: task.kr_id || "",
      leader_id: task.leader_id ? String(task.leader_id) : "",
      assignee_id: initAssigneeIds[0] || "",
      assignee_ids: initAssigneeIds,
      qty_target: task.qty_target ?? "",
      qty_result: task.qty_result ?? "",
      unit: task.unit || "",
      description: task.description || "",
    });
    setNewSubtaskName("");
    setNewSubtaskAssigneeId(currentUser?.id || "");
    muatSubtugas(task);
  }

  async function simpanEditTask(e) {
    e.preventDefault();
    if (!drawerTask || !editTask?.name?.trim()) return;
    try {
      setSavingTask(true);
      const chosenIds = Array.isArray(editTask.assignee_ids)
        ? [...new Set(editTask.assignee_ids.map(String).filter(Boolean))]
        : editTask.assignee_id
        ? [String(editTask.assignee_id)]
        : [];
      const iniTargetId =
        drawerTask.source === "kr_initiative"
          ? drawerTask.id
          : drawerTask.okr_initiative_id || null;

      if (iniTargetId) {
        await api.updateKrInitiative(iniTargetId, {
          title: editTask.name.trim(),
          status: editTask.status,
          priority: editTask.priority,
          leader_id: editTask.leader_id || null,
          assignee_id: chosenIds[0] || null,
          assignee_ids: chosenIds,
          start_date: editTask.start_date || null,
          due_date: editTask.due_date || null,
          qty_target: editTask.qty_target === "" || editTask.qty_target === null ? null : Number(editTask.qty_target),
          qty_result: editTask.qty_result === "" || editTask.qty_result === null ? null : Number(editTask.qty_result),
          unit: String(editTask.unit || "").trim() || null,
          description: editTask.description || "",
        });
      } else {
        await api.updatePMTask(drawerTask.id, {
          name: editTask.name.trim(),
          status: editTask.status,
          priority: editTask.priority,
          leader_id: editTask.leader_id || null,
          start_date: editTask.start_date || null,
          due_date: editTask.due_date || null,
          kr_id: editTask.kr_id || null,
          assignee_id: chosenIds[0] || null,
          assignee_ids: chosenIds,
          description: editTask.description || "",
        });
      }
      showSuccess("Perubahan disimpan");
      setDrawerTask(null);
      muat();
    } catch (err) {
      showError("Gagal menyimpan: " + err.message);
    } finally {
      setSavingTask(false);
    }
  }

  async function hapusTaskDrawer() {
    if (!drawerTask) return;
    const ok = await showConfirm(`Hapus "${drawerTask.name || drawerTask.title}"?`);
    if (!ok.isConfirmed) return;
    try {
      if (drawerTask.source === "kr_initiative") {
        await api.deleteKrInitiative(drawerTask.id);
      } else {
        await api.deletePMTask(drawerTask.id);
      }
      showSuccess("Berhasil dihapus");
      setDrawerTask(null);
      muat();
    } catch (err) {
      showError("Gagal menghapus: " + err.message);
    }
  }

  async function tambahSubtugas(e) {
    e?.preventDefault();
    if (!drawerTask || !newSubtaskName.trim() || drawerTask.parent_id) return;
    try {
      setAddingSubtask(true);
      const chosenSubAssignee = newSubtaskAssigneeId || currentUser?.id || null;
      if (drawerTask.source === "kr_initiative") {
        await api.createKrInitiative(drawerTask.kr_id, {
          title: newSubtaskName.trim(),
          parent_id: drawerTask.id,
          assignee_id: chosenSubAssignee,
        });
      } else {
        await api.createTaskSubtask(drawerTask.id, {
          name: newSubtaskName.trim(),
          assignee_ids: chosenSubAssignee ? [chosenSubAssignee] : [],
        });
      }
      setNewSubtaskName("");
      await muatSubtugas(drawerTask);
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
      if (drawerTask?.source === "kr_initiative") {
        await api.updateKrInitiative(sub.id, { status: nextStatus });
      } else {
        await api.updatePMTask(sub.id, { status: nextStatus });
      }
      await muatSubtugas(drawerTask);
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
    setInitForm({ title: "", due_date: "" });
    setSubInitDrafts({});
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
    if (!drawerKr || !initForm.title.trim()) return;
    try {
      setAddingInit(true);
      await api.createKrInitiative(drawerKr.id, {
        title: initForm.title.trim(),
        due_date: initForm.due_date || null,
        assignee_id: currentUser?.id,
      });
      setInitForm({ title: "", due_date: "" });
      showSuccess("Initiative ditambahkan");
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal menambah initiative: " + err.message);
    } finally {
      setAddingInit(false);
    }
  }

  async function tambahSubInitiative(parentInitId) {
    const judul = String(subInitDrafts[parentInitId] || "").trim();
    if (!drawerKr || !judul) return;
    try {
      await api.createKrInitiative(drawerKr.id, {
        title: judul,
        parent_id: parentInitId,
        assignee_id: currentUser?.id,
      });
      setSubInitDrafts((p) => ({ ...p, [parentInitId]: "" }));
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal menambah subtugas: " + err.message);
    }
  }

  async function toggleInitiativeDone(ini) {
    const nextStatus = ini.status === "done" ? "todo" : "done";
    try {
      await api.updateKrInitiative(ini.id, { status: nextStatus });
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal mengubah status: " + err.message);
    }
  }

  async function hapusInitiative(ini) {
    const ok = await showConfirm(`Hapus "${ini.title}"?`);
    if (!ok.isConfirmed) return;
    try {
      await api.deleteKrInitiative(ini.id);
      await muatKrDetail(drawerKr.id, drawerKr);
      muat();
    } catch (err) {
      showError("Gagal menghapus: " + err.message);
    }
  }

  const namaPendek = currentUser?.short || String(currentUser?.name || "Saya").split(" ")[0];
  const labelPeriode = data?.period
    ? `${data.period.name}${String(data.period.name || "").includes(String(data.period.year)) ? "" : " " + data.period.year}`
    : "Periode Aktif";

  const selectedWsObj = workspacesLists.find((w) => w.id === formTask.workspace_id);
  const listsForWs = selectedWsObj?.lists || [];
  const bisaBuatTugas = activeKrs.length > 0 || workspacesLists.length > 0;

  const renderTaskRow = (item) => {
    const done = item.status === "done";
    const overdue = !done && item.due_date && item.due_date < today;
    const isToday = !done && item.due_date === today;
    const subTotal = Number(item.subtask_total || 0);
    const subDone = Number(item.subtask_done || 0);
    const rowKey = `${item.source || "pm"}-${item.id}`;
    const inlineSubs = expandedSubs[rowKey];

    return (
      <div key={rowKey} style={{ borderTop: `1px solid ${t.border}` }}>
      <div
        onClick={() => bukaDrawerTask(item)}
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          padding: "10px 14px",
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
            border: `1.5px solid ${done ? "#16A34A" : t.borderStrong || "#94A3B8"}`,
            background: done ? "#16A34A" : t.card,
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
            {item.workspace_name && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 7, height: 7, borderRadius: 99, background: item.workspace_color || t.accent }} />
                {item.workspace_name}
                {item.list_name ? ` · ${item.list_name}` : ""}
              </span>
            )}
            {subTotal > 0 && (
              <button
                type="button"
                onClick={(e) => toggleExpandSubs(item, e)}
                title={inlineSubs ? "Sembunyikan subtugas" : "Lihat & centang subtugas langsung"}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  padding: "1px 7px",
                  borderRadius: 99,
                  background: inlineSubs ? t.accentSoft : t.subtle,
                  border: `1px solid ${inlineSubs ? t.accent : t.border}`,
                  fontSize: 10.5,
                  fontWeight: 600,
                  color: inlineSubs ? t.accent : t.textSecondary,
                  cursor: "pointer",
                }}
              >
                <ListChecks size={10} /> {subDone}/{subTotal} subtugas
                <ChevronDown
                  size={10}
                  style={{
                    transform: inlineSubs ? "rotate(180deg)" : "none",
                    transition: "transform .15s",
                  }}
                />
              </button>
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

          {item.description && (
            <div
              style={{
                marginTop: 4,
                fontSize: 11.5,
                color: t.textMuted,
                lineHeight: 1.4,
                whiteSpace: "pre-wrap",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {item.description}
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

      {inlineSubs && (
        <div
          style={{
            padding: "4px 14px 10px 42px",
            display: "flex",
            flexDirection: "column",
            gap: 5,
            background: t.subtle + "66",
          }}
        >
          {inlineSubs === "loading" ? (
            <div style={{ fontSize: 11.5, color: t.textMuted }}>Memuat subtugas…</div>
          ) : inlineSubs.length === 0 ? (
            <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada subtugas.</div>
          ) : (
            inlineSubs.map((sub) => {
              const sDone = sub.status === "done";
              return (
                <div
                  key={sub.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "4px 8px",
                    borderRadius: t.radius.sm,
                    background: t.card,
                    border: `1px solid ${t.border}`,
                  }}
                >
                  <button
                    type="button"
                    aria-label="Tandai subtugas selesai"
                    onClick={(e) => toggleInlineSub(item, sub, e)}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      border: `1.5px solid ${sDone ? "#16A34A" : t.borderStrong || "#94A3B8"}`,
                      background: sDone ? "#16A34A" : t.card,
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {sDone && <Check size={10} strokeWidth={3} />}
                  </button>
                  <span
                    onClick={() =>
                      bukaDrawerTask({
                        ...sub,
                        name: sub.name || sub.title || "",
                        source: item.source || "pm",
                        kr_id: sub.kr_id || item.kr_id || "",
                        kr_name: sub.kr_name || item.kr_name || "",
                        parent_id: item.id,
                        parent_name: item.name || item.title || "",
                      })
                    }
                    title="Klik untuk edit judul & detail subtugas"
                    style={{
                      flex: 1,
                      fontSize: 12,
                      color: sDone ? t.textMuted : t.text,
                      textDecoration: sDone ? "line-through" : "none",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      cursor: "pointer",
                    }}
                  >
                    {sub.title || sub.name}
                  </span>
                  {(sub.assignee_short || sub.assignee_name) && (
                    <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>
                      {sub.assignee_short || sub.assignee_name}
                    </span>
                  )}
                  <button
                    type="button"
                    title="Edit subtugas"
                    onClick={() =>
                      bukaDrawerTask({
                        ...sub,
                        name: sub.name || sub.title || "",
                        source: item.source || "pm",
                        kr_id: sub.kr_id || item.kr_id || "",
                        kr_name: sub.kr_name || item.kr_name || "",
                        parent_id: item.id,
                        parent_name: item.name || item.title || "",
                      })
                    }
                    style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 2, display: "inline-flex" }}
                  >
                    <Pencil size={11} />
                  </button>
                </div>
              );
            })
          )}
        </div>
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
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", width: "100%", boxSizing: "border-box" }}>
        {/* HEADER */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: "-.02em" }}>
              Tugas {namaPendek}
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: t.textSecondary }}>
              {formatTanggalLengkap(today)}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <TButton
              t={t}
              size="sm"
              variant="default"
              onClick={() => setModalAchievement(true)}
            >
              <Trophy size={14} /> + Achievement
            </TButton>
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
              disabled={!bisaBuatTugas}
              title={!bisaBuatTugas ? "Belum ada Key Result aktif maupun Workspace" : "Tambah initiative KR atau tugas baru"}
              style={{ boxShadow: "none" }}
            >
              <Plus size={14} /> Tugas / Initiative
            </TButton>
          </div>
        </div>

        {/* CARD PENGUMUMAN (Kuning + Logo Megaphone, tepat di bawah Tugas {nama}) */}
        {announcements.length > 0 && (
          <div
            style={{
              borderRadius: t.radius.lg,
              border: `1px solid ${t.mode === "dark" ? "rgba(234,179,8,0.45)" : "#FACC15"}`,
              borderLeft: "4px solid #EAB308",
              background: t.mode === "dark" ? "rgba(234,179,8,0.14)" : "#FEF9C3",
              padding: "14px 16px",
              boxShadow: t.shadow.card,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: t.mode === "dark" ? "rgba(234,179,8,0.28)" : "#FDE047",
                    color: t.mode === "dark" ? "#FEF08A" : "#854D0E",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Megaphone size={15} />
                </span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: t.mode === "dark" ? "#FEF08A" : "#713F12" }}>
                    Pengumuman
                  </div>
                  <div style={{ fontSize: 11, color: t.mode === "dark" ? "#FDE68A" : "#854D0E" }}>
                    {announcements.length} pengumuman aktif
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              {announcements.map((ann) => {
                const tier = ann.achievement_tier || null;
                const isDark = t.mode === "dark";
                const achMeta = tier ? getAchievementTierMeta(tier, isDark) : null;
                const achStyle = achMeta ? { ...achMeta, border: achMeta.cardBorder } : null;
                const AchIcon = achStyle?.Icon || null;

                return (
                <div
                  key={ann.id}
                  style={{
                    padding: "10px 12px",
                    borderRadius: t.radius.md,
                    background: achStyle
                      ? achStyle.cardBg
                      : (isDark ? "rgba(15,23,42,0.45)" : "rgba(255,255,255,0.78)"),
                    border: `1px solid ${achStyle ? achStyle.border : (isDark ? "rgba(234,179,8,0.28)" : "rgba(234,179,8,0.4)")}`,
                    borderLeft: achStyle ? `3.5px solid ${achStyle.accent}` : undefined,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                    {AchIcon && (
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 999,
                          background: achStyle.iconBg,
                          color: "#FFFFFF",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          marginTop: 2,
                        }}
                      >
                        <AchIcon size={16} strokeWidth={2.3} />
                      </span>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      {achStyle && (
                        <div style={{ marginBottom: 4 }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "1px 8px",
                              borderRadius: 99,
                              background: achStyle.chipBg,
                              color: achStyle.chipText,
                              fontSize: 10.5,
                              fontWeight: 700,
                            }}
                          >
                            Achievement · {achStyle.label}
                          </span>
                        </div>
                      )}
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>{ann.title}</div>
                      <div style={{ fontSize: 12.5, color: t.textSecondary, marginTop: 4, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
                        <RichText text={ann.content} members={members} t={t} />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: 11, color: t.textMuted }}>
                        <span>Oleh <strong style={{ color: t.textSecondary }}>{ann.creator_name || "Manajemen"}</strong></span>
                        <span>·</span>
                        <span
                          style={{
                            padding: "1px 7px",
                            borderRadius: 99,
                            background: achStyle ? achStyle.chipBg : (isDark ? "rgba(234,179,8,0.22)" : "#FEF08A"),
                            color: achStyle ? achStyle.chipText : (isDark ? "#FEF08A" : "#854D0E"),
                            fontWeight: 700,
                            fontSize: 10.5,
                          }}
                        >
                          Kepada: {(ann.target_labels || []).join(", ")}
                        </span>
                        {ann.expires_at && (
                          <span>· s/d {formatTanggalSingkat(ann.expires_at)}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => tandaiPengumumanDibaca(ann)}
                      title="Tandai sudah dibaca"
                      style={{
                        height: 28,
                        padding: "0 10px",
                        borderRadius: t.radius.sm,
                        border: `1px solid ${achStyle ? achStyle.accent : (isDark ? "rgba(234,179,8,0.45)" : "#CA8A04")}`,
                        background: isDark ? "rgba(15,23,42,0.5)" : "#FFFFFF",
                        color: achStyle ? achStyle.chipText : (isDark ? "#FEF08A" : "#854D0E"),
                        fontSize: 11.5,
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <Check size={12} /> Dibaca
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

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
                    {kelompokTugas.terlambat.length > 0 ? `${kelompokTugas.terlambat.length} tugas terlambat` : ""}
                    {kelompokTugas.terlambat.length > 0 && kelompokTugas.hariIni.length > 0 ? " · " : ""}
                    {kelompokTugas.hariIni.length > 0 ? `${kelompokTugas.hariIni.length} bertenggat hari ini` : ""}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {tugasPerluPerhatian.slice(0, 3).map((item) => (
                      <button
                        key={`${item.source}-${item.id}`}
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
                        {ag.start_time && <span style={{ fontSize: 11, color: t.accent, flexShrink: 0 }}>{ag.start_time}</span>}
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
                          {kr.tidak_berlaku ? "—" : formatPersen(kr.percent_final)}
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
          {/* KOLOM KIRI: AGENDA + DAFTAR TUGAS & INITIATIVE */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            {/* KARTU AGENDA SAYA */}
            <TCard t={t} style={{ overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Calendar size={15} color={t.accent} />
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Agenda mendatang</span>
                  <span style={{ fontSize: 11.5, color: t.textMuted }}>{agendas.length} jadwal · 3 hari ke depan</span>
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
                  <span>Belum ada agenda dalam 3 hari ke depan.</span>
                  <TButton t={t} size="sm" variant="default" onClick={() => setModalAgenda({ agenda: null, defaultDate: today })}>
                    + Buat Agenda
                  </TButton>
                </div>
              ) : (
                (() => {
                  const totalAgendaPages = Math.max(1, Math.ceil(agendas.length / AGENDA_PER_PAGE));
                  const safeAgendaPage = Math.min(agendaPage, totalAgendaPages);
                  const agendaStart = (safeAgendaPage - 1) * AGENDA_PER_PAGE;
                  const agendaSlice = agendas.slice(agendaStart, agendaStart + AGENDA_PER_PAGE);
                  return (
                <div>
                  {agendaSlice.map((ag) => {
                    const isToday = ag.start_date <= today && (ag.end_date || ag.start_date) >= today;
                    const myStatus = ag.my_rsvp?.status || null;
                    const isDark = t.mode === "dark";
                    return (
                      <div
                        key={ag.id}
                        style={{
                          borderTop: `1px solid ${t.border}`,
                        }}
                      >
                        <div
                          onClick={() => {
                            try {
                              sessionStorage.setItem("nyala-open-agenda-id", ag.id);
                            } catch {
                              /* ignore storage error */
                            }
                            onNavigate?.("agenda");
                          }}
                          title="Klik untuk melihat detail di menu Agenda"
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 10,
                            padding: "10px 14px",
                            cursor: "pointer",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = t.subtle)}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <span style={{ width: 4, alignSelf: "stretch", minHeight: 32, borderRadius: 99, background: ag.color || t.accent, flexShrink: 0 }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 13.5, fontWeight: 600, color: t.text }}>{ag.title}</span>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 600,
                                  padding: "1px 7px",
                                  borderRadius: 99,
                                  whiteSpace: "nowrap",
                                  background: isToday ? t.accentSoft : t.subtle,
                                  color: isToday ? t.accent : t.textSecondary,
                                }}
                              >
                                {isToday ? "Hari ini" : formatTanggalSingkat(ag.start_date)}
                              </span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 3, fontSize: 11.5, color: t.textMuted }}>
                              {ag.start_time && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                  <Clock size={11} /> {ag.start_time}{ag.end_time ? `–${ag.end_time}` : ""}
                                </span>
                              )}
                              {ag.location && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                  <MapPin size={11} /> {ag.location}
                                </span>
                              )}
                              {(ag.creator_short || ag.creator_name) && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                  <Users size={11} /> Oleh {ag.creator_short || ag.creator_name}
                                </span>
                              )}
                              {ag.scope === "all" && (
                                <span style={{ padding: "1px 6px", borderRadius: 99, background: t.accentSoft, color: t.accent, fontSize: 10.5, fontWeight: 600 }}>
                                  Semua tim
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Tombol RSVP cepat Hadir / Tidak — komponen terpusat AgendaRsvpControl */}
                          <AgendaRsvpControl
                            t={t}
                            agenda={ag}
                            isLocked={Boolean(ag.is_locked)}
                            busy={busyRsvpId === ag.id}
                            compact
                            onAttend={() => kirimRsvpAgenda(ag, "attending")}
                            onToggleDecline={() => {
                              if (declineAgendaId === ag.id) {
                                setDeclineAgendaId(null);
                              } else {
                                setDeclineAgendaId(ag.id);
                                setDeclineAgendaReason(ag.my_rsvp?.reason || "");
                              }
                            }}
                          />
                        </div>

                        {/* Input alasan tidak hadir (inline) */}
                        {declineAgendaId === ag.id && (
                          <AgendaDeclineInline
                            t={t}
                            value={declineAgendaReason}
                            onChange={setDeclineAgendaReason}
                            busy={busyRsvpId === ag.id}
                            onSubmit={() => kirimRsvpAgenda(ag, "declined", declineAgendaReason)}
                            style={{ margin: "0 14px 10px 28px" }}
                          />
                        )}
                      </div>
                    );
                  })}
                  {totalAgendaPages > 1 && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "8px 14px",
                        borderTop: `1px solid ${t.border}`,
                        background: t.subtle,
                        fontSize: 11.5,
                        color: t.textMuted,
                      }}
                    >
                      <span>
                        {agendaStart + 1}–{Math.min(agendaStart + AGENDA_PER_PAGE, agendas.length)} dari {agendas.length} agenda
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <button
                          type="button"
                          disabled={safeAgendaPage <= 1}
                          onClick={() => setAgendaPage((p) => Math.max(1, p - 1))}
                          style={{
                            height: 26,
                            padding: "0 8px",
                            borderRadius: t.radius.sm,
                            border: `1px solid ${t.border}`,
                            background: t.card,
                            color: safeAgendaPage <= 1 ? t.textMuted : t.text,
                            opacity: safeAgendaPage <= 1 ? 0.5 : 1,
                            cursor: safeAgendaPage <= 1 ? "default" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 2,
                            fontSize: 11.5,
                            fontWeight: 600,
                            fontFamily: t.font,
                          }}
                        >
                          <ChevronLeft size={13} /> Prev
                        </button>
                        <span style={{ padding: "0 6px", fontWeight: 600, color: t.textSecondary }}>
                          {safeAgendaPage} / {totalAgendaPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeAgendaPage >= totalAgendaPages}
                          onClick={() => setAgendaPage((p) => Math.min(totalAgendaPages, p + 1))}
                          style={{
                            height: 26,
                            padding: "0 8px",
                            borderRadius: t.radius.sm,
                            border: `1px solid ${t.border}`,
                            background: t.card,
                            color: safeAgendaPage >= totalAgendaPages ? t.textMuted : t.text,
                            opacity: safeAgendaPage >= totalAgendaPages ? 0.5 : 1,
                            cursor: safeAgendaPage >= totalAgendaPages ? "default" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 2,
                            fontSize: 11.5,
                            fontWeight: 600,
                            fontFamily: t.font,
                          }}
                        >
                          Next <ChevronRight size={13} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                  );
                })()
              )}
            </TCard>

            {/* TERLAMBAT */}
            {kelompokTugas.terlambat.length > 0 && (
              <TCard t={t} style={{ overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: "#DC2626" }}>Terlambat</span>
                  <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.terlambat.length} tugas</span>
                </div>
                {kelompokTugas.terlambat.map(renderTaskRow)}
              </TCard>
            )}

            {/* HARI INI */}
            <TCard t={t} style={{ overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Hari ini</span>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.hariIni.length} tugas</span>
              </div>
              {kelompokTugas.hariIni.length === 0 ? (
                <div style={{ padding: "14px 16px", borderTop: `1px solid ${t.border}`, fontSize: 12.5, color: t.textMuted }}>
                  Tidak ada tugas atau initiative bertenggat hari ini.
                </div>
              ) : (
                kelompokTugas.hariIni.map(renderTaskRow)
              )}
            </TCard>

            {/* MENDATANG */}
            {kelompokTugas.mendatang.length > 0 && (
              <TCard t={t} style={{ overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Mendatang</span>
                  <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.mendatang.length} tugas</span>
                </div>
                {kelompokTugas.mendatang.map(renderTaskRow)}
              </TCard>
            )}

            {/* TANPA TENGGAT */}
            {kelompokTugas.tanpaTenggat.length > 0 && (
              <TCard t={t} style={{ overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 14px" }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Tanpa tenggat</span>
                  <span style={{ fontSize: 11.5, color: t.textMuted }}>{kelompokTugas.tanpaTenggat.length} tugas</span>
                </div>
                {kelompokTugas.tanpaTenggat.map(renderTaskRow)}
              </TCard>
            )}

            {/* SELESAI */}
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
                            {kr.tidak_berlaku ? "—" : formatPersen(kr.percent_final)}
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
                            {kr.is_leader && <span style={{ color: t.accent, fontWeight: 700 }}>· Anda leader</span>}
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
                Dihitung dari initiative KR, tugas, dan subtugas bertenggat di bulan ini (tanpa tenggat: yang dibuat bulan ini).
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

        {/* MODAL + TUGAS / INITIATIVE BARU */}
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
                <span style={{ fontSize: 15, fontWeight: 700 }}>Tambah Tugas / Initiative</span>
                <button
                  type="button"
                  onClick={() => setModalTugasBaru(false)}
                  style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer" }}
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={simpanTugasBaru} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
                {/* Mode switcher: Initiative KR vs Tugas Workspace */}
                <div style={{ display: "flex", gap: 6, padding: 3, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
                  {[
                    { id: "kr_initiative", label: "Tempel ke Key Result (Initiative)", disabled: activeKrs.length === 0 },
                    { id: "pm", label: "Tugas Workspace", disabled: workspacesLists.length === 0 },
                  ].map((opt) => {
                    const active = formTask.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => setFormTask((p) => ({ ...p, mode: opt.id }))}
                        style={{
                          flex: 1,
                          padding: "7px 10px",
                          borderRadius: t.radius.sm,
                          border: 0,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: opt.disabled ? "not-allowed" : "pointer",
                          opacity: opt.disabled ? 0.45 : 1,
                          background: active ? t.card : "transparent",
                          color: active ? t.accent : t.textSecondary,
                          boxShadow: active ? t.shadow.card : "none",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Judul *
                  </label>
                  <TInput
                    t={t}
                    value={formTask.name}
                    onChange={(e) => setFormTask((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Apa yang perlu diselesaikan?"
                    autoFocus
                  />
                </div>

                {formTask.mode === "kr_initiative" ? (
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                      Key Result *
                    </label>
                    <FormDropdown
                      value={formTask.kr_id}
                      onChange={(v) => setFormTask((p) => ({ ...p, kr_id: v }))}
                      searchable
                      placeholder="Pilih Key Result…"
                      options={activeKrs.map((kr) => ({
                        value: kr.id,
                        label: kr.name,
                        sublabel: kr.objective_name || "",
                      }))}
                    />
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                        Workspace *
                      </label>
                      <FormDropdown
                        value={formTask.workspace_id}
                        onChange={(wsId) => {
                          const ws = workspacesLists.find((w) => w.id === wsId);
                          setFormTask((p) => ({ ...p, workspace_id: wsId, list_id: ws?.lists?.[0]?.id || "" }));
                        }}
                        searchable
                        placeholder="Pilih Workspace…"
                        options={workspacesLists.map((w) => ({ value: w.id, label: w.name }))}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                        List *
                      </label>
                      <FormDropdown
                        value={formTask.list_id}
                        onChange={(v) => setFormTask((p) => ({ ...p, list_id: v }))}
                        searchable
                        placeholder="(Belum ada list)"
                        options={listsForWs.map((l) => ({
                          value: l.id,
                          label: l.category_name ? `${l.category_name} / ${l.name}` : l.name,
                        }))}
                      />
                    </div>
                  </div>
                )}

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
                    <FormDropdown
                      value={formTask.priority}
                      onChange={(v) => setFormTask((p) => ({ ...p, priority: v }))}
                      options={PRIORITAS_TUGAS.map((pr) => ({ value: pr.id, label: pr.label }))}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Assignee
                  </label>
                  <AssigneePicker
                    t={t}
                    members={members}
                    value={formTask.assignee_id ? [formTask.assignee_id] : []}
                    currentUserId={currentUser?.id}
                    onChange={(ids) => setFormTask((p) => ({ ...p, assignee_id: ids[ids.length - 1] || "" }))}
                    placeholder="Pilih Assignee…"
                  />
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
                  <TButton t={t} size="sm" type="button" variant="default" onClick={() => setModalTugasBaru(false)}>
                    Batal
                  </TButton>
                  <TButton t={t} size="sm" type="submit" variant="primary" disabled={busyTask}>
                    {busyTask ? "Menyimpan…" : "Simpan"}
                  </TButton>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* DRAWER DETAIL TUGAS / INITIATIVE + SUBTUGAS (1 LEVEL) */}
        {drawerTask && editTask && (
          <TDrawer
            t={t}
            open={Boolean(drawerTask)}
            onClose={() => setDrawerTask(null)}
            title={
              drawerTask.parent_name
                ? `Subtugas dari ${drawerTask.parent_name}`
                : drawerTask.kr_name
                ? `KR · ${drawerTask.kr_name}`
                : drawerTask.workspace_name
                ? `${drawerTask.workspace_name} · ${drawerTask.list_name || ""}`
                : "Detail Tugas"
            }
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <form onSubmit={simpanEditTask} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Judul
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

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                      Leader
                    </label>
                    <AssigneePicker
                      t={t}
                      members={members}
                      value={editTask.leader_id ? [editTask.leader_id] : []}
                      currentUserId={currentUser?.id}
                      single
                      onChange={(id) => setEditTask((p) => ({ ...p, leader_id: id || "" }))}
                      placeholder="Pilih Leader…"
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                      Assignee
                    </label>
                    <AssigneePicker
                      t={t}
                      members={members}
                      value={editTask.assignee_ids || []}
                      currentUserId={currentUser?.id}
                      onChange={(ids) =>
                        setEditTask((p) => ({
                          ...p,
                          assignee_ids: Array.isArray(ids) ? ids : [],
                          assignee_id: Array.isArray(ids) && ids.length ? ids[0] : "",
                        }))
                      }
                      placeholder="Pilih Assignee…"
                    />
                  </div>
                </div>

                {(drawerTask.source === "kr_initiative" || drawerTask.okr_initiative_id) && (
                  <div style={{
                    padding: 10, borderRadius: t.radius.sm, background: t.subtle, border: `1px solid ${t.border}`,
                    display: "flex", flexDirection: "column", gap: 8,
                  }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: t.textSecondary }}>
                        Target & Realisasi (Result)
                      </span>
                      {Number(editTask.qty_target) > 0 && (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: t.accent }}>
                          {Math.min(100, Math.round(((Number(editTask.qty_result) || 0) / Number(editTask.qty_target)) * 100))}%
                        </span>
                      )}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                      <div>
                        <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textMuted, marginBottom: 3 }}>
                          Target
                        </label>
                        <TInput
                          t={t}
                          type="number"
                          value={editTask.qty_target}
                          onChange={(e) => setEditTask((p) => ({ ...p, qty_target: e.target.value }))}
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textMuted, marginBottom: 3 }}>
                          Realisasi / Result
                        </label>
                        <TInput
                          t={t}
                          type="number"
                          value={editTask.qty_result}
                          onChange={(e) => setEditTask((p) => ({ ...p, qty_result: e.target.value }))}
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textMuted, marginBottom: 3 }}>
                          Satuan
                        </label>
                        <TInput
                          t={t}
                          value={editTask.unit}
                          onChange={(e) => setEditTask((p) => ({ ...p, unit: e.target.value }))}
                          placeholder="unit / %"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Catatan / Deskripsi
                  </label>
                  <TTextarea
                    t={t}
                    rows={3}
                    value={editTask.description}
                    onChange={(e) => setEditTask((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Tambahkan catatan atau langkah kerja…"
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 6 }}>
                  <div style={{ display: "flex", gap: 6 }}>
                    <TButton t={t} size="sm" type="button" variant="danger" onClick={hapusTaskDrawer}>
                      <Trash2 size={13} /> Hapus
                    </TButton>
                    {drawerTask.workspace_id && (
                      <TButton
                        t={t}
                        size="sm"
                        type="button"
                        variant="default"
                        onClick={() => {
                          const wsId = drawerTask.workspace_id;
                          setDrawerTask(null);
                          onOpenWorkspace?.(wsId);
                        }}
                      >
                        <ExternalLink size={13} /> Workspace
                      </TButton>
                    )}
                  </div>
                  <TButton t={t} size="sm" type="submit" variant="primary" disabled={savingTask}>
                    {savingTask ? "Menyimpan…" : "Simpan"}
                  </TButton>
                </div>
              </form>

              {/* SEKSI SUBTUGAS (hanya tampil untuk induk, batas 1 level) */}
              {!drawerTask.parent_id && (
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
                                border: `1.5px solid ${done ? "#16A34A" : t.borderStrong || "#94A3B8"}`,
                                background: done ? "#16A34A" : t.card,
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
                              onClick={() =>
                                bukaDrawerTask({
                                  ...sub,
                                  name: sub.name || sub.title || "",
                                  source: drawerTask.source || "pm",
                                  kr_id: sub.kr_id || drawerTask.kr_id || "",
                                  kr_name: sub.kr_name || drawerTask.kr_name || "",
                                  parent_id: drawerTask.id,
                                  parent_name: drawerTask.name || drawerTask.title || "",
                                })
                              }
                              title="Klik untuk edit judul & detail subtugas"
                              style={{
                                flex: 1,
                                fontSize: 12.5,
                                fontWeight: 500,
                                color: done ? t.textMuted : t.text,
                                textDecoration: done ? "line-through" : "none",
                                cursor: "pointer",
                              }}
                            >
                              {sub.title || sub.name}
                            </span>
                            {(sub.assignee_short || sub.assignee_name) && (
                              <span style={{ fontSize: 11, color: t.textMuted, whiteSpace: "nowrap" }}>
                                {sub.assignee_short || sub.assignee_name}
                              </span>
                            )}
                            <button
                              type="button"
                              title="Edit subtugas"
                              onClick={() =>
                                bukaDrawerTask({
                                  ...sub,
                                  name: sub.name || sub.title || "",
                                  source: drawerTask.source || "pm",
                                  kr_id: sub.kr_id || drawerTask.kr_id || "",
                                  kr_name: sub.kr_name || drawerTask.kr_name || "",
                                  parent_id: drawerTask.id,
                                  parent_name: drawerTask.name || drawerTask.title || "",
                                })
                              }
                              style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 2, display: "inline-flex" }}
                            >
                              <Pencil size={12} />
                            </button>
                          </div>
                        );
                      })}
                      {subtasks.length === 0 && (
                        <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada subtugas.</div>
                      )}
                    </div>
                  )}

                  <form onSubmit={tambahSubtugas} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <TInput
                      t={t}
                      value={newSubtaskName}
                      onChange={(e) => setNewSubtaskName(e.target.value)}
                      placeholder="+ Tambah subtugas baru…"
                      style={{ flex: "1 1 160px" }}
                    />
                    <AssigneePicker
                      t={t}
                      members={members}
                      value={newSubtaskAssigneeId ? [newSubtaskAssigneeId] : []}
                      currentUserId={currentUser?.id}
                      onChange={(ids) => setNewSubtaskAssigneeId(ids[ids.length - 1] || "")}
                      placeholder="Assignee"
                      compact
                    />
                    <TButton t={t} size="sm" type="submit" variant="default" disabled={addingSubtask || !newSubtaskName.trim()}>
                      Tambah
                    </TButton>
                  </form>
                </div>
              )}
            </div>
          </TDrawer>
        )}

        {/* DRAWER DETAIL KR + CHECK-IN MINGGUAN (M1–M4) + INITIATIVES & SUBTUGAS + RIWAYAT */}
        {drawerKr && (
          <TDrawer
            t={t}
            open={Boolean(drawerKr)}
            onClose={() => setDrawerKr(null)}
            title="Detail Key Result & Check-in"
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ padding: 12, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
                <div style={{ fontSize: 11, color: t.textMuted, marginBottom: 2 }}>
                  {drawerKr.objective_name}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>
                  {drawerKr.name}
                </div>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: t.textSecondary }}>
                  <span>Bobot: <strong>{drawerKr.bobot}</strong></span>
                  <span>Target: <strong>{drawerKr.qty_target}</strong></span>
                  <span>Result: <strong>{drawerKr.qty_result}</strong></span>
                  <span>Capaian: <strong style={{ color: t.accent }}>{drawerKr.tidak_berlaku ? "— (target 0, tidak dihitung)" : formatPersen(drawerKr.percent_final)}</strong></span>
                </div>
              </div>

              <KrExtrasSection
                t={t}
                kr={drawerKr}
                currentUser={currentUser}
                canInteract={true}
                onUpdated={muat}
              />

              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, borderTop: `1px solid ${t.border}` }}>
                <TButton
                  t={t}
                  size="sm"
                  type="button"
                  variant="default"
                  onClick={() => {
                    setDrawerKr(null);
                    onNavigate?.("okr");
                  }}
                >
                  <ExternalLink size={13} /> Buka di OKR Monitoring
                </TButton>
                <TButton t={t} size="sm" type="button" variant="default" onClick={() => setDrawerKr(null)}>
                  Tutup
                </TButton>
              </div>
            </div>
          </TDrawer>
        )}

        {/* MODAL ACHIEVEMENT BARU */}
        {modalAchievement && (
          <AchievementModal
            t={t}
            defaultRecipientIds={currentUser?.id ? [String(currentUser.id)] : []}
            onClose={() => setModalAchievement(false)}
            onSaved={() => {
              setModalAchievement(false);
              muat();
            }}
          />
        )}
      </div>
    </div>
  );
}
