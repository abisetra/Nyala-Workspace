import React, { useState, useEffect, useRef } from "react";
import { showSuccess, showError, showWarning, showAlert, showConfirm } from "../utils/alert.js";
import { Send, Search, MoreVertical, Paperclip, X, Download, Trash2 } from "lucide-react";
import { C, FONT_B, FONT_D } from "../constants.js";
import { api } from "../api.js";
import { Avatar } from "../components/UI.jsx";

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
      // Poll messages only when conversation is active
      const interval = setInterval(loadMessages, 5000);
      return () => clearInterval(interval);
    }
  }, [selectedConversation]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  async function loadData() {
    try {
      const [convs, mems] = await Promise.all([
        api.getDMConversations(),
        api.members()
      ]);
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
      // Reload conversations to update unread count after reading
      loadData();
    } catch (err) {
      console.error("Failed to load messages:", err);
    }
  }

  async function handleStartConversation(member) {
    try {
      const { id } = await api.createDMConversation({ participant_id: member.id });
      await loadData();
      const conv = conversations.find(c => c.id === id) || {
        id,
        participant_id: member.id,
        participant_name: member.name,
        participant_short: member.short,
        participant_color: member.color
      };
      setSelectedConversation(conv);
    } catch (err) {
      showError("Gagal memulai conversation: " + err.message);
    }
  }

  async function handleSendMessage() {
    if (!messageText.trim() || !selectedConversation) return;
    try {
      await api.sendDMMessage({
        conversation_id: selectedConversation.id,
        message: messageText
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

    const result = await showConfirm(`Hapus semua ${messageCount} pesan dalam conversation ini? Tindakan ini tidak dapat dibatalkan.`);
    if (!result.isConfirmed) {
      return;
    }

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

    // Reset time to midnight for comparison
    const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const yesterdayOnly = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate());

    if (dateOnly.getTime() === todayOnly.getTime()) {
      return "Hari ini";
    } else if (dateOnly.getTime() === yesterdayOnly.getTime()) {
      return "Kemarin";
    } else {
      return date.toLocaleDateString('id-ID', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    }
  }

  function shouldShowDateSeparator(currentMsg, previousMsg) {
    if (!previousMsg) return true;

    const currentDate = new Date(currentMsg.created_at);
    const previousDate = new Date(previousMsg.created_at);

    return currentDate.toDateString() !== previousDate.toDateString();
  }

  const filteredMembers = members.filter(m =>
    m.id !== currentUser?.id &&
    !conversations.some(c => c.participant_id === m.id) &&
    (m.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
     m.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
     m.short?.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" style={{ background: C.paper }}>
        <div className="text-lg font-medium" style={{ color: C.mute }}>Memuat messages...</div>
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden" style={{ background: C.paper }}>
      {/* Sidebar - Conversations List */}
      <div className="flex w-80 shrink-0 flex-col" style={{ background: C.card, borderRight: `1px solid ${C.line}` }}>
        {/* Header */}
        <div className="shrink-0 px-5 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
          <h2 className="text-[17px] font-bold tracking-tight" style={{ color: C.text, letterSpacing: "-.4px" }}>
            Direct Messages
          </h2>
          <div className="relative mt-4">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.mute }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari member..."
              className="w-full rounded-lg border py-2 pl-10 pr-4 text-sm outline-none"
              style={{
                background: C.paper,
                border: `1px solid ${C.line}`,
                color: C.text,
                fontFamily: FONT_B
              }}
            />
          </div>
        </div>

        {/* Conversations */}
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 && searchQuery === "" ? (
            <div className="px-5 py-8 text-center">
              <p className="text-sm" style={{ color: C.mute }}>
                Belum ada conversation
              </p>
              <p className="mt-1 text-xs" style={{ color: C.mute, opacity: 0.7 }}>
                Cari member untuk memulai chat
              </p>
            </div>
          ) : (
            <>
              {conversations.map(conv => {
                const participant = {
                  name: conv.participant_name,
                  short: conv.participant_short,
                  color: conv.participant_color
                };

                return (
                  <button
                    key={conv.id}
                    onClick={() => setSelectedConversation(conv)}
                    className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-white/5"
                    style={selectedConversation?.id === conv.id ? { background: C.flame + "15" } : {}}>
                    <Avatar user={participant} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold" style={{ color: C.text }}>
                          {conv.participant_name}
                        </div>
                        {conv.unread_count > 0 && (
                          <span
                            className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold text-white"
                            style={{ background: C.red }}>
                            {conv.unread_count > 99 ? '99+' : conv.unread_count}
                          </span>
                        )}
                      </div>
                      {conv.last_message && (
                        <div className="truncate text-sm" style={{ color: C.mute }}>
                          {conv.last_message}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}

              {/* New Conversations */}
              {searchQuery && filteredMembers.length > 0 && (
                <>
                  <div className="px-5 py-2">
                    <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
                      Mulai Chat Baru
                    </div>
                  </div>
                  {filteredMembers.map(member => (
                    <button
                      key={member.id}
                      onClick={() => handleStartConversation(member)}
                      className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-white/5">
                      <Avatar user={member} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold" style={{ color: C.text }}>
                          {member.name}
                        </div>
                        <div className="text-sm" style={{ color: C.mute }}>
                          @{member.short}
                        </div>
                      </div>
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Main - Messages */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {!selectedConversation ? (
          <div className="flex h-full flex-col items-center justify-center">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl"
              style={{ background: C.mute + "15" }}>
              <Send size={40} style={{ color: C.mute }} />
            </div>
            <h3 className="text-lg font-semibold" style={{ color: C.text }}>
              Pilih Conversation
            </h3>
            <p className="mt-2 max-w-md text-center text-sm" style={{ color: C.mute }}>
              Pilih conversation dari sidebar atau cari member untuk memulai chat baru
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="flex shrink-0 items-center justify-between px-6 py-4" style={{ borderBottom: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-3">
                <Avatar
                  user={{
                    name: selectedConversation.participant_name,
                    short: selectedConversation.participant_short,
                    color: selectedConversation.participant_color
                  }}
                  size={40}
                />
                <div>
                  <div className="font-bold" style={{ color: C.text }}>
                    {selectedConversation.participant_name}
                  </div>
                  <div className="text-sm" style={{ color: C.mute }}>
                    @{selectedConversation.participant_short}
                  </div>
                </div>
              </div>
              <button
                onClick={handleDeleteAllMessages}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:bg-red-50"
                style={{ color: C.red, border: `1px solid ${C.red}30` }}
                title="Hapus semua pesan untuk menghemat storage">
                <Trash2 size={16} />
                Hapus Semua Pesan
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {messages.length === 0 ? (
                <div className="flex h-full items-center justify-center">
                  <p className="text-sm" style={{ color: C.mute }}>
                    Belum ada pesan. Kirim pesan pertama!
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((msg, idx) => {
                    const isOwn = msg.sender_id === currentUser?.id;
                    const showAvatar = idx === 0 || messages[idx - 1].sender_id !== msg.sender_id;
                    const showDateSeparator = shouldShowDateSeparator(msg, messages[idx - 1]);

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateSeparator && (
                          <div className="flex items-center justify-center py-4">
                            <div
                              className="rounded-full px-4 py-1.5 text-xs font-semibold"
                              style={{
                                background: C.mute + "15",
                                color: C.mute
                              }}>
                              {formatDateSeparator(msg.created_at)}
                            </div>
                          </div>
                        )}
                        <div
                          className={`flex items-end gap-2 ${isOwn ? "flex-row-reverse" : ""}`}>
                          {!isOwn && (
                            <div className="shrink-0" style={{ width: 32 }}>
                              {showAvatar && (
                                <Avatar
                                  user={{
                                    name: selectedConversation.participant_name,
                                    short: selectedConversation.participant_short,
                                    color: selectedConversation.participant_color
                                  }}
                                  size={32}
                                />
                              )}
                            </div>
                          )}
                          <div className={`max-w-md ${isOwn ? "items-end" : "items-start"}`}>
                            <div
                              className="rounded-2xl px-4 py-2.5"
                              style={{
                                background: isOwn ? C.flame : C.card,
                                color: isOwn ? "#fff" : C.text,
                                borderBottomRightRadius: isOwn ? "4px" : "16px",
                                borderBottomLeftRadius: isOwn ? "16px" : "4px"
                              }}>
                              <div className="text-sm" style={{ fontFamily: FONT_B }}>
                                {msg.message}
                              </div>
                            </div>
                            <div
                              className={`mt-1 px-2 text-xs ${isOwn ? "text-right" : ""}`}
                              style={{ color: C.mute }}>
                              {new Date(msg.created_at).toLocaleString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Input */}
            <div className="shrink-0 px-6 py-4" style={{ borderTop: `1px solid ${C.line}` }}>
              <div className="flex items-end gap-2">
                <div className="flex-1 rounded-xl" style={{ background: C.card, border: `1px solid ${C.line}` }}>
                  <textarea
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="Ketik pesan..."
                    rows={1}
                    className="w-full resize-none rounded-xl px-4 py-3 text-sm outline-none"
                    style={{
                      background: "transparent",
                      color: C.text,
                      fontFamily: FONT_B,
                      maxHeight: "120px"
                    }}
                  />
                </div>
                <button
                  onClick={handleSendMessage}
                  disabled={!messageText.trim()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white transition-opacity disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${C.ember}, ${C.amber})` }}>
                  <Send size={18} />
                </button>
              </div>
              <div className="mt-2 text-xs" style={{ color: C.mute }}>
                Tekan Enter untuk mengirim, Shift+Enter untuk baris baru
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
