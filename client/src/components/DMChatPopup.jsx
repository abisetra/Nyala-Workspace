import React from "react";
import { ChevronDown, Minus, X, MessageSquare } from "lucide-react";
import { C } from "../constants.js";
import { Avatar } from "./UI.jsx";

/**
 * Popup pesan langsung masuk — muncul di kiri bawah layar.
 * Bisa diperkecil menjadi pil kecil (minimize) atau ditutup (close).
 */
export default function DMChatPopup({ data, onOpen, onToggleMinimize, onClose }) {
  if (!data) return null;

  const waktu = data.time
    ? new Date(data.time).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : "";

  // --- Mode minimize: pil kecil mengambang ---
  if (data.minimized) {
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
      className="fixed bottom-5 right-5 z-[70] w-[340px] overflow-hidden rounded-2xl"
      style={{
        background: C.card,
        border: `1px solid ${C.line}`,
        boxShadow: "0 24px 50px -20px rgba(15,23,42,0.45)",
      }}>
      {/* Header */}
      <div
        className="flex items-center gap-2.5 px-3 py-2.5"
        style={{ background: `linear-gradient(135deg, ${C.flame}, ${C.amber})` }}>
        <Avatar user={{ name: data.name, init: data.init, color: data.color }} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-bold text-white">{data.name}</div>
          <div className="text-[10px] font-medium text-white/85">
            Pesan baru{waktu ? ` · ${waktu}` : ""}
          </div>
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

      {/* Isi pesan */}
      <button
        onClick={onOpen}
        className="block w-full px-3.5 py-3 text-left transition hover:opacity-90"
        title="Buka percakapan">
        <p className="line-clamp-3 text-[12.5px] leading-relaxed" style={{ color: C.text }}>
          {data.message || "Mengirim lampiran…"}
        </p>
        {data.count > 1 && (
          <span className="mt-1 inline-block text-[10.5px] font-semibold" style={{ color: C.flame }}>
            {data.count} pesan belum dibaca
          </span>
        )}
      </button>

      {/* Aksi */}
      <div className="flex items-center justify-between gap-2 border-t px-3 py-2" style={{ borderColor: C.line }}>
        <span className="text-[10px]" style={{ color: C.mute }}>
          Klik pesan untuk membuka
        </span>
        <button
          onClick={onOpen}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:opacity-90"
          style={{ background: C.flame }}>
          <MessageSquare size={13} />
          Buka
        </button>
      </div>
    </div>
  );
}
