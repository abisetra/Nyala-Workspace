import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Megaphone,
  Plus,
  Search,
  Pencil,
  Trash2,
  Globe,
  Building2,
  UserCheck,
  Calendar,
  Clock,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TIconButton, TTag, TEmpty, TAvatar } from "../ui/kit.jsx";
import { showConfirm, showError, showSuccess } from "../utils/alert.js";
import { PengumumanModal } from "../components/PengumumanModal.jsx";

function formatTanggal(iso) {
  if (!iso) return "";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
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

export default function PengumumanPage({ t }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cari, setCari] = useState("");
  const [filterStatus, setFilterStatus] = useState("aktif"); // aktif | semua | kedaluwarsa
  const [filterTarget, setFilterTarget] = useState("all_filter"); // all_filter | all | division | members
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);

  const isDark = t.mode === "dark";

  const muat = useCallback(async () => {
    try {
      const res = await api.getAnnouncements();
      setList(Array.isArray(res?.announcements) ? res.announcements : []);
    } catch (e) {
      showError("Gagal memuat pengumuman: " + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const stats = useMemo(() => {
    const aktif = list.filter((a) => !a.is_expired).length;
    const kedaluwarsa = list.length - aktif;
    return { total: list.length, aktif, kedaluwarsa };
  }, [list]);

  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return list.filter((a) => {
      if (filterStatus === "aktif" && a.is_expired) return false;
      if (filterStatus === "kedaluwarsa" && !a.is_expired) return false;
      if (filterTarget !== "all_filter" && a.target_type !== filterTarget) return false;
      if (q) {
        const hay = `${a.title || ""} ${a.content || ""} ${a.creator_name || ""} ${(a.target_labels || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [list, cari, filterStatus, filterTarget]);

  async function hapus(item) {
    const ok = await showConfirm(
      `Hapus pengumuman "${item.title}"? Pengumuman ini tidak lagi tampil di Tugas Saya karyawan.`,
      "Hapus Pengumuman"
    );
    if (!ok) return;
    try {
      await api.deleteAnnouncement(item.id);
      showSuccess("Pengumuman dihapus");
      muat();
    } catch (e) {
      showError("Gagal menghapus pengumuman: " + e.message);
    }
  }

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 16,
          padding: "20px 24px 48px",
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        {/* Header — selaras dengan Dashboard, OKR Monitoring, Workspaces, Karyawan */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: "-.02em" }}>
              Pengumuman
            </h1>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: t.textSecondary }}>
              {stats.aktif} pengumuman aktif · {stats.total} total · Tampil otomatis di Tugas Saya penerima
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div
              style={{
                display: "inline-flex",
                gap: 2,
                padding: 3,
                borderRadius: t.radius.md,
                background: t.subtle,
                border: `1px solid ${t.border}`,
              }}
            >
              {[
                { id: "aktif", label: `Aktif (${stats.aktif})` },
                { id: "semua", label: `Semua (${stats.total})` },
                { id: "kedaluwarsa", label: `Kedaluwarsa (${stats.kedaluwarsa})` },
              ].map((tab) => {
                const aktif = filterStatus === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterStatus(tab.id)}
                    style={{
                      height: 28,
                      padding: "0 12px",
                      borderRadius: t.radius.sm,
                      border: "none",
                      background: aktif ? t.card : "transparent",
                      color: aktif ? t.text : t.textSecondary,
                      boxShadow: aktif ? "0 1px 2px rgba(18,26,51,.08)" : "none",
                      fontSize: 12.5,
                      fontWeight: aktif ? 600 : 500,
                      fontFamily: t.font,
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <TButton
              t={t}
              size="sm"
              variant="primary"
              icon={<Plus size={14} />}
              onClick={() => {
                setEditItem(null);
                setModalOpen(true);
              }}
              style={{ boxShadow: "none" }}
            >
              Buat Pengumuman
            </TButton>
          </div>
        </div>

        {/* Filter bar */}
        <TCard t={t} padding="10px 14px">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                height: 34,
                padding: "0 10px",
                borderRadius: t.radius.sm,
                border: `1px solid ${t.border}`,
                background: t.subtle,
                flex: "1 1 240px",
                minWidth: 200,
              }}
            >
              <Search size={14} color={t.textMuted} />
              <input
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                placeholder="Cari judul, isi, pembuat, atau target..."
                style={{
                  border: "none",
                  background: "transparent",
                  color: t.text,
                  fontSize: 13,
                  fontFamily: t.font,
                  outline: "none",
                  width: "100%",
                }}
              />
            </div>

            <select
              value={filterTarget}
              onChange={(e) => setFilterTarget(e.target.value)}
              style={{
                height: 34,
                padding: "0 10px",
                borderRadius: t.radius.sm,
                border: `1px solid ${t.border}`,
                background: t.card,
                color: t.text,
                fontSize: 12.5,
                fontFamily: t.font,
                outline: "none",
                cursor: "pointer",
              }}
            >
              <option value="all_filter">Semua target</option>
              <option value="all">Semua Karyawan</option>
              <option value="division">Per Divisi</option>
              <option value="members">Per Orang</option>
            </select>

            {(cari || filterTarget !== "all_filter") && (
              <TButton
                t={t}
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCari("");
                  setFilterTarget("all_filter");
                }}
              >
                Reset
              </TButton>
            )}
          </div>
        </TCard>

        {/* Daftar Pengumuman */}
        <TCard t={t}>
          {loading ? (
            <div style={{ padding: 48, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
              Memuat pengumuman...
            </div>
          ) : tersaring.length === 0 ? (
            <div style={{ padding: "40px 24px" }}>
              <TEmpty
                t={t}
                icon={<Megaphone size={22} />}
                title={list.length === 0 ? "Belum ada pengumuman" : "Tidak ada pengumuman yang cocok"}
                description={
                  list.length === 0
                    ? 'Klik "Buat Pengumuman" untuk mengirim pengumuman ke seluruh karyawan, divisi, atau orang tertentu.'
                    : "Coba ubah filter status, target, atau kata kunci pencarian."
                }
              />
            </div>
          ) : (
            <div>
              {tersaring.map((ann, idx) => {
                const expired = Boolean(ann.is_expired);
                const TargetIcon =
                  ann.target_type === "all" ? Globe : ann.target_type === "division" ? Building2 : UserCheck;
                const targetText =
                  ann.target_type === "all"
                    ? "Semua Karyawan"
                    : ann.target_type === "division"
                      ? `Divisi: ${(ann.target_labels || []).join(", ")}`
                      : `Khusus: ${(ann.target_labels || []).join(", ")}`;

                return (
                  <div
                    key={ann.id}
                    style={{
                      padding: "16px 18px",
                      borderTop: idx === 0 ? "none" : `1px solid ${t.border}`,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 14,
                      opacity: expired ? 0.68 : 1,
                    }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: t.radius.md,
                        background: expired
                          ? t.subtle
                          : isDark
                            ? "rgba(234,179,8,0.18)"
                            : "#FEF9C3",
                        border: `1px solid ${
                          expired
                            ? t.border
                            : isDark
                              ? "rgba(234,179,8,0.4)"
                              : "#FDE047"
                        }`,
                        color: expired ? t.textMuted : isDark ? "#FDE047" : "#A16207",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                        marginTop: 2,
                      }}
                    >
                      <Megaphone size={16} />
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>
                          {ann.title}
                        </span>
                        <TTag t={t} tone={expired ? "neutral" : "accent"}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <TargetIcon size={11} />
                            {targetText}
                          </span>
                        </TTag>
                        {expired ? (
                          <TTag t={t} tone="danger">Kedaluwarsa</TTag>
                        ) : (
                          <TTag t={t} tone="success">Aktif</TTag>
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 13,
                          color: t.textSecondary,
                          marginTop: 6,
                          whiteSpace: "pre-wrap",
                          lineHeight: 1.55,
                        }}
                      >
                        {ann.content}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          flexWrap: "wrap",
                          marginTop: 10,
                          fontSize: 12,
                          color: t.textMuted,
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <TAvatar t={t} name={ann.creator_name || "Manajemen"} size={18} />
                          <span style={{ color: t.textSecondary, fontWeight: 500 }}>
                            {ann.creator_name || ann.creator_short || "Manajemen"}
                          </span>
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Clock size={12} />
                          {formatWaktu(ann.created_at)}
                        </span>
                        {ann.expires_at && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Calendar size={12} />
                            Tampil s/d {formatTanggal(ann.expires_at)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      <TIconButton
                        t={t}
                        title="Edit pengumuman"
                        onClick={() => {
                          setEditItem(ann);
                          setModalOpen(true);
                        }}
                        style={{ width: 32, height: 32 }}
                      >
                        <Pencil size={14} />
                      </TIconButton>
                      <TIconButton
                        t={t}
                        title="Hapus pengumuman"
                        onClick={() => hapus(ann)}
                        style={{ width: 32, height: 32, color: t.danger }}
                      >
                        <Trash2 size={14} />
                      </TIconButton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TCard>
      </div>

      {modalOpen && (
        <PengumumanModal
          t={t}
          announcement={editItem}
          onClose={() => {
            setModalOpen(false);
            setEditItem(null);
          }}
          onSaved={() => {
            setModalOpen(false);
            setEditItem(null);
            muat();
          }}
        />
      )}
    </div>
  );
}
