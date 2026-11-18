/**
 * Halaman Workspace — versi "fresh TKA".
 *
 * Dibangun ulang dari nol memakai design system sendiri (src/tka): tidak
 * memakai komponen, token, atau tata letak halaman lama. Semua data diambil
 * dari API yang sama supaya tetap fungsional.
 *
 * Dipakai saat URL memuat `?design=fresh`, sehingga halaman lama tetap utuh
 * untuk pembanding.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Plus, ChevronDown, ChevronRight, CheckCircle2, Circle,
  Calendar, Users, Clock, Activity, AlertTriangle, ListChecks, Bell,
  Trash2, Send, Paperclip, Download, FileText, Settings, X,
} from "lucide-react";
import { api } from "../api.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { inspectUpload, isRejectionMessage } from "../utils/fileGuard.js";
import { tkaTheme } from "../tka/tokens.js";
import {
  TButton, TIconButton, TCard, TStatCard, TTag, TTabs, TAvatar, TAvatarStack,
  TProgress, TDrawer, TModal, TInput, TEmpty,
} from "../tka/kit.jsx";
import TkaShell from "../tka/TkaShell.jsx";

const STATUS = {
  todo: { label: "To Do", tone: "neutral" },
  in_progress: { label: "In Progress", tone: "brand" },
  blocked: { label: "Blocked", tone: "danger" },
  on_hold: { label: "On Hold", tone: "warning" },
  done: { label: "Done", tone: "success" },
};

function modeAktif() {
  try {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

const fmtDate = (v, opts = { day: "numeric", month: "short" }) =>
  v ? new Date(v).toLocaleDateString("id-ID", opts) : "";

const isLate = (task) =>
  task.status !== "done" && task.due_date && new Date(task.due_date).getTime() < Date.now();

export function PMWorkspaceFreshPage({ currentUser, workspaces = [], workspace, onSelectWorkspace, onBack }) {
  const [mode, setMode] = useState(modeAktif);
  const t = useMemo(() => tkaTheme(mode), [mode]);

  const [categories, setCategories] = useState([]);
  const [lists, setLists] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("active");
  const [expanded, setExpanded] = useState({});

  // drawer detail task
  const [openTask, setOpenTask] = useState(null);
  const [comments, setComments] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [busy, setBusy] = useState(false);

  // modal ringan
  const [modal, setModal] = useState(null); // {type:'category'|'list'|'task', ...}
  const [form, setForm] = useState({});

  useEffect(() => {
    const m = new MutationObserver(() => setMode(modeAktif()));
    m.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => m.disconnect();
  }, []);

  async function loadAll() {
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

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id]);

  /* --------------------------------------------------------------- angka */
  const total = tasks.length;
  const done = tasks.filter((x) => x.status === "done").length;
  const late = tasks.filter(isLate);
  const pct = total ? Math.round((done / total) * 100) : 0;

  const mine = (task) =>
    task.status !== "done" &&
    task.assignee_ids &&
    task.assignee_ids.split(",").includes(String(currentUser?.id));

  const visible = (task) => {
    if (tab === "completed") return task.status === "done";
    if (tab === "my") return mine(task);
    if (tab === "all") return true;
    return task.status !== "done";
  };

  const upcoming = tasks
    .filter((x) => x.status !== "done" && x.due_date)
    .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
    .slice(0, 4);

  const recent = [...tasks]
    .sort((a, b) => (b.updated_at || b.created_at || 0) - (a.updated_at || a.created_at || 0))
    .slice(0, 4);

  /* ------------------------------------------------------------- tugas */
  async function toggleDone(task) {
    try {
      await api.updatePMTask(task.id, {
        status: task.status === "done" ? "todo" : "done",
        completed_at: task.status === "done" ? null : Date.now(),
      });
      await loadAll();
    } catch (e) {
      showError("Gagal mengubah status: " + e.message);
    }
  }

  async function openDetail(task) {
    setOpenTask(task);
    setCommentText("");
    setComments([]);
    setAttachments([]);
    try {
      // Endpoint komentar mengembalikan { comments, standaloneAttachments }
      const [c, a] = await Promise.all([
        api.getPMTaskComments(task.id).catch(() => ({ comments: [] })),
        api.getPMTaskAttachments(task.id).catch(() => []),
      ]);
      const list = Array.isArray(c) ? c : c?.comments || [];
      setComments(list);
      setAttachments(Array.isArray(a) ? a : []);
    } catch {
      setComments([]);
      setAttachments([]);
    }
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
      setAttachments(a || []);
      await loadAll();
    } catch (e) {
      if (isRejectionMessage(e.message)) showError(e.message);
      else showError("Gagal unggah: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function ubahStatus(task, status) {
    try {
      await api.updatePMTask(task.id, { status });
      setOpenTask({ ...task, status });
      await loadAll();
    } catch (e) {
      showError("Gagal mengubah status: " + e.message);
    }
  }

  /* ------------------------------------------------------------- modal */
  function bukaForm(type, payload = {}) {
    setModal({ type, ...payload });
    setForm(payload.initial || {});
  }

  async function simpanForm() {
    if (!modal) return;
    try {
      setBusy(true);
      if (modal.type === "category") {
        if (!form.name?.trim()) return;
        await api.createPMCategory(workspace.id, { name: form.name.trim(), color: "#11267d" });
      } else if (modal.type === "list") {
        if (!form.name?.trim()) return;
        await api.createPMList(workspace.id, { name: form.name.trim(), category_id: modal.categoryId });
      } else if (modal.type === "task") {
        if (!form.name?.trim()) return;
        await api.createPMTask(modal.listId, {
          name: form.name.trim(),
          priority: "medium",
          status: "todo",
          due_date: form.due_date || null,
        });
      }
      setModal(null);
      setForm({});
      await loadAll();
      showSuccess("Tersimpan");
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function hapusTask(task) {
    const ok = await showConfirm(`Hapus task "${task.name}"?`);
    if (!ok?.isConfirmed) return;
    try {
      await api.deletePMTask(task.id);
      if (openTask?.id === task.id) setOpenTask(null);
      await loadAll();
    } catch (e) {
      showError("Gagal menghapus: " + e.message);
    }
  }

  /* -------------------------------------------------------------- render */
  const shell = {
    fontFamily: t.font,
    background: t.page,
    color: t.text,
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  };

  const bungkus = (isi) => (
    <TkaShell
      t={t}
      user={currentUser}
      workspaces={workspaces}
      activeId={workspace?.id}
      onSelect={onSelectWorkspace}
      onHome={onBack}>
      {isi}
    </TkaShell>
  );

  if (!workspace) {
    return bungkus(
      <div style={{ padding: 28, overflowY: "auto" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
          Pilih workspace
        </h1>
        <p style={{ margin: "6px 0 18px", fontSize: 13, color: t.textSecondary }}>
          Pratinjau design system TKA — pilih workspace untuk melihat detailnya.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px,1fr))", gap: 14 }}>
          {workspaces.map((w) => (
            <button
              key={w.id}
              onClick={() => onSelectWorkspace?.(w)}
              style={{
                textAlign: "left", cursor: "pointer", background: t.card,
                border: `1px solid ${t.border}`, borderRadius: t.radius.lg,
                boxShadow: t.shadow.card, padding: 16, fontFamily: t.font,
              }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 36, height: 36, borderRadius: t.radius.sm, display: "grid", placeItems: "center",
                    background: t.accentSoft, color: t.accent, border: `1px solid ${t.primary200}`, fontSize: 16,
                  }}>
                  {w.icon || "📁"}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {w.name}
                  </span>
                  <span style={{ display: "block", fontSize: 11.5, color: t.textMuted }}>
                    {w.description || "Workspace"}
                  </span>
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

  return bungkus(
    <div style={shell}>
      {/* ---------------------------------------------------------- header */}
      <div style={{ background: t.card, borderBottom: `1px solid ${t.border}`, flex: "none" }}>
        <div style={{ padding: "14px 24px 0" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, paddingTop: 2 }}>
            <TIconButton t={t} onClick={onBack} title="Kembali">
              <ArrowLeft size={16} />
            </TIconButton>

            <div
              style={{
                width: 44, height: 44, borderRadius: t.radius.md, display: "grid",
                placeItems: "center", background: t.accentSoft, color: t.accent,
                border: `1px solid ${t.primary200}`, fontSize: 19,
              }}>
              {workspace.icon || "📁"}
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
                  {workspace.name}
                </h1>
                <TTag t={t} tone="success">Aktif</TTag>
                <TTag t={t} tone="brand">{workspace.visibility === "private" ? "Private" : "Public"}</TTag>
              </div>
              <p style={{ margin: "5px 0 0", fontSize: 12.5, color: t.textSecondary }}>
                {workspace.description || "Kelola category, list, dan task workspace ini"}
                {" · "}{members.length} anggota
                {" · "}{categories.length} category · {lists.length} list
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <TIconButton t={t} title="Notifikasi">
                <Bell size={16} />
              </TIconButton>
              <TButton t={t} variant="default" icon={<Settings size={14} />}>Atur</TButton>
              <TButton
                t={t}
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => bukaForm("category", { initial: { name: "" } })}>
                Category
              </TButton>
            </div>
          </div>
        </div>

        <div style={{ padding: "10px 24px 0" }}>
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

      {/* --------------------------------------------------------- content */}
      <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
        {late.length > 0 && (
          <div
            style={{
              display: "flex", alignItems: "center", gap: 10, marginBottom: 14,
              padding: "10px 14px", borderRadius: t.radius.md,
              background: t.primary50, border: `1px solid ${t.primary200}`, color: t.accent,
              fontSize: 12.5,
            }}>
            <AlertTriangle size={16} />
            <span>
              <b>{late.length} task</b> melewati tenggat dan belum selesai.
            </span>
            <span style={{ marginLeft: "auto" }}>
              <TButton t={t} size="sm" variant="soft" onClick={() => setTab("active")}>
                Tinjau
              </TButton>
            </span>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 14, marginBottom: 16 }}>
          <TStatCard t={t} label="Total task" value={total} foot={`${categories.length} category · ${lists.length} list`} icon={<ListChecks size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Selesai" value={done} suffix={`/ ${total}`} foot={`${pct}% tingkat penyelesaian`} icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Terlambat" value={late.length} foot={late.length ? "perlu perhatian" : "semua sesuai jadwal"} icon={<AlertTriangle size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Anggota" value={members.length} foot="punya akses workspace" icon={<Users size={30} strokeWidth={1.6} />} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 16, alignItems: "start" }}>
          {/* daftar task */}
          <div style={{ display: "grid", gap: 14 }}>
            {categories.length === 0 && (
              <TCard t={t} padding={26}>
                <TEmpty t={t} title="Belum ada category" hint="Mulai dengan membuat category pertama." />
                <div style={{ textAlign: "center" }}>
                  <TButton t={t} variant="primary" icon={<Plus size={14} />} onClick={() => bukaForm("category", { initial: { name: "" } })}>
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
                  <div
                    style={{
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
                    <TIconButton
                      t={t}
                      title="Tambah list"
                      onClick={() => bukaForm("list", { categoryId: cat.id, initial: { name: "" } })}
                      style={{ width: 28, height: 28 }}>
                      <Plus size={14} />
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
                          <span style={{ fontSize: 11, color: t.textMuted }}>
                            {doneList}/{listTasks.length} selesai
                          </span>
                          <span style={{ marginLeft: "auto" }}>
                            <TIconButton
                              t={t}
                              title="Tambah task"
                              onClick={() => bukaForm("task", { listId: list.id, initial: { name: "", due_date: "" } })}
                              style={{ width: 26, height: 26 }}>
                              <Plus size={13} />
                            </TIconButton>
                          </span>
                        </div>

                        {shown.length === 0 ? (
                          <div style={{ padding: "0 14px 10px", fontSize: 11.5, color: t.textMuted }}>
                            {tab === "completed" ? "Belum ada task selesai" : "Belum ada task"}
                          </div>
                        ) : (
                          shown.map((task) => {
                            const names = task.assignee_names ? task.assignee_names.split(",") : [];
                            const st = STATUS[task.status] || STATUS.todo;
                            const lateTask = isLate(task);
                            return (
                              <div
                                key={task.id}
                                className="tka-row"
                                style={{
                                  display: "flex", alignItems: "center", gap: 10,
                                  padding: "9px 14px", borderTop: `1px solid ${t.border}`,
                                }}>
                                <button
                                  onClick={() => toggleDone(task)}
                                  title={task.status === "done" ? "Tandai belum selesai" : "Tandai selesai"}
                                  style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "flex" }}>
                                  {task.status === "done"
                                    ? <CheckCircle2 size={17} color={t.success} />
                                    : <Circle size={17} color={t.gray400} />}
                                </button>

                                <button
                                  onClick={() => openDetail(task)}
                                  style={{
                                    flex: 1, minWidth: 0, textAlign: "left", background: "transparent",
                                    border: 0, cursor: "pointer", padding: 0, fontFamily: t.font,
                                  }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                                    <span
                                      style={{
                                        fontSize: 13, fontWeight: 600, color: task.status === "done" ? t.textMuted : t.text,
                                        textDecoration: task.status === "done" ? "line-through" : "none",
                                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                      }}>
                                      {task.name}
                                    </span>
                                    <TTag t={t} tone={st.tone}>{st.label}</TTag>
                                    {lateTask && <TTag t={t} tone="danger">Terlambat</TTag>}
                                  </div>
                                  {task.description && (
                                    <div style={{
                                      marginTop: 2, fontSize: 11.5, color: t.textMuted,
                                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                    }}>
                                      {task.description}
                                    </div>
                                  )}
                                </button>

                                {names.length > 0 && <TAvatarStack t={t} names={names} size={22} />}

                                {task.due_date && (
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: lateTask ? t.danger : t.textMuted }}>
                                    <Calendar size={11} />{fmtDate(task.due_date)}
                                  </span>
                                )}

                                <TIconButton
                                  t={t}
                                  title="Hapus task"
                                  onClick={() => hapusTask(task)}
                                  style={{ width: 26, height: 26, color: t.danger }}>
                                  <Trash2 size={13} />
                                </TIconButton>
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })}
                </TCard>
              );
            })}
          </div>

          {/* rail kanan */}
          <div style={{ display: "grid", gap: 14 }}>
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
                      <div style={{ fontSize: 12, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: t.textMuted }}>{m.role || "Anggota"}</div>
                    </div>
                    <TTag t={t} tone="brand">{m.level || m.role || "Staff"}</TTag>
                  </div>
                ))}
                {members.length > 6 && (
                  <div style={{ paddingTop: 4, fontSize: 10.5, color: t.textMuted }}>
                    +{members.length - 6} anggota lain
                  </div>
                )}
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
                      <span
                        style={{
                          width: 36, height: 36, borderRadius: t.radius.sm, flex: "none",
                          background: t.subtle, border: `1px solid ${t.border}`,
                          display: "grid", placeItems: "center", lineHeight: 1,
                          fontSize: 12, fontWeight: 700, color: t.text,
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
              <div style={{ padding: "10px 14px 14px", position: "relative" }}>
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
                        <div style={{ fontSize: 10, color: t.textMuted }}>
                          {fmtDate(task.updated_at || task.created_at, { day: "numeric", month: "short" })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TCard>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------- drawer task */}
      <TDrawer
        t={t}
        open={!!openTask}
        onClose={() => setOpenTask(null)}
        title={openTask?.name || ""}
        subtitle={openTask ? `${STATUS[openTask.status]?.label || "To Do"}${openTask.due_date ? ` · jatuh tempo ${fmtDate(openTask.due_date)}` : ""}` : ""}>
        {openTask && (
          <div style={{ display: "grid", gap: 16 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {Object.entries(STATUS).map(([id, s]) => (
                <button
                  key={id}
                  onClick={() => ubahStatus(openTask, id)}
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

            {openTask.description && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 6 }}>
                  Deskripsi
                </div>
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: t.textSecondary }}>
                  {openTask.description}
                </p>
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
                  <span
                    style={{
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
                    <div
                      key={a.id}
                      style={{
                        display: "flex", alignItems: "center", gap: 8, padding: "8px 10px",
                        border: `1px solid ${t.border}`, borderRadius: t.radius.sm, background: t.subtle,
                      }}>
                      <FileText size={14} color={t.accent} />
                      <span style={{ minWidth: 0, flex: 1, fontSize: 12, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {a.original_name || a.filename}
                      </span>
                      <a
                        href={api.downloadPMAttachment(a.id)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: t.accent, display: "inline-flex" }}
                        title="Unduh">
                        <Download size={14} />
                      </a>
                      <button
                        onClick={async () => {
                          const ok = await showConfirm("Hapus lampiran ini?");
                          if (!ok?.isConfirmed) return;
                          await api.deletePMAttachment(a.id);
                          const list = await api.getPMTaskAttachments(openTask.id);
                          setAttachments(list || []);
                        }}
                        style={{ background: "transparent", border: 0, color: t.danger, cursor: "pointer", display: "inline-flex" }}>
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
                          {fmtDate(c.created_at, { day: "numeric", month: "short" })}
                        </span>
                      </div>
                      <div style={{
                        marginTop: 3, padding: "7px 10px", borderRadius: t.radius.sm,
                        background: t.subtle, border: `1px solid ${t.border}`,
                        fontSize: 12, color: t.textSecondary, lineHeight: 1.55, whiteSpace: "pre-wrap",
                      }}>
                        {c.content || c.comment}
                      </div>
                    </div>
                  </div>
                ))}
                {comments.length === 0 && (
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada komentar</div>
                )}
              </div>

              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      kirimKomentar();
                    }
                  }}
                  placeholder="Tulis komentar…"
                  style={{
                    flex: 1, height: 38, padding: "0 12px", borderRadius: t.radius.md,
                    border: `1px solid ${t.border}`, background: t.subtle, color: t.text,
                    fontSize: 12.5, fontFamily: t.font, outline: "none",
                  }}
                />
                <TButton t={t} variant="primary" size="sm" disabled={busy || !commentText.trim()} onClick={kirimKomentar} icon={<Send size={13} />}>
                  Kirim
                </TButton>
              </div>
            </div>
          </div>
        )}
      </TDrawer>

      {/* ------------------------------------------------------- form modal */}
      <TModal
        t={t}
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.type === "category" ? "Category baru" : modal?.type === "list" ? "List baru" : "Task baru"}
        footer={(
          <>
            <TButton t={t} onClick={() => setModal(null)}>Batal</TButton>
            <TButton t={t} variant="primary" onClick={simpanForm} disabled={busy || !form.name?.trim()}>
              Simpan
            </TButton>
          </>
        )}>
        <TInput
          t={t}
          label="Nama"
          autoFocus
          value={form.name || ""}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder={modal?.type === "task" ? "Nama task" : "Nama"}
        />
        {modal?.type === "task" && (
          <TInput
            t={t}
            label="Jatuh tempo (opsional)"
            type="date"
            value={form.due_date || ""}
            onChange={(e) => setForm({ ...form, due_date: e.target.value })}
          />
        )}
      </TModal>

      <style>{`.tka-row:hover{background:${t.subtle}}`}</style>
    </div>
  );
}
