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
  Eye,
  X,
  CheckCircle2,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TIconButton, TTag, TEmpty, TAvatar } from "../ui/kit.jsx";
import { showConfirm, showError, showSuccess } from "../utils/alert.js";
import { PengumumanModal } from "../components/PengumumanModal.jsx";
import { RichText } from "../components/RichText.jsx";
import { bolehKelolaPengumuman } from "../lib/izin.js";
import { ambilTujuan, hapusTujuan, KUNCI_PENGUMUMAN, EVENT_TUJUAN } from "../lib/notif.js";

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

export default function PengumumanPage({ t, currentUser }) {
  const [list, setList] = useState([]);
  const [canManage, setCanManage] = useState(() => bolehKelolaPengumuman(currentUser));
  const [loading, setLoading] = useState(true);
  const [cari, setCari] = useState("");
  const [filterStatus, setFilterStatus] = useState("aktif"); // aktif | semua | kedaluwarsa
  const [filterTarget, setFilterTarget] = useState("all_filter"); // all_filter | all | division | members
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [readersModal, setReadersModal] = useState(null); // { loading, data, tab: 'readers' | 'unread' }
  const [sorotId, setSorotId] = useState(null);
  const [markingId, setMarkingId] = useState(null);

  const isDark = t.mode === "dark";

  async function bukaDetailPembaca(ann) {
    if (!canManage) return;
    setReadersModal({ loading: true, title: ann.title, data: null, tab: "readers" });
    try {
      const res = await api.getAnnouncementReaders(ann.id);
      setReadersModal({ loading: false, title: ann.title, data: res, tab: "readers" });
    } catch (e) {
      setReadersModal(null);
      showError("Gagal memuat detail pembaca: " + e.message);
    }
  }

  async function tandaiDibaca(ann) {
    if (!ann?.id || markingId === ann.id) return;
    setMarkingId(ann.id);
    try {
      const res = await api.markAnnouncementRead(ann.id);
      setList((prev) =>
        prev.map((item) =>
          item.id === ann.id
            ? {
                ...item,
                is_read: true,
                read_at: res?.read_at || Date.now(),
                read_count: item.is_read ? item.read_count : (Number(item.read_count) || 0) + 1,
              }
            : item
        )
      );
    } catch (e) {
      showError("Gagal menandai pengumuman: " + e.message);
    } finally {
      setMarkingId(null);
    }
  }

  const muat = useCallback(async () => {
    try {
      const res = await api.getAnnouncements();
      if (typeof res?.can_manage === "boolean") setCanManage(res.can_manage);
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

  // Auto-gulir & sorot pengumuman tertentu bila datang dari klik notifikasi
  useEffect(() => {
    let gulir = null;
    let hapus = null;
    const cekTujuanPengumuman = () => {
      if (!list.length) return;
      const raw = ambilTujuan(KUNCI_PENGUMUMAN);
      if (!raw) return;
      let target = null;
      try {
        target = JSON.parse(raw);
      } catch {
        target = { id: raw };
      }
      let found = null;
      if (target?.id) {
        found = list.find((a) => String(a.id) === String(target.id));
      }
      if (!found && target?.title) {
        const needle = String(target.title).trim().toLowerCase();
        found =
          list.find((a) => String(a.title || "").trim().toLowerCase() === needle) ||
          list.find((a) => String(a.title || "").toLowerCase().includes(needle));
      }
      hapusTujuan(KUNCI_PENGUMUMAN);
      if (!found) return;
      if (found.is_expired) setFilterStatus("semua");
      setCari("");
      setFilterTarget("all_filter");
      setSorotId(found.id);
      if (gulir) clearTimeout(gulir);
      if (hapus) clearTimeout(hapus);
      gulir = setTimeout(() => {
        document.getElementById(`ann-${found.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
      hapus = setTimeout(() => setSorotId(null), 5000);
    };
    cekTujuanPengumuman();
    window.addEventListener(EVENT_TUJUAN, cekTujuanPengumuman);
    return () => {
      window.removeEventListener(EVENT_TUJUAN, cekTujuanPengumuman);
      if (gulir) clearTimeout(gulir);
      if (hapus) clearTimeout(hapus);
    };
  }, [list]);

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
    if (!ok?.isConfirmed) return;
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
              {stats.aktif} pengumuman aktif · {stats.total} total
              {canManage ? " · Tampil otomatis di Tugas Saya penerima" : " · Pengumuman untuk Anda"}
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

            {canManage && (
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
            )}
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

            {canManage && (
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
            )}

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
                    ? canManage
                      ? 'Klik "Buat Pengumuman" untuk mengirim pengumuman ke seluruh karyawan, divisi, atau orang tertentu.'
                      : "Belum ada pengumuman yang ditujukan kepada Anda saat ini."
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

                const disorot = String(sorotId) === String(ann.id);
                return (
                  <div
                    id={`ann-${ann.id}`}
                    key={ann.id}
                    style={{
                      padding: "16px 18px",
                      borderTop: idx === 0 ? "none" : `1px solid ${t.border}`,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 14,
                      opacity: expired ? 0.68 : 1,
                      background: disorot ? t.accentSoft : "transparent",
                      transition: "background .25s ease",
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
                        <RichText text={ann.content} t={t} />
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
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => bukaDetailPembaca(ann)}
                            style={{
                              border: `1px solid ${t.border}`,
                              background: t.subtle,
                              color: t.accent,
                              borderRadius: 99,
                              padding: "2px 9px",
                              fontSize: 11.5,
                              fontWeight: 600,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              cursor: "pointer",
                            }}
                          >
                            <Eye size={12} />
                            {ann.read_count || 0} / {ann.total_targets || 0} dibaca
                          </button>
                        ) : ann.is_read ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 11.5,
                              fontWeight: 600,
                              color: "#15803D",
                            }}
                          >
                            <CheckCircle2 size={12} />
                            Sudah dibaca
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={markingId === ann.id}
                            onClick={() => tandaiDibaca(ann)}
                            style={{
                              border: `1px solid ${t.border}`,
                              background: t.subtle,
                              color: t.accent,
                              borderRadius: 99,
                              padding: "2px 10px",
                              fontSize: 11.5,
                              fontWeight: 600,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              cursor: markingId === ann.id ? "wait" : "pointer",
                            }}
                          >
                            <CheckCircle2 size={12} />
                            {markingId === ann.id ? "Menyimpan..." : "Tandai dibaca"}
                          </button>
                        )}
                      </div>
                    </div>

                    {canManage && (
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
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TCard>
      </div>

      {readersModal && (
        <div
          onClick={(e) => e.target === e.currentTarget && setReadersModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 85,
            background: "rgba(15, 23, 42, 0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 540,
              maxHeight: "85vh",
              display: "flex",
              flexDirection: "column",
              background: t.card,
              borderRadius: t.radius.lg,
              border: `1px solid ${t.border}`,
              boxShadow: t.shadow.pop,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                borderBottom: `1px solid ${t.border}`,
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>Detail Pembaca</div>
                <div style={{ fontSize: 12, color: t.textMuted, marginTop: 2 }}>{readersModal.title}</div>
              </div>
              <button
                type="button"
                onClick={() => setReadersModal(null)}
                style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            {readersModal.loading ? (
              <div style={{ padding: 36, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
                Memuat daftar pembaca...
              </div>
            ) : (
              <>
                <div style={{ padding: "12px 18px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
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
                      { id: "readers", label: `Sudah membaca (${readersModal.data?.read_count || 0})` },
                      { id: "unread", label: `Belum membaca (${readersModal.data?.unread_count || 0})` },
                    ].map((tab) => {
                      const aktif = readersModal.tab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setReadersModal((p) => ({ ...p, tab: tab.id }))}
                          style={{
                            height: 28,
                            padding: "0 12px",
                            borderRadius: t.radius.sm,
                            border: "none",
                            background: aktif ? t.card : "transparent",
                            color: aktif ? t.text : t.textSecondary,
                            boxShadow: aktif ? "0 1px 2px rgba(18,26,51,.08)" : "none",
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
                  <div style={{ fontSize: 12, color: t.textMuted }}>
                    Total target: <strong style={{ color: t.text }}>{readersModal.data?.total_targets || 0}</strong>
                  </div>
                </div>

                <div style={{ flex: 1, overflowY: "auto", padding: "8px 18px 16px" }}>
                  {(() => {
                    const items =
                      readersModal.tab === "readers"
                        ? readersModal.data?.readers || []
                        : readersModal.data?.unread || [];
                    if (items.length === 0) {
                      return (
                        <div style={{ padding: 32, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
                          {readersModal.tab === "readers"
                            ? "Belum ada yang menandai pengumuman ini sebagai dibaca."
                            : "Semua penerima target sudah membaca pengumuman ini!"}
                        </div>
                      );
                    }
                    return items.map((u, i) => (
                      <div
                        key={u.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "9px 0",
                          borderTop: i === 0 ? "none" : `1px solid ${t.border}`,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                          <TAvatar t={t} name={u.name} size={28} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {u.name}
                            </div>
                            {u.division_name && (
                              <div style={{ fontSize: 11.5, color: t.textMuted }}>{u.division_name}</div>
                            )}
                          </div>
                        </div>
                        {readersModal.tab === "readers" ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, color: "#15803D", whiteSpace: "nowrap" }}>
                            <CheckCircle2 size={13} /> {formatWaktu(u.read_at)}
                          </span>
                        ) : (
                          <TTag t={t} tone="neutral">Belum</TTag>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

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
