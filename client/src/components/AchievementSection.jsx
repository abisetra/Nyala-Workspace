/**
 * Komponen section Achievement — dipakai di Dashboard (#dashboard) dan Profil Karyawan (#karyawan).
 * Menampilkan feed pengakuan capaian dengan 4 tier visual (Dari Direksi, Dari atasan,
 * Dari rekan, Apresiasi diri), tombol "+ Achievement", dan utas komentar "Balas" inline.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Trophy, Star, Check, Sparkles, Plus, MessageCircle, Send, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TAvatar } from "../ui/kit.jsx";
import { AchievementModal } from "./AchievementModal.jsx";
import { showConfirm, showError, showSuccess } from "../utils/alert.js";

function tierMeta(tier, isDark) {
  switch (tier) {
    case "ceo":
      return {
        label: "Dari Direksi",
        Icon: Trophy,
        badgeBg: "linear-gradient(135deg, #F5C542, #C99A0E)",
        cardBg: isDark ? "rgba(245,197,66,0.12)" : "#FFF8E1",
        cardBorder: isDark ? "rgba(245,197,66,0.4)" : "#F5DE8A",
        chipBg: isDark ? "rgba(245,197,66,0.22)" : "#FEF08A",
        chipText: isDark ? "#FDE047" : "#7A5A00",
      };
    case "boss":
      return {
        label: "Dari Atasan",
        Icon: Star,
        badgeBg: "#007AFF",
        cardBg: isDark ? "rgba(0,122,255,0.12)" : "#EEF5FF",
        cardBorder: isDark ? "rgba(0,122,255,0.38)" : "#CFE3FF",
        chipBg: isDark ? "rgba(0,122,255,0.24)" : "#DBEAFE",
        chipText: isDark ? "#93C5FD" : "#0055B3",
      };
    case "peer":
      return {
        label: "Dari Rekan",
        Icon: Sparkles,
        badgeBg: "#EC4899",
        cardBg: isDark ? "rgba(236,72,153,0.12)" : "#FDF2F8",
        cardBorder: isDark ? "rgba(236,72,153,0.38)" : "#FBCFE8",
        chipBg: isDark ? "rgba(236,72,153,0.24)" : "#FCE7F3",
        chipText: isDark ? "#F9A8D4" : "#9D174D",
      };
    default:
      return {
        label: "Apresiasi Diri",
        Icon: Check,
        badgeBg: "#8E8E93",
        cardBg: isDark ? "rgba(142,142,147,0.14)" : "#F2F2F7",
        cardBorder: isDark ? "rgba(142,142,147,0.35)" : "#E5E5EA",
        chipBg: isDark ? "rgba(142,142,147,0.24)" : "#E5E5EA",
        chipText: isDark ? "#D1D5DB" : "#3A3A3C",
      };
  }
}

function formatTgl(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

function formatWaktu(ms) {
  if (!ms) return "";
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AchievementSection({
  t,
  memberId = null, // null = feed Dashboard, string = Profil Karyawan
  divisionId = null, // string = Divisi Saya
  limit = 10,
  onSelectMember = null,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [openReplyId, setOpenReplyId] = useState(null);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [sendingId, setSendingId] = useState(null);

  const isDark = t.mode === "dark";

  const muat = useCallback(async () => {
    try {
      const params = { limit };
      if (memberId) params.member_id = memberId;
      if (divisionId) params.division_id = divisionId;
      const res = await api.getAchievements(params);
      setData(res);
    } catch {
      setData({ summary: { total: 0, month_count: 0, people_count: 0 }, achievements: [] });
    } finally {
      setLoading(false);
    }
  }, [memberId, divisionId, limit]);

  useEffect(() => {
    muat();
  }, [muat]);

  const list = data?.achievements || [];
  const summary = data?.summary || { total: 0, month_count: 0, people_count: 0 };

  async function kirimBalasan(achId) {
    const teks = String(replyDrafts[achId] || "").trim();
    if (!teks) return;
    try {
      setSendingId(achId);
      const comment = await api.addAchievementComment(achId, teks);
      setData((prev) =>
        prev
          ? {
              ...prev,
              achievements: (prev.achievements || []).map((a) =>
                a.id === achId ? { ...a, comments: [...(a.comments || []), comment] } : a
              ),
            }
          : prev
      );
      setReplyDrafts((prev) => ({ ...prev, [achId]: "" }));
    } catch (e) {
      showError("Gagal mengirim balasan: " + e.message);
    } finally {
      setSendingId(null);
    }
  }

  async function hapus(ach) {
    const ok = await showConfirm(`Hapus achievement "${ach.title}"?`, "Hapus Achievement");
    if (!ok || ok.isConfirmed === false) return;
    try {
      await api.deleteAchievement(ach.id);
      showSuccess("Achievement dihapus");
      muat();
    } catch (e) {
      showError("Gagal menghapus achievement: " + e.message);
    }
  }

  return (
    <TCard t={t} padding={16}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: t.text }}>
            Achievement{memberId ? ` (${list.length})` : ""}
          </span>
          {!memberId && (
            <span style={{ fontSize: 12, color: t.textMuted }}>
              {summary.month_count} bulan ini · {summary.people_count} orang
            </span>
          )}
        </div>
        <TButton
          t={t}
          size="sm"
          variant="default"
          icon={<Plus size={13} />}
          onClick={() => setModalOpen(true)}
        >
          Achievement
        </TButton>
      </div>

      {/* Feed */}
      {loading ? (
        <div style={{ padding: 20, textAlign: "center", fontSize: 12.5, color: t.textMuted }}>
          Memuat achievement...
        </div>
      ) : list.length === 0 ? (
        <div style={{ padding: "18px 8px", textAlign: "center", fontSize: 12.5, color: t.textMuted }}>
          Belum ada achievement tercatat.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {list.map((ach) => {
            const tm = tierMeta(ach.tier, isDark);
            const TierIcon = tm.Icon;
            const replyOpen = openReplyId === ach.id;
            const comments = ach.comments || [];

            return (
              <div
                key={ach.id}
                style={{
                  borderRadius: t.radius.md,
                  border: `1px solid ${tm.cardBorder}`,
                  background: tm.cardBg,
                  padding: "13px 15px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 12,
                }}
              >
                {/* Ikon bulat tier */}
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 99,
                    background: tm.badgeBg,
                    color: "#fff",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <TierIcon size={16} />
                </div>

                {/* Konten */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: t.text }}>{ach.title}</span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 99,
                          background: tm.chipBg,
                          color: tm.chipText,
                        }}
                      >
                        {tm.label}
                      </span>
                      <span style={{ fontSize: 11.5, color: t.textMuted }}>
                        {formatTgl(ach.achieved_date)}
                      </span>
                    </div>
                    {ach.can_delete && (
                      <button
                        type="button"
                        onClick={() => hapus(ach)}
                        title="Hapus achievement"
                        style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 3 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>

                  {/* Pill penerima */}
                  {ach.recipients?.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 7 }}>
                      {ach.recipients.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onSelectMember?.(r.id)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "2px 8px 2px 3px",
                            borderRadius: 99,
                            border: `1px solid ${t.border}`,
                            background: t.card,
                            color: t.text,
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: onSelectMember ? "pointer" : "default",
                          }}
                        >
                          <TAvatar t={t} name={r.name} size={18} />
                          <span>{r.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Deskripsi */}
                  <div style={{ fontSize: 12.5, color: t.textSecondary, marginTop: 7, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>
                    {ach.description}
                  </div>

                  {/* Footer meta & Balas */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 9 }}>
                    <span style={{ fontSize: 11.5, color: t.textMuted }}>
                      diposting <strong style={{ color: t.textSecondary }}>{ach.creator_short || ach.creator_name || "Anggota"}</strong> · {formatWaktu(ach.created_at)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenReplyId(replyOpen ? null : ach.id)}
                      style={{
                        border: 0,
                        background: "transparent",
                        color: t.accent,
                        fontSize: 12,
                        fontWeight: 600,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        cursor: "pointer",
                        padding: "2px 4px",
                      }}
                    >
                      <MessageCircle size={13} />
                      {comments.length > 0 ? `Balas (${comments.length})` : "Balas"}
                    </button>
                  </div>

                  {/* Utas komentar inline */}
                  {(replyOpen || comments.length > 0) && (
                    <div
                      style={{
                        marginTop: 10,
                        paddingTop: 10,
                        borderTop: `1px solid ${tm.cardBorder}`,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {comments.map((c) => (
                        <div key={c.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12 }}>
                          <TAvatar t={t} name={c.author_name} size={20} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div>
                              <strong style={{ color: t.text }}>{c.author_short || c.author_name}</strong>
                              <span style={{ marginLeft: 6, fontSize: 11, color: t.textMuted }}>{formatWaktu(c.created_at)}</span>
                            </div>
                            <div style={{ color: t.textSecondary, marginTop: 2 }}>{c.content}</div>
                          </div>
                        </div>
                      ))}

                      {replyOpen && (
                        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                          <input
                            value={replyDrafts[ach.id] || ""}
                            onChange={(e) => setReplyDrafts((p) => ({ ...p, [ach.id]: e.target.value }))}
                            onKeyDown={(e) => e.key === "Enter" && kirimBalasan(ach.id)}
                            placeholder="Tulis ucapan selamat atau balasan..."
                            style={{
                              flex: 1,
                              height: 32,
                              padding: "0 10px",
                              borderRadius: t.radius.sm,
                              border: `1px solid ${t.border}`,
                              background: t.card,
                              color: t.text,
                              fontSize: 12.5,
                              outline: "none",
                            }}
                          />
                          <TButton
                            t={t}
                            size="sm"
                            variant="primary"
                            disabled={sendingId === ach.id}
                            onClick={() => kirimBalasan(ach.id)}
                            icon={<Send size={12} />}
                            style={{ boxShadow: "none" }}
                          >
                            Kirim
                          </TButton>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <AchievementModal
          t={t}
          defaultRecipientIds={memberId ? [memberId] : []}
          onClose={() => setModalOpen(false)}
          onSaved={muat}
        />
      )}
    </TCard>
  );
}
