import React, { useState, useEffect } from "react";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { CheckSquare, Square, Calendar, User, Plus, Trash2, MessageCircle, Paperclip, X, Send, Download } from "lucide-react";
import { C, FONT_D, FONT_B } from "../constants.js";
import { Card, Avatar } from "../components/UI.jsx";
import { api } from "../api.js";

export function WorkspaceTasksPage({ currentUser, workspace }) {
  const [tasks, setTasks] = useState([]);
  const [keyResults, setKeyResults] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newTask, setNewTask] = useState("");
  const [selectedKr, setSelectedKr] = useState("");
  const [showAddTask, setShowAddTask] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [comments, setComments] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [uploadingFile, setUploadingFile] = useState(false);

  useEffect(() => {
    if (workspace) {
      loadData();
    }
  }, [workspace?.id]);

  async function loadData() {
    setLoading(true);
    try {
      const [tasksData, keyResultsData, membersData] = await Promise.all([
        api.getWorkspaceTasks(workspace.id),
        api.getWorkspaceKeyResults(workspace.id),
        api.members(),
      ]);

      setTasks(tasksData);
      setKeyResults(keyResultsData);
      setMembers(membersData.filter(m => !m.is_bot));
    } catch (e) {
      console.error("Failed to load workspace tasks:", e);
    }
    setLoading(false);
  }

  async function toggleTask(taskId, done) {
    try {
      await api.updateWorkspaceTask(workspace.id, taskId, { done: !done });
      setTasks(tasks.map(t => t.id === taskId ? { ...t, done: !done } : t));
    } catch (e) {
      console.error("Failed to toggle task:", e);
    }
  }

  async function addTask() {
    if (!newTask.trim() || !selectedKr) return;
    try {
      const task = await api.createWorkspaceTask(workspace.id, {
        text: newTask.trim(),
        assignee_id: currentUser.id,
        kr_id: selectedKr,
      });
      setTasks([...tasks, task]);
      setNewTask("");
      setSelectedKr("");
      setShowAddTask(false);
    } catch (e) {
      console.error("Failed to create task:", e);
    }
  }

  async function deleteTask(taskId) {
    const result = await showConfirm("Hapus task ini?"); if (!result.isConfirmed) return;
    try {
      await api.deleteWorkspaceTask(workspace.id, taskId);
      setTasks(tasks.filter(t => t.id !== taskId));
    } catch (e) {
      console.error("Failed to delete task:", e);
    }
  }

  async function openTaskDetail(task) {
    setSelectedTask(task);
    try {
      const [commentsData, attachmentsData] = await Promise.all([
        api.getTaskComments(workspace.id, task.id),
        api.getTaskAttachments(workspace.id, task.id),
      ]);
      setComments(commentsData);
      setAttachments(attachmentsData);
    } catch (e) {
      console.error("Failed to load task details:", e);
    }
  }

  function closeTaskDetail() {
    setSelectedTask(null);
    setComments([]);
    setAttachments([]);
    setNewComment("");
  }

  async function addComment() {
    if (!newComment.trim()) return;
    try {
      const comment = await api.addTaskComment(workspace.id, selectedTask.id, newComment.trim());
      setComments([...comments, comment]);
      setNewComment("");
      // Update count in tasks list
      setTasks(tasks.map(t => t.id === selectedTask.id ? { ...t, comment_count: (t.comment_count || 0) + 1 } : t));
      setSelectedTask({ ...selectedTask, comment_count: (selectedTask.comment_count || 0) + 1 });
    } catch (e) {
      console.error("Failed to add comment:", e);
    }
  }

  async function deleteComment(commentId) {
    const result = await showConfirm("Hapus komentar ini?"); if (!result.isConfirmed) return;
    try {
      await api.deleteTaskComment(workspace.id, selectedTask.id, commentId);
      setComments(comments.filter(c => c.id !== commentId));
      // Update count in tasks list
      setTasks(tasks.map(t => t.id === selectedTask.id ? { ...t, comment_count: Math.max(0, (t.comment_count || 0) - 1) } : t));
      setSelectedTask({ ...selectedTask, comment_count: Math.max(0, (selectedTask.comment_count || 0) - 1) });
    } catch (e) {
      console.error("Failed to delete comment:", e);
    }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingFile(true);
    try {
      const uploadResult = await api.uploadAttachment(file);
      const attachment = await api.addTaskAttachment(workspace.id, selectedTask.id, {
        filename: uploadResult.filename,
        original_name: file.name,
      });
      setAttachments([attachment, ...attachments]);
      // Update count in tasks list
      setTasks(tasks.map(t => t.id === selectedTask.id ? { ...t, attachment_count: (t.attachment_count || 0) + 1 } : t));
      setSelectedTask({ ...selectedTask, attachment_count: (selectedTask.attachment_count || 0) + 1 });
    } catch (e) {
      console.error("Failed to upload file:", e);
      showError("Gagal upload file: " + e.message);
    }
    setUploadingFile(false);
    e.target.value = "";
  }

  async function deleteAttachment(attachmentId, filename) {
    const result = await showConfirm("Hapus lampiran ini?"); if (!result.isConfirmed) return;
    try {
      await api.deleteTaskAttachment(workspace.id, selectedTask.id, attachmentId);
      await api.deleteAttachment(filename);
      setAttachments(attachments.filter(a => a.id !== attachmentId));
      // Update count in tasks list
      setTasks(tasks.map(t => t.id === selectedTask.id ? { ...t, attachment_count: Math.max(0, (t.attachment_count || 0) - 1) } : t));
      setSelectedTask({ ...selectedTask, attachment_count: Math.max(0, (selectedTask.attachment_count || 0) - 1) });
    } catch (e) {
      console.error("Failed to delete attachment:", e);
    }
  }

  const fmtDate = (dateStr) => {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  };

  const pendingTasks = tasks.filter(t => !t.done);
  const completedTasks = tasks.filter(t => t.done);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Memuat tasks...
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Pilih workspace dari sidebar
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
              Tasks: {workspace.name}
            </h1>
            <p className="text-sm mt-1" style={{ color: C.mute }}>
              Tasks yang di-assign kepada Anda
            </p>
          </div>
          <button
            onClick={() => setShowAddTask(!showAddTask)}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80"
            style={{ background: C.flame, color: "#fff" }}>
            <Plus size={16} />
            Tambah Task
          </button>
        </div>
      </div>

      <div className="px-6 py-5">
        {/* Add Task Form */}
        {showAddTask && (
          <Card className="mb-6">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: C.mute }}>
                  Pilih Key Result (Periode Aktif)
                </label>
                <select
                  value={selectedKr}
                  onChange={(e) => setSelectedKr(e.target.value)}
                  className="w-full rounded-lg px-4 py-2 text-sm"
                  style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
                  <option value="">-- Pilih KR --</option>
                  {keyResults.map((kr) => (
                    <option key={kr.id} value={kr.id}>
                      [{kr.period_name}] {kr.objective_name} → {kr.name}
                    </option>
                  ))}
                </select>
                {keyResults.length === 0 && (
                  <p className="mt-1 text-xs" style={{ color: C.red }}>
                    Tidak ada KR yang di-assign kepada Anda untuk periode aktif
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: C.mute }}>
                  Nama Task
                </label>
                <input
                  type="text"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTask()}
                  placeholder="Tulis nama task..."
                  className="w-full rounded-lg px-4 py-2 text-sm"
                  style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                  autoFocus
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={addTask}
                  disabled={!selectedKr || !newTask.trim()}
                  className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ background: C.flame, color: "#fff" }}>
                  Simpan
                </button>
                <button
                  onClick={() => {
                    setShowAddTask(false);
                    setNewTask("");
                    setSelectedKr("");
                  }}
                  className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80"
                  style={{ background: C.line, color: C.mute }}>
                  Batal
                </button>
              </div>
            </div>
          </Card>
        )}

        {/* Pending Tasks */}
        {pendingTasks.length > 0 && (
          <div className="mb-8">
            <h2 className="mb-4 text-lg font-bold" style={{ color: C.text }}>
              Pending ({pendingTasks.length})
            </h2>
            <div className="space-y-3">
              {pendingTasks.map((task) => {
                const assignee = members.find(m => m.id === task.assignee_id);
                return (
                  <div key={task.id} onClick={() => openTaskDetail(task)} className="cursor-pointer">
                    <Card className="hover:shadow-md transition-shadow">
                      <div className="flex items-start gap-3">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTask(task.id, task.done);
                          }}
                          className="mt-0.5 transition-colors hover:opacity-60"
                          style={{ color: C.mute }}>
                          <Square size={20} />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium" style={{ color: C.text }}>
                            {task.text}
                          </div>
                          {task.kr_name && (
                            <div className="mt-1 text-xs px-2 py-0.5 rounded inline-block" style={{ background: C.flame + "20", color: C.flame }}>
                              {task.objective_name} → {task.kr_name}
                            </div>
                          )}
                          <div className="mt-2 flex items-center gap-3 text-xs" style={{ color: C.mute }}>
                            {assignee && (
                              <div className="flex items-center gap-1">
                                <Avatar user={assignee} size={16} />
                                <span>{assignee.short}</span>
                              </div>
                            )}
                            {task.due && (
                              <>
                                <span>·</span>
                                <div className="flex items-center gap-1">
                                  <Calendar size={12} />
                                  <span>{fmtDate(task.due)}</span>
                                </div>
                              </>
                            )}
                            <span>·</span>
                            <div className="flex items-center gap-1">
                              <MessageCircle size={12} />
                              <span>{task.comment_count || 0}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Paperclip size={12} />
                              <span>{task.attachment_count || 0}</span>
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteTask(task.id);
                          }}
                          className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                          style={{ color: C.red }}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </Card>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Completed Tasks */}
        {completedTasks.length > 0 && (
          <div>
            <h2 className="mb-4 text-lg font-bold" style={{ color: C.text }}>
              Selesai ({completedTasks.length})
            </h2>
            <div className="space-y-3">
              {completedTasks.map((task) => {
                const assignee = members.find(m => m.id === task.assignee_id);
                return (
                  <div key={task.id} onClick={() => openTaskDetail(task)} className="cursor-pointer">
                    <Card className="hover:shadow-md transition-shadow" style={{ opacity: 0.6 }}>
                      <div className="flex items-start gap-3">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTask(task.id, task.done);
                          }}
                          className="mt-0.5 transition-colors hover:opacity-60"
                          style={{ color: C.green }}>
                          <CheckSquare size={20} />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium line-through" style={{ color: C.mute }}>
                            {task.text}
                          </div>
                          {task.kr_name && (
                            <div className="mt-1 text-xs px-2 py-0.5 rounded inline-block" style={{ background: C.line, color: C.mute }}>
                              {task.objective_name} → {task.kr_name}
                            </div>
                          )}
                          <div className="mt-2 flex items-center gap-3 text-xs" style={{ color: C.mute }}>
                            {assignee && (
                              <div className="flex items-center gap-1">
                                <Avatar user={assignee} size={16} />
                                <span>{assignee.short}</span>
                              </div>
                            )}
                            <span>·</span>
                            <div className="flex items-center gap-1">
                              <MessageCircle size={12} />
                              <span>{task.comment_count || 0}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Paperclip size={12} />
                              <span>{task.attachment_count || 0}</span>
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteTask(task.id);
                          }}
                          className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                          style={{ color: C.red }}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </Card>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tasks.length === 0 && (
          <Card>
            <div className="py-8 text-center" style={{ color: C.mute }}>
              Belum ada task di workspace ini.
            </div>
          </Card>
        )}
      </div>

      <div className="px-8 text-xs" style={{ color: C.mute }}>
        Tasks ditampilkan untuk semua anggota tim dari Key Result yang sama. Klik task untuk melihat detail, komentar, dan lampiran.
      </div>

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(22,27,38,.8)" }} onClick={closeTaskDetail}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl" style={{ background: C.card }} onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-start justify-between px-6 py-4" style={{ background: C.card, borderBottom: `1px solid ${C.line}` }}>
              <div className="flex-1">
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => {
                      toggleTask(selectedTask.id, selectedTask.done);
                      setSelectedTask({ ...selectedTask, done: !selectedTask.done });
                    }}
                    className="mt-0.5 transition-colors hover:opacity-60"
                    style={{ color: selectedTask.done ? C.green : C.mute }}>
                    {selectedTask.done ? <CheckSquare size={24} /> : <Square size={24} />}
                  </button>
                  <div className="flex-1">
                    <h2 className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
                      {selectedTask.text}
                    </h2>
                    {selectedTask.kr_name && (
                      <div className="mt-1 text-xs px-2 py-1 rounded inline-block" style={{ background: C.flame + "20", color: C.flame }}>
                        {selectedTask.objective_name} → {selectedTask.kr_name}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={closeTaskDetail}
                className="rounded-lg p-2 transition-colors hover:bg-gray-100"
                style={{ color: C.mute }}>
                <X size={20} />
              </button>
            </div>

            {/* Content */}
            <div className="px-6 py-4 space-y-6">
              {/* Assignee */}
              {selectedTask.assignee_name && (
                <div>
                  <div className="text-xs font-semibold mb-2" style={{ color: C.mute }}>
                    ASSIGNEE
                  </div>
                  <div className="flex items-center gap-2">
                    <Avatar user={{ short: selectedTask.assignee_short, color: selectedTask.assignee_color }} size={24} />
                    <span className="text-sm font-medium" style={{ color: C.text }}>
                      {selectedTask.assignee_name}
                    </span>
                  </div>
                </div>
              )}

              {/* Attachments */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold" style={{ color: C.mute }}>
                    LAMPIRAN ({attachments.length})
                  </div>
                  <label className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors hover:opacity-80" style={{ background: C.line, color: C.text }}>
                    <Paperclip size={14} />
                    {uploadingFile ? "Uploading..." : "Upload File"}
                    <input type="file" onChange={handleFileUpload} disabled={uploadingFile} className="hidden" />
                  </label>
                </div>
                {attachments.length > 0 ? (
                  <div className="space-y-2">
                    {attachments.map((att) => (
                      <div key={att.id} className="flex items-center justify-between rounded-lg p-3" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <Paperclip size={16} style={{ color: C.blue }} />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate" style={{ color: C.text }}>
                              {att.original_name}
                            </div>
                            <div className="text-xs" style={{ color: C.mute }}>
                              {att.uploader_short} • {new Date(att.uploaded_at).toLocaleString("id-ID")}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <a
                            href={api.downloadAttachment(att.filename)}
                            download={att.original_name}
                            className="rounded-lg p-1.5 transition-colors hover:bg-gray-100"
                            style={{ color: C.blue }}
                            title="Download">
                            <Download size={16} />
                          </a>
                          {(att.uploaded_by === currentUser.id || currentUser.is_admin) && (
                            <button
                              onClick={() => deleteAttachment(att.id, att.filename)}
                              className="rounded-lg p-1.5 transition-colors hover:bg-red-50"
                              style={{ color: C.red }}
                              title="Hapus">
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-4 text-center text-xs" style={{ color: C.mute }}>
                    Belum ada lampiran
                  </div>
                )}
              </div>

              {/* Comments */}
              <div>
                <div className="text-xs font-semibold mb-2" style={{ color: C.mute }}>
                  KOMENTAR ({comments.length})
                </div>
                <div className="space-y-3 mb-3">
                  {comments.map((comment) => (
                    <div key={comment.id} className="flex gap-3">
                      <Avatar user={{ short: comment.author_short, color: comment.author_color }} size={32} />
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-sm font-semibold" style={{ color: C.text }}>
                            {comment.author_name}
                          </span>
                          <span className="text-xs" style={{ color: C.mute }}>
                            {new Date(comment.created_at).toLocaleString("id-ID")}
                          </span>
                          {(comment.author_id === currentUser.id || currentUser.is_admin) && (
                            <button
                              onClick={() => deleteComment(comment.id)}
                              className="text-xs transition-colors hover:opacity-60"
                              style={{ color: C.red }}>
                              Hapus
                            </button>
                          )}
                        </div>
                        <div className="text-sm" style={{ color: C.text, whiteSpace: "pre-wrap" }}>
                          {comment.text}
                        </div>
                      </div>
                    </div>
                  ))}
                  {comments.length === 0 && (
                    <div className="py-4 text-center text-xs" style={{ color: C.mute }}>
                      Belum ada komentar
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addComment()}
                    placeholder="Tulis komentar..."
                    className="flex-1 rounded-lg px-4 py-2 text-sm"
                    style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}
                  />
                  <button
                    onClick={addComment}
                    disabled={!newComment.trim()}
                    className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
                    style={{ background: C.flame, color: "#fff" }}>
                    <Send size={16} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
