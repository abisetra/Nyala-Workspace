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
  const [filterStatus, setFilterStatus] = useState("aktif"); // semua | aktif | kedaluwarsa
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
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "24px 28px 56px" }}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 20,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: isDark ? "rgba(234,179,8,0.2)" : "#FEF3C7",
                border: `1px solid ${isDark ? "rgba(234,179,8,0.45)" : "#FCD34D"}`,
                color: isDark ? "#FDE047" : "#B45309",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Megaphone size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: -0.3 }}>
                Pengumuman
              </h1>
              <div style={{ fontSize: 13, color: t.textMuted, marginTop: 2 }}>
                Kirim pengumuman ke seluruh karyawan, per divisi, atau per orang — tampil otomatis di halaman Tugas Saya penerima.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditItem(null);
              setModalOpen(true);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              height: 38,
              padding: "0 16px",
              borderRadius: 10,
              border: "none",
              background: "#D97706",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
            }}
          >
            <Plus size={16} />
            Buat Pengumuman
          </button>
        </div>

        {/* Filter bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 18,
            padding: "12px 14px",
            borderRadius: 12,
            background: t.card,
            border: `1px solid ${t.border}`,
          }}
        >
          {/* Status tabs */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
                    height: 32,
                    padding: "0 12px",
                    borderRadius: 8,
                    border: `1px solid ${aktif ? "#F59E0B" : t.border}`,
                    background: aktif ? (isDark ? "rgba(234,179,8,0.2)" : "#FEF3C7") : "transparent",
                    color: aktif ? (isDark ? "#FDE047" : "#92400E") : t.textSecondary,
                    fontSize: 12,
                    fontWeight: aktif ? 600 : 500,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select
              value={filterTarget}
              onChange={(e) => setFilterTarget(e.target.value)}
              style={{
                height: 32,
                padding: "0 10px",
                borderRadius: 8,
                border: `1px solid ${t.border}`,
                background: t.subtle,
                color: t.text,
                fontSize: 12,
                outline: "none",
              }}
            >
              <option value="all_filter">Semua target</option>
              <option value="all">Semua Karyawan</option>
              <option value="division">Per Divisi</option>
              <option value="members">Per Orang</option>
            </select>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                height: 32,
                padding: "0 10px",
                borderRadius: 8,
                border: `1px solid ${t.border}`,
                background: t.subtle,
                minWidth: 200,
              }}
            >
              <Search size={13} color={t.textMuted} />
              <input
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                placeholder="Cari judul, isi, target..."
                style={{
                  border: "none",
                  background: "transparent",
                  color: t.text,
                  fontSize: 12,
                  outline: "none",
                  width: "100%",
                }}
              />
            </div>
          </div>
        </div>

        {/* List */}
        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
            Memuat pengumuman...
          </div>
        ) : tersaring.length === 0 ? (
          <div
            style={{
              padding: "48px 24px",
              textAlign: "center",
              borderRadius: 14,
              background: t.card,
              border: `1px dashed ${t.border}`,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: isDark ? "rgba(234,179,8,0.2)" : "#FEF3C7",
                color: isDark ? "#FDE047" : "#B45309",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 10,
              }}
            >
              <Megaphone size={20} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: t.text }}>
              {list.length === 0 ? "Belum ada pengumuman" : "Tidak ada pengumuman yang cocok"}
            </div>
            <div style={{ fontSize: 12, color: t.textMuted, marginTop: 4 }}>
              {list.length === 0
                ? 'Klik tombol "Buat Pengumuman" untuk mengirim pengumuman pertama.'
                : "Coba ubah filter atau kata kunci pencarian."}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {tersaring.map((ann) => {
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
                    borderRadius: 14,
                    padding: "16px 18px",
                    background: expired ? t.card : isDark ? "rgba(234,179,8,0.12)" : "#FFFBEB",
                    border: `1px solid ${expired ? t.border : isDark ? "rgba(234,179,8,0.4)" : "#FCD34D"}`,
                    borderLeft: expired ? `4px solid ${t.border}` : "4px solid #EAB308",
                    opacity: expired ? 0.78 : 1,
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 14,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: expired ? t.subtle : isDark ? "rgba(234,179,8,0.25)" : "#FEF3C7",
                      border: `1px solid ${expired ? t.border : isDark ? "rgba(234,179,8,0.4)" : "#FDE68A"}`,
                      color: expired ? t.textMuted : isDark ? "#FDE047" : "#B45309",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      marginTop: 2,
                    }}
                  >
                    <Megaphone size={17} />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          color: expired ? t.text : isDark ? "#FEF08A" : "#78350F",
                        }}
                      >
                        {ann.title}
                      </span>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: 99,
                          background: expired ? t.subtle : isDark ? "rgba(234,179,8,0.22)" : "#FEF3C7",
                          border: `1px solid ${expired ? t.border : isDark ? "rgba(234,179,8,0.4)" : "#FCD34D"}`,
                          color: expired ? t.textMuted : isDark ? "#FEF08A" : "#92400E",
                        }}
                      >
                        <TargetIcon size={11} />
                        {targetText}
                      </span>
                      {expired && (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: 99,
                            background: isDark ? "rgba(220,38,38,0.22)" : "#FEE2E2",
                            color: isDark ? "#FCA5A5" : "#991B1B",
                          }}
                        >
                          Kedaluwarsa
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        fontSize: 13,
                        color: expired ? t.textSecondary : isDark ? t.text : "#78350F",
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
                        gap: 14,
                        flexWrap: "wrap",
                        marginTop: 10,
                        fontSize: 11.5,
                        color: expired ? t.textMuted : isDark ? "#FDE68A" : "#B45309",
                      }}
                    >
                      <span>
                        Dari <strong>{ann.creator_name || ann.creator_short || "Manajemen"}</strong>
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
                    <button
                      type="button"
                      onClick={() => {
                        setEditItem(ann);
                        setModalOpen(true);
                      }}
                      title="Edit pengumuman"
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        border: `1px solid ${expired ? t.border : isDark ? "rgba(234,179,8,0.45)" : "#FCD34D"}`,
                        background: isDark ? t.card : "#fff",
                        color: isDark ? "#FDE047" : "#92400E",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => hapus(ann)}
                      title="Hapus pengumuman"
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        border: `1px solid ${isDark ? "rgba(220,38,38,0.45)" : "#FECACA"}`,
                        background: isDark ? t.card : "#fff",
                        color: "#DC2626",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
