import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Minus, X, MessageSquare, Send, Paperclip } from "lucide-react";
import { C } from "../constants.js";
import { Avatar } from "./UI.jsx";
import { api } from "../api.js";
import { showError } from "../utils/alert.js";

const jam = (v) =>
  v ? new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "";

/**
 * Widget pesan langsung yang utuh: thread, balas, kirim, minimize, dan buka
 * halaman DM. Semua logika data ada di komponen ini supaya klasik & modern
 * memakai widget yang sama.
 */
export default function DMChatPopup({ data, currentUser, onOpen, onToggleMinimize, onClose }) {
  const [pesan, setPesan] = useState([]);
  const [teks, setTeks] = useState("");
  const [memuat, setMemuat] = useState(false);
  const [mengirim, setMengirim] = useState(false);
  const endRef = useRef(null);

  const convId = data?.conversationId;
  const minimized = !!data?.minimized;

  async function muatPesan() {
    if (!convId) return;
    try {
      setMemuat(true);
      const rows = await api.getDMMessages(convId);
      setPesan(Array.isArray(rows) ? rows : []);
    } catch {
      /* diamkan; widget tetap bisa dipakai */
    } finally {
      setMemuat(false);
    }
  }

  useEffect(() => {
    if (!convId || minimized) return undefined;
    let batal = false;
    muatPesan();
    const timer = setInterval(() => {
      if (batal) return;
      muatPesan();
    }, 4000);
    return () => {
      batal = true;
      clearInterval(timer);
    };
  }, [convId, minimized]);

  useEffect(() => {
    if (!minimized) endRef.current?.scrollIntoView({ block: "end" });
  }, [pesan.length, minimized]);

  async function kirim() {
    const isi = teks.trim();
    if (!convId || !isi || mengirim) return;
    try {
      setMengirim(true);
      await api.sendDMMessage({ conversation_id: convId, message: isi });
      setTeks("");
      await muatPesan();
    } catch (e) {
      showError("Gagal mengirim pesan: " + e.message);
    } finally {
      setMengirim(false);
    }
  }

  if (!data) return null;

  // --- Mode minimize: pil kecil mengambang ---
  if (minimized) {
    return (
      <button
        onClick={onToggleMinimize}
        className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-full px-3 py-2 shadow-lg transition hover:-translate-y-0.5"
        style={{
          background: C.card,
          border: `1px solid ${C.line}`,
          boxShadow: "0 12px 30px -12px rgba(15,23,42,0.45)",
        }}
        title={`Buka pesan dari ${data.name}`}>
        <Avatar user={{ name: data.name, init: data.init, color: data.color }} size={26} />
        <span className="max-w-[150px] truncate text-[12px] font-semibold" style={{ color: C.text }}>
          {data.name}
        </span>
        {data.count > 1 && (
          <span
            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
            style={{ background: C.flame }}>
            {data.count}
          </span>
        )}
        <ChevronDown size={14} style={{ color: C.mute, transform: "rotate(180deg)" }} />
      </button>
    );
  }

  // --- Mode penuh ---
  return (
    <div
      className="fixed bottom-5 right-5 z-[70] flex w-[360px] flex-col overflow-hidden rounded-2xl"
      style={{
        background: C.card,
        border: `1px solid ${C.line}`,
        boxShadow: "0 24px 50px -20px rgba(15,23,42,0.45)",
        maxHeight: "min(520px, calc(100vh - 40px))",
      }}>
      {/* Header */}
      <div
        className="flex shrink-0 items-center gap-2.5 px-3 py-2.5"
        style={{ background: `linear-gradient(135deg, ${C.flame}, ${C.amber})` }}>
        <Avatar user={{ name: data.name, init: data.init, color: data.color }} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-bold text-white">{data.name}</div>
          <div className="text-[10px] font-medium text-white/85">Pesan langsung</div>
        </div>
        <button
          onClick={onToggleMinimize}
          className="rounded-md p-1 text-white/85 transition hover:bg-white/20 hover:text-white"
          title="Perkecil">
          <Minus size={15} />
        </button>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-white/85 transition hover:bg-white/20 hover:text-white"
          title="Tutup">
          <X size={15} />
        </button>
      </div>

      {/* Thread */}
      <div
        className="min-h-[220px] flex-1 overflow-y-auto px-3 py-3"
        style={{ background: C.paper }}>
        {memuat && pesan.length === 0 ? (
          <div className="py-8 text-center text-[11.5px]" style={{ color: C.mute }}>
            Memuat pesan…
          </div>
        ) : pesan.length === 0 ? (
          <div className="py-8 text-center text-[11.5px]" style={{ color: C.mute }}>
            Belum ada pesan. Mulai percakapan.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {pesan.map((m) => {
              const sendiri = String(m.sender_id) === String(currentUser?.id);
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${sendiri ? "items-end" : "items-start"}`}>
                  <div
                    className="max-w-[82%] min-w-0 rounded-2xl px-3 py-2 text-[12px] leading-relaxed break-words"
                    style={
                      sendiri
                        ? { background: C.flame, color: "#fff" }
                        : { background: C.card, border: `1px solid ${C.line}`, color: C.text }
                    }>
                    {m.message ? <div className="whitespace-pre-wrap break-words">{m.message}</div> : null}
                    {m.attachment_name ? (
                      <a
                        href={api.dmAttachmentUrl(m.id)}
                        target="_blank"
                        rel="noreferrer"
                        title={m.attachment_original || "Lampiran"}
                        className="mt-1 flex max-w-full items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold no-underline"
                        style={{
                          color: sendiri ? "#fff" : C.flame,
                          background: sendiri ? "rgba(255,255,255,.16)" : C.bg,
                          border: `1px solid ${sendiri ? "rgba(255,255,255,.28)" : C.line}`,
                        }}>
                        <Paperclip size={11} style={{ flex: "none" }} />
                        <span className="min-w-0 flex-1 truncate">{m.attachment_original || "Lampiran"}</span>
                      </a>
                    ) : null}
                  </div>
                  <span className="mt-0.5 px-1 text-[9px]" style={{ color: C.mute }}>
                    {sendiri ? "Anda" : m.sender_name || data.name} · {jam(m.created_at)}
                  </span>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Input balasan */}
      <div className="shrink-0 border-t px-2.5 py-2" style={{ borderColor: C.line }}>
        <div className="flex items-center gap-2">
          <input
            value={teks}
            onChange={(e) => setTeks(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                kirim();
              }
            }}
            placeholder="Tulis balasan…"
            className="h-9 min-w-0 flex-1 rounded-lg px-3 text-[12px] outline-none"
            style={{
              background: C.paper,
              border: `1px solid ${C.line}`,
              color: C.text,
            }}
          />
          <button
            onClick={kirim}
            disabled={!teks.trim() || mengirim}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white transition disabled:opacity-45"
            style={{ background: C.flame }}
            title="Kirim (Enter)">
            <Send size={15} />
          </button>
        </div>
        <div className="mt-1 flex items-center justify-between">
          <span className="text-[9.5px]" style={{ color: C.mute }}>
            Enter untuk kirim
          </span>
          <button
            onClick={onOpen}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold"
            style={{ color: C.flame }}>
            <MessageSquare size={12} /> Buka percakapan
          </button>
        </div>
      </div>
    </div>
  );
}
