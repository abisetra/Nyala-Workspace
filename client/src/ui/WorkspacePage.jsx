/**
 * Halaman Workspace — versi baru (lengkap).
 *
 * Dibangun ulang dari nol memakai design system sendiri (src/ui): token,
 * komponen, dan shell tidak memakai milik Nyala. Semua data dari API yang sama.
 *
 * Dipakai saat URL memuat `?design=fresh`.
 */
import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Plus, ChevronDown, ChevronRight, CheckCircle2, Circle, Calendar, Users, Clock, Activity, AlertTriangle, Bell, Trash2, Send, Paperclip, Download, FileText, Settings, UserPlus, Check, Palette, X, CornerDownRight, ListChecks, Target, Search } from "lucide-react";
import { api } from "../api.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { ambilTujuan, hapusTujuan, KUNCI_TASK, EVENT_TUJUAN } from "../lib/notif.js";
import { tugasTerlambat, lewatTenggat } from "../lib/tenggat.js";
import { inspectUpload, isRejectionMessage } from "../utils/fileGuard.js";
import { themeTokens } from "../ui/tokens.js";
import { TButton, TIconButton, TCard, TTag, TTabs, TAvatar, TAvatarStack, TProgress, TDrawer, TInput, TTextarea, TSelect, TEmpty } from "../ui/kit.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { AssigneePicker } from "../components/AssigneePicker.jsx";
import { MentionInput } from "../components/MentionInput.jsx";
import { RichText } from "../components/RichText.jsx";
import Shell from "../ui/Shell.jsx";
import { ViewSwitcher, TaskBoard, TaskTimeline, TaskKotak } from "../ui/TaskViews.jsx";
import { formatPersen } from "../lib/rupiah.js";

const STATUS = {
  todo: { label: "To Do", tone: "neutral" },
  in_progress: { label: "In Progress", tone: "brand" },
  blocked: { label: "Blocked", tone: "danger" },
  on_hold: { label: "On Hold", tone: "warning" },
  done: { label: "Done", tone: "success" },
};

const WARNA = ["#11267d", "#3e5bd6", "#b04557", "#2b8a57", "#e9943c", "#7f8a9e"];

function modeAktif() {
  try {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

const fmtDate = (v, opts = { day: "numeric", month: "short" }) =>
  v ? new Date(v).toLocaleDateString("id-ID", opts) : "";

// Terlambat mulai H+1 setelah tenggat (lihat lib/tenggat.js).
const isLate = (task) => tugasTerlambat(task);

export function WorkspacePage({ currentUser, workspaces = [], workspace, onSelectWorkspace, onBack, embedded = false }) {
  const [mode, setMode] = useState(modeAktif);
  const t = useMemo(() => themeTokens(mode), [mode]);

  const [categories, setCategories] = useState([]);
  const [lists, setLists] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [allMembers, setAllMembers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState("active");
  const [filterQuery, setFilterQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterDeadline, setFilterDeadline] = useState("all");
  const [filterLeader, setFilterLeader] = useState("");
  const [filterAssignees, setFilterAssignees] = useState([]);
  // Workspace publik yang bukan milik/diikuti: hanya bisa dilihat.
  const hanyaLihat =
    !!workspace && !workspace.my_role && Number(workspace.is_private) !== 1;
  const [view, setView] = useState("list"); // list | board | timeline | box
  const [expanded, setExpanded] = useState({});
  const [busy, setBusy] = useState(false);

  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState({ name: "", description: "", color: "#11267d", is_private: false });
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});

  const [openTask, setOpenTask] = useState(null);
  const [comments, setComments] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [subtasks, setSubtasks] = useState([]);
  const [newSubTitle, setNewSubTitle] = useState("");
  const [newSubDue, setNewSubDue] = useState("");
  const [newSubAssignees, setNewSubAssignees] = useState([]);
  const [subFormExtra, setSubFormExtra] = useState(false);
  const [addingSub, setAddingSub] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [editTask, setEditTask] = useState({ name: "", description: "", due_date: "", assignee_ids: [] });

  useEffect(() => {
    const m = new MutationObserver(() => setMode(modeAktif()));
    m.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => m.disconnect();
  }, []);

  /* ------------------------------------------------------------- pemuatan */
  async function loadWorkspaceData() {
    if (!workspace?.id) return;
    try {
      const [cats, ls, ts, mems] = await Promise.all([
        api.getPMCategories(workspace.id),
        api.getPMLists(workspace.id),
        api.getPMTasks(workspace.id),
        api.getPMWorkspaceMembers(workspace.id),
      ]);
      setCategories(cats || []);
      setLists(ls || []);
      setTasks(ts || []);
      setMembers(mems || []);
      setExpanded((prev) => {
        const next = { ...prev };
        (cats || []).forEach((c) => {
          if (next[c.id] === undefined) next[c.id] = true;
        });
        return next;
      });
    } catch (e) {
      showError("Gagal memuat workspace: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadNotifications() {
    if (!workspace?.id) return;
    try {
      const notifs = await api.getNotifications({ limit: 100 });
      setNotifications(
        (notifs || []).filter((n) => n.link && n.link.includes(`pm-workspace:${workspace.id}`))
      );
    } catch {
      /* abaikan */
    }
  }

  async function loadSemuaAnggota() {
    try {
      const ms = await api.members();
      setAllMembers(ms || []);
    } catch {
      /* abaikan */
    }
  }

  useEffect(() => {
    setLoading(true);
    loadWorkspaceData();
    loadNotifications();
    loadSemuaAnggota();
    setSettingsForm({
      name: workspace?.name || "",
      description: workspace?.description || "",
      color: workspace?.color || "#11267d",
      is_private: Number(workspace?.is_private) === 1,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id]);

  // Auto-buka detail task ketika datang dari klik notifikasi (termasuk saat
  // pengguna sudah berada di workspace yang sama).
  useEffect(() => {
    const cekTujuanTask = () => {
      const targetId = ambilTujuan(KUNCI_TASK);
      if (!targetId || !tasks.length) return;
      const found = tasks.find((tk) => String(tk.id) === String(targetId));
      if (!found) return;
      hapusTujuan(KUNCI_TASK);
      if (found.status === "done" && tab === "active") setTab("all");
      openDetail(found);
    };
    cekTujuanTask();
    window.addEventListener(EVENT_TUJUAN, cekTujuanTask);
    return () => window.removeEventListener(EVENT_TUJUAN, cekTujuanTask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  /* --------------------------------------------------------------- angka */
  const total = tasks.length;
  const done = tasks.filter((x) => x.status === "done").length;
  const late = tasks.filter(isLate);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const notifUnread = notifications.filter((n) => !n.is_read).length;

  const namaKategori = (task) => {
    const list = lists.find((l) => l.id === task.list_id);
    if (!list) return "";
    const cat = categories.find((c) => c.id === list.category_id);
    return cat ? cat.name : list.name;
  };

  const mine = (task) =>
    task.status !== "done" &&
    task.assignee_ids &&
    task.assignee_ids.split(",").includes(String(currentUser?.id));

  const todayIso = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }, []);

  const next7Iso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }, []);

  const memberFilterOptions = useMemo(() => {
    const map = new Map();
    const byAll = new Map(allMembers.map((m) => [String(m.id), m]));
    for (const m of members) {
      if (m?.id) {
        const full = byAll.get(String(m.id));
        map.set(String(m.id), { ...(full || {}), ...m });
      }
    }
    for (const tk of tasks) {
      if (tk.leader_id && !map.has(String(tk.leader_id))) {
        const full = byAll.get(String(tk.leader_id));
        map.set(
          String(tk.leader_id),
          full || { id: String(tk.leader_id), name: tk.leader_name || tk.leader_short || String(tk.leader_id), short: tk.leader_short }
        );
      }
    }
    return [...map.values()].sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"));
  }, [members, allMembers, tasks]);

  const hasActiveFilter = Boolean(
    filterQuery.trim() ||
    filterStatus !== "all" ||
    filterDeadline !== "all" ||
    filterLeader ||
    filterAssignees.length > 0
  );

  const visible = (task) => {
    if (filterStatus !== "all") {
      if (task.status !== filterStatus) return false;
    } else {
      if (tab === "completed" && task.status !== "done") return false;
      if (tab === "my" && !mine(task)) return false;
      if (tab === "active" && task.status === "done") return false;
    }

    if (tab === "my" && filterStatus !== "all") {
      const assignedToMe =
        task.assignee_ids && task.assignee_ids.split(",").includes(String(currentUser?.id));
      if (!assignedToMe) return false;
    }

    const q = filterQuery.trim().toLowerCase();
    if (q) {
      const hay = [task.name, task.kr_name, task.description, task.assignee_names, task.leader_name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (filterLeader) {
      const lid = task.leader_id ? String(task.leader_id) : "";
      if (lid !== String(filterLeader)) return false;
    }

    if (filterAssignees.length > 0) {
      const aids = task.assignee_ids
        ? task.assignee_ids.split(",").map((s) => s.trim()).filter(Boolean)
        : task.assignee_id
        ? [String(task.assignee_id)]
        : [];
      if (!filterAssignees.some((id) => aids.includes(String(id)))) {
        return false;
      }
    }

    if (filterDeadline !== "all") {
      const due = task.due_date ? String(task.due_date).slice(0, 10) : "";
      if (filterDeadline === "overdue") {
        if (!isLate(task)) return false;
      } else if (filterDeadline === "today") {
        if (due !== todayIso) return false;
      } else if (filterDeadline === "week") {
        if (!due || due < todayIso || due > next7Iso) return false;
      } else if (filterDeadline === "month") {
        if (!due || !due.startsWith(todayIso.slice(0, 7))) return false;
      } else if (filterDeadline === "none") {
        if (due) return false;
      }
    }

    return true;
  };

  const upcoming = tasks
    .filter((x) => x.status !== "done" && x.due_date)
    .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
    .slice(0, 4);

  const recent = [...tasks]
    .sort((a, b) => (b.updated_at || b.created_at || 0) - (a.updated_at || a.created_at || 0))
    .slice(0, 4);

  /* ---------------------------------------------------------- task: aksi */
  async function toggleDone(task) {
    try {
      await api.updatePMTask(task.id, {
        status: task.status === "done" ? "todo" : "done",
        completed_at: task.status === "done" ? null : Date.now(),
      });
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal mengubah status: " + e.message);
    }
  }

  /** Ubah status task lewat drag antar kolom board. */
  async function ubahStatusBoard(task, status) {
    if (!status || task.status === status) return;
    // Optimistis: kartu langsung pindah kolom.
    setTasks((prev) =>
      prev.map((x) =>
        x.id === task.id
          ? { ...x, status, completed_at: status === "done" ? Date.now() : null }
          : x
      )
    );
    try {
      await api.updatePMTask(task.id, {
        status,
        completed_at: status === "done" ? Date.now() : null,
      });
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal mengubah status: " + e.message);
      await loadWorkspaceData();
    }
  }

  /** Geser / ubah durasi bar di Timeline. Optimistis, lalu sinkron dari server. */
  async function ubahTanggalTimeline(task, { start_date, due_date }) {
    setTasks((prev) => prev.map((x) => (x.id === task.id ? { ...x, start_date, due_date } : x)));
    try {
      await api.updatePMTask(task.id, { start_date, due_date });
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal mengubah jadwal: " + e.message);
      await loadWorkspaceData();
    }
  }

  async function openDetail(task) {
    setOpenTask(task);
    setCommentText("");
    setComments([]);
    setAttachments([]);
    setSubtasks([]);
    setNewSubTitle("");
    setNewSubDue("");
    setNewSubAssignees([]);
    setSubFormExtra(false);
    setEditTask({
      name: task.name || "",
      description: task.description || "",
      due_date: task.due_date ? String(task.due_date).slice(0, 10) : "",
      start_date: task.start_date ? String(task.start_date).slice(0, 10) : "",
      assignee_ids: task.assignee_ids ? task.assignee_ids.split(",").filter(Boolean) : [],
    });
    try {
      const [c, a, subs] = await Promise.all([
        api.getPMTaskComments(task.id).catch(() => ({ comments: [] })),
        api.getPMTaskAttachments(task.id).catch(() => []),
        !task.parent_id ? api.getTaskSubtasks(task.id).catch(() => []) : Promise.resolve([]),
      ]);
      setComments(Array.isArray(c) ? c : c?.comments || []);
      setAttachments(Array.isArray(a) ? a : []);
      setSubtasks(Array.isArray(subs) ? subs : []);
    } catch {
      setComments([]);
      setAttachments([]);
      setSubtasks([]);
    }
  }

  async function tambahSubtugas() {
    if (!openTask || !newSubTitle.trim()) return;
    try {
      setAddingSub(true);
      await api.createTaskSubtask(openTask.id, {
        name: newSubTitle.trim(),
        due_date: newSubDue || null,
        assignee_ids: newSubAssignees.length > 0 ? newSubAssignees : undefined,
      });
      setNewSubTitle("");
      setNewSubDue("");
      setNewSubAssignees([]);
      const subs = await api.getTaskSubtasks(openTask.id).catch(() => []);
      setSubtasks(Array.isArray(subs) ? subs : []);
      await loadWorkspaceData();
      showSuccess("Subtugas ditambahkan");
    } catch (e) {
      showError("Gagal menambah subtugas: " + e.message);
    } finally {
      setAddingSub(false);
    }
  }

  async function toggleSubtugas(sub) {
    try {
      const nextStatus = sub.status === "done" ? "todo" : "done";
      await api.updatePMTask(sub.id, {
        status: nextStatus,
        completed_at: nextStatus === "done" ? Date.now() : null,
      });
      if (openTask) {
        const subs = await api.getTaskSubtasks(openTask.id).catch(() => []);
        setSubtasks(Array.isArray(subs) ? subs : []);
      }
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal mengubah status subtugas: " + e.message);
    }
  }

  async function hapusSubtugas(sub) {
    const ok = await showConfirm(`Hapus subtugas "${sub.name}"?`);
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMTask(sub.id);
      if (openTask) {
        const subs = await api.getTaskSubtasks(openTask.id).catch(() => []);
        setSubtasks(Array.isArray(subs) ? subs : []);
      }
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal menghapus subtugas: " + e.message);
    }
  }

  async function simpanField(patch) {
    if (!openTask) return;
    try {
      setBusy(true);
      await api.updatePMTask(openTask.id, patch);
      setOpenTask((prev) => ({ ...(prev || {}), ...patch }));
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function ubahStatus(status) {
    await simpanField({ status });
  }

  function toggleAssignee(memberId) {
    const id = String(memberId);
    const ada = editTask.assignee_ids.includes(id);
    const next = ada ? editTask.assignee_ids.filter((x) => x !== id) : [...editTask.assignee_ids, id];
    setEditTask((p) => ({ ...p, assignee_ids: next }));
    simpanField({ assignee_ids: next });
  }

  async function kirimKomentar() {
    if (!openTask || !commentText.trim()) return;
    try {
      setBusy(true);
      await api.addPMTaskComment(openTask.id, commentText.trim());
      setCommentText("");
      const c = await api.getPMTaskComments(openTask.id);
      setComments(Array.isArray(c) ? c : c?.comments || []);
    } catch (e) {
      showError("Gagal mengirim komentar: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function hapusKomentar(id) {
    const ok = await showConfirm("Hapus komentar ini?");
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMTaskComment(id);
      const c = await api.getPMTaskComments(openTask.id);
      setComments(Array.isArray(c) ? c : c?.comments || []);
    } catch (e) {
      showError("Gagal menghapus komentar: " + e.message);
    }
  }

  async function unggah(file) {
    if (!openTask || !file) return;
    const cek = inspectUpload(file);
    if (cek.suspicious) {
      await showError(cek.reason);
      return;
    }
    try {
      setBusy(true);
      await api.uploadPMTaskAttachment(openTask.id, file);
      const a = await api.getPMTaskAttachments(openTask.id);
      setAttachments(Array.isArray(a) ? a : []);
      await loadWorkspaceData();
    } catch (e) {
      if (isRejectionMessage(e.message)) showError(e.message);
      else showError("Gagal unggah: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function hapusLampiran(id) {
    const ok = await showConfirm("Hapus lampiran ini?");
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMAttachment(id);
      const a = await api.getPMTaskAttachments(openTask.id);
      setAttachments(Array.isArray(a) ? a : []);
    } catch (e) {
      showError("Gagal menghapus lampiran: " + e.message);
    }
  }

  async function hapusTask(task) {
    const ok = await showConfirm(`Hapus task "${task.name}"?`);
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMTask(task.id);
      if (openTask?.id === task.id) setOpenTask(null);
      await loadWorkspaceData();
      showSuccess("Task dihapus");
    } catch (e) {
      showError("Gagal menghapus: " + e.message);
    }
  }

  /* ------------------------------------------------- category/list: aksi */
  function bukaModal(type, payload = {}) {
    setModal({ type, ...payload });
    setForm(payload.initial || {});
  }

  async function simpanForm() {
    if (!modal) return;
    const nama = (form.name || "").trim();
    if (!nama) return;
    try {
      setBusy(true);
      if (modal.type === "category") {
        if (modal.editingId) {
          await api.updatePMCategory(modal.editingId, { name: nama, color: form.color || "#11267d" });
        } else {
          await api.createPMCategory(workspace.id, { name: nama, color: form.color || "#11267d" });
        }
      } else if (modal.type === "list") {
        if (modal.editingId) {
          await api.updatePMList(modal.editingId, { name: nama });
        } else {
          await api.createPMList(workspace.id, { name: nama, category_id: modal.categoryId });
        }
      } else if (modal.type === "task") {
        await api.createPMTask(modal.listId, {
          name: nama,
          description: form.description || null,
          status: "todo",
          priority: form.priority || "medium",
          due_date: form.due_date || null,
          assignee_ids: form.assignee_ids || [],
        });
      }
      setModal(null);
      setForm({});
      await loadWorkspaceData();
      showSuccess("Tersimpan");
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function hapusCategory(cat) {
    const ok = await showConfirm(`Hapus category "${cat.name}"? Semua list & task di dalamnya ikut terhapus.`);
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMCategory(cat.id);
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal menghapus category: " + e.message);
    }
  }

  async function hapusList(list) {
    const ok = await showConfirm(`Hapus list "${list.name}"? Task di dalamnya ikut terhapus.`);
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMList(list.id);
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal menghapus list: " + e.message);
    }
  }

  /* ---------------------------------------------------------------- setelan */
  async function simpanSetelan() {
    if (!settingsForm.name.trim()) return;
    try {
      setBusy(true);
      await api.updatePMWorkspace(workspace.id, {
        name: settingsForm.name.trim(),
        description: settingsForm.description,
        color: settingsForm.color,
        is_private: !!settingsForm.is_private,
      });
      showSuccess(
        settingsForm.is_private
          ? "Workspace kini privat — hanya pemilik & anggota yang di-assign"
          : "Workspace kini publik — terlihat semua orang"
      );
      setSettingsOpen(false);
      onSelectWorkspace?.({ ...workspace, ...settingsForm });
    } catch (e) {
      showError("Gagal menyimpan pengaturan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function tambahAnggota(memberId) {
    if (!memberId) return;
    try {
      await api.addPMWorkspaceMember(workspace.id, { member_id: memberId, role: "member" });
      await loadWorkspaceData();
      showSuccess("Anggota ditambahkan");
    } catch (e) {
      showError("Gagal menambah anggota: " + e.message);
    }
  }

  async function keluarkanAnggota(member) {
    const ok = await showConfirm(`Keluarkan ${member.name} dari workspace ini?`);
    if (!ok?.isConfirmed) return;
    try {
      await api.removePMWorkspaceMember(workspace.id, member.id);
      await loadWorkspaceData();
    } catch (e) {
      showError("Gagal mengeluarkan anggota: " + e.message);
    }
  }

  /* ------------------------------------------------------------ notifikasi */
  async function tandaiDibaca(n) {
    try {
      await api.markNotificationRead(n.id);
      await loadNotifications();
    } catch {
      /* abaikan */
    }
  }

  async function tandaiSemua() {
    try {
      await api.markAllNotificationsRead();
      await loadNotifications();
    } catch {
      /* abaikan */
    }
  }

  /* -------------------------------------------------------------- render */
  // `embedded` = dirender di dalam shell aplikasi (AppShell), jadi tanpa chrome sendiri.
  const bungkus = (isi) =>
    embedded ? (
      isi
    ) : (
      <Shell t={t} user={currentUser} workspaces={workspaces} activeId={workspace?.id} onSelect={onSelectWorkspace} page="workspaces" onNavigate={onBack}>
        {isi}
      </Shell>
    );

  if (!workspace) {
    return bungkus(
      <div style={{ padding: 28, overflowY: "auto" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>Pilih workspace</h1>
        <p style={{ margin: "6px 0 18px", fontSize: 13, color: t.textSecondary }}>
          Pratinjau design system internal — pilih workspace untuk melihat detailnya.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px,1fr))", gap: 14 }}>
          {workspaces.map((w) => (
            <button
              key={w.id}
              onClick={() => onSelectWorkspace?.(w)}
              style={{
                textAlign: "left", cursor: "pointer", background: t.card, border: `1px solid ${t.border}`,
                borderRadius: t.radius.lg, boxShadow: t.shadow.card, padding: 16, fontFamily: t.font,
              }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{
                  width: 36, height: 36, borderRadius: t.radius.sm, display: "grid", placeItems: "center",
                  background: t.accentSoft, color: t.accent, border: `1px solid ${t.primary200}`, fontSize: 16,
                }}>
                  {w.icon || "📁"}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: t.text }}>{w.name}</span>
                  <span style={{ display: "block", fontSize: 11.5, color: t.textMuted }}>{w.description || "Workspace"}</span>
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (loading) {
    return bungkus(
      <div style={{ flex: 1, display: "grid", placeItems: "center" }}>
        <div style={{ fontSize: 13, color: t.textMuted }}>Memuat workspace…</div>
      </div>
    );
  }

  const anggotaBelum = allMembers.filter(
    (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && !members.some((x) => x.id === m.id)
  );

  return bungkus(
    <div style={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", background: t.page }}>
      {/* header */}
      <div style={{ background: t.card, borderBottom: `1px solid ${t.border}`, flex: "none" }}>
        <div className="px-3.5 pt-3 sm:px-6 sm:pt-3.5">
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <TIconButton t={t} onClick={onBack} title="Kembali"><ArrowLeft size={16} /></TIconButton>

            <div style={{
              width: 44, height: 44, borderRadius: t.radius.md, display: "grid", placeItems: "center",
              background: t.accentSoft, color: t.accent, border: `1px solid ${t.primary200}`, fontSize: 19,
            }}>
              {workspace.icon || "📁"}
            </div>

            <div style={{ minWidth: 0, flex: "1 1 200px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
                  {workspace.name}
                </h1>
                <TTag t={t} tone="success">Aktif</TTag>
                <TTag t={t} tone="brand">{Number(workspace.is_private) === 1 ? "Private" : "Public"}</TTag>
              </div>
              <p style={{ margin: "5px 0 0", fontSize: 12.5, color: t.textSecondary }}>
                {workspace.description || "Kelola category, list, dan task workspace ini"}
                {" · "}{members.length} anggota · {categories.length} category · {lists.length} list
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", flexWrap: "wrap" }}>
              <div style={{ position: "relative" }}>
                <TIconButton t={t} title="Notifikasi" active={notifOpen} onClick={() => setNotifOpen(true)}>
                  <Bell size={16} />
                </TIconButton>
                {notifUnread > 0 && (
                  <span style={{
                    position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, padding: "0 4px",
                    borderRadius: 999, background: t.danger, color: "#fff", fontSize: 9.5, fontWeight: 700,
                    display: "grid", placeItems: "center", border: `2px solid ${t.card}`,
                  }}>
                    {notifUnread > 9 ? "9+" : notifUnread}
                  </span>
                )}
              </div>
              {hanyaLihat ? (
                <TTag t={t} tone="neutral">Hanya lihat</TTag>
              ) : (
                <>
                  <TButton t={t} icon={<Settings size={14} />} onClick={() => setSettingsOpen(true)}>Atur</TButton>
                  <TButton
                    t={t}
                    variant="primary"
                    icon={<Plus size={15} />}
                    onClick={() => bukaModal("category", { initial: { name: "", color: "#11267d" } })}>
                    Category
                  </TButton>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto px-3.5 pt-2.5 sm:px-6">
          <TTabs
            t={t}
            value={tab}
            onChange={setTab}
            items={[
              { id: "active", label: "Aktif", count: tasks.filter((x) => x.status !== "done").length },
              { id: "my", label: "My Tasks", count: tasks.filter(mine).length },
              { id: "completed", label: "Selesai", count: done },
              { id: "all", label: "Semua", count: total },
            ]}
          />
        </div>
      </div>

      {/* content */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-5">
        <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            { label: "Total task", nilai: total, sub: `${categories.length} category · ${lists.length} list` },
            { label: "Selesai", nilai: `${done}/${total}`, sub: `${formatPersen(pct)} penyelesaian` },
            { label: "Terlambat", nilai: late.length, sub: late.length ? "perlu tindakan" : "sesuai jadwal", warna: late.length ? t.danger : t.text },
            { label: "Anggota", nilai: members.length, sub: "punya akses" },
          ].map((item) => (
            <div key={item.label} style={{
              padding: "10px 12px", background: t.card, border: `1px solid ${t.border}`,
              borderRadius: t.radius.md, minWidth: 0,
            }}>
              <div style={{ fontSize: 10.5, fontWeight: 600, letterSpacing: ".03em", textTransform: "uppercase", color: t.textMuted }}>
                {item.label}
              </div>
              <div style={{ marginTop: 4, fontSize: 19, fontWeight: 700, color: item.warna || t.text, lineHeight: 1.1 }}>
                {item.nilai}
              </div>
              <div style={{ marginTop: 3, fontSize: 10.5, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {item.sub}
              </div>
            </div>
          ))}
        </div>

        {/* Board & Timeline butuh lebar penuh: di layar laptop (< 1536 px) rail
            kanan turun ke bawah. minWidth: 0 wajib agar isi yang lebar (kolom
            board, grid timeline) menggulir di dalam kolomnya sendiri, bukan
            meluber menimpa rail kanan. */}
        <div
          className={`grid grid-cols-1 items-start gap-4 ${
            view === "board" || view === "timeline"
              ? "2xl:grid-cols-[minmax(0,1fr)_300px]"
              : "xl:grid-cols-[minmax(0,1fr)_300px]"
          }`}>
          {/* daftar task */}
          <div data-kolom-utama style={{ display: "grid", gap: 12, minWidth: 0 }}>
          <div style={{
            display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "7px 10px",
            background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.md, minWidth: 0,
          }}>
            <ViewSwitcher t={t} value={view} onChange={setView} />
            <span style={{ fontSize: 11.5, color: t.textMuted, whiteSpace: "nowrap" }}>
              {tasks.filter(visible).length} task
              {tab === "completed" ? " selesai" : tab === "my" ? " untuk saya" : ""}
            </span>
            <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6 }}>
              {late.length > 0 && (
                <span style={{
                  display: "inline-flex", alignItems: "center", gap: 4, height: 24, padding: "0 8px",
                  borderRadius: 999, background: t.dangerSoft, color: t.danger, fontSize: 10.5, fontWeight: 600,
                }}>
                  <AlertTriangle size={11} /> {late.length} terlambat
                </span>
              )}
              <TButton
                t={t}
                size="sm"
                variant="soft"
                icon={<Plus size={13} />}
                onClick={() => {
                  const list = lists[0];
                  if (list) bukaModal("task", { listId: list.id, initial: { name: "", due_date: "", description: "", assignee_ids: [] } });
                  else bukaModal("category", { initial: { name: "", color: "#11267d" } });
                }}>
                Task
              </TButton>
            </span>
          </div>

          {/* Filter bar: Nama/KR, Status, Deadline */}
          <div style={{
            display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "8px 10px",
            background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.md, minWidth: 0,
          }}>
            <div style={{ position: "relative", flex: "1 1 200px", minWidth: 160 }}>
              <Search size={13} color={t.textMuted} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
              <input
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder={workspace?.okr_period_id ? "Cari nama initiative, KR, atau assignee…" : "Cari nama task atau assignee…"}
                style={{
                  width: "100%", height: 32, padding: "0 28px 0 30px",
                  borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                  background: t.subtle, color: t.text, fontSize: 12, fontFamily: t.font, outline: "none",
                }}
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery("")}
                  title="Hapus pencarian"
                  style={{
                    position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)",
                    border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 2, display: "flex",
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div style={{ minWidth: 138 }}>
              <FormDropdown
                value={filterStatus}
                onChange={(v) => setFilterStatus(v || "all")}
                placeholder="Semua status"
                options={[
                  { value: "all", label: "Semua status" },
                  ...Object.entries(STATUS).map(([id, s]) => ({ value: id, label: s.label })),
                ]}
              />
            </div>

            <div style={{ minWidth: 146 }}>
              <FormDropdown
                value={filterDeadline}
                onChange={(v) => setFilterDeadline(v || "all")}
                placeholder="Semua deadline"
                options={[
                  { value: "all", label: "Semua deadline" },
                  { value: "overdue", label: "Terlambat" },
                  { value: "today", label: "Hari ini" },
                  { value: "week", label: "7 hari ke depan" },
                  { value: "month", label: "Bulan ini" },
                  { value: "none", label: "Tanpa deadline" },
                ]}
              />
            </div>

            <AssigneePicker
              t={t}
              members={memberFilterOptions}
              value={filterLeader ? [filterLeader] : []}
              currentUserId={currentUser?.id}
              single
              compact
              highlight
              prefix="Leader"
              placeholder="Semua leader"
              onChange={(id) => setFilterLeader(id || "")}
            />

            <AssigneePicker
              t={t}
              members={memberFilterOptions}
              value={filterAssignees}
              currentUserId={currentUser?.id}
              compact
              highlight
              prefix="Assignee"
              placeholder="Semua assignee"
              onChange={(ids) => setFilterAssignees(Array.isArray(ids) ? ids : [])}
            />

            {hasActiveFilter && (
              <TButton
                t={t}
                size="sm"
                variant="ghost"
                icon={<X size={12} />}
                onClick={() => {
                  setFilterQuery("");
                  setFilterStatus("all");
                  setFilterDeadline("all");
                  setFilterLeader("");
                  setFilterAssignees([]);
                }}
              >
                Reset
              </TButton>
            )}
          </div>

          {view !== "list" ? (
            <div style={{ minWidth: 0 }}>
              {view === "board" && (
                <TaskBoard
                  t={t}
                  tasks={tasks.filter(visible)}
                  STATUS={STATUS}
                  fmtDate={fmtDate}
                  isLate={isLate}
                  onOpen={openDetail}
                  onToggle={toggleDone}
                  onStatusChange={ubahStatusBoard}
                  namaKategori={namaKategori}
                />
              )}
              {view === "timeline" && (
                <TaskTimeline
                  t={t}
                  tasks={tasks.filter(visible)}
                  STATUS={STATUS}
                  isLate={isLate}
                  onOpen={openDetail}
                  onUbahTanggal={hanyaLihat ? null : ubahTanggalTimeline}
                  namaKategori={namaKategori}
                  kategoriList={categories}
                  lists={lists}
                />
              )}
              {view === "box" && (
                <TaskKotak
                  t={t}
                  tasks={tasks.filter(visible)}
                  STATUS={STATUS}
                  fmtDate={fmtDate}
                  isLate={isLate}
                  onOpen={openDetail}
                  onToggle={toggleDone}
                  onHapus={hapusTask}
                  namaKategori={namaKategori}
                  kategoriList={categories}
                />
              )}
            </div>
          ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {categories.length === 0 && (
              <TCard t={t} padding={26}>
                <TEmpty t={t} title="Belum ada category" hint="Mulai dengan membuat category pertama." />
                <div style={{ textAlign: "center" }}>
                  <TButton t={t} variant="primary" icon={<Plus size={14} />} onClick={() => bukaModal("category", { initial: { name: "", color: "#11267d" } })}>
                    Buat Category
                  </TButton>
                </div>
              </TCard>
            )}

            {categories.map((cat) => {
              const catLists = lists.filter((l) => l.category_id === cat.id);
              const ids = new Set(catLists.map((l) => l.id));
              const catTasks = tasks.filter((x) => ids.has(x.list_id));
              const catDone = catTasks.filter((x) => x.status === "done").length;
              const catPct = catTasks.length ? Math.round((catDone / catTasks.length) * 100) : 0;
              const isOpen = expanded[cat.id] !== false;

              return (
                <TCard key={cat.id} t={t}>
                  <div style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
                    background: t.subtle, borderBottom: isOpen ? `1px solid ${t.border}` : "none",
                  }}>
                    <button
                      onClick={() => setExpanded((p) => ({ ...p, [cat.id]: !isOpen }))}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, flex: 1, minWidth: 0,
                        background: "transparent", border: 0, cursor: "pointer", padding: 0,
                        color: t.text, fontFamily: t.font, textAlign: "left",
                      }}>
                      {isOpen ? <ChevronDown size={15} color={t.textMuted} /> : <ChevronRight size={15} color={t.textMuted} />}
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: cat.color || t.accent, flex: "none" }} />
                      <span style={{ fontSize: 13.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {cat.name}
                      </span>
                      <span style={{ fontSize: 11.5, color: t.textMuted, whiteSpace: "nowrap" }}>
                        {catLists.length} list · {catTasks.length} task
                      </span>
                    </button>

                    <TProgress t={t} value={catPct} width={80} />
                    <TIconButton t={t} title="Tambah list" onClick={() => bukaModal("list", { categoryId: cat.id, initial: { name: "" } })} style={{ width: 28, height: 28 }}>
                      <Plus size={14} />
                    </TIconButton>
                    <TIconButton
                      t={t}
                      title="Edit category"
                      onClick={() => bukaModal("category", { editingId: cat.id, initial: { name: cat.name, color: cat.color || "#11267d" } })}
                      style={{ width: 28, height: 28 }}>
                      <Palette size={14} />
                    </TIconButton>
                    <TIconButton t={t} title="Hapus category" onClick={() => hapusCategory(cat)} style={{ width: 28, height: 28, color: t.danger }}>
                      <Trash2 size={14} />
                    </TIconButton>
                  </div>

                  {isOpen && catLists.map((list) => {
                    const listTasks = tasks.filter((x) => x.list_id === list.id);
                    const shown = listTasks.filter(visible);
                    const doneList = listTasks.filter((x) => x.status === "done").length;

                    return (
                      <div key={list.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px" }}>
                          <TTag t={t} tone="brand">{list.name}</TTag>
                          <span style={{ fontSize: 11, color: t.textMuted }}>{doneList}/{listTasks.length} selesai</span>
                          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 2 }}>
                            <TIconButton t={t} title="Tambah task" onClick={() => bukaModal("task", { listId: list.id, initial: { name: "", due_date: "", description: "", assignee_ids: [] } })} style={{ width: 26, height: 26 }}>
                              <Plus size={13} />
                            </TIconButton>
                            <TIconButton t={t} title="Edit list" onClick={() => bukaModal("list", { editingId: list.id, initial: { name: list.name } })} style={{ width: 26, height: 26 }}>
                              <Palette size={12} />
                            </TIconButton>
                            <TIconButton t={t} title="Hapus list" onClick={() => hapusList(list)} style={{ width: 26, height: 26, color: t.danger }}>
                              <Trash2 size={12} />
                            </TIconButton>
                          </span>
                        </div>

                        {shown.length === 0 ? (
                          <div style={{ padding: "0 14px 10px", fontSize: 11.5, color: t.textMuted }}>
                            {tab === "completed" ? "Belum ada task selesai" : "Belum ada task"}
                          </div>
                        ) : (() => {
                          const shownIds = new Set(shown.map((x) => x.id));
                          const subsByParent = {};
                          for (const x of shown) {
                            if (x.parent_id && shownIds.has(x.parent_id)) {
                              (subsByParent[x.parent_id] ||= []).push(x);
                            }
                          }
                          const topTasks = shown.filter((x) => !x.parent_id || !shownIds.has(x.parent_id));

                          const renderBarisTask = (task, isSub = false) => {
                            const names = task.assignee_names ? task.assignee_names.split(",").filter(Boolean) : [];
                            const st = STATUS[task.status] || STATUS.todo;
                            const lateTask = isLate(task);
                            const childSubs = isSub ? [] : (subsByParent[task.id] || []);
                            const subDone = childSubs.filter((s) => s.status === "done").length;
                            const subTerbuka = expanded[`sub:${task.id}`] !== false;

                            return (
                              <React.Fragment key={task.id}>
                                <div
                                  className="ui-row"
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: isSub ? 8 : 10,
                                    padding: isSub ? "7px 14px 7px 40px" : "9px 14px",
                                    borderTop: `1px solid ${t.border}`,
                                    background: isSub ? t.subtle + "66" : "transparent",
                                  }}
                                >
                                  {isSub ? (
                                    <CornerDownRight size={13} color={t.textMuted} style={{ flex: "none" }} />
                                  ) : childSubs.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => setExpanded((p) => ({ ...p, [`sub:${task.id}`]: !subTerbuka }))}
                                      title={subTerbuka ? "Tutup subtugas" : "Buka subtugas"}
                                      style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "flex", color: t.textMuted, flex: "none" }}
                                    >
                                      {subTerbuka ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                  ) : null}

                                  <button
                                    onClick={() => toggleDone(task)}
                                    title={task.status === "done" ? "Tandai belum selesai" : "Tandai selesai"}
                                    style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "flex", flex: "none" }}>
                                    {task.status === "done"
                                      ? <CheckCircle2 size={isSub ? 15 : 17} color={t.success} />
                                      : <Circle size={isSub ? 15 : 17} color={t.gray400} />}
                                  </button>

                                  <button
                                    onClick={() => openDetail(task)}
                                    style={{ flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: 0, cursor: "pointer", padding: 0, fontFamily: t.font }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0, flexWrap: "wrap" }}>
                                      <span style={{
                                        fontSize: isSub ? 12.5 : 13,
                                        fontWeight: isSub ? 500 : 600,
                                        color: task.status === "done" ? t.textMuted : t.text,
                                        textDecoration: task.status === "done" ? "line-through" : "none",
                                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                      }}>
                                        {task.name}
                                      </span>
                                      <TTag t={t} tone={st.tone}>{st.label}</TTag>
                                      {childSubs.length > 0 && (
                                        <span style={{
                                          display: "inline-flex", alignItems: "center", gap: 3,
                                          padding: "1px 6px", borderRadius: 99,
                                          background: t.subtle, border: `1px solid ${t.border}`,
                                          fontSize: 10.5, fontWeight: 600, color: t.textSecondary,
                                        }}>
                                          <ListChecks size={10} /> {subDone}/{childSubs.length}
                                        </span>
                                      )}
                                      {lateTask && <TTag t={t} tone="danger">Terlambat</TTag>}
                                    </div>
                                    {task.kr_name && (
                                      <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
                                        <span
                                          title={`Key Result: ${task.kr_name}`}
                                          style={{
                                            display: "inline-flex", alignItems: "center", gap: 4, maxWidth: "100%",
                                            padding: "1px 7px", borderRadius: 99,
                                            background: t.accentSoft, color: t.accent,
                                            fontSize: 10.5, fontWeight: 600,
                                            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                          }}
                                        >
                                          <Target size={10} style={{ flex: "none" }} />
                                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                            KR: {task.kr_name}
                                          </span>
                                        </span>
                                      </div>
                                    )}
                                    {task.description && (
                                      <div style={{ marginTop: 2, fontSize: 11.5, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {task.description}
                                      </div>
                                    )}
                                  </button>

                                  {names.length > 0 && <TAvatarStack t={t} names={names} size={isSub ? 20 : 22} />}

                                  {task.due_date && (
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: lateTask ? t.danger : t.textMuted }}>
                                      <Calendar size={11} />{fmtDate(task.due_date)}
                                    </span>
                                  )}

                                  <TIconButton t={t} title="Hapus task" onClick={() => hapusTask(task)} style={{ width: 26, height: 26, color: t.danger }}>
                                    <Trash2 size={13} />
                                  </TIconButton>
                                </div>

                                {subTerbuka && childSubs.map((sub) => renderBarisTask(sub, true))}
                              </React.Fragment>
                            );
                          };

                          return topTasks.map((task) => renderBarisTask(task, false));
                        })()}
                      </div>
                    );
                  })}
                </TCard>
              );
            })}
          </div>

          )}
          </div>

          {/* rail kanan — saat turun ke bawah (layar sempit), kartunya berjajar */}
          <div data-rail-kanan style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", alignItems: "start", minWidth: 0 }}>
            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", borderBottom: `1px solid ${t.border}` }}>
                <Users size={14} color={t.accent} />
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>Anggota tim</span>
                <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{members.length}</span>
              </div>
              <div style={{ padding: "6px 14px 12px" }}>
                {members.slice(0, 6).map((m) => (
                  <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: "6px 0" }}>
                    <TAvatar t={t} name={m.name} size={26} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</div>
                      <div style={{ fontSize: 10.5, color: t.textMuted }}>{m.role || "Anggota"}</div>
                    </div>
                    <TTag t={t} tone="brand">{m.level || m.role || "Staff"}</TTag>
                  </div>
                ))}
                <button
                  onClick={() => setSettingsOpen(true)}
                  style={{
                    marginTop: 6, width: "100%", display: "flex", alignItems: "center", justifyContent: "center",
                    gap: 6, height: 30, borderRadius: t.radius.sm, border: `1px dashed ${t.border}`,
                    background: "transparent", color: t.textSecondary, fontSize: 11.5, fontWeight: 600,
                    cursor: "pointer", fontFamily: t.font,
                  }}>
                  <UserPlus size={13} /> Kelola anggota
                </button>
              </div>
            </TCard>

            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", borderBottom: `1px solid ${t.border}` }}>
                <Clock size={14} color={t.accent} />
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>Tenggat terdekat</span>
              </div>
              <div style={{ padding: "8px 14px 12px" }}>
                {upcoming.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada tenggat</div>
                ) : upcoming.map((task) => {
                  const lateTask = isLate(task);
                  return (
                    <button
                      key={task.id}
                      onClick={() => openDetail(task)}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left",
                        padding: "7px 0", background: "transparent", border: 0,
                        borderBottom: `1px dashed ${t.border}`, cursor: "pointer", fontFamily: t.font,
                      }}>
                      <span style={{
                        width: 36, height: 36, borderRadius: t.radius.sm, flex: "none",
                        background: t.subtle, border: `1px solid ${t.border}`, display: "grid",
                        placeItems: "center", lineHeight: 1, fontSize: 12, fontWeight: 700, color: t.text,
                      }}>
                        {new Date(task.due_date).getDate()}
                        <span style={{ fontSize: 8, fontWeight: 600, color: t.textMuted, textTransform: "uppercase" }}>
                          {fmtDate(task.due_date, { month: "short" })}
                        </span>
                      </span>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {task.name}
                        </span>
                        <span style={{ display: "block", fontSize: 10.5, color: lateTask ? t.danger : t.textMuted }}>
                          {lateTask ? "sudah lewat" : fmtDate(task.due_date, { day: "numeric", month: "long" })}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </TCard>

            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", borderBottom: `1px solid ${t.border}` }}>
                <Activity size={14} color={t.accent} />
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>Aktivitas</span>
              </div>
              <div style={{ padding: "10px 14px 14px" }}>
                {recent.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada aktivitas</div>
                ) : (
                  <div style={{ position: "relative", paddingLeft: 16 }}>
                    <span style={{ position: "absolute", left: 3, top: 4, bottom: 4, width: 1, background: t.border }} />
                    {recent.map((task) => (
                      <div key={task.id} style={{ position: "relative", paddingBottom: 10 }}>
                        <span style={{ position: "absolute", left: -16, top: 4, width: 7, height: 7, borderRadius: "50%", background: t.card, border: `2px solid ${t.accent}` }} />
                        <div style={{ fontSize: 11.5, color: t.text, lineHeight: 1.4 }}>
                          Task “{task.name}” · {task.status === "done" ? "selesai" : "diperbarui"}
                        </div>
                        <div style={{ fontSize: 10, color: t.textMuted }}>{fmtDate(task.updated_at || task.created_at)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TCard>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ drawer detail task */}
      <TDrawer
        t={t}
        open={!!openTask}
        onClose={() => setOpenTask(null)}
        title={openTask?.name || ""}
        subtitle={openTask ? `${STATUS[openTask.status]?.label || "To Do"}${openTask.due_date ? ` · jatuh tempo ${fmtDate(openTask.due_date)}` : ""}` : ""}>
        {openTask && (
          <div style={{ display: "grid", gap: 16 }}>
            {openTask.parent_id && (() => {
              const parentTask = tasks.find((x) => x.id === openTask.parent_id);
              return parentTask ? (
                <button
                  type="button"
                  onClick={() => openDetail(parentTask)}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6, width: "fit-content",
                    padding: "5px 10px", borderRadius: t.radius.sm,
                    border: `1px solid ${t.border}`, background: t.subtle,
                    color: t.textSecondary, fontSize: 11.5, fontWeight: 600,
                    cursor: "pointer", fontFamily: t.font,
                  }}
                >
                  <ArrowLeft size={12} /> Kembali ke induk: {parentTask.name}
                </button>
              ) : null;
            })()}

            {openTask.kr_name && (
              <div style={{
                display: "flex", alignItems: "flex-start", gap: 9,
                padding: "10px 12px", borderRadius: t.radius.md,
                background: t.accentSoft, border: `1px solid ${t.accent}33`,
              }}>
                <Target size={15} color={t.accent} style={{ flex: "none", marginTop: 2 }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: t.accent, textTransform: "uppercase", letterSpacing: ".04em" }}>
                    Key Result Terhubung{openTask.objective_name ? ` · ${openTask.objective_name}` : ""}
                  </div>
                  <div style={{ marginTop: 2, fontSize: 12.5, fontWeight: 600, color: t.text, lineHeight: 1.4 }}>
                    {openTask.kr_name}
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {Object.entries(STATUS).map(([id, s]) => (
                <button
                  key={id}
                  onClick={() => ubahStatus(id)}
                  style={{
                    padding: "6px 10px", borderRadius: t.radius.pill, cursor: "pointer",
                    border: `1px solid ${openTask.status === id ? t.accent : t.border}`,
                    background: openTask.status === id ? t.accentSoft : t.card,
                    color: openTask.status === id ? t.accent : t.textSecondary,
                    fontSize: 11.5, fontWeight: 700, fontFamily: t.font,
                  }}>
                  {s.label}
                </button>
              ))}
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              <TInput
                t={t}
                label={openTask.parent_id ? "Judul subtugas" : "Judul initiative / task"}
                value={editTask.name}
                onChange={(e) => setEditTask((p) => ({ ...p, name: e.target.value }))}
                onBlur={() => {
                  if (editTask.name.trim() && editTask.name !== openTask.name) {
                    simpanField({ name: editTask.name.trim() });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
              />
              <TTextarea
                t={t}
                label="Deskripsi"
                rows={3}
                value={editTask.description}
                placeholder="Tambahkan deskripsi…"
                onChange={(e) => setEditTask((p) => ({ ...p, description: e.target.value }))}
                onBlur={() => {
                  if (editTask.description !== (openTask.description || "")) {
                    simpanField({ description: editTask.description });
                  }
                }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                <TInput
                  t={t}
                  label="Tanggal mulai"
                  type="date"
                  value={editTask.start_date || ""}
                  max={editTask.due_date || undefined}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditTask((p) => ({ ...p, start_date: v }));
                    simpanField({ start_date: v || null });
                  }}
                />
                <TInput
                  t={t}
                  label="Deadline"
                  type="date"
                  value={editTask.due_date}
                  min={editTask.start_date || undefined}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditTask((p) => ({ ...p, due_date: v }));
                    simpanField({ due_date: v || null });
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 8 }}>
                Assignee ({editTask.assignee_ids.length} dipilih)
              </div>
              <AssigneePicker
                t={t}
                members={members}
                value={editTask.assignee_ids}
                onChange={(ids) => {
                  setEditTask((p) => ({ ...p, assignee_ids: ids }));
                  simpanField({ assignee_ids: ids });
                }}
                placeholder="Pilih Assignee…"
              />
            </div>

            {!openTask.parent_id && (
              <div style={{
                padding: 12, borderRadius: t.radius.md,
                background: t.subtle, border: `1px solid ${t.border}`,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <ListChecks size={14} color={t.accent} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: "uppercase", letterSpacing: ".04em" }}>
                    Subtugas ({subtasks.filter((s) => s.status === "done").length}/{subtasks.length})
                  </span>
                  {openTask.okr_initiative_id && (
                    <span style={{ marginLeft: "auto", fontSize: 10.5, fontWeight: 600, color: t.accent }}>
                      Sinkron OKR
                    </span>
                  )}
                </div>

                {subtasks.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: t.textMuted, marginBottom: 10 }}>
                    Belum ada subtugas. Tambahkan subtugas untuk memecah pekerjaan.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
                    {subtasks.map((sub) => {
                      const subNames = sub.assignee_names ? sub.assignee_names.split(",").filter(Boolean) : [];
                      const fullSub = tasks.find((x) => x.id === sub.id) || sub;
                      return (
                        <div
                          key={sub.id}
                          style={{
                            display: "flex", alignItems: "center", gap: 8,
                            padding: "7px 9px", borderRadius: t.radius.sm,
                            background: t.card, border: `1px solid ${t.border}`,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSubtugas(sub)}
                            title={sub.status === "done" ? "Tandai belum selesai" : "Tandai selesai"}
                            style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "flex", flex: "none" }}
                          >
                            {sub.status === "done"
                              ? <CheckCircle2 size={15} color={t.success} />
                              : <Circle size={15} color={t.gray400} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDetail(fullSub)}
                            style={{
                              flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: 0,
                              padding: 0, cursor: "pointer", fontFamily: t.font,
                            }}
                          >
                            <div style={{
                              fontSize: 12, fontWeight: 600,
                              color: sub.status === "done" ? t.textMuted : t.text,
                              textDecoration: sub.status === "done" ? "line-through" : "none",
                              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                            }}>
                              {sub.name}
                            </div>
                            {sub.due_date && (
                              <div style={{ fontSize: 10.5, color: isLate(sub) ? t.danger : t.textMuted, display: "inline-flex", alignItems: "center", gap: 3, marginTop: 1 }}>
                                <Calendar size={10} /> {fmtDate(sub.due_date)}
                              </div>
                            )}
                          </button>
                          {subNames.length > 0 && <TAvatarStack t={t} names={subNames} size={18} />}
                          {!hanyaLihat && (
                            <button
                              type="button"
                              onClick={() => hapusSubtugas(sub)}
                              title="Hapus subtugas"
                              style={{ background: "transparent", border: 0, padding: 2, color: t.danger, cursor: "pointer", display: "flex", flex: "none" }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {!hanyaLihat && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        value={newSubTitle}
                        onChange={(e) => setNewSubTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            tambahSubtugas();
                          }
                        }}
                        placeholder="Tambah subtugas baru…"
                        style={{
                          flex: 1, height: 34, padding: "0 10px", borderRadius: t.radius.sm,
                          border: `1px solid ${t.border}`, background: t.card, color: t.text,
                          fontSize: 12, fontFamily: t.font, outline: "none",
                        }}
                      />
                      <TIconButton
                        t={t}
                        title="Atur deadline & assignee subtugas"
                        onClick={() => setSubFormExtra((v) => !v)}
                        style={{
                          width: 34, height: 34,
                          background: subFormExtra ? t.accentSoft : t.card,
                          color: subFormExtra ? t.accent : t.textSecondary,
                          border: `1px solid ${subFormExtra ? t.accent : t.border}`,
                        }}
                      >
                        <Calendar size={13} />
                      </TIconButton>
                      <TButton
                        t={t}
                        variant="primary"
                        size="sm"
                        disabled={addingSub || !newSubTitle.trim()}
                        onClick={tambahSubtugas}
                        icon={<Plus size={13} />}
                      >
                        Tambah
                      </TButton>
                    </div>

                    {subFormExtra && (
                      <div style={{ display: "grid", gap: 8, padding: 9, borderRadius: t.radius.sm, background: t.card, border: `1px solid ${t.border}` }}>
                        <TInput
                          t={t}
                          label="Deadline subtugas (opsional)"
                          type="date"
                          value={newSubDue}
                          onChange={(e) => setNewSubDue(e.target.value)}
                        />
                        <div>
                          <div style={{ fontSize: 10.5, fontWeight: 700, color: t.textMuted, marginBottom: 4 }}>
                            Assignee subtugas (opsional, default Anda)
                          </div>
                          <AssigneePicker
                            t={t}
                            members={members}
                            value={newSubAssignees}
                            onChange={setNewSubAssignees}
                            placeholder="Pilih assignee subtugas…"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: "uppercase", letterSpacing: ".04em" }}>
                  Lampiran
                </span>
                <label style={{ marginLeft: "auto", cursor: "pointer" }}>
                  <input
                    type="file"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) unggah(f);
                      e.target.value = "";
                    }}
                  />
                  <span style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 10px",
                    borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                    fontSize: 11.5, fontWeight: 600, color: t.textSecondary, background: t.card,
                  }}>
                    <Paperclip size={12} /> Unggah
                  </span>
                </label>
              </div>

              {attachments.length === 0 ? (
                <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada lampiran</div>
              ) : (
                <div style={{ display: "grid", gap: 6 }}>
                  {attachments.map((a) => (
                    <div key={a.id} style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "8px 10px",
                      border: `1px solid ${t.border}`, borderRadius: t.radius.sm, background: t.subtle,
                    }}>
                      <FileText size={14} color={t.accent} />
                      <span style={{ minWidth: 0, flex: 1, fontSize: 12, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {a.original_name || a.filename}
                      </span>
                      <a href={api.downloadPMAttachment(a.id)} target="_blank" rel="noreferrer" style={{ color: t.accent, display: "inline-flex" }} title="Unduh">
                        <Download size={14} />
                      </a>
                      <button onClick={() => hapusLampiran(a.id)} style={{ background: "transparent", border: 0, color: t.danger, cursor: "pointer", display: "inline-flex" }} title="Hapus">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 8 }}>
                Komentar ({comments.length})
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                {comments.map((c) => (
                  <div key={c.id} style={{ display: "flex", gap: 8 }}>
                    <TAvatar t={t} name={c.author_name || c.member_name || "?"} size={26} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: t.text }}>
                        {c.author_name || c.member_name || "Anggota"}
                        <span style={{ marginLeft: 6, fontWeight: 500, color: t.textMuted, fontSize: 10.5 }}>
                          {fmtDate(c.created_at)}
                        </span>
                        {String(c.author_id) === String(currentUser?.id) && (
                          <button
                            onClick={() => hapusKomentar(c.id)}
                            style={{ marginLeft: 6, background: "transparent", border: 0, color: t.danger, cursor: "pointer", fontSize: 10.5 }}>
                            hapus
                          </button>
                        )}
                      </div>
                      <div style={{
                        marginTop: 3, padding: "7px 10px", borderRadius: t.radius.sm,
                        background: t.subtle, border: `1px solid ${t.border}`,
                        fontSize: 12, color: t.textSecondary, lineHeight: 1.55, whiteSpace: "pre-wrap",
                      }}>
                        <RichText text={c.content || c.comment} members={members} t={t} />
                      </div>
                    </div>
                  </div>
                ))}
                {comments.length === 0 && <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada komentar</div>}
              </div>

              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <MentionInput
                  t={t}
                  value={commentText}
                  onChange={setCommentText}
                  onSubmit={kirimKomentar}
                  members={members}
                  placeholder="Tulis komentar… ketik @ untuk mention atau tempel link"
                  inputHeight={38}
                />
                <TButton t={t} variant="primary" size="sm" disabled={busy || !commentText.trim()} onClick={kirimKomentar} icon={<Send size={13} />}>
                  Kirim
                </TButton>
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 12 }}>
              <TButton t={t} variant="danger" icon={<Trash2 size={14} />} onClick={() => hapusTask(openTask)}>
                Hapus task
              </TButton>
            </div>
          </div>
        )}
      </TDrawer>

      {/* ------------------------------------------------- panel notifikasi */}
      <TDrawer
        t={t}
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="Notifikasi workspace"
        subtitle={`${notifUnread} belum dibaca`}
        width={400}
        footer={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, color: t.textMuted }}>{notifications.length} notifikasi</span>
            <TButton t={t} size="sm" onClick={tandaiSemua} disabled={!notifUnread}>Tandai semua dibaca</TButton>
          </div>
        }>
        {notifications.length === 0 ? (
          <TEmpty t={t} title="Belum ada notifikasi" hint="Aktivitas workspace akan muncul di sini." />
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {notifications.map((n) => (
              <button
                key={n.id}
                onClick={() => tandaiDibaca(n)}
                style={{
                  textAlign: "left", padding: "10px 12px", borderRadius: t.radius.md,
                  border: `1px solid ${n.is_read ? t.border : t.primary200}`,
                  background: n.is_read ? t.card : t.primary50,
                  cursor: "pointer", fontFamily: t.font,
                }}>
                <div style={{ fontSize: 12.5, fontWeight: n.is_read ? 500 : 700, color: t.text }}>
                  {n.title || n.message || "Notifikasi"}
                </div>
                {n.body && <div style={{ marginTop: 3, fontSize: 11.5, color: t.textSecondary }}>{n.body}</div>}
                <div style={{ marginTop: 4, fontSize: 10.5, color: t.textMuted }}>{fmtDate(n.created_at)}</div>
              </button>
            ))}
          </div>
        )}
      </TDrawer>

      {/* --------------------------------------------------- modal form */}
      <TDrawer
        t={t}
        open={!!modal}
        onClose={() => setModal(null)}
        title={
          modal?.type === "category"
            ? modal.editingId ? "Edit category" : "Category baru"
            : modal?.type === "list"
              ? modal.editingId ? "Edit list" : "List baru"
              : "Task baru"
        }
        footer={
          <>
            <TButton t={t} onClick={() => setModal(null)}>Batal</TButton>
            <TButton t={t} variant="primary" onClick={simpanForm} disabled={busy || !(form.name || "").trim()}>Simpan</TButton>
          </>
        }>
        <div style={{ display: "grid", gap: 14 }}>
        <TInput
          t={t}
          label="Nama"
          autoFocus
          value={form.name || ""}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder={modal?.type === "task" ? "Nama task" : "Nama"}
        />

        {modal?.type === "category" && (
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Warna</div>
            <div style={{ display: "flex", gap: 8 }}>
              {WARNA.map((w) => (
                <button
                  key={w}
                  onClick={() => setForm({ ...form, color: w })}
                  style={{
                    width: 28, height: 28, borderRadius: 8, background: w, cursor: "pointer",
                    border: form.color === w ? `2px solid ${t.text}` : `1px solid ${t.border}`,
                  }}
                  title={w}
                />
              ))}
            </div>
          </div>
        )}

        {modal?.type === "task" && (
          <>
            <TInput
              t={t}
              label="Deadline (opsional)"
              type="date"
              value={form.due_date || ""}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
            />
            <TTextarea
              t={t}
              label="Deskripsi (opsional)"
              rows={3}
              value={form.description || ""}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Assignee</div>
              <AssigneePicker
                t={t}
                members={members}
                value={form.assignee_ids || []}
                onChange={(ids) => setForm({ ...form, assignee_ids: ids })}
                placeholder="Pilih Assignee…"
              />
            </div>
          </>
        )}
        </div>
      </TDrawer>

      {/* ---------------------------------------------- pengaturan workspace */}
      <TDrawer
        t={t}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        width={520}
        title="Pengaturan workspace"
        footer={
          <>
            <TButton t={t} onClick={() => setSettingsOpen(false)}>Tutup</TButton>
            <TButton t={t} variant="primary" onClick={simpanSetelan} disabled={busy || !settingsForm.name.trim()}>Simpan</TButton>
          </>
        }>
        <TInput
          t={t}
          label="Nama workspace"
          value={settingsForm.name}
          onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
        />
        <TTextarea
          t={t}
          label="Deskripsi"
          rows={2}
          value={settingsForm.description}
          onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
        />
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Warna</div>
          <div style={{ display: "flex", gap: 8 }}>
            {WARNA.map((w) => (
              <button
                key={w}
                onClick={() => setSettingsForm({ ...settingsForm, color: w })}
                style={{
                  width: 28, height: 28, borderRadius: 8, background: w, cursor: "pointer",
                  border: settingsForm.color === w ? `2px solid ${t.text}` : `1px solid ${t.border}`,
                }}
                title={w}
              />
            ))}
          </div>
        </div>

        {/* Visibilitas — sama pola dengan form buat workspace di AppShell */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Visibilitas</div>
          <div style={{ display: "flex", gap: 8 }}>
            {[
              { nilai: false, judul: "Public", ket: "Terlihat seluruh tim" },
              { nilai: true, judul: "Private", ket: "Hanya anggota workspace" },
            ].map((opsi) => {
              const aktif = !!settingsForm.is_private === opsi.nilai;
              return (
                <button
                  key={opsi.judul}
                  type="button"
                  onClick={() => setSettingsForm({ ...settingsForm, is_private: opsi.nilai })}
                  style={{
                    flex: 1, textAlign: "left", cursor: "pointer", padding: "8px 10px",
                    borderRadius: t.radius.sm, fontFamily: t.font,
                    background: aktif ? t.accentSoft : t.card,
                    border: `1px solid ${aktif ? t.accent : t.border}`,
                  }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: aktif ? t.accent : t.text }}>{opsi.judul}</div>
                  <div style={{ fontSize: 10.5, color: t.textMuted }}>{opsi.ket}</div>
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 6, fontSize: 10.5, color: t.textMuted }}>
            Private: hanya pemilik dan anggota yang di-assign bisa membuka workspace ini.
            Saat diubah, {members.length} anggota yang ada tetap punya akses.
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: t.text, marginBottom: 8 }}>
            Anggota ({members.length})
          </div>
          <div style={{ display: "grid", gap: 6, maxHeight: 190, overflowY: "auto" }}>
            {members.map((m) => (
              <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <TAvatar t={t} name={m.name} size={24} />
                <span style={{ minWidth: 0, flex: 1, fontSize: 12, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {m.name}
                  <span style={{ marginLeft: 6, fontSize: 10.5, color: t.textMuted }}>{m.level || m.role || ""}</span>
                </span>
                <TIconButton t={t} title="Keluarkan" onClick={() => keluarkanAnggota(m)} style={{ width: 26, height: 26, color: t.danger }}>
                  <X size={13} />
                </TIconButton>
              </div>
            ))}
          </div>

          {anggotaBelum.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <FormDropdown
                value=""
                onChange={(v) => {
                  if (v) tambahAnggota(v);
                }}
                searchable
                placeholder="+ Tambah anggota…"
                options={anggotaBelum.map((m) => ({
                  value: m.id,
                  label: m.name,
                  sub: m.division_name || m.level || "",
                  user: m,
                }))}
              />
            </div>
          )}
        </div>
      </TDrawer>

      <style>{`.ui-row:hover{background:${t.subtle}}`}</style>
    </div>
  );
}
