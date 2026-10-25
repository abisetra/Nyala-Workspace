import React, { useState, useEffect, useRef } from "react";
import { showSuccess, showError, showConfirm } from "../utils/alert.js";
import { Send, Search, Trash2, MessageSquare, Inbox, Plus, Check, CheckCheck } from "lucide-react";
import { C } from "../constants.js";
import { api } from "../api.js";
import { Avatar, EmptyState, Skeleton } from "../components/UI.jsx";

// ============================================================================
// Direct Messages — tata letak dua panel mengikuti design system.
// Logika (polling 5 detik, kirim, hapus semua) tidak diubah.
// ============================================================================

function timeShort(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export function DirectMessagesPage({ currentUser }) {
  const [conversations, setConversations] = useState([]);
  const [members, setMembers] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (selectedConversation) {
      loadMessages();
      const interval = setInterval(loadMessages, 5000);
      return () => clearInterval(interval);
    }
  }, [selectedConversation]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  async function loadData() {
    try {
      const [convs, mems] = await Promise.all([api.getDMConversations(), api.members()]);
      setConversations(convs || []);
      setMembers(mems || []);
    } catch (err) {
      console.error("Failed to load data:", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadMessages() {
    if (!selectedConversation) return;
    try {
      const msgs = await api.getDMMessages(selectedConversation.id);
      setMessages(msgs || []);
      loadData();
    } catch (err) {
      console.error("Failed to load messages:", err);
    }
  }

  async function handleStartConversation(member) {
    try {
      const { id } = await api.createDMConversation({ participant_id: member.id });
      await loadData();
      const conv = conversations.find((c) => c.id === id) || {
        id,
        participant_id: member.id,
        participant_name: member.name,
        participant_short: member.short,
        participant_color: member.color,
      };
      setSelectedConversation(conv);
      setSearchQuery("");
    } catch (err) {
      showError("Gagal memulai conversation: " + err.message);
    }
  }

  async function handleSendMessage() {
    if (!messageText.trim() || !selectedConversation) return;
    try {
      await api.sendDMMessage({
        conversation_id: selectedConversation.id,
        message: messageText,
      });
      setMessageText("");
      await loadMessages();
    } catch (err) {
      showError("Gagal mengirim pesan: " + err.message);
    }
  }

  async function handleDeleteAllMessages() {
    if (!selectedConversation) return;
    const messageCount = messages.length;
    if (messageCount === 0) {
      showSuccess("Tidak ada pesan untuk dihapus");
      return;
    }
    const result = await showConfirm(
      `Hapus semua ${messageCount} pesan dalam conversation ini? Tindakan ini tidak dapat dibatalkan.`
    );
    if (!result.isConfirmed) return;
    try {
      await api.deleteAllDMMessages(selectedConversation.id);
      await loadMessages();
      showSuccess(`${messageCount} pesan berhasil dihapus`);
    } catch (err) {
      showError("Gagal menghapus pesan: " + err.message);
    }
  }

  function scrollToBottom() {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  function formatDateSeparator(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const yesterdayOnly = new Date(
      yesterday.getFullYear(),
      yesterday.getMonth(),
      yesterday.getDate()
    );
    if (dateOnly.getTime() === todayOnly.getTime()) return "Hari ini";
    if (dateOnly.getTime() === yesterdayOnly.getTime()) return "Kemarin";
    return date.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function shouldShowDateSeparator(currentMsg, previousMsg) {
    if (!previousMsg) return true;
    return (
      new Date(currentMsg.created_at).toDateString() !==
      new Date(previousMsg.created_at).toDateString()
    );
  }

  const filteredMembers = members.filter(
    (m) =>
      m.id !== currentUser?.id &&
      !conversations.some((c) => c.participant_id === m.id) &&
      (m.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.short?.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  /* --------------------------------- loading -------------------------------- */

  if (loading) {
    return (
      <div className="flex h-full overflow-hidden bg-canvas">
        <div className="w-[324px] shrink-0 border-r p-4" style={{ borderColor: C.line, background: C.card }}>
          <Skeleton h={20} w={150} />
          <div className="mt-4">
            <Skeleton h={32} w="100%" radius={9} />
          </div>
          <div className="mt-4 space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h={46} w="100%" radius={10} />
            ))}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <Skeleton h={14} w={180} />
        </div>
      </div>
    );
  }

  /* ---------------------------------- render -------------------------------- */

  return (
    <div className="flex h-full overflow-hidden bg-canvas">
      {/* ------------------------- PANEL KIRI: DAFTAR CHAT ------------------------ */}
      <div
        className="flex w-[324px] shrink-0 flex-col border-r"
        style={{ background: C.card, borderColor: C.line, boxShadow: "1px 0 0 0 " + C.line }}>
        <div className="shrink-0 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold tracking-tight" style={{ color: C.text }}>
              Pesan Langsung
            </h2>
            <span
              className="rounded-full px-1.5 py-[1px] text-[9.5px] font-bold"
              style={{ background: C.paper, color: C.mute }}>
              {conversations.length}
            </span>
          </div>

          <div className="relative mt-3">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: C.mute }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari anggota…"
              className="ui-input"
              style={{ paddingLeft: 30, paddingTop: 7, paddingBottom: 7 }}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-2">
          {conversations.length === 0 && !searchQuery && (
            <div className="px-3 py-6 text-center">
              <div className="text-[11.5px] font-semibold" style={{ color: C.text }}>
                Belum ada percakapan
              </div>
              <div className="mt-1 text-[10.5px] leading-relaxed" style={{ color: C.mute }}>
                Ketik nama anggota di kolom pencarian untuk memulai chat.
              </div>
            </div>
          )}

          {conversations.map((conv) => {
            const active = selectedConversation?.id === conv.id;
            return (
              <button
                key={conv.id}
                onClick={() => setSelectedConversation(conv)}
                className="mb-0.5 flex w-full items-center gap-2.5 rounded-ui px-2.5 py-2 text-left transition-colors"
                style={active ? { background: C.flame + "14" } : undefined}>
                <Avatar
                  user={{
                    name: conv.participant_name,
                    short: conv.participant_short,
                    color: conv.participant_color,
                  }}
                  size={34}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="truncate text-[12px] font-semibold"
                      style={{ color: active ? C.flame : C.text }}>
                      {conv.participant_name}
                    </span>
                    <span className="ml-auto shrink-0 text-[9.5px] font-medium" style={{ color: C.mute }}>
                      {timeShort(conv.last_message_at || conv.updated_at)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span
                      className="truncate text-[10.5px]"
                      style={{ color: conv.unread_count > 0 ? C.text : C.mute }}>
                      {conv.last_message || "Belum ada pesan"}
                    </span>
                    {conv.unread_count > 0 && (
                      <span
                        className="ml-auto grid h-[16px] min-w-[16px] shrink-0 place-items-center rounded-full px-1 text-[9px] font-bold text-white"
                        style={{ background: C.red }}>
                        {conv.unread_count > 99 ? "99+" : conv.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {searchQuery && (
            <>
              <div
                className="mb-1 mt-2 px-2.5 text-[9px] font-bold uppercase tracking-wide"
                style={{ color: C.mute }}>
                Mulai chat baru
              </div>
              {filteredMembers.length === 0 ? (
                <div className="px-2.5 py-2 text-[10.5px]" style={{ color: C.mute }}>
                  Tidak ada anggota yang cocok.
                </div>
              ) : (
                filteredMembers.slice(0, 12).map((member) => (
                  <button
                    key={member.id}
                    onClick={() => handleStartConversation(member)}
                    className="mb-0.5 flex w-full items-center gap-2.5 rounded-ui px-2.5 py-2 text-left transition-colors"
                    style={{ color: C.text }}>
                    <Avatar user={member} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-semibold">{member.name}</div>
                      <div className="text-[10.5px]" style={{ color: C.mute }}>
                        @{member.short || "-"}
                        {member.division_name ? ` · ${member.division_name}` : ""}
                      </div>
                    </div>
                    <Plus size={13} style={{ color: C.flame }} />
                  </button>
                ))
              )}
            </>
          )}
        </div>
      </div>

      {/* --------------------------- PANEL KANAN: CHAT --------------------------- */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!selectedConversation ? (
          <div className="grid h-full place-items-center p-6">
            <EmptyState
              icon={<MessageSquare size={20} />}
              title="Pilih percakapan"
              description="Pilih percakapan di panel kiri, atau cari nama anggota untuk memulai chat baru."
            />
          </div>
        ) : (
          <>
            {/* Header chat */}
            <div
              className="flex shrink-0 items-center gap-3 border-b px-5 py-3"
              style={{ borderColor: C.line, background: C.card, boxShadow: "0 1px 0 0 " + C.line }}>
              <Avatar
                user={{
                  name: selectedConversation.participant_name,
                  short: selectedConversation.participant_short,
                  color: selectedConversation.participant_color,
                }}
                size={34}
              />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-bold" style={{ color: C.text }}>
                  {selectedConversation.participant_name}
                </div>
                <div className="text-[10.5px]" style={{ color: C.mute }}>
                  @{selectedConversation.participant_short || "-"}
                </div>
              </div>

              <button
                onClick={handleDeleteAllMessages}
                className="ui-btn ui-btn-ghost ui-btn-sm ml-auto"
                style={{ color: C.red }}
                title="Hapus semua pesan di percakapan ini">
                <Trash2 size={13} />
                Hapus semua
              </button>
            </div>

            {/* Daftar pesan */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {messages.length === 0 ? (
                <div className="grid h-full place-items-center">
                  <div className="text-center">
                    <div
                      className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl"
                      style={{ background: C.paper, color: C.mute }}>
                      <Inbox size={18} />
                    </div>
                    <div className="text-[12.5px] font-semibold" style={{ color: C.text }}>
                      Belum ada pesan
                    </div>
                    <p className="mt-1 text-[11px]" style={{ color: C.mute }}>
                      Kirim pesan pertama untuk memulai percakapan.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  {messages.map((msg, idx) => {
                    const isOwn = msg.sender_id === currentUser?.id;
                    const previous = messages[idx - 1];
                    const showDateSeparator = shouldShowDateSeparator(msg, previous);
                    const startsGroup = !previous || previous.sender_id !== msg.sender_id;

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateSeparator && (
                          <div className="flex items-center gap-3 py-4">
                            <div className="h-px flex-1" style={{ background: C.line }} />
                            <span
                              className="rounded-full px-2.5 py-[3px] text-[9.5px] font-bold uppercase tracking-wide"
                              style={{ background: C.paper, color: C.mute }}>
                              {formatDateSeparator(msg.created_at)}
                            </span>
                            <div className="h-px flex-1" style={{ background: C.line }} />
                          </div>
                        )}

                        <div
                          className={`flex items-end gap-2 ${isOwn ? "flex-row-reverse" : ""} ${
                            startsGroup ? "mt-2.5" : "mt-0.5"
                          }`}>
                          {!isOwn && (
                            <div className="w-7 shrink-0">
                              {startsGroup && (
                                <Avatar
                                  user={{
                                    name: selectedConversation.participant_name,
                                    short: selectedConversation.participant_short,
                                    color: selectedConversation.participant_color,
                                  }}
                                  size={28}
                                />
                              )}
                            </div>
                          )}

                          <div className={`flex max-w-[70%] flex-col ${isOwn ? "items-end" : "items-start"}`}>
                            <div
                              className="px-3.5 py-2 text-[12.5px] leading-relaxed"
                              style={
                                isOwn
                                  ? {
                                      background: `linear-gradient(135deg, ${C.flame}, ${C.amber})`,
                                      color: "#fff",
                                      borderRadius: "14px 14px 4px 14px",
                                      boxShadow: "0 4px 12px -6px " + C.flame + "99",
                                    }
                                  : {
                                      background: C.card,
                                      color: C.text,
                                      border: `1px solid ${C.line}`,
                                      borderRadius: "14px 14px 14px 4px",
                                    }
                              }>
                              {msg.message}
                            </div>
                            <span
                              className="mt-1 flex items-center gap-1 px-1 text-[9.5px] font-medium"
                              style={{ color: C.mute }}>
                              {new Date(msg.created_at).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                              {isOwn && (
                                <span
                                  className="inline-flex items-center"
                                  title={
                                    msg.read_at
                                      ? "Dibaca"
                                      : msg.delivered_at
                                      ? "Terkirim ke perangkat"
                                      : "Terkirim"
                                  }
                                  style={{ color: msg.read_at ? C.blue : C.mute }}>
                                  {msg.read_at || msg.delivered_at ? (
                                    <CheckCheck size={12} strokeWidth={2.6} />
                                  ) : (
                                    <Check size={12} strokeWidth={2.6} />
                                  )}
                                </span>
                              )}
                            </span>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Komposer */}
            <div className="shrink-0 border-t px-5 py-3" style={{ borderColor: C.line, background: C.card }}>
              <div className="flex items-end gap-2">
                <textarea
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder="Tulis pesan…"
                  rows={1}
                  className="ui-input resize-none"
                  style={{ maxHeight: 120, lineHeight: 1.5, paddingTop: 9, paddingBottom: 9 }}
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!messageText.trim()}
                  className="ui-btn ui-btn-primary"
                  style={{ height: 38, width: 42, padding: 0 }}
                  title="Kirim (Enter)">
                  <Send size={15} />
                </button>
              </div>
              <div className="mt-1.5 text-[9.5px]" style={{ color: C.mute }}>
                Enter untuk mengirim · Shift+Enter untuk baris baru
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
