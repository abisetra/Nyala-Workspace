import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showConfirm } from "../utils/alert.js";
import { inspectUpload, isRejectionMessage } from "../utils/fileGuard.js";
import { ArrowLeft, Plus, Calendar, Paperclip, CheckCircle2, Circle, Trash2, Edit2, ChevronDown, ChevronRight, Settings, Bell, X, MessageSquare, Upload, Download, FileText, ListChecks, AlertTriangle, Users, Clock, Activity } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { api } from "../api.js";
import { ambilTujuan, hapusTujuan, KUNCI_TASK } from "../lib/notif.js";
import { tugasTerlambat, lewatTenggat } from "../lib/tenggat.js";
import { Avatar } from "../components/UI.jsx";
import { MODE_TAMPILAN, ViewSwitcher, TaskBoard, TaskTimeline, TaskKotak } from "../ui/TaskViews.jsx";

export function PMWorkspaceDetailPage({ currentUser, workspace, onBack }) {
  const [tampilan, setTampilan] = useState("list"); // list | board | timeline | box
  const [categories, setCategories] = useState([]);
  const [lists, setLists] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [allMembers, setAllMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedCategories, setExpandedCategories] = useState({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [workspaceNotifications, setWorkspaceNotifications] = useState([]);
  const [showNotificationsPanel, setShowNotificationsPanel] = useState(false);

  // Modals
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showListModal, setShowListModal] = useState(false);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAssigneeModal, setShowAssigneeModal] = useState(false);
  const [showTaskDetailModal, setShowTaskDetailModal] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [editingCategory, setEditingCategory] = useState(null);
  const [editingList, setEditingList] = useState(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", color: "#E8590C" });
  const [listForm, setListForm] = useState({ name: "", category_id: "" });
  const [settingsForm, setSettingsForm] = useState({
    name: workspace.name,
    description: workspace.description || "",
    color: workspace.color || "#E8590C"
  });

  // Task detail data
  const [taskComments, setTaskComments] = useState([]);
  const [taskAttachments, setTaskAttachments] = useState([]);
  const [commentInput, setCommentInput] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState(false);
  const [editingTaskDesc, setEditingTaskDesc] = useState(false);
  const [editTaskForm, setEditTaskForm] = useState({ name: "", description: "" });
  const [taskViewTab, setTaskViewTab] = useState("active"); // active | my-tasks | completed
  const [showEditAssigneeModal, setShowEditAssigneeModal] = useState(false);
  const [editingAssignees, setEditingAssignees] = useState([]);
  const [editingDeadline, setEditingDeadline] = useState(false);

  // Forms
  const [taskForm, setTaskForm] = useState({
    name: "",
    description: "",
    list_id: "",
    assignee_ids: [],
    due_date: "",
    status: "todo"
  });

  useEffect(() => {
    loadAll();
    loadUnreadCount();

    // Poll unread count for realtime updates
    const interval = setInterval(loadUnreadCount, 5000);
    return () => clearInterval(interval);
  }, [workspace]);

  async function loadUnreadCount() {
    try {
      const notifs = await api.getNotifications({ limit: 100 });
      const workspaceNotifs = notifs.filter(n =>
        n.link && n.link.includes(`pm-workspace:${workspace.id}`) && !n.is_read
      );
      setUnreadCount(workspaceNotifs.length);
      setWorkspaceNotifications(notifs.filter(n =>
        n.link && n.link.includes(`pm-workspace:${workspace.id}`)
      ));
    } catch (err) {
      console.error("Failed to load unread count:", err);
    }
  }

  async function handleSaveSettings() {
    if (!settingsForm.name.trim()) {
      showError("Nama workspace tidak boleh kosong");
      return;
    }
    try {
      await api.updatePMWorkspace(workspace.id, settingsForm);
      showSuccess("Pengaturan workspace berhasil disimpan");
      setShowSettingsModal(false);
      // Update parent
      if (onBack) {
        onBack(); // Go back to refresh
      }
    } catch (err) {
      showError("Gagal menyimpan pengaturan: " + err.message);
    }
  }

  async function handleMarkNotificationRead(notif) {
    try {
      await api.markNotificationRead(notif.id);
      await loadUnreadCount();
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  }

  async function loadAll() {
    try {
      const [cats, lsts, tsks, mems, allMems] = await Promise.all([
        api.getPMCategories(workspace.id),
        api.getPMLists(workspace.id),
        api.getPMTasks(workspace.id),
        api.getPMWorkspaceMembers(workspace.id),
        api.members()
      ]);
      setCategories(cats || []);
      setLists(lsts || []);
      setTasks(tsks || []);
      setMembers(mems || []);
      setAllMembers(allMems || []);

      // Expand all categories by default
      const expanded = {};
      cats.forEach(cat => { expanded[cat.id] = true; });
      setExpandedCategories(expanded);
    } catch (err) {
      console.error("Failed to load workspace data:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateCategory() {
    if (!categoryForm.name.trim()) return;
    try {
      if (editingCategory) {
        await api.updatePMCategory(editingCategory.id, categoryForm);
        showSuccess("Category berhasil diupdate");
      } else {
        await api.createPMCategory(workspace.id, categoryForm);
        showSuccess("Category berhasil dibuat");
      }
      setShowCategoryModal(false);
      setCategoryForm({ name: "", color: "#E8590C" });
      setEditingCategory(null);
      loadAll();
    } catch (err) {
      showError("Gagal menyimpan category: " + err.message);
    }
  }

  async function handleDeleteCategory(categoryId) {
    const result = await showConfirm("Hapus category ini? Semua list dan task di dalamnya akan ikut terhapus.");
    if (!result.isConfirmed) return;
    try {
      await api.deletePMCategory(categoryId);
      showSuccess("Category berhasil dihapus");
      loadAll();
    } catch (err) {
      showError("Gagal menghapus category: " + err.message);
    }
  }

  async function handleCreateList() {
    if (!listForm.name.trim() || !listForm.category_id) return;
    try {
      if (editingList) {
        await api.updatePMList(editingList.id, listForm);
        showSuccess("List berhasil diupdate");
      } else {
        await api.createPMList(workspace.id, listForm);
        showSuccess("List berhasil dibuat");
      }
      setShowListModal(false);
      setListForm({ name: "", category_id: "" });
      setEditingList(null);
      loadAll();
    } catch (err) {
      showError("Gagal menyimpan list: " + err.message);
    }
  }

  async function handleCreateTask() {
    if (!taskForm.name.trim() || !taskForm.list_id) return;
    try {
      await api.createPMTask(taskForm.list_id, {
        name: taskForm.name,
        description: taskForm.description,
        assignee_ids: taskForm.assignee_ids,
        due_date: taskForm.due_date,
        status: taskForm.status
      });
      setShowTaskModal(false);
      setTaskForm({ name: "", description: "", list_id: "", assignee_ids: [], due_date: "", status: "todo" });
      loadAll();
    } catch (err) {
      showError("Gagal membuat task: " + err.message);
    }
  }

  async function handleUpdateTaskStatus(task, newStatus) {
    try {
      await api.updatePMTask(task.id, { status: newStatus });

      // Update selectedTask if modal is open
      if (selectedTask && selectedTask.id === task.id) {
        setSelectedTask({ ...selectedTask, status: newStatus });
      }

      loadAll();
    } catch (err) {
      console.error("Failed to update task status:", err);
      showError("Gagal update status: " + err.message);
    }
  }

  async function handleSaveTaskTitle() {
    if (!editTaskForm.name.trim()) {
      showError("Judul task tidak boleh kosong");
      return;
    }
    try {
      await api.updatePMTask(selectedTask.id, { name: editTaskForm.name });
      setSelectedTask({ ...selectedTask, name: editTaskForm.name });
      setEditingTaskTitle(false);
      showSuccess("Judul task berhasil diupdate");
      loadAll();
    } catch (err) {
      showError("Gagal update judul: " + err.message);
    }
  }

  async function handleSaveTaskDesc() {
    try {
      await api.updatePMTask(selectedTask.id, { description: editTaskForm.description });
      setSelectedTask({ ...selectedTask, description: editTaskForm.description });
      setEditingTaskDesc(false);
      showSuccess("Deskripsi task berhasil diupdate");
      loadAll();
    } catch (err) {
      showError("Gagal update deskripsi: " + err.message);
    }
  }

  function handleOpenEditAssignee() {
    // Parse current assignees - keep as strings since member IDs are strings
    const currentAssignees = selectedTask.assignee_ids
      ? selectedTask.assignee_ids.split(',').filter(id => id.trim())
      : [];
    setEditingAssignees(currentAssignees);
    setShowEditAssigneeModal(true);
  }

  async function handleSaveAssignees() {
    try {
      // Filter out invalid assignee IDs (null, undefined, empty strings, NaN)
      const validAssignees = editingAssignees.filter(id => id && id !== 'NaN' && String(id).trim() !== '');

      await api.updatePMTask(selectedTask.id, { assignee_ids: validAssignees });

      // Reload task details
      const fullTask = await api.getPMTask(selectedTask.id);
      setSelectedTask(fullTask);

      setShowEditAssigneeModal(false);
      showSuccess("Assignee berhasil diupdate");
      loadAll();
    } catch (err) {
      showError("Gagal update assignee: " + err.message);
    }
  }

  async function handleSaveDeadline(newDeadline) {
    try {
      await api.updatePMTask(selectedTask.id, { due_date: newDeadline });

      // Reload task details
      const fullTask = await api.getPMTask(selectedTask.id);
      setSelectedTask(fullTask);

      setEditingDeadline(false);
      showSuccess("Deadline berhasil diupdate");
      loadAll();
    } catch (err) {
      showError("Gagal update deadline: " + err.message);
    }
  }

  function toggleAssignee(memberId) {
    if (editingAssignees.includes(memberId)) {
      setEditingAssignees(editingAssignees.filter(id => id !== memberId));
    } else {
      setEditingAssignees([...editingAssignees, memberId]);
    }
  }

  async function handleDeleteTask(taskId) {
    const result = await showConfirm("Hapus task ini?"); if (!result.isConfirmed) return;
    try {
      await api.deletePMTask(taskId);
      loadAll();
    } catch (err) {
      showError("Gagal menghapus task: " + err.message);
    }
  }

  async function handleDeleteList(listId) {
    const result = await showConfirm("Hapus list ini? Semua task di dalam list akan ikut terhapus."); if (!result.isConfirmed) return;
    try {
      await api.deletePMList(listId);
      loadAll();
    } catch (err) {
      showError("Gagal menghapus list: " + err.message);
    }
  }

  // Notifikasi "task ditugaskan" menyimpan id task; buka detailnya otomatis.
  useEffect(() => {
    if (!tasks.length) return;
    const id = ambilTujuan(KUNCI_TASK);
    if (!id) return;
    const ketemu = tasks.find((x) => String(x.id) === String(id));
    if (!ketemu) return;
    hapusTujuan(KUNCI_TASK);
    openTaskDetail(ketemu);
  }, [tasks]);

  async function openTaskDetail(task) {
    setShowTaskDetailModal(true);
    setCommentInput("");
    setSelectedFile(null);
    setEditingTaskTitle(false);
    setEditingTaskDesc(false);
    setEditTaskForm({ name: task.name, description: task.description || "" });

    // Load full task details from backend
    try {
      const fullTask = await api.getPMTask(task.id);
      setSelectedTask(fullTask);
      setEditTaskForm({ name: fullTask.name, description: fullTask.description || "" });
    } catch (e) {
      console.error("Failed to load task details:", e);
      setSelectedTask(task); // fallback to list data
    }

    // Load comments with attachments
    try {
      const data = await api.getPMTaskComments(task.id);
      setTaskComments(data.comments || []);
      setTaskAttachments(data.standaloneAttachments || []);
    } catch (e) {
      console.error("Failed to load task comments:", e);
    }
  }

  async function handleAddComment() {
    if ((!commentInput.trim() && !selectedFile) || !selectedTask) return;

    try {
      // Create comment first (even if empty, if there's a file)
      const commentData = await api.addPMTaskComment(selectedTask.id, commentInput.trim() || "(file attachment)");

      // Upload file with comment_id if file selected
      if (selectedFile) {
        setUploadingFile(true);
        await api.uploadPMTaskAttachment(selectedTask.id, selectedFile, commentData.id);
        setUploadingFile(false);
      }

      setCommentInput("");
      setSelectedFile(null);

      // Reload comments
      const data = await api.getPMTaskComments(selectedTask.id);
      setTaskComments(data.comments || []);
      setTaskAttachments(data.standaloneAttachments || []);
    } catch (e) {
      console.error("Failed to add comment:", e);
      setUploadingFile(false);
    }
  }

  async function handleDeleteComment(commentId) {
    const result = await showConfirm("Hapus komentar ini?"); if (!result.isConfirmed) return;

    try {
      await api.deletePMTaskComment(commentId);

      // Reload comments and attachments
      const data = await api.getPMTaskComments(selectedTask.id);
      setTaskComments(data.comments || []);
      setTaskAttachments(data.standaloneAttachments || []);
    } catch (e) {
      console.error("Failed to delete comment:", e);
    }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !selectedTask) return;

    // Berkas mencurigakan -> popup peringatan, jangan dikirim ke server
    const cek = inspectUpload(file);
    if (cek.suspicious) {
      e.target.value = "";
      await showWarning(cek.reason, "Berkas ditolak");
      return;
    }

    setUploadingFile(true);
    try {
      await api.uploadPMTaskAttachment(selectedTask.id, file);

      // Reload attachments
      const attachments = await api.getPMTaskAttachments(selectedTask.id);
      setTaskAttachments(attachments);
    } catch (err) {
      console.error("Failed to upload file:", err);
      if (isRejectionMessage(err.message)) {
        await showWarning(err.message, "Berkas ditolak");
      } else {
        showError("Gagal upload file: " + err.message);
      }
    } finally {
      setUploadingFile(false);
      e.target.value = "";
    }
  }

  async function handleDeleteAttachment(attachmentId) {
    const result = await showConfirm("Hapus file ini?"); if (!result.isConfirmed) return;

    try {
      await api.deletePMAttachment(attachmentId);

      // Reload comments and attachments
      const data = await api.getPMTaskComments(selectedTask.id);
      setTaskComments(data.comments || []);
      setTaskAttachments(data.standaloneAttachments || []);
    } catch (e) {
      console.error("Failed to delete attachment:", e);
    }
  }

  function toggleCategory(catId) {
    setExpandedCategories(prev => ({ ...prev, [catId]: !prev[catId] }));
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper }}>
        <div className="text-lg font-medium" style={{ color: C.mute }}>Memuat workspace...</div>
      </div>
    );
  }

  // ---- Ringkasan angka untuk kartu statistik ----
  const totalTasks = tasks.length;
  // Token warna untuk komponen mode tampilan (dipakai bersama tampilan modern).
  const tKlasik = {
    font: "inherit",
    accent: C.flame,
    accentSoft: C.flame + "18",
    card: C.card,
    subtle: C.paper,
    border: C.line,
    text: C.text,
    textSecondary: C.mute,
    textMuted: C.mute,
    success: C.green,
    danger: C.red,
    gray400: C.mute,
    radius: { sm: 8, md: 10, lg: 12 },
    shadow: { card: "var(--sd-1)", pop: "0 12px 30px -12px rgba(15,23,42,.35)" },
  };

  const STATUS_PM = {
    todo: { label: "To Do", color: C.mute },
    in_progress: { label: "In Progress", color: C.blue },
    blocked: { label: "Blocked", color: C.red },
    on_hold: { label: "On Hold", color: C.flame },
    done: { label: "Done", color: C.green },
  };

  // Workspace publik yang bukan milik/diikuti: hanya bisa dilihat.
  const hanyaLihat = !workspace?.my_role && Number(workspace?.is_private) !== 1;

  const fmtTanggal = (d) =>
    d ? new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "—";

  // Terlambat baru dihitung H+1 setelah tenggat.
  const terlambat = (task) => tugasTerlambat(task);

  const namaKategoriTask = (task) => {
    const list = lists.find((l) => l.id === task.list_id);
    if (!list) return "Tanpa list";
    const kategori = categories.find((c) => c.id === list.category_id);
    return kategori ? kategori.name + " · " + list.name : list.name;
  };

  const doneTasks = tasks.filter(t => t.status === "done").length;
  const overdueTasks = tasks.filter((t) => tugasTerlambat(t));
  const completionPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

  // Task terdekat yang belum selesai, untuk rail kanan.
  const upcoming = tasks
    .filter(t => t.status !== "done" && t.due_date)
    .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
    .slice(0, 3);

  // Aktivitas terbaru: notifikasi workspace bila ada; kalau kosong, pakai
  // task yang paling baru diperbarui supaya rail tidak tampak kosong.
  const activityItems = (workspaceNotifications || []).length
    ? workspaceNotifications.slice(0, 4).map(n => ({
        id: n.id,
        message: n.message || n.title || "Aktivitas workspace",
        created_at: n.created_at,
      }))
    : tasks
        .slice()
        .sort((a, b) => (b.updated_at || b.created_at || 0) - (a.updated_at || a.created_at || 0))
        .slice(0, 4)
        .map(t => ({
          id: t.id,
          message: `Task "${t.name}" · ${t.status === "done" ? "selesai" : "diperbarui"}`,
          created_at: t.updated_at || t.created_at,
        }));

  const stats = [
    { id: "total", label: "Total task", value: totalTasks, icon: ListChecks, foot: `${categories.length} category · ${lists.length} list` },
    { id: "done", label: "Selesai", value: `${doneTasks} / ${totalTasks}`, icon: CheckCircle2, foot: `${completionPct}% tingkat penyelesaian`, tone: "ok" },
    { id: "late", label: "Terlambat", value: overdueTasks.length, icon: AlertTriangle, foot: overdueTasks.length ? "perlu perhatian" : "semua sesuai jadwal", tone: overdueTasks.length ? "bad" : "ok" },
    { id: "people", label: "Anggota", value: members.length, icon: Users, foot: "punya akses workspace" },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ background: C.paper }}>
      {/* ---------------------------------------------------------------- Header */}
      <div className="shrink-0 border-b" style={{ background: C.card, borderColor: C.line }}>
        <div className="px-5 pb-0 pt-4">
          <div className="flex items-start gap-3">
            <button
              onClick={onBack}
              className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-ui border transition-colors"
              style={{ borderColor: C.line, color: C.mute }}
              title="Kembali ke daftar workspace">
              <ArrowLeft size={16} />
            </button>

            <div
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] text-lg"
              style={{ background: (workspace.color || C.ember) + "22", border: `1px solid ${(workspace.color || C.ember)}33` }}>
              {workspace.icon || "📁"}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="truncate text-[21px] font-extrabold leading-tight tracking-tight"
                  style={{ color: C.text, letterSpacing: "-.4px" }}>
                  {workspace.name}
                </h1>
                <span
                  className="rounded-full px-2 py-[2px] text-[10px] font-bold"
                  style={{ background: C.green + "1A", color: C.green }}>
                  Aktif
                </span>
                <span
                  className="rounded-full px-2 py-[2px] text-[10px] font-bold"
                  style={{ background: C.flame + "14", color: C.flame }}>
                  {workspace.visibility === "private" ? "Private" : "Public"}
                </span>
                {unreadCount > 0 && (
                  <span
                    className="grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[9.5px] font-bold text-white"
                    style={{ background: C.red }}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-[11.5px]" style={{ color: C.mute }}>
                {workspace.description || "Kelola category, list, dan task workspace ini"}
                {" · "}
                {members.length} anggota
                {" · "}
                diperbarui {tasks.length ? "baru saja" : "—"}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => setShowNotificationsPanel(!showNotificationsPanel)}
                className="relative grid h-[34px] w-[34px] place-items-center rounded-ui border transition-colors"
                style={{ borderColor: C.line, background: C.card, color: C.mute }}
                title="Notifikasi workspace">
                <Bell size={15} />
                {unreadCount > 0 && (
                  <span
                    className="absolute -right-1 -top-1 grid h-4 min-w-[16px] place-items-center rounded-full px-1 text-[9px] font-bold text-white"
                    style={{ background: C.red, boxShadow: `0 0 0 2px ${C.card}` }}>
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {hanyaLihat ? (
                <span
                  className="rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}
                  title="Workspace publik: minta ditambahkan sebagai anggota untuk mengubah">
                  Hanya lihat
                </span>
              ) : (
                <button
                  onClick={() => setShowSettingsModal(true)}
                  className="ui-btn ui-btn-secondary ui-btn-sm"
                  title="Pengaturan workspace">
                  <Settings size={13} />
                  Atur
                </button>
              )}

              <button
                onClick={() => setShowCategoryModal(true)}
                className="ui-btn ui-btn-primary ui-btn-sm"
                title="Tambah category">
                <Plus size={14} />
                Category
              </button>
            </div>
          </div>

          {/* Tab underline + petunjuk */}
          <div className="mt-3 flex items-end justify-between gap-3 border-b" style={{ borderColor: C.line }}>
            <div className="flex items-center gap-1">
              {[
                { id: "active", label: "Aktif", count: tasks.filter(t => t.status !== "done").length },
                { id: "my-tasks", label: "My Tasks", count: tasks.filter(t => t.status !== "done" && t.assignee_ids && t.assignee_ids.split(",").includes(String(currentUser.id))).length },
                { id: "completed", label: "Selesai", count: doneTasks },
              ].map((tab) => {
                const on = taskViewTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setTaskViewTab(tab.id)}
                    className="flex items-center gap-1.5 px-3 pb-2.5 pt-1 text-[12.5px] transition-colors"
                    style={{
                      color: on ? C.flame : C.mute,
                      fontWeight: on ? 700 : 500,
                      borderBottom: `2px solid ${on ? C.flame : "transparent"}`,
                      marginBottom: -1,
                    }}>
                    {tab.label}
                    <span
                      className="rounded-full px-1.5 text-[10px] font-bold"
                      style={{ background: on ? C.flame + "18" : C.surface3, color: on ? C.flame : C.mute }}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <span className="hidden pb-2 text-[10.5px] sm:block" style={{ color: C.mute }}>
              Category mengelompokkan list · list menampung task
            </span>
          </div>

          {/* Mode tampilan (list / board / timeline / kotak) */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ViewSwitcher t={tKlasik} value={tampilan} onChange={setTampilan} />
            <span className="text-[10.5px]" style={{ color: C.mute }}>
              {MODE_TAMPILAN.find((m) => m.id === tampilan)?.label} · {tasks.length} task
            </span>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------------- Content */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {categories.length === 0 ? (
          <div className="ui-card mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
            <div
              className="mb-3 grid h-11 w-11 place-items-center rounded-xl"
              style={{ background: C.paper, color: C.mute }}>
              <Plus size={20} />
            </div>
            <h3 className="text-[13px] font-bold" style={{ color: C.text }}>
              Mulai organisir proyek
            </h3>
            <p className="mt-1 max-w-xs text-[11.5px] leading-relaxed" style={{ color: C.mute }}>
              Buat category pertama untuk mengelompokkan list dan task workspace ini.
            </p>
            <button
              onClick={() => setShowCategoryModal(true)}
              className="ui-btn ui-btn-primary mt-4">
              <Plus size={14} />
              Buat Category
            </button>
          </div>
        ) : tampilan !== "list" ? (
          <div>
            {tampilan === "board" && (
              <TaskBoard
                t={tKlasik}
                tasks={tasks}
                STATUS={STATUS_PM}
                fmtDate={fmtTanggal}
                isLate={terlambat}
                onOpen={openTaskDetail}
                onToggle={(task) => handleUpdateTaskStatus(task, task.status === "done" ? "todo" : "done")}
                onStatusChange={(task, status) => handleUpdateTaskStatus(task, status)}
                namaKategori={namaKategoriTask}
              />
            )}
            {tampilan === "timeline" && (
              <TaskTimeline
                t={tKlasik}
                tasks={tasks}
                STATUS={STATUS_PM}
                fmtDate={fmtTanggal}
                isLate={terlambat}
                onOpen={openTaskDetail}
                namaKategori={namaKategoriTask}
              />
            )}
            {tampilan === "box" && (
              <TaskKotak
                t={tKlasik}
                tasks={tasks}
                STATUS={STATUS_PM}
                fmtDate={fmtTanggal}
                isLate={terlambat}
                onOpen={openTaskDetail}
                onToggle={(task) => handleUpdateTaskStatus(task, task.status === "done" ? "todo" : "done")}
                namaKategori={namaKategoriTask}
              />
            )}
          </div>
        ) : (
          <>
            {/* Banner peringatan bila ada task lewat tenggat */}
            {overdueTasks.length > 0 && (
              <div
                className="mb-3 flex items-center gap-2.5 rounded-ui px-3.5 py-2.5 text-[12px]"
                style={{ background: C.flame + "12", border: `1px solid ${C.flame}28`, color: C.text }}>
                <AlertTriangle size={15} style={{ color: C.flame }} />
                <span>
                  <b>{overdueTasks.length} task</b> melewati tenggat dan belum selesai.
                </span>
                <button
                  onClick={() => setTaskViewTab("active")}
                  className="ml-auto rounded-full px-2.5 py-1 text-[11px] font-bold"
                  style={{ background: C.card, border: `1px solid ${C.flame}33`, color: C.flame }}>
                  Tinjau
                </button>
              </div>
            )}

            {/* Kartu statistik */}
            <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
              {stats.map((s) => {
                const tone = s.tone === "ok" ? C.green : s.tone === "bad" ? C.red : C.flame;
                return (
                  <div
                    key={s.id}
                    className="relative overflow-hidden rounded-card border"
                    style={{ background: C.card, borderColor: C.line, boxShadow: "var(--sd-2)", minHeight: 122 }}>
                    <div
                      className="absolute grid place-items-center rounded-full"
                      style={{
                        top: -18,
                        right: -18,
                        width: 100,
                        height: 100,
                        background: C.flame + "0F",
                        color: C.flame,
                        boxShadow: `inset 0 0 0 1px ${C.flame}22`,
                      }}>
                      <s.icon size={30} strokeWidth={1.6} />
                    </div>
                    <div className="flex h-full flex-col p-4">
                      <div className="pr-[84px] text-[12px]" style={{ color: C.mute }}>
                        {s.label}
                      </div>
                      <div
                        className="mt-1.5 text-[27px] font-extrabold leading-none tracking-tight"
                        style={{ color: C.text, letterSpacing: "-.5px" }}>
                        {s.value}
                      </div>
                      <div
                        className="mt-auto flex items-center gap-1.5 border-t pt-2.5 text-[11px]"
                        style={{ borderColor: C.line, color: C.mute }}>
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: tone, opacity: s.tone ? 1 : 0.35 }}
                        />
                        {s.foot}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Dua kolom: daftar task + rail */}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-3">
                {categories.map(category => {
                  const categoryLists = lists.filter(l => l.category_id === category.id);
                  const isExpanded = expandedCategories[category.id];
                  const categoryTaskIds = new Set(categoryLists.map(l => l.id));
                  const categoryTasks = tasks.filter(t => categoryTaskIds.has(t.list_id));
                  const categoryDone = categoryTasks.filter(t => t.status === "done").length;
                  const categoryPct = categoryTasks.length
                    ? Math.round((categoryDone / categoryTasks.length) * 100)
                    : 0;

                  return (
                    <div key={category.id} className="ui-card overflow-hidden" style={{ padding: 0 }}>
                      {/* Group header ala mockup */}
                      <div
                        className="flex items-center gap-2.5 px-4 py-2.5"
                        style={{ background: C.surface2, borderBottom: `1px solid ${C.line}` }}>
                        <button
                          onClick={() => toggleCategory(category.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                          {isExpanded
                            ? <ChevronDown size={15} style={{ color: C.mute }} />
                            : <ChevronRight size={15} style={{ color: C.mute }} />}
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                            style={{ background: category.color }}
                          />
                          <span className="truncate text-[13px] font-bold" style={{ color: C.text }}>
                            {category.name}
                          </span>
                          <span className="shrink-0 text-[11px] font-medium" style={{ color: C.mute }}>
                            {categoryLists.length} list · {categoryTasks.length} task
                          </span>
                        </button>

                        <div className="flex items-center gap-2">
                          <span className="hidden h-1.5 w-[90px] overflow-hidden rounded-full md:block" style={{ background: C.surface3 }}>
                            <span className="block h-full rounded-full" style={{ width: `${categoryPct}%`, background: C.flame }} />
                          </span>
                          <button
                            onClick={() => {
                              setListForm({ name: "", category_id: category.id });
                              setEditingList(null);
                              setShowListModal(true);
                            }}
                            className="grid h-6 w-6 place-items-center rounded-md transition-colors"
                            style={{ color: C.flame }}
                            title="Tambah list">
                            <Plus size={15} />
                          </button>
                          <button
                            onClick={() => {
                              setEditingCategory(category);
                              setCategoryForm({ name: category.name, color: category.color });
                              setShowCategoryModal(true);
                            }}
                            className="grid h-6 w-6 place-items-center rounded-md transition-colors"
                            style={{ color: C.mute }}
                            title="Edit category">
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => handleDeleteCategory(category.id)}
                            className="grid h-6 w-6 place-items-center rounded-md transition-colors"
                            style={{ color: C.red }}
                            title="Hapus category">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div>
                          {categoryLists.length === 0 ? (
                            <div className="px-4 py-6 text-center text-[11.5px]" style={{ color: C.mute }}>
                              Belum ada list di category ini
                            </div>
                          ) : (
                            categoryLists.map(list => {
                              const listTasks = tasks.filter(t => t.list_id === list.id);
                              const visibleTasks = listTasks.filter(task => {
                                if (taskViewTab === "completed") return task.status === "done";
                                if (taskViewTab === "my-tasks") {
                                  return task.status !== "done" &&
                                    task.assignee_ids &&
                                    task.assignee_ids.split(",").includes(String(currentUser.id));
                                }
                                return task.status !== "done";
                              });
                              const doneCount = listTasks.filter(t => t.status === "done").length;

                              return (
                                <div key={list.id} style={{ borderTop: `1px solid ${C.line}` }}>
                                  {/* List header */}
                                  <div className="flex items-center justify-between px-4 py-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                      <span
                                        className="rounded-full px-2 py-[1px] text-[10px] font-bold"
                                        style={{ background: C.flame + "12", color: C.flame }}>
                                        {list.name}
                                      </span>
                                      <span className="text-[10.5px] font-medium" style={{ color: C.mute }}>
                                        {doneCount}/{listTasks.length} selesai
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        onClick={() => {
                                          setTaskForm({ ...taskForm, list_id: list.id });
                                          setShowTaskModal(true);
                                        }}
                                        className="grid h-6 w-6 place-items-center rounded-md transition-colors"
                                        style={{ color: C.mute }}
                                        title="Tambah task">
                                        <Plus size={14} />
                                      </button>
                                      <button
                                        onClick={() => {
                                          setEditingList(list);
                                          setListForm({ name: list.name, category_id: list.category_id });
                                          setShowListModal(true);
                                        }}
                                        className="grid h-6 w-6 place-items-center rounded-md transition-colors"
                                        style={{ color: C.mute }}
                                        title="Edit list">
                                        <Edit2 size={13} />
                                      </button>
                                      <button
                                        onClick={() => handleDeleteList(list.id)}
                                        className="grid h-6 w-6 place-items-center rounded-md transition-colors"
                                        style={{ color: C.red }}
                                        title="Hapus list">
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Task rows */}
                                  {visibleTasks.length === 0 ? (
                                    <div className="px-4 pb-3 text-[11px]" style={{ color: C.mute }}>
                                      {taskViewTab === "completed" ? "Belum ada task selesai" : "Belum ada task"}
                                    </div>
                                  ) : (
                                    visibleTasks.map(task => {
                                      const assignees = task.assignee_ids ? task.assignee_ids.split(",").map((id, i) => ({
                                        id,
                                        name: task.assignee_names?.split(",")[i] || "",
                                        short: task.assignee_shorts?.split(",")[i] || "",
                                        color: task.assignee_colors?.split(",")[i] || "#888",
                                      })) : [];
                                      const st =
                                        task.status === "done" ? { l: "Done", c: C.green } :
                                        task.status === "in_progress" ? { l: "In Progress", c: C.blue } :
                                        task.status === "blocked" ? { l: "Blocked", c: C.red } :
                                        task.status === "on_hold" ? { l: "On Hold", c: C.amber } :
                                        { l: "To Do", c: C.mute };
                                      const late = tugasTerlambat(task);

                                      return (
                                        <div
                                          key={task.id}
                                          className="group flex items-center gap-2.5 px-4 py-2 transition-colors"
                                          style={{ borderTop: `1px solid ${C.line}` }}
                                          onMouseEnter={(e) => { e.currentTarget.style.background = C.surface2; }}
                                          onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                                          <button
                                            onClick={() => handleUpdateTaskStatus(task, task.status === "done" ? "todo" : "done")}
                                            className="shrink-0"
                                            title={task.status === "done" ? "Tandai belum selesai" : "Tandai selesai"}>
                                            {task.status === "done" ? (
                                              <CheckCircle2 size={17} style={{ color: C.green }} />
                                            ) : (
                                              <Circle size={17} style={{ color: C.mute }} />
                                            )}
                                          </button>

                                          <div
                                            className="min-w-0 flex-1 cursor-pointer"
                                            onClick={() => openTaskDetail(task)}>
                                            <div className="flex min-w-0 items-center gap-2">
                                              <span
                                                className={`truncate text-[12.5px] font-semibold ${task.status === "done" ? "line-through" : ""}`}
                                                style={{ color: task.status === "done" ? C.mute : C.text }}>
                                                {task.name}
                                              </span>
                                              <span
                                                className="shrink-0 rounded-full px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider"
                                                style={{ background: st.c + "1A", color: st.c }}>
                                                {st.l}
                                              </span>
                                              {late && (
                                                <span
                                                  className="shrink-0 rounded-full px-1.5 py-[1px] text-[9px] font-bold"
                                                  style={{ background: C.red + "14", color: C.red }}>
                                                  Terlambat
                                                </span>
                                              )}
                                            </div>
                                            {task.description && (
                                              <div className="mt-0.5 line-clamp-1 text-[11px]" style={{ color: C.mute }}>
                                                {task.description}
                                              </div>
                                            )}
                                          </div>

                                          {assignees.length > 0 && (
                                            <div className="flex -space-x-1.5">
                                              {assignees.slice(0, 3).map((assignee, i) => (
                                                <span key={i} className="rounded-full" style={{ boxShadow: `0 0 0 2px ${C.card}` }}>
                                                  <Avatar user={assignee} size={22} />
                                                </span>
                                              ))}
                                              {assignees.length > 3 && (
                                                <span
                                                  className="grid h-[22px] w-[22px] place-items-center rounded-full text-[10px] font-bold"
                                                  style={{ background: C.surface3, color: C.mute, boxShadow: `0 0 0 2px ${C.card}` }}>
                                                  +{assignees.length - 3}
                                                </span>
                                              )}
                                            </div>
                                          )}

                                          {task.due_date && (
                                            <span
                                              className="flex shrink-0 items-center gap-1 text-[10.5px] font-medium"
                                              style={{ color: late ? C.red : C.mute }}>
                                              <Calendar size={11} />
                                              {new Date(task.due_date).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
                                            </span>
                                          )}

                                          <div className="flex items-center gap-0.5">
                                            <button
                                              onClick={() => openTaskDetail(task)}
                                              className="shrink-0 rounded p-1 opacity-0 transition-all group-hover:opacity-100"
                                              style={{ color: C.mute }}
                                              title="Buka detail">
                                              <Edit2 size={13} />
                                            </button>
                                            <button
                                              onClick={() => handleDeleteTask(task.id)}
                                              className="shrink-0 rounded p-1 opacity-0 transition-all group-hover:opacity-100"
                                              style={{ color: C.red }}
                                              title="Hapus task">
                                              <Trash2 size={13} />
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* ------------------------------------------------ Rail kanan */}
              <aside className="hidden space-y-3 xl:block">
                <div className="ui-card" style={{ padding: 0 }}>
                  <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: C.line }}>
                    <Users size={14} style={{ color: C.flame }} />
                    <span className="text-[12.5px] font-bold" style={{ color: C.text }}>Anggota tim</span>
                    <span className="ml-auto text-[10.5px] font-semibold" style={{ color: C.mute }}>{members.length}</span>
                  </div>
                  <div className="px-4 py-2">
                    {members.slice(0, 5).map(member => (
                      <div key={member.id} className="flex items-center gap-2 py-1.5">
                        <Avatar user={member} size={26} />
                        <div className="min-w-0">
                          <div className="truncate text-[12px] font-semibold" style={{ color: C.text }}>
                            {member.name}
                          </div>
                          <div className="truncate text-[10.5px]" style={{ color: C.mute }}>
                            {member.role || "Anggota"}
                          </div>
                        </div>
                        <span
                          className="ml-auto shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-bold"
                          style={{ background: C.flame + "12", color: C.flame }}>
                          {member.level || member.role || "Staff"}
                        </span>
                      </div>
                    ))}
                    {members.length > 5 && (
                      <div className="pt-1 text-[10.5px]" style={{ color: C.mute }}>
                        +{members.length - 5} anggota lain
                      </div>
                    )}
                  </div>
                </div>

                <div className="ui-card" style={{ padding: 0 }}>
                  <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: C.line }}>
                    <Clock size={14} style={{ color: C.flame }} />
                    <span className="text-[12.5px] font-bold" style={{ color: C.text }}>Tenggat terdekat</span>
                  </div>
                  <div className="px-4 py-2">
                    {upcoming.length === 0 ? (
                      <p className="py-2 text-[11px]" style={{ color: C.mute }}>Belum ada tenggat</p>
                    ) : (
                      upcoming.map(task => {
                        const late = lewatTenggat(task.due_date);
                        return (
                          <button
                            key={task.id}
                            onClick={() => openTaskDetail(task)}
                            className="flex w-full items-center gap-2.5 rounded-md py-1.5 text-left"
                            style={{ borderBottom: `1px dashed ${C.line}` }}>
                            <span
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-ui text-[12px] font-bold"
                              style={{ background: C.surface2, border: `1px solid ${C.line}`, color: C.text }}>
                              {d.getDate()}
                              <span className="text-[8px] font-semibold uppercase" style={{ color: C.mute }}>
                                {d.toLocaleDateString("id-ID", { month: "short" })}
                              </span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[11.5px] font-semibold" style={{ color: C.text }}>
                                {task.name}
                              </span>
                              <span className="block text-[10px]" style={{ color: late ? C.red : C.mute }}>
                                {late ? "sudah lewat" : d.toLocaleDateString("id-ID", { day: "numeric", month: "long" })}
                              </span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="ui-card" style={{ padding: 0 }}>
                  <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: C.line }}>
                    <Activity size={14} style={{ color: C.flame }} />
                    <span className="text-[12.5px] font-bold" style={{ color: C.text }}>Aktivitas</span>
                  </div>
                  <div className="px-4 py-3">
                    {activityItems.length === 0 ? (
                      <p className="text-[11px]" style={{ color: C.mute }}>Belum ada aktivitas</p>
                    ) : (
                      <div className="relative pl-4">
                        <span
                          className="absolute bottom-1 top-1 left-[3px] w-px"
                          style={{ background: C.line }}
                        />
                        {activityItems.map((n, i) => (
                          <div key={n.id || i} className="relative pb-2.5">
                            <span
                              className="absolute -left-4 top-1 h-2 w-2 rounded-full"
                              style={{ background: C.card, border: `2px solid ${C.flame}` }}
                            />
                            <p className="text-[11.5px] leading-snug" style={{ color: C.text }}>
                              {n.message || n.title || "Aktivitas workspace"}
                            </p>
                            <span className="text-[10px]" style={{ color: C.mute }}>
                              {n.created_at ? new Date(n.created_at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </div>

      {/* Category Modal */}
      {showCategoryModal && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(22,27,38,.8)" }} onClick={() => setShowCategoryModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl shadow-2xl" style={{ background: C.card }}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
                  {editingCategory ? "Edit Category" : "Buat Category Baru"}
                </h2>
              </div>
              <div className="space-y-4 px-6 py-6">
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Nama Category *
                  </label>
                  <input
                    type="text"
                    value={categoryForm.name}
                    onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}
                    placeholder="Nama category"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Warna
                  </label>
                  <input
                    type="color"
                    value={categoryForm.color}
                    onChange={(e) => setCategoryForm({ ...categoryForm, color: e.target.value })}
                    className="h-11 w-full cursor-pointer rounded-lg"
                  />
                </div>
              </div>
              <div className="flex gap-3 px-6 py-5" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowCategoryModal(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleCreateCategory}
                  disabled={!categoryForm.name.trim()}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Buat Category
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* List Modal */}
      {showListModal && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(22,27,38,.8)" }} onClick={() => setShowListModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl shadow-2xl" style={{ background: C.card }}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
                  {editingList ? "Edit List" : "Buat List Baru"}
                </h2>
              </div>
              <div className="space-y-4 px-6 py-6">
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Nama List *
                  </label>
                  <input
                    type="text"
                    value={listForm.name}
                    onChange={(e) => setListForm({ ...listForm, name: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}
                    placeholder="Nama list"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Category *
                  </label>
                  <select
                    value={listForm.category_id}
                    onChange={(e) => setListForm({ ...listForm, category_id: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}>
                    <option value="">Pilih category</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex gap-3 px-6 py-5" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowListModal(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleCreateList}
                  disabled={!listForm.name.trim() || !listForm.category_id}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Buat List
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Task Modal */}
      {showTaskModal && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(22,27,38,.8)" }} onClick={() => setShowTaskModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-lg rounded-2xl shadow-2xl" style={{ background: C.card }}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
                  Buat Task Baru
                </h2>
              </div>
              <div className="space-y-4 px-6 py-6">
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Nama Task *
                  </label>
                  <input
                    type="text"
                    value={taskForm.name}
                    onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}
                    placeholder="Nama task"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Deskripsi
                  </label>
                  <textarea
                    value={taskForm.description}
                    onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}
                    rows={3}
                    placeholder="Deskripsi task"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    List *
                  </label>
                  <select
                    value={taskForm.list_id}
                    onChange={(e) => setTaskForm({ ...taskForm, list_id: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}>
                    <option value="">Pilih list</option>
                    {lists.map(list => (
                      <option key={list.id} value={list.id}>{list.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-semibold" style={{ color: C.text }}>
                    Assignees
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAssigneeModal(true)}
                    className="w-full rounded-lg border px-3 py-2.5 text-left text-sm outline-none hover:bg-white/5"
                    style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: taskForm.assignee_ids.length > 0 ? C.text : C.mute, fontFamily: FONT_B }}>
                    {taskForm.assignee_ids.length > 0
                      ? `${taskForm.assignee_ids.length} member dipilih`
                      : "Pilih assignees"}
                  </button>
                  {taskForm.assignee_ids.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {taskForm.assignee_ids.map(id => {
                        const member = members.find(m => m.id === id);
                        return member ? (
                          <div key={id} className="flex items-center gap-1.5 rounded-full px-2.5 py-1" style={{ background: C.paper }}>
                            <Avatar user={member} size={20} />
                            <span className="text-xs font-medium" style={{ color: C.text }}>{member.name}</span>
                            <button
                              onClick={() => setTaskForm({ ...taskForm, assignee_ids: taskForm.assignee_ids.filter(aid => aid !== id) })}
                              className="ml-1 hover:opacity-70">
                              <span style={{ color: C.mute, fontSize: '14px' }}>×</span>
                            </button>
                          </div>
                        ) : null;
                      })}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex gap-3 px-6 py-5" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowTaskModal(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleCreateTask}
                  disabled={!taskForm.name.trim() || !taskForm.list_id}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Buat Task
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Assignee Selection Modal */}
      {showAssigneeModal && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(22,27,38,.8)" }} onClick={() => setShowAssigneeModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl shadow-2xl" style={{ background: C.card }}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
                  Pilih Assignees
                </h2>
              </div>
              <div className="px-6 py-4">
                <input
                  type="text"
                  value={assigneeSearch}
                  onChange={(e) => setAssigneeSearch(e.target.value)}
                  placeholder="Cari member..."
                  className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
                  style={{ background: C.paper, border: `1.5px solid ${C.line}`, color: C.text, fontFamily: FONT_B }}
                  autoFocus
                />
              </div>
              <div className="max-h-80 overflow-y-auto px-6 pb-4">
                {members
                  .filter(m =>
                    m.name.toLowerCase().includes(assigneeSearch.toLowerCase()) ||
                    m.short?.toLowerCase().includes(assigneeSearch.toLowerCase())
                  )
                  .map(member => {
                    const isSelected = taskForm.assignee_ids.includes(member.id);
                    return (
                      <button
                        key={member.id}
                        onClick={() => {
                          if (isSelected) {
                            setTaskForm({ ...taskForm, assignee_ids: taskForm.assignee_ids.filter(id => id !== member.id) });
                          } else {
                            setTaskForm({ ...taskForm, assignee_ids: [...taskForm.assignee_ids, member.id] });
                          }
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-white/5"
                        style={isSelected ? { background: C.flame + "15" } : {}}>
                        <Avatar user={member} size={36} />
                        <div className="flex-1 text-left">
                          <div className="font-semibold" style={{ color: C.text }}>{member.name}</div>
                          <div className="text-xs" style={{ color: C.mute }}>@{member.short}</div>
                        </div>
                        {isSelected && (
                          <CheckCircle2 size={20} style={{ color: C.flame }} />
                        )}
                      </button>
                    );
                  })}
              </div>
              <div className="px-6 py-5" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => {
                    setShowAssigneeModal(false);
                    setAssigneeSearch("");
                  }}
                  className="w-full rounded-lg px-4 py-2.5 font-semibold text-white"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Selesai ({taskForm.assignee_ids.length} dipilih)
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Notifications Panel */}
      {showNotificationsPanel && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: "rgba(22,27,38,.6)" }}
            onClick={() => setShowNotificationsPanel(false)}
          />
          <div
            className="fixed right-4 top-20 z-50 w-96 rounded-xl shadow-2xl overflow-hidden"
            style={{ background: C.paper, border: `1px solid ${C.line}` }}>
            <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: `1px solid ${C.line}` }}>
              <h3 className="text-[14px] font-bold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
                Notifikasi Workspace
              </h3>
              <button
                onClick={() => setShowNotificationsPanel(false)}
                className="rounded-lg p-1.5 transition-colors hover:bg-white/5"
                style={{ color: C.mute }}>
                <X size={18} />
              </button>
            </div>
            <div className="max-h-[32rem] overflow-y-auto">
              {workspaceNotifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                  <Bell size={48} style={{ color: C.mute, opacity: 0.3 }} className="mb-3" />
                  <p className="text-sm font-medium" style={{ color: C.mute }}>
                    Tidak ada notifikasi
                  </p>
                  <p className="text-xs mt-1" style={{ color: C.mute, opacity: 0.7 }}>
                    Notifikasi workspace akan muncul di sini
                  </p>
                </div>
              ) : (
                workspaceNotifications.map((notif) => (
                  <button
                    key={notif.id}
                    onClick={() => handleMarkNotificationRead(notif)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-all hover:bg-white/5 group"
                    style={{
                      borderBottom: `1px solid ${C.line}`,
                      background: notif.is_read ? 'transparent' : C.flame + '05'
                    }}>
                    <div className="shrink-0 mt-0.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg"
                        style={{ background: notif.is_read ? C.mute + '20' : C.flame + '20' }}>
                        <Bell size={14} style={{ color: notif.is_read ? C.mute : C.flame }} />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium leading-snug" style={{ color: notif.is_read ? C.mute : C.text }}>
                        {notif.message}
                      </p>
                      <p className="mt-1.5 text-xs" style={{ color: C.mute }}>
                        {new Date(notif.created_at).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <>
          <div
            className="fixed inset-0 z-40"
            style={{ background: "rgba(22,27,38,.85)" }}
            onClick={() => setShowSettingsModal(false)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="w-full max-w-lg rounded-2xl shadow-2xl"
              style={{ background: C.card, border: `1px solid ${C.line}` }}
              onClick={(e) => e.stopPropagation()}>
              <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h2 className="text-[25px] font-extrabold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
                  Pengaturan Workspace
                </h2>
                <p className="text-sm mt-1" style={{ color: C.mute }}>
                  Ubah nama, deskripsi, dan warna workspace
                </p>
              </div>
              <div className="px-6 py-6 space-y-5">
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
                    rows={4}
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
                      className="h-12 w-20 rounded-lg cursor-pointer border"
                      style={{ borderColor: C.line }}
                    />
                    <div className="flex-1">
                      <input
                        type="text"
                        value={settingsForm.color}
                        onChange={(e) => setSettingsForm({ ...settingsForm, color: e.target.value })}
                        placeholder="#E8590C"
                        className="w-full rounded-lg px-4 py-2.5 text-sm font-mono transition-colors focus:outline-none focus:ring-2"
                        style={{
                          background: C.paper,
                          border: `1.5px solid ${C.line}`,
                          color: C.text,
                          fontFamily: FONT_B
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="px-6 py-5 flex gap-3" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowSettingsModal(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold transition-all"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleSaveSettings}
                  className="flex-1 rounded-lg px-4 py-2.5 font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Simpan Perubahan
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Task Detail Modal */}
      {showTaskDetailModal && selectedTask && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setShowTaskDetailModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <div className="w-full max-w-3xl max-h-[85vh] overflow-hidden rounded-2xl shadow-2xl pointer-events-auto" style={{ background: C.card, fontFamily: FONT_B }}>
              {/* Header */}
              <div className="px-6 py-5 flex items-center justify-between" style={{ borderBottom: `1px solid ${C.line}` }}>
                <div className="flex items-center gap-3 flex-1">
                  {/* Editable Title */}
                  {editingTaskTitle ? (
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={editTaskForm.name}
                        onChange={(e) => setEditTaskForm({ ...editTaskForm, name: e.target.value })}
                        className="flex-1 rounded-lg px-3 py-2 text-lg font-bold focus:outline-none focus:ring-2"
                        style={{
                          background: C.paper,
                          border: `1px solid ${C.line}`,
                          color: C.text,
                          fontFamily: FONT_B
                        }}
                        autoFocus
                      />
                      <button
                        onClick={handleSaveTaskTitle}
                        className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors"
                        style={{ background: C.green + "15", color: C.green }}>
                        Simpan
                      </button>
                      <button
                        onClick={() => {
                          setEditingTaskTitle(false);
                          setEditTaskForm({ ...editTaskForm, name: selectedTask.name });
                        }}
                        className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors"
                        style={{ background: C.card, color: C.mute, border: `1px solid ${C.line}` }}>
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 flex-1 group">
                      <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text }}>
                        {selectedTask.name}
                      </h2>
                      <button
                        onClick={() => setEditingTaskTitle(true)}
                        className="opacity-0 group-hover:opacity-100 rounded-lg p-1.5 transition-all hover:bg-gray-100"
                        style={{ color: C.mute }}>
                        <Edit2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setShowTaskDetailModal(false)}
                  className="rounded-lg p-2 transition-colors hover:bg-gray-100"
                  style={{ color: C.mute }}>
                  <X size={20} />
                </button>
              </div>

              {/* Body - Scrollable */}
              <div className="overflow-y-auto px-6 py-5 space-y-6" style={{ maxHeight: 'calc(85vh - 180px)' }}>
                {/* Editable Description */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-semibold uppercase" style={{ color: C.mute }}>
                      Deskripsi
                    </div>
                    {!editingTaskDesc && (
                      <button
                        onClick={() => setEditingTaskDesc(true)}
                        className="rounded-lg p-1.5 transition-colors hover:bg-gray-100"
                        style={{ color: C.mute }}>
                        <Edit2 size={14} />
                      </button>
                    )}
                  </div>
                  {editingTaskDesc ? (
                    <div className="space-y-2">
                      <textarea
                        value={editTaskForm.description}
                        onChange={(e) => setEditTaskForm({ ...editTaskForm, description: e.target.value })}
                        placeholder="Tambahkan deskripsi task..."
                        rows={4}
                        className="w-full rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2"
                        style={{
                          background: C.paper,
                          border: `1px solid ${C.line}`,
                          color: C.text,
                          fontFamily: FONT_B
                        }}
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={handleSaveTaskDesc}
                          className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors"
                          style={{ background: C.green + "15", color: C.green }}>
                          Simpan
                        </button>
                        <button
                          onClick={() => {
                            setEditingTaskDesc(false);
                            setEditTaskForm({ ...editTaskForm, description: selectedTask.description || "" });
                          }}
                          className="rounded-lg px-3 py-2 text-sm font-semibold transition-colors"
                          style={{ background: C.card, color: C.mute, border: `1px solid ${C.line}` }}>
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm" style={{ color: selectedTask.description ? C.text : C.mute }}>
                      {selectedTask.description || "Belum ada deskripsi"}
                    </div>
                  )}
                </div>

                {/* Status */}
                <div>
                  <div className="text-xs font-semibold uppercase mb-2" style={{ color: C.mute }}>
                    Status
                  </div>
                  <select
                    value={selectedTask.status || "todo"}
                    onChange={(e) => handleUpdateTaskStatus(selectedTask, e.target.value)}
                    className="w-full rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
                    style={{
                      background: selectedTask.status === "done" ? C.green + "15" : selectedTask.status === "in_progress" ? C.blue + "15" : selectedTask.status === "blocked" ? C.red + "15" : selectedTask.status === "on_hold" ? C.amber + "15" : C.card,
                      color: selectedTask.status === "done" ? C.green : selectedTask.status === "in_progress" ? C.blue : selectedTask.status === "blocked" ? C.red : selectedTask.status === "on_hold" ? C.amber : C.mute,
                      border: `1px solid ${C.line}`
                    }}>
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                    <option value="blocked">Blocked</option>
                    <option value="on_hold">On Hold</option>
                  </select>
                </div>

                {/* Metadata */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-xs font-semibold uppercase" style={{ color: C.mute }}>
                        Deadline
                      </div>
                      <button
                        onClick={() => setEditingDeadline(!editingDeadline)}
                        className="rounded-lg p-1.5 transition-colors hover:bg-gray-100"
                        style={{ color: C.mute }}>
                        <Edit2 size={14} />
                      </button>
                    </div>
                    {editingDeadline ? (
                      <input
                        type="date"
                        defaultValue={selectedTask.due_date || ""}
                        onBlur={(e) => {
                          if (e.target.value && e.target.value !== selectedTask.due_date) {
                            handleSaveDeadline(e.target.value);
                          } else {
                            setEditingDeadline(false);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.target.blur();
                          } else if (e.key === 'Escape') {
                            setEditingDeadline(false);
                          }
                        }}
                        autoFocus
                        className="w-full rounded-lg px-3 py-2 text-sm"
                        style={{
                          background: C.paper,
                          border: `1px solid ${C.line}`,
                          color: C.text
                        }}
                      />
                    ) : (
                      <div className="flex items-center gap-2 text-sm" style={{ color: selectedTask.due_date ? C.text : C.mute }}>
                        <Calendar size={16} />
                        {selectedTask.due_date
                          ? new Date(selectedTask.due_date).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })
                          : "Belum ada deadline"
                        }
                      </div>
                    )}
                  </div>

                  {selectedTask.assignee_ids ? (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-xs font-semibold uppercase" style={{ color: C.mute }}>
                          Assignees
                        </div>
                        <button
                          onClick={handleOpenEditAssignee}
                          className="rounded-lg p-1.5 transition-colors hover:bg-gray-100"
                          style={{ color: C.mute }}>
                          <Edit2 size={14} />
                        </button>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {selectedTask.assignee_ids.split(',').map((id, i) => {
                          const assignee = {
                            id,
                            name: selectedTask.assignee_names?.split(',')[i] || '',
                            short: selectedTask.assignee_shorts?.split(',')[i] || '',
                            color: selectedTask.assignee_colors?.split(',')[i] || '#888'
                          };
                          return (
                            <div key={i} className="flex items-center gap-1.5">
                              <Avatar user={assignee} size={24} />
                              <span className="text-sm" style={{ color: C.text }}>{assignee.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-xs font-semibold uppercase" style={{ color: C.mute }}>
                          Assignees
                        </div>
                        <button
                          onClick={handleOpenEditAssignee}
                          className="rounded-lg p-1.5 transition-colors hover:bg-gray-100"
                          style={{ color: C.mute }}>
                          <Edit2 size={14} />
                        </button>
                      </div>
                      <div className="text-sm" style={{ color: C.mute }}>
                        Belum ada assignee
                      </div>
                    </div>
                  )}
                </div>

                {/* Comments Section */}
                <div>
                  <div className="flex items-center gap-2 mb-3 text-sm font-semibold" style={{ color: C.text }}>
                    <MessageSquare size={16} />
                    Comments ({taskComments.length})
                  </div>

                  {/* Comments and Attachments List */}
                  {(taskComments.length > 0 || taskAttachments.length > 0) && (
                    <div className="space-y-3 mb-4">
                      {/* Regular comments */}
                      {taskComments.map((comment) => (
                        <div
                          key={comment.id}
                          className="rounded-lg p-4"
                          style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <div className="flex items-center gap-2">
                              <Avatar user={{ short: comment.author_short, color: comment.author_color }} size={28} />
                              <div>
                                <div className="text-sm font-semibold" style={{ color: C.text }}>
                                  {comment.author_name}
                                </div>
                                <div className="text-xs" style={{ color: C.mute }}>
                                  {new Date(comment.created_at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                                </div>
                              </div>
                            </div>
                            {comment.author_id === currentUser.id && (
                              <button
                                onClick={() => handleDeleteComment(comment.id)}
                                className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                                style={{ color: C.red }}>
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                          <div className="text-sm whitespace-pre-wrap" style={{ color: C.text }}>
                            {comment.content}
                          </div>

                          {/* Attachments within comment */}
                          {comment.attachments && comment.attachments.length > 0 && (
                            <div className="mt-3 space-y-2">
                              {comment.attachments.map((att) => {
                                const isImage = att.original_name.match(/\.(jpg|jpeg|png|gif|webp|bmp)$/i);
                                return (
                                  <div
                                    key={att.id}
                                    className="rounded-lg p-3"
                                    style={{ background: C.card, border: `1px solid ${C.line}` }}>
                                    {isImage ? (
                                      <div>
                                        <img
                                          src={api.downloadPMAttachment(att.id)}
                                          alt={att.original_name}
                                          className="max-w-full rounded-lg mb-2 cursor-pointer hover:opacity-90 transition-opacity"
                                          onClick={() => window.open(api.downloadPMAttachment(att.id), '_blank')}
                                        />
                                        <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2">
                                            <FileText size={16} style={{ color: C.mute }} />
                                            <div>
                                              <div className="text-sm font-medium" style={{ color: C.text }}>
                                                {att.original_name}
                                              </div>
                                              <div className="text-xs" style={{ color: C.mute }}>
                                                {(att.file_size / 1024).toFixed(1)} KB
                                              </div>
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1">
                                            <a
                                              href={api.downloadPMAttachment(att.id)}
                                              download
                                              className="rounded-lg p-2 transition-colors hover:bg-gray-200"
                                              style={{ color: C.mute }}>
                                              <Download size={16} />
                                            </a>
                                            {att.uploaded_by === currentUser.id && (
                                              <button
                                                onClick={() => handleDeleteAttachment(att.id)}
                                                className="rounded-lg p-2 transition-colors hover:bg-red-50"
                                                style={{ color: C.red }}>
                                                <Trash2 size={16} />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-3">
                                        <FileText size={18} style={{ color: C.mute }} />
                                        <div className="flex-1 min-w-0">
                                          <div className="text-sm font-medium truncate" style={{ color: C.text }}>
                                            {att.original_name}
                                          </div>
                                          <div className="text-xs" style={{ color: C.mute }}>
                                            {(att.file_size / 1024).toFixed(1)} KB
                                          </div>
                                        </div>
                                        <a
                                          href={api.downloadPMAttachment(att.id)}
                                          download
                                          className="rounded-lg p-2 transition-colors hover:bg-gray-200"
                                          style={{ color: C.mute }}>
                                          <Download size={16} />
                                        </a>
                                        {att.uploaded_by === currentUser.id && (
                                          <button
                                            onClick={() => handleDeleteAttachment(att.id)}
                                            className="rounded-lg p-2 transition-colors hover:bg-red-50"
                                            style={{ color: C.red }}>
                                            <Trash2 size={16} />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Standalone Attachments as comment-like items */}
                      {taskAttachments.map((att) => {
                        const isImage = att.original_name.match(/\.(jpg|jpeg|png|gif|webp|bmp)$/i);
                        return (
                          <div
                            key={att.id}
                            className="rounded-lg p-4"
                            style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                            <div className="flex items-start justify-between gap-3 mb-3">
                              <div className="flex items-center gap-2">
                                <Avatar user={{ short: att.uploader_short, color: att.uploader_color }} size={28} />
                                <div>
                                  <div className="text-sm font-semibold" style={{ color: C.text }}>
                                    {att.uploader_name}
                                  </div>
                                  <div className="text-xs" style={{ color: C.mute }}>
                                    {new Date(att.uploaded_at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                                  </div>
                                </div>
                              </div>
                              {att.uploaded_by === currentUser.id && (
                                <button
                                  onClick={() => handleDeleteAttachment(att.id)}
                                  className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                                  style={{ color: C.red }}>
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                            {isImage ? (
                              <div className="rounded-lg p-3" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                                <img
                                  src={api.downloadPMAttachment(att.id)}
                                  alt={att.original_name}
                                  className="max-w-full rounded-lg mb-2 cursor-pointer hover:opacity-90 transition-opacity"
                                  onClick={() => window.open(api.downloadPMAttachment(att.id), '_blank')}
                                />
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <FileText size={16} style={{ color: C.mute }} />
                                    <div>
                                      <div className="text-sm font-medium" style={{ color: C.text }}>
                                        {att.original_name}
                                      </div>
                                      <div className="text-xs" style={{ color: C.mute }}>
                                        {(att.file_size / 1024).toFixed(1)} KB
                                      </div>
                                    </div>
                                  </div>
                                  <a
                                    href={api.downloadPMAttachment(att.id)}
                                    download
                                    className="rounded-lg p-2 transition-colors hover:bg-gray-200"
                                    style={{ color: C.mute }}>
                                    <Download size={16} />
                                  </a>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-3 rounded-lg p-3" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                                <FileText size={18} style={{ color: C.mute }} />
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm font-medium truncate" style={{ color: C.text }}>
                                    {att.original_name}
                                  </div>
                                  <div className="text-xs" style={{ color: C.mute }}>
                                    {(att.file_size / 1024).toFixed(1)} KB
                                  </div>
                                </div>
                                <a
                                  href={api.downloadPMAttachment(att.id)}
                                  download
                                  className="rounded-lg p-2 transition-colors hover:bg-gray-200"
                                  style={{ color: C.mute }}>
                                  <Download size={16} />
                                </a>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Comment Input with Attachment */}
                  <div className="rounded-lg p-4" style={{ background: C.paper, border: `1.5px solid ${C.line}` }}>
                    <textarea
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      onPaste={(e) => {
                        const items = e.clipboardData?.items;
                        if (!items) return;

                        for (let i = 0; i < items.length; i++) {
                          const item = items[i];
                          if (item.type.startsWith('image/')) {
                            e.preventDefault();
                            const file = item.getAsFile();
                            if (file) {
                              setSelectedFile(file);
                              showSuccess("Gambar dari clipboard berhasil ditambahkan");
                            }
                            break;
                          }
                        }
                      }}
                      placeholder="Tulis komentar... "
                      rows={3}
                      className="w-full rounded-lg px-4 py-3 text-sm resize-none transition-colors focus:outline-none focus:ring-2 mb-3"
                      style={{
                        background: C.card,
                        border: `1px solid ${C.line}`,
                        color: C.text,
                        fontFamily: FONT_B
                      }}
                    />

                    {/* Selected File Preview */}
                    {selectedFile && (
                      <div className="rounded-lg p-3 mb-3" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                        {selectedFile.type.startsWith('image/') ? (
                          <div>
                            <img
                              src={URL.createObjectURL(selectedFile)}
                              alt="Preview"
                              className="max-w-full max-h-64 rounded-lg mb-2"
                            />
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <FileText size={16} style={{ color: C.mute }} />
                                <div>
                                  <div className="text-sm font-medium" style={{ color: C.text }}>
                                    {selectedFile.name}
                                  </div>
                                  <div className="text-xs" style={{ color: C.mute }}>
                                    {(selectedFile.size / 1024).toFixed(1)} KB
                                  </div>
                                </div>
                              </div>
                              <button
                                onClick={() => setSelectedFile(null)}
                                className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                                style={{ color: C.red }}>
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-3">
                            <FileText size={16} style={{ color: C.mute }} />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium truncate" style={{ color: C.text }}>
                                {selectedFile.name}
                              </div>
                              <div className="text-xs" style={{ color: C.mute }}>
                                {(selectedFile.size / 1024).toFixed(1)} KB
                              </div>
                            </div>
                            <button
                              onClick={() => setSelectedFile(null)}
                              className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                              style={{ color: C.red }}>
                              <X size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <label className="cursor-pointer">
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              setSelectedFile(e.target.files[0]);
                            }
                          }}
                          disabled={uploadingFile}
                        />
                        <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors hover:opacity-80"
                          style={{ background: C.card, color: C.mute, border: `1px solid ${C.line}` }}>
                          <Paperclip size={14} />
                          {selectedFile ? "Ganti File" : "Attach File"}
                        </div>
                      </label>
                      <button
                        onClick={handleAddComment}
                        disabled={(!commentInput.trim() && !selectedFile) || uploadingFile}
                        className="rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity disabled:opacity-50"
                        style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                        {uploadingFile ? "Mengirim..." : "Kirim Komentar"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Removed separate Attachments Section - now integrated above */}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Edit Assignee Modal */}
      {showEditAssigneeModal && (
        <>
          <div className="fixed inset-0 z-40" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setShowEditAssigneeModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <div className="w-full max-w-md max-h-[80vh] overflow-hidden rounded-2xl shadow-2xl pointer-events-auto" style={{ background: C.card, fontFamily: FONT_B }}>
              {/* Header */}
              <div className="px-6 py-4 flex items-center justify-between" style={{ borderBottom: `1px solid ${C.line}` }}>
                <h3 className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>Edit Assignees</h3>
                <button
                  onClick={() => setShowEditAssigneeModal(false)}
                  className="rounded-lg p-2 transition-colors hover:bg-gray-100"
                  style={{ color: C.mute }}>
                  <X size={20} />
                </button>
              </div>

              {/* Body */}
              <div className="px-6 py-4 overflow-y-auto" style={{ maxHeight: 'calc(80vh - 140px)' }}>
                <div className="space-y-2">
                  {members.map(member => (
                    <label
                      key={member.id}
                      className="flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors hover:bg-gray-50"
                      style={{ border: `1px solid ${C.line}` }}>
                      <input
                        type="checkbox"
                        checked={editingAssignees.includes(member.id)}
                        onChange={() => toggleAssignee(member.id)}
                        className="w-4 h-4"
                        style={{ accentColor: C.blue }}
                      />
                      <Avatar user={member} size={32} />
                      <div className="flex-1">
                        <div className="text-sm font-medium" style={{ color: C.text }}>
                          {member.name}
                        </div>
                        <div className="text-xs" style={{ color: C.mute }}>
                          {member.level}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 flex gap-3" style={{ borderTop: `1px solid ${C.line}` }}>
                <button
                  onClick={() => setShowEditAssigneeModal(false)}
                  className="flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors"
                  style={{ background: C.paper, color: C.mute, border: `1px solid ${C.line}` }}>
                  Batal
                </button>
                <button
                  onClick={handleSaveAssignees}
                  className="flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-opacity"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  Simpan
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
