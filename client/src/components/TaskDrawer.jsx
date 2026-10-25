import React, { useState, useEffect } from "react";
import {
  X, Flag, AtSign, Send, Plus, Trash2, CheckCircle2, Circle, Settings2, Paperclip, Download, File,
} from "lucide-react";
import { C, FONT_D, FONT_B } from "../constants.js";
import { Avatar } from "./UI.jsx";
import { api } from "../api.js";
import { showSuccess, showError, showWarning, showConfirm } from "../utils/alert.js";
import { inspectUpload, isRejectionMessage } from "../utils/fileGuard.js";

const PRIORITIES = [
  { id: "low", name: "Rendah", color: "#94A3B8" },
  { id: "normal", name: "Normal", color: "#3B82F6" },
  { id: "high", name: "Tinggi", color: "#F59F00" },
  { id: "urgent", name: "Mendesak", color: "#DC2626" },
];

function StatusPill({ status }) {
  if (!status) return null;
  return (
    <span
      className="rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ background: status.color + "20", color: status.color }}>
      {status.name}
    </span>
  );
}

function MentionText({ text, members }) {
  const parts = text.split(/(@\w+)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("@")) {
          const short = part.slice(1);
          const m = members.find((x) => x.short === short);
          if (m) {
            return (
              <span key={i} className="font-semibold rounded px-1" style={{ background: m.color + "20", color: m.color }}>
                {part}
              </span>
            );
          }
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function TaskDrawer({ list, task, members, close, update, remove, canEdit = true }) {
  const [comment, setComment] = useState("");
  const [subTitle, setSubTitle] = useState("");
  const [showMention, setShowMention] = useState(false);
  const [candidates, setCandidates] = useState(members.filter((m) => !m.is_bot));
  const [uploading, setUploading] = useState(false);

  const status = list.statuses?.find((s) => s.id === task.statusId);
  const humanMembers = members.filter((m) => !m.is_bot);

  const gatedUpdate = canEdit ? update : () => {};
  const gatedRemove = canEdit ? remove : () => {};

  useEffect(() => {
    if (!list.id) return;
    api.getListCandidates(list.id)
      .then((rows) => {
        if (Array.isArray(rows) && rows.length) setCandidates(rows);
      })
      .catch(() => {});
  }, [list.id]);

  const sendComment = async () => {
    if (!comment.trim()) return;
    try {
      const c = await api.addTaskComment(list.id, task.id, comment.trim());
      update({ comments: [...task.comments, { id: c.id, authorId: c.authorId, text: c.text, at: c.createdAt }] });
      setComment("");
      setShowMention(false);
    } catch (e) {
      console.error("Failed to add comment:", e);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Berkas mencurigakan -> popup peringatan, jangan dikirim ke server
    const cek = inspectUpload(file);
    if (cek.suspicious) {
      e.target.value = "";
      await showWarning(cek.reason, "Berkas ditolak");
      return;
    }

    setUploading(true);
    try {
      const attachment = await api.uploadAttachment(file);
      const attachments = [...(task.attachments || []), attachment];
      update({ attachments });
    } catch (err) {
      if (isRejectionMessage(err.message)) {
        await showWarning(err.message, "Berkas ditolak");
      } else {
        showError("Gagal upload file: " + err.message);
      }
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDeleteAttachment = async (attachment) => {
    const result = await showConfirm("Hapus file ini?"); if (!result.isConfirmed) return;
    try {
      await api.deleteAttachment(attachment.filename);
      const attachments = (task.attachments || []).filter((a) => a.id !== attachment.id);
      update({ attachments });
    } catch (e) {
      showError("Gagal hapus file: " + e.message);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const Row = ({ label, children }) => (
    <div className="flex items-start gap-3 py-2">
      <div className="w-28 shrink-0 pt-1 text-xs font-semibold" style={{ color: C.mute }}>
        {label}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );

  const sel = {
    background: C.paper,
    border: `1px solid ${C.line}`,
    borderRadius: 8,
    padding: "5px 8px",
    fontSize: 12.5,
    color: C.text,
    fontFamily: FONT_B,
  };

  const isOverdue = (task) => {
    if (!task.dueDate) return false;
    const doneStatuses = new Set((list.statuses || []).filter((s) => s.done).map((s) => s.id));
    if (doneStatuses.has(task.statusId)) return false;
    return new Date(task.dueDate) < new Date();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-30 animate-fade-in"
        style={{ background: "rgba(9,12,18,.48)", backdropFilter: "blur(2px)" }}
        onClick={close}
      />
      <aside
        className="fixed right-0 top-0 z-40 flex h-full w-full max-w-[430px] animate-slide-left flex-col overflow-hidden border-l"
        style={{ background: C.card, borderColor: C.line, boxShadow: "var(--sd-pop)" }}>
        <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <StatusPill status={status} />
          <span className="truncate text-xs" style={{ color: C.mute }}>
            {list.spaceName} / {list.name}
          </span>
          <button
            onClick={gatedRemove}
            disabled={!canEdit}
            className="ml-auto grid h-7 w-7 place-items-center rounded-md transition-colors disabled:opacity-30"
            style={{ color: C.red, background: C.red + "12" }}
            title="Hapus tugas">
            <Trash2 size={13} />
          </button>
          <button
            onClick={close}
            className="grid h-7 w-7 place-items-center rounded-md transition-colors"
            style={{ color: C.mute, background: C.paper }}
            title="Tutup (Esc)">
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <textarea
            value={task.title}
            onChange={(e) => gatedUpdate({ title: e.target.value })}
            readOnly={!canEdit}
            rows={2}
            className="w-full resize-none bg-transparent"
            style={{
              fontWeight: 800,
              fontSize: 17,
              letterSpacing: "-.3px",
              lineHeight: 1.35,
              border: "none",
              outline: "none",
              color: C.text,
            }}
          />

          <div className="mt-1 divide-y" style={{ borderColor: C.line }}>
            <Row label="Status">
              <select
                value={task.statusId}
                onChange={(e) => gatedUpdate({ statusId: e.target.value })}
                style={sel}
                disabled={!canEdit}>
                {(list.statuses || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Row>
            <Row label="Penanggung jawab">
              <div className="flex flex-wrap gap-1.5">
                {candidates.map((m) => {
                  const on = (task.assigneeIds || []).includes(m.id);
                  return (
                    <button
                      key={m.id}
                      disabled={!canEdit}
                      onClick={() =>
                        gatedUpdate({
                          assigneeIds: on
                            ? task.assigneeIds.filter((x) => x !== m.id)
                            : [...(task.assigneeIds || []), m.id],
                        })
                      }
                      className="flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs font-medium transition-colors disabled:opacity-60"
                      style={{
                        border: `1.5px solid ${on ? m.color : C.line}`,
                        background: on ? m.color + "14" : "transparent",
                        color: on ? C.text : C.mute,
                      }}>
                      <Avatar user={m} size={20} />
                      {m.short}
                    </button>
                  );
                })}
              </div>
            </Row>
            <Row label="Tenggat">
              <input
                type="date"
                value={task.dueDate || ""}
                onChange={(e) => gatedUpdate({ dueDate: e.target.value || null })}
                style={sel}
                disabled={!canEdit}
              />
              {isOverdue(task) && (
                <span className="ml-2 text-xs font-semibold" style={{ color: C.red }}>
                  Terlambat
                </span>
              )}
            </Row>
            <Row label="Prioritas">
              <div className="flex gap-1.5">
                {PRIORITIES.map((p) => (
                  <button
                    key={p.id}
                    disabled={!canEdit}
                    onClick={() => gatedUpdate({ priority: p.id })}
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60"
                    style={{
                      border: `1.5px solid ${task.priority === p.id ? p.color : C.line}`,
                      color: task.priority === p.id ? p.color : C.mute,
                      background: task.priority === p.id ? p.color + "10" : "transparent",
                    }}>
                    <Flag size={11} />
                    {p.name}
                  </button>
                ))}
              </div>
            </Row>
          </div>

          {/* Subtasks */}
          <div className="mt-4">
            <div className="mb-1.5 text-[9.5px] font-bold uppercase tracking-wider" style={{ color: C.mute }}>
              SUBTUGAS ({(task.subtasks || []).filter((s) => s.done).length}/{(task.subtasks || []).length})
            </div>
            <div className="space-y-1">
              {(task.subtasks || []).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5"
                  style={{ background: C.paper }}>
                  <button
                    disabled={!canEdit}
                    onClick={() =>
                      gatedUpdate({
                        subtasks: task.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)),
                      })
                    }>
                    {s.done ? (
                      <CheckCircle2 size={16} style={{ color: C.green }} />
                    ) : (
                      <Circle size={16} style={{ color: C.slate }} />
                    )}
                  </button>
                  <span className={"flex-1 text-sm" + (s.done ? " line-through opacity-50" : "")}>
                    {s.title}
                  </span>
                  <select
                    value={s.assigneeId || ""}
                    disabled={!canEdit}
                    onChange={(e) =>
                      gatedUpdate({
                        subtasks: task.subtasks.map((x) =>
                          x.id === s.id ? { ...x, assigneeId: e.target.value || null } : x
                        ),
                      })
                    }
                    className="text-xs"
                    style={{ background: "transparent", border: "none", color: C.mute }}>
                    <option value="">—</option>
                    {candidates.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.short}
                      </option>
                    ))}
                  </select>
                  {s.assigneeId && <Avatar user={candidates.find((x) => x.id === s.assigneeId)} size={18} />}
                  {canEdit && (
                    <button
                      onClick={() =>
                        gatedUpdate({ subtasks: task.subtasks.filter((x) => x.id !== s.id) })
                      }>
                      <X size={13} style={{ color: C.mute }} />
                    </button>
                  )}
                </div>
              ))}
              {canEdit && (
                <div
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5"
                  style={{ border: `1px dashed ${C.line}` }}>
                  <Plus size={14} style={{ color: C.mute }} />
                  <input
                    value={subTitle}
                    onChange={(e) => setSubTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && subTitle.trim()) {
                        gatedUpdate({
                          subtasks: [
                            ...(task.subtasks || []),
                            {
                              id: Math.random().toString(36).slice(2, 9),
                              title: subTitle.trim(),
                              done: false,
                              assigneeId: null,
                            },
                          ],
                        });
                        setSubTitle("");
                      }
                    }}
                    placeholder="Tambah subtugas, tekan Enter…"
                    className="flex-1 bg-transparent text-sm"
                    style={{ border: "none", outline: "none" }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Attachments */}
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-semibold tracking-wider" style={{ color: C.mute }}>
                FILE ({(task.attachments || []).length})
              </div>
              {canEdit && (
                <label className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer hover:bg-gray-100"
                  style={{ color: C.flame }}>
                  <Paperclip size={12} />
                  {uploading ? "Uploading..." : "Upload"}
                  <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                </label>
              )}
            </div>
            {(task.attachments || []).length > 0 ? (
              <div className="space-y-2">
                {(task.attachments || []).map((att) => (
                  <div key={att.id} className="flex items-center gap-3 rounded-lg px-3 py-2" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                    <File size={16} style={{ color: C.blue }} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate" style={{ color: C.text }}>{att.name}</div>
                      <div className="text-xs" style={{ color: C.mute }}>{formatFileSize(att.size)}</div>
                    </div>
                    <a href={api.downloadAttachment(att.filename)} download className="rounded-lg p-1.5 hover:bg-gray-100" title="Download">
                      <Download size={14} style={{ color: C.blue }} />
                    </a>
                    {canEdit && (
                      <button onClick={() => handleDeleteAttachment(att)} className="rounded-lg p-1.5 hover:bg-red-50" title="Hapus">
                        <Trash2 size={14} style={{ color: C.red }} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 text-xs" style={{ color: C.mute }}>
                Belum ada file dilampirkan
              </div>
            )}
          </div>

          {/* Comments */}
          <div className="mt-5">
            <div className="mb-2 text-xs font-semibold tracking-wider" style={{ color: C.mute }}>
              KOMENTAR ({(task.comments || []).length})
            </div>
            <div className="space-y-3">
              {(task.comments || []).map((c) => {
                const author = members.find((m) => m.id === c.authorId) || {
                  name: "Tidak diketahui",
                  init: "?",
                  color: C.slate,
                };
                return (
                  <div key={c.id} className="flex gap-2.5">
                    <Avatar user={author} size={26} />
                    <div
                      className="min-w-0 flex-1 rounded-xl rounded-tl-sm px-3 py-2"
                      style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                      <div className="mb-0.5 flex items-baseline gap-2 text-xs">
                        <b>{author.name}</b>
                        <span style={{ color: C.mute }}>
                          {new Date(c.at).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
                        </span>
                      </div>
                      <div className="text-sm leading-relaxed">
                        <MentionText text={c.text} members={humanMembers} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Composer */}
        <div className="px-5 py-3.5" style={{ borderTop: `1px solid ${C.line}`, background: C.paper }}>
          {showMention && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {candidates.map((m) => (
                <button
                  key={m.id}
                  onClick={() =>
                    setComment((c) => c + (c && !c.endsWith(" ") ? " " : "") + "@" + m.short + " ")
                  }
                  className="flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-xs font-medium"
                  style={{ background: C.card, border: `1px solid ${C.line}` }}>
                  <Avatar user={m} size={18} />
                  {m.short}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <button
              onClick={() => setShowMention(!showMention)}
              className="grid h-8 w-8 place-items-center rounded-md transition-colors"
              style={{
                background: showMention ? C.flame + "1A" : C.card,
                border: `1px solid ${C.line}`,
                color: C.ember,
              }}
              title="Sebut anggota">
              <AtSign size={16} />
            </button>
            <textarea
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                if (e.target.value.endsWith("@")) setShowMention(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendComment();
                }
              }}
              rows={1}
              placeholder="Tulis komentar… gunakan @ untuk menyebut anggota"
              className="flex-1 resize-none rounded-xl px-3 py-2 text-sm"
              style={{ background: C.card, border: `1px solid ${C.line}` }}
            />
            <button
              onClick={sendComment}
              className="rounded-xl p-2.5 text-white"
              style={{ background: `linear-gradient(135deg,${C.ember},${C.flame})` }}>
              <Send size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
