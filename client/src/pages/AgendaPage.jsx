/**
 * Halaman "Agenda" (#agenda) — Manajemen Agenda & Kehadiran (RSVP),
 * mengikuti desain NyalaKerja & standar layout Nyala Workspace.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  Plus,
  Check,
  XCircle,
  Clock,
  MapPin,
  ExternalLink,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Lock,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TTag, TAvatar, TEmpty, TIconButton } from "../ui/kit.jsx";
import { AgendaModal } from "../components/AgendaModal.jsx";
import { GoogleCalendarModal } from "../components/GoogleCalendarModal.jsx";
import { AgendaRsvpControl, AgendaDeclineInline } from "../components/AgendaRsvpControl.jsx";
import { showConfirm, showError, showSuccess } from "../utils/alert.js";
import { ambilTujuan, hapusTujuan, KUNCI_AGENDA, EVENT_TUJUAN } from "../lib/notif.js";

const HARI_SINGKAT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BULAN_SINGKAT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function uraiTanggal(iso) {
  if (!iso) return { hari: "", tgl: "", bulan: "", lengkap: "" };
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { hari: "", tgl: "", bulan: "", lengkap: iso };
  return {
    hari: HARI_SINGKAT[d.getDay()],
    tgl: d.getDate(),
    bulan: BULAN_SINGKAT[d.getMonth()],
    lengkap: `${HARI_SINGKAT[d.getDay()]}, ${d.getDate()} ${BULAN_SINGKAT[d.getMonth()]} ${d.getFullYear()}`,
  };
}

function formatWaktuMs(ms) {
  if (!ms) return "—";
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function safeExternalUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(s)) return `https://${s}`;
  return null;
}

function formatJamRange(ag) {
  if (!ag.start_time && !ag.end_time) return "Seharian";
  const s = (ag.start_time || "").replace(":", ".");
  const e = (ag.end_time || "").replace(":", ".");
  return e ? `${s}–${e}` : s;
}

export function AgendaPage({ t, currentUser }) {
  const [scope, setScope] = useState("mine"); // "mine" | "all"
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [modalAgenda, setModalAgenda] = useState(null);
  const [declineOpenId, setDeclineOpenId] = useState(null);
  const [declineDraft, setDeclineDraft] = useState("");
  const [busyRsvpId, setBusyRsvpId] = useState(null);
  const [showDeclined, setShowDeclined] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [showGcalModal, setShowGcalModal] = useState(false);
  const [pageUpcoming, setPageUpcoming] = useState(1);
  const [pageDeclined, setPageDeclined] = useState(1);
  const [pagePast, setPagePast] = useState(1);
  const PER_PAGE = 10;
  const canManageGcal = String(currentUser?.role || "").toLowerCase() === "helpdesk";

  const isDark = t.mode === "dark";

  const muat = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getAgendas({ scope });
      setData(res);
    } catch (e) {
      showError("Gagal memuat agenda: " + e.message);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    muat();
  }, [muat]);

  const today = data?.today || new Date().toISOString().slice(0, 10);
  const agendas = data?.agendas || [];

  const { akanDatang, tidakHadir, sudahLewat } = useMemo(() => {
    const up = [];
    const declined = [];
    const past = [];
    for (const ag of agendas) {
      const end = ag.end_date && ag.end_date >= ag.start_date ? ag.end_date : ag.start_date;
      const lewat = Boolean(ag.is_locked) || end < today;
      if (lewat) {
        past.push(ag);
      } else if (ag.my_rsvp?.status === "declined") {
        declined.push(ag);
      } else {
        up.push(ag);
      }
    }
    past.sort((a, b) => (b.start_date || "").localeCompare(a.start_date || ""));
    return { akanDatang: up, tidakHadir: declined, sudahLewat: past };
  }, [agendas, today]);

  // Auto-buka detail agenda tertentu bila diklik dari halaman Tugas Saya atau Notifikasi
  useEffect(() => {
    let timer = null;
    const cekTujuanAgenda = () => {
      if (!agendas.length) return;
      const raw = ambilTujuan(KUNCI_AGENDA);
      if (!raw) return;
      let found = null;
      if (String(raw).startsWith("title:")) {
        const needle = String(raw).slice(6).trim().toLowerCase();
        found = agendas.find((a) => String(a.title || "").trim().toLowerCase() === needle)
          || agendas.find((a) => String(a.title || "").toLowerCase().includes(needle));
      } else {
        found = agendas.find((a) => String(a.id) === String(raw));
      }
      if (!found) {
        // Coba alihkan ke scope "all" bila agenda tidak ada di "mine"
        if (scope !== "all") setScope("all");
        return;
      }
      hapusTujuan(KUNCI_AGENDA);
      setExpandedId(found.id);
      const idxUp = akanDatang.findIndex((a) => String(a.id) === String(found.id));
      const idxDec = tidakHadir.findIndex((a) => String(a.id) === String(found.id));
      const idxPast = sudahLewat.findIndex((a) => String(a.id) === String(found.id));
      if (idxPast >= 0) {
        setShowPast(true);
        setPagePast(Math.floor(idxPast / PER_PAGE) + 1);
      } else if (idxDec >= 0) {
        setShowDeclined(true);
        setPageDeclined(Math.floor(idxDec / PER_PAGE) + 1);
      } else if (idxUp >= 0) {
        setPageUpcoming(Math.floor(idxUp / PER_PAGE) + 1);
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        document.getElementById(`agenda-card-${found.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    };
    cekTujuanAgenda();
    window.addEventListener(EVENT_TUJUAN, cekTujuanAgenda);
    return () => {
      window.removeEventListener(EVENT_TUJUAN, cekTujuanAgenda);
      if (timer) clearTimeout(timer);
    };
  }, [agendas, akanDatang, tidakHadir, sudahLewat, scope]);

  async function kirimRsvp(ag, status, reason = "") {
    try {
      setBusyRsvpId(ag.id);
      const updated = await api.rsvpAgenda(ag.id, { status, reason });
      setData((prev) =>
        prev
          ? { ...prev, agendas: (prev.agendas || []).map((x) => (x.id === ag.id ? updated : x)) }
          : prev
      );
      setDeclineOpenId(null);
      setDeclineDraft("");
      showSuccess(status === "attending" ? "Tercatat: Hadir" : "Tercatat: Tidak hadir");
    } catch (e) {
      showError("Gagal mengirim konfirmasi: " + e.message);
    } finally {
      setBusyRsvpId(null);
    }
  }

  async function hapusAgenda(ag) {
    const ok = await showConfirm(`Hapus agenda "${ag.title}"?`, "Hapus Agenda");
    if (!ok || ok.isConfirmed === false) return;
    try {
      await api.deleteAgenda(ag.id);
      showSuccess("Agenda dihapus");
      muat();
    } catch (e) {
      showError("Gagal menghapus agenda: " + e.message);
    }
  }

  const renderCard = (ag) => {
    const tgl = uraiTanggal(ag.start_date);
    const expanded = expandedId === ag.id;
    const sum = ag.rsvp_summary || { attending: 0, declined: 0, pending: 0, total: 0 };
    const myStatus = ag.my_rsvp?.status || null;
    const isRequired = ag.attendance_type === "required";
    const endDate = ag.end_date && ag.end_date >= ag.start_date ? ag.end_date : ag.start_date;
    const isLocked = Boolean(ag.is_locked) || Boolean(endDate && endDate < today);

    return (
      <div
        id={`agenda-card-${ag.id}`}
        key={ag.id}
        style={{
          border: expanded
            ? `1.5px solid ${t.accent}`
            : isLocked
              ? `1px dashed ${t.borderStrong || t.border}`
              : `1px solid ${t.border}`,
          borderRadius: t.radius.md,
          background: isLocked ? t.subtle : t.card,
          padding: "14px 16px",
          opacity: isLocked ? 0.85 : 1,
          transition: "border-color .15s, box-shadow .15s",
          boxShadow: expanded ? `0 0 0 3px ${t.accentSoft}` : "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
          {/* Badge tanggal kiri */}
          <div
            style={{
              width: 48,
              padding: "6px 4px",
              borderRadius: t.radius.sm,
              background: isLocked ? (isDark ? "rgba(148,163,184,0.14)" : "#E2E8F0") : t.accentSoft,
              color: isLocked ? t.textMuted : t.accent,
              textAlign: "center",
              flexShrink: 0,
              lineHeight: 1.15,
              position: "relative",
            }}
          >
            {isLocked && (
              <span
                title="Agenda sudah terlewat dan terkunci"
                style={{
                  position: "absolute",
                  top: -5,
                  right: -5,
                  width: 17,
                  height: 17,
                  borderRadius: 99,
                  background: isDark ? "#334155" : "#64748B",
                  color: "#fff",
                  display: "grid",
                  placeItems: "center",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                }}
              >
                <Lock size={9.5} />
              </span>
            )}
            <div style={{ fontSize: 10.5, fontWeight: 600, textTransform: "uppercase" }}>{tgl.hari}</div>
            <div style={{ fontSize: 18, fontWeight: 800, margin: "1px 0" }}>{tgl.tgl}</div>
            <div style={{ fontSize: 10.5, fontWeight: 600 }}>{tgl.bulan}</div>
          </div>

          {/* Body kanan */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : ag.id)}
                  style={{
                    border: 0,
                    background: "transparent",
                    padding: 0,
                    cursor: "pointer",
                    fontSize: 14.5,
                    fontWeight: 700,
                    color: isLocked ? t.textSecondary : t.text,
                    fontFamily: t.font,
                    textAlign: "left",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <span>{ag.title}</span>
                  {expanded ? <ChevronUp size={14} color={t.textMuted} /> : <ChevronDown size={14} color={t.textMuted} />}
                </button>
                <TTag t={t} tone="neutral">{ag.category || "Meeting"}</TTag>
                {isRequired ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: isDark ? "rgba(234,179,8,0.2)" : "#FEF3C7",
                      color: isDark ? "#FDE047" : "#92400E",
                    }}
                  >
                    Wajib
                  </span>
                ) : (
                  <TTag t={t} tone="neutral">Opsional</TTag>
                )}
                {isLocked && (
                  <span
                    title="Agenda sudah terlewat — terkunci dan tidak dapat diubah"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: isDark ? "rgba(148,163,184,0.16)" : "#E2E8F0",
                      color: isDark ? "#CBD5E1" : "#475569",
                    }}
                  >
                    <Lock size={10.5} /> Terkunci
                  </span>
                )}
              </div>

              {/* Tombol RSVP cepat / status terkunci terpusat */}
              <AgendaRsvpControl
                t={t}
                agenda={ag}
                isLocked={isLocked}
                busy={busyRsvpId === ag.id}
                onAttend={() => kirimRsvp(ag, "attending")}
                onToggleDecline={() => {
                  if (declineOpenId === ag.id) {
                    setDeclineOpenId(null);
                  } else {
                    setDeclineOpenId(ag.id);
                    setDeclineDraft(ag.my_rsvp?.reason || "");
                  }
                }}
              />
            </div>

            {/* Metadata */}
            <div style={{ fontSize: 12.5, color: t.textMuted, marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Clock size={12} /> {formatJamRange(ag)}
              </span>
              {ag.location && (
                <>
                  <span>·</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={12} /> {ag.location}
                  </span>
                </>
              )}
              {ag.creator_name && (
                <>
                  <span>·</span>
                  <span>oleh {ag.creator_short || ag.creator_name}</span>
                </>
              )}
            </div>

            {/* Ringkasan RSVP */}
            <div style={{ fontSize: 12, marginTop: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ color: "#15803D", fontWeight: 600 }}>{sum.attending} hadir</span>
              <span style={{ color: t.textMuted }}>·</span>
              <span style={{ color: "#B91C1C", fontWeight: 600 }}>{sum.declined} tidak</span>
              <span style={{ color: t.textMuted }}>·</span>
              <span style={{ color: t.textMuted }}>
                {sum.pending} {isLocked ? "tidak merespon" : "belum menjawab"}
              </span>
            </div>

            {/* Input alasan tidak hadir (inline) */}
            {declineOpenId === ag.id && (
              <AgendaDeclineInline
                t={t}
                value={declineDraft}
                onChange={setDeclineDraft}
                busy={busyRsvpId === ag.id}
                onSubmit={() => kirimRsvp(ag, "declined", declineDraft)}
                style={{ marginTop: 10 }}
              />
            )}

            {/* Inline Accordion Detail + Tabel Kehadiran */}
            {expanded && (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 14,
                  borderTop: `1px solid ${t.border}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                {/* Key-value details */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "8px 18px",
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, color: t.textMuted, fontWeight: 600 }}>Waktu</div>
                    <div style={{ color: t.text, marginTop: 1 }}>
                      {tgl.lengkap} · {formatJamRange(ag)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: t.textMuted, fontWeight: 600 }}>Tempat</div>
                    <div style={{ color: t.text, marginTop: 1 }}>
                      {ag.location || "—"}
                      {safeExternalUrl(ag.online_link) && (
                        <a
                          href={safeExternalUrl(ag.online_link)}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            marginLeft: 8,
                            color: t.accent,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            textDecoration: "none",
                            fontWeight: 600,
                          }}
                        >
                          Buka tautan <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: t.textMuted, fontWeight: 600 }}>Kehadiran</div>
                    <div style={{ color: t.text, marginTop: 1 }}>
                      {isRequired ? "Wajib hadir" : "Opsional"}
                      {ag.rsvp_deadline ? ` · Batas konfirmasi ${uraiTanggal(ag.rsvp_deadline).lengkap}` : ""}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: t.textMuted, fontWeight: 600 }}>Penyelenggara</div>
                    <div style={{ color: t.text, marginTop: 1 }}>{ag.creator_name || "—"}</div>
                  </div>
                  {ag.preparation && (
                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={{ fontSize: 11, color: t.textMuted, fontWeight: 600 }}>Yang disiapkan</div>
                      <div style={{ color: t.text, marginTop: 1, whiteSpace: "pre-wrap" }}>{ag.preparation}</div>
                    </div>
                  )}
                  {ag.description && (
                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={{ fontSize: 11, color: t.textMuted, fontWeight: 600 }}>Keterangan</div>
                      <div style={{ color: t.textSecondary, marginTop: 1, whiteSpace: "pre-wrap" }}>{ag.description}</div>
                    </div>
                  )}
                </div>

                {/* Tabel Kehadiran / Undangan */}
                <div style={{ overflowX: "auto", border: `1px solid ${t.border}`, borderRadius: t.radius.sm }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ background: t.subtle }}>
                        <th style={{ textAlign: "left", padding: "8px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, borderBottom: `1px solid ${t.border}` }}>
                          Undangan ({ag.participants?.length || 0})
                        </th>
                        <th style={{ textAlign: "left", padding: "8px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, borderBottom: `1px solid ${t.border}` }}>
                          Jawaban
                        </th>
                        <th style={{ textAlign: "left", padding: "8px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, borderBottom: `1px solid ${t.border}` }}>
                          Waktu
                        </th>
                        <th style={{ textAlign: "left", padding: "8px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, borderBottom: `1px solid ${t.border}` }}>
                          Alasan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(ag.participants || []).length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ padding: "12px 10px", color: t.textMuted, textAlign: "center" }}>
                            Belum ada daftar undangan.
                          </td>
                        </tr>
                      ) : (
                        ag.participants.map((p) => {
                          const noRespLocked = isLocked && p.rsvp_status !== "attending" && p.rsvp_status !== "declined";
                          return (
                            <tr
                              key={p.id}
                              style={{
                                borderBottom: `1px solid ${t.border}`,
                                background: noRespLocked
                                  ? isDark ? "rgba(148,163,184,0.06)" : "#F8FAFC"
                                  : "transparent",
                                opacity: noRespLocked ? 0.72 : 1,
                              }}
                            >
                              <td style={{ padding: "7px 10px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <span style={{ filter: noRespLocked ? "grayscale(1)" : "none", display: "inline-flex" }}>
                                    <TAvatar t={t} name={p.name} size={22} />
                                  </span>
                                  <div>
                                    <div style={{ fontWeight: 600, color: noRespLocked ? t.textMuted : t.text }}>{p.name}</div>
                                    {p.division_name && (
                                      <div style={{ fontSize: 11, color: t.textMuted }}>{p.division_name}</div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td style={{ padding: "7px 10px" }}>
                                {p.rsvp_status === "attending" ? (
                                  <TTag t={t} tone="success">Hadir</TTag>
                                ) : p.rsvp_status === "declined" ? (
                                  <TTag t={t} tone="danger">Tidak hadir</TTag>
                                ) : isLocked ? (
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 4,
                                      padding: "2px 8px",
                                      borderRadius: 99,
                                      fontSize: 11,
                                      fontWeight: 600,
                                      background: isDark ? "rgba(148,163,184,0.16)" : "#E2E8F0",
                                      color: isDark ? "#94A3B8" : "#64748B",
                                    }}
                                  >
                                    Tidak merespon
                                  </span>
                                ) : (
                                  <TTag t={t} tone="neutral">Belum menjawab</TTag>
                                )}
                              </td>
                              <td style={{ padding: "7px 10px", color: t.textMuted, whiteSpace: "nowrap" }}>
                                {p.rsvp_at ? formatWaktuMs(p.rsvp_at) : "—"}
                              </td>
                              <td style={{ padding: "7px 10px", color: noRespLocked ? t.textMuted : t.textSecondary }}>
                                {p.rsvp_reason
                                  ? p.rsvp_reason
                                  : noRespLocked
                                    ? <span style={{ fontStyle: "italic", fontSize: 11.5 }}>Tidak memberikan konfirmasi hingga agenda berakhir</span>
                                    : "—"}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Aksi pembuat/admin atau info terkunci */}
                {isLocked ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 11px",
                      borderRadius: t.radius.sm,
                      background: t.card,
                      border: `1px solid ${t.border}`,
                      color: t.textMuted,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <Lock size={13} style={{ flexShrink: 0 }} />
                      <span>Agenda ini sudah terlewat dan terkunci — tidak dapat diubah atau dikonfirmasi ulang.</span>
                    </div>
                    {ag.can_delete && (
                      <TButton
                        t={t}
                        size="sm"
                        variant="danger"
                        icon={<Trash2 size={13} />}
                        onClick={() => hapusAgenda(ag)}
                      >
                        Hapus
                      </TButton>
                    )}
                  </div>
                ) : ag.can_edit && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                    <TButton
                      t={t}
                      size="sm"
                      variant="default"
                      icon={<Pencil size={13} />}
                      onClick={() => setModalAgenda({ agenda: ag })}
                    >
                      Edit Agenda
                    </TButton>
                    <TIconButton
                      t={t}
                      title="Hapus agenda"
                      onClick={() => hapusAgenda(ag)}
                      style={{ width: 32, height: 32, color: t.danger }}
                    >
                      <Trash2 size={14} />
                    </TIconButton>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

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
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: "-.02em" }}>
              Agenda
            </h1>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: t.textSecondary }}>
              Meeting, kegiatan kantor, dan event beserta konfirmasi kehadiran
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
                { id: "mine", label: "Agenda saya" },
                { id: "all", label: "Semua agenda" },
              ].map((tab) => {
                const aktif = scope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setScope(tab.id);
                      setPageUpcoming(1);
                      setPageDeclined(1);
                      setPagePast(1);
                    }}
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

            {canManageGcal && (
              <TButton
                t={t}
                size="sm"
                variant="default"
                onClick={() => setShowGcalModal(true)}
                title="Sinkronisasi 2 arah Google Calendar"
              >
                Google Calendar
              </TButton>
            )}

            <TButton
              t={t}
              size="sm"
              variant="primary"
              icon={<Plus size={14} />}
              onClick={() => setModalAgenda({ agenda: null, defaultDate: today })}
              style={{ boxShadow: "none" }}
            >
              Agenda
            </TButton>
          </div>
        </div>

        {/* Section: Akan datang */}
        <TCard t={t} padding={16}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: t.text }}>
              Akan datang ({akanDatang.length})
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 36, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
              Memuat agenda...
            </div>
          ) : akanDatang.length === 0 ? (
            <div style={{ padding: "28px 16px" }}>
              <TEmpty
                t={t}
                icon={<CalendarCheck size={22} />}
                title="Tidak ada agenda yang akan datang"
                description='Klik tombol "+ Agenda" untuk membuat agenda baru dan mengirim undangan kehadiran.'
              />
            </div>
          ) : (
            (() => {
              const totalPages = Math.max(1, Math.ceil(akanDatang.length / PER_PAGE));
              const safePage = Math.min(pageUpcoming, totalPages);
              const start = (safePage - 1) * PER_PAGE;
              const slice = akanDatang.slice(start, start + PER_PAGE);
              return (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {slice.map(renderCard)}
                  </div>
                  {totalPages > 1 && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        marginTop: 14,
                        paddingTop: 12,
                        borderTop: `1px solid ${t.border}`,
                        fontSize: 12,
                        color: t.textMuted,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        Menampilkan {start + 1}–{Math.min(start + PER_PAGE, akanDatang.length)} dari {akanDatang.length} agenda
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <TButton
                          t={t}
                          size="sm"
                          variant="default"
                          disabled={safePage <= 1}
                          onClick={() => setPageUpcoming((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft size={13} /> Sebelumnya
                        </TButton>
                        <span style={{ fontWeight: 600, color: t.textSecondary, padding: "0 4px" }}>
                          {safePage} / {totalPages}
                        </span>
                        <TButton
                          t={t}
                          size="sm"
                          variant="default"
                          disabled={safePage >= totalPages}
                          onClick={() => setPageUpcoming((p) => Math.min(totalPages, p + 1))}
                        >
                          Berikutnya <ChevronRight size={13} />
                        </TButton>
                      </div>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </TCard>

        {/* Section: Tidak hadir (ter-collapse default) */}
        {tidakHadir.length > 0 && (
          <TCard t={t} padding={16}>
            <button
              type="button"
              onClick={() => setShowDeclined((v) => !v)}
              style={{
                width: "100%",
                border: 0,
                background: "transparent",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                cursor: "pointer",
                color: t.text,
                fontFamily: t.font,
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 7 }}>
                <XCircle size={15} color="#DC2626" />
                Tidak hadir ({tidakHadir.length})
              </span>
              {showDeclined ? <ChevronUp size={16} color={t.textMuted} /> : <ChevronDown size={16} color={t.textMuted} />}
            </button>
            {showDeclined && (() => {
              const totalDeclinedPages = Math.max(1, Math.ceil(tidakHadir.length / PER_PAGE));
              const safeDeclinedPage = Math.min(pageDeclined, totalDeclinedPages);
              const decStart = (safeDeclinedPage - 1) * PER_PAGE;
              const decSlice = tidakHadir.slice(decStart, decStart + PER_PAGE);
              return (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                    {decSlice.map(renderCard)}
                  </div>
                  {totalDeclinedPages > 1 && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        marginTop: 14,
                        paddingTop: 12,
                        borderTop: `1px solid ${t.border}`,
                        fontSize: 12,
                        color: t.textMuted,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        Menampilkan {decStart + 1}–{Math.min(decStart + PER_PAGE, tidakHadir.length)} dari {tidakHadir.length} agenda
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <TButton
                          t={t}
                          size="sm"
                          variant="default"
                          disabled={safeDeclinedPage <= 1}
                          onClick={() => setPageDeclined((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft size={13} /> Sebelumnya
                        </TButton>
                        <span style={{ fontWeight: 600, color: t.textSecondary, padding: "0 4px" }}>
                          {safeDeclinedPage} / {totalDeclinedPages}
                        </span>
                        <TButton
                          t={t}
                          size="sm"
                          variant="default"
                          disabled={safeDeclinedPage >= totalDeclinedPages}
                          onClick={() => setPageDeclined((p) => Math.min(totalDeclinedPages, p + 1))}
                        >
                          Berikutnya <ChevronRight size={13} />
                        </TButton>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </TCard>
        )}

        {/* Section: Sudah lewat */}
        {sudahLewat.length > 0 && (
          <TCard t={t} padding={16}>
            <button
              type="button"
              onClick={() => setShowPast((v) => !v)}
              style={{
                width: "100%",
                border: 0,
                background: "transparent",
                padding: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                cursor: "pointer",
                color: t.text,
                fontFamily: t.font,
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>
                Sudah lewat ({sudahLewat.length})
              </span>
              {showPast ? <ChevronUp size={16} color={t.textMuted} /> : <ChevronDown size={16} color={t.textMuted} />}
            </button>
            {showPast && (() => {
              const totalPastPages = Math.max(1, Math.ceil(sudahLewat.length / PER_PAGE));
              const safePastPage = Math.min(pagePast, totalPastPages);
              const pastStart = (safePastPage - 1) * PER_PAGE;
              const pastSlice = sudahLewat.slice(pastStart, pastStart + PER_PAGE);
              return (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                    {pastSlice.map(renderCard)}
                  </div>
                  {totalPastPages > 1 && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        marginTop: 14,
                        paddingTop: 12,
                        borderTop: `1px solid ${t.border}`,
                        fontSize: 12,
                        color: t.textMuted,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        Menampilkan {pastStart + 1}–{Math.min(pastStart + PER_PAGE, sudahLewat.length)} dari {sudahLewat.length} agenda
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <TButton
                          t={t}
                          size="sm"
                          variant="default"
                          disabled={safePastPage <= 1}
                          onClick={() => setPagePast((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft size={13} /> Sebelumnya
                        </TButton>
                        <span style={{ fontWeight: 600, color: t.textSecondary, padding: "0 4px" }}>
                          {safePastPage} / {totalPastPages}
                        </span>
                        <TButton
                          t={t}
                          size="sm"
                          variant="default"
                          disabled={safePastPage >= totalPastPages}
                          onClick={() => setPagePast((p) => Math.min(totalPastPages, p + 1))}
                        >
                          Berikutnya <ChevronRight size={13} />
                        </TButton>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </TCard>
        )}
      </div>

      {modalAgenda && (
        <AgendaModal
          t={t}
          agenda={modalAgenda.agenda}
          defaultDate={modalAgenda.defaultDate}
          currentUser={currentUser}
          onClose={() => setModalAgenda(null)}
          onSaved={muat}
        />
      )}

      {showGcalModal && (
        <GoogleCalendarModal
          t={t}
          onClose={() => setShowGcalModal(false)}
          onSynced={muat}
        />
      )}
    </div>
  );
}
