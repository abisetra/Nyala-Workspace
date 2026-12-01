/**
 * Modal tambah/edit/lihat Agenda Kalender (dipakai bersama oleh Agenda, Kalender, & Tugas Saya).
 * Mendukung detail lengkap (Jenis, Seharian, Tautan online, Kehadiran Wajib/Opsional,
 * Batas konfirmasi, Yang disiapkan, Penerima per divisi/semua) serta konfirmasi kehadiran (RSVP).
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Link as LinkIcon,
  Users,
  Globe,
  Building2,
  Trash2,
  Check,
  XCircle,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea, TAvatar } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";

const KATEGORI_AGENDA = ["Meeting", "Kegiatan kantor", "Event", "Pelatihan", "Lainnya"];
const WARNA_AGENDA = ["#2F5BEA", "#059669", "#D97706", "#DC2626", "#7C3AED", "#0EA5E9", "#DB2777"];

export function AgendaModal({
  t,
  agenda = null, // null = buat baru, object = lihat/edit
  defaultDate = "",
  currentUser,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(agenda?.id);
  const canEdit = !isEdit || Boolean(agenda?.can_edit);

  const [title, setTitle] = useState(agenda?.title || "");
  const [category, setCategory] = useState(agenda?.category || "Meeting");
  const [description, setDescription] = useState(agenda?.description || "");
  const [startDate, setStartDate] = useState(
    agenda?.start_date || defaultDate || new Date().toISOString().slice(0, 10)
  );
  const [allDay, setAllDay] = useState(isEdit ? !agenda?.start_time && !agenda?.end_time : false);
  const [startTime, setStartTime] = useState(agenda?.start_time || (isEdit ? "" : "09:00"));
  const [endTime, setEndTime] = useState(agenda?.end_time || (isEdit ? "" : "10:00"));
  const [location, setLocation] = useState(agenda?.location || "");
  const [onlineLink, setOnlineLink] = useState(agenda?.online_link || "");
  const [attendanceType, setAttendanceType] = useState(agenda?.attendance_type || "required");
  const [rsvpDeadline, setRsvpDeadline] = useState(agenda?.rsvp_deadline || "");
  const [preparation, setPreparation] = useState(agenda?.preparation || "");
  const [color, setColor] = useState(agenda?.color || "#2F5BEA");
  const [targetMode, setTargetMode] = useState(agenda?.scope === "all" ? "all" : "members"); // "all" | "division" | "members"
  const [selectedDivIds, setSelectedDivIds] = useState([]);
  const [participantIds, setParticipantIds] = useState(() =>
    Array.isArray(agenda?.participants) ? agenda.participants.map((p) => String(p.id)) : []
  );

  const [members, setMembers] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [cariAnggota, setCariAnggota] = useState("");
  const [busy, setBusy] = useState(false);

  // Quick RSVP untuk undangan yang membuka modal
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [declineReason, setDeclineReason] = useState(agenda?.my_rsvp?.reason || "");
  const [showDeclineInput, setShowDeclineInput] = useState(false);

  useEffect(() => {
    let batal = false;
    Promise.all([
      api.members().catch(() => []),
      api.getDivisions().catch(() => []),
    ]).then(([mems, divs]) => {
      if (batal) return;
      const list = Array.isArray(mems) ? mems : mems?.members || [];
      setMembers(
        list.filter(
          (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && Number(m.is_external ?? 0) === 0
        )
      );
      setDivisions(Array.isArray(divs) ? divs : divs?.divisions || []);
    });
    return () => {
      batal = true;
    };
  }, []);

  const togglePeserta = (id) => {
    if (!canEdit) return;
    const sid = String(id);
    setParticipantIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };

  const toggleDivisi = (divId) => {
    if (!canEdit) return;
    const sid = String(divId);
    setSelectedDivIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };

  const resolvedParticipantIds = useMemo(() => {
    if (targetMode === "all") return members.map((m) => String(m.id));
    if (targetMode === "division") {
      return members
        .filter((m) => m.division_id && selectedDivIds.includes(String(m.division_id)))
        .map((m) => String(m.id));
    }
    return participantIds;
  }, [targetMode, members, selectedDivIds, participantIds]);

  async function simpan(e) {
    e.preventDefault();
    if (!title.trim()) return showError("Judul agenda wajib diisi");
    if (!startDate) return showError("Tanggal mulai wajib diisi");
    if (targetMode === "division" && selectedDivIds.length === 0) {
      return showError("Pilih minimal 1 divisi");
    }
    try {
      setBusy(true);
      const payload = {
        title: title.trim(),
        category,
        description: description.trim(),
        start_date: startDate,
        end_date: startDate,
        start_time: allDay ? null : startTime || null,
        end_time: allDay ? null : endTime || null,
        location: location.trim(),
        online_link: onlineLink.trim(),
        attendance_type: attendanceType,
        rsvp_deadline: rsvpDeadline || null,
        preparation: preparation.trim(),
        color,
        scope: targetMode === "all" ? "all" : "personal",
        participant_ids: resolvedParticipantIds,
      };
      if (isEdit) {
        await api.updateAgenda(agenda.id, payload);
        showSuccess("Agenda diperbarui");
      } else {
        await api.createAgenda(payload);
        showSuccess("Undangan agenda terkirim");
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Gagal menyimpan agenda");
    } finally {
      setBusy(false);
    }
  }

  async function hapus() {
    const ok = await showConfirm(`Hapus agenda "${agenda.title}"?`, "Hapus Agenda");
    if (!ok || ok.isConfirmed === false) return;
    try {
      setBusy(true);
      await api.deleteAgenda(agenda.id);
      showSuccess("Agenda dihapus");
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Gagal menghapus agenda");
    } finally {
      setBusy(false);
    }
  }

  async function kirimRsvp(status) {
    try {
      setRsvpBusy(true);
      await api.rsvpAgenda(agenda.id, { status, reason: status === "declined" ? declineReason : "" });
      showSuccess(status === "attending" ? "Kehadiran dikonfirmasi: Hadir" : "Kehadiran dikonfirmasi: Tidak hadir");
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Gagal menyimpan kehadiran");
    } finally {
      setRsvpBusy(false);
    }
  }

  const anggotaTersaring = useMemo(() => {
    const q = cariAnggota.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        (m.name || "").toLowerCase().includes(q) ||
        (m.short || "").toLowerCase().includes(q) ||
        (m.division_name || "").toLowerCase().includes(q)
    );
  }, [members, cariAnggota]);

  const inputStyle = {
    width: "100%",
    height: 36,
    padding: "0 10px",
    borderRadius: t.radius.sm,
    border: `1px solid ${t.border}`,
    background: t.card,
    color: t.text,
    fontSize: 13,
    fontFamily: t.font,
    outline: "none",
    boxSizing: "border-box",
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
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
          maxWidth: 640,
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          background: t.card,
          borderRadius: t.radius.lg,
          border: `1px solid ${t.border}`,
          boxShadow: t.shadow.pop,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: `1px solid ${t.border}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Calendar size={16} color={t.accent} />
            <span style={{ fontSize: 15, fontWeight: 700, color: t.text }}>
              {isEdit ? (canEdit ? "Edit Agenda" : "Detail Agenda") : "Agenda baru"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 0,
              background: "transparent",
              color: t.textMuted,
              cursor: "pointer",
              padding: 4,
              borderRadius: 6,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={simpan}
          style={{
            padding: 18,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {/* Banner Konfirmasi Kehadiran bila membuka agenda yang sudah ada */}
          {isEdit && agenda?.can_rsvp && (
            <div
              style={{
                padding: "12px 14px",
                borderRadius: t.radius.md,
                background: t.subtle,
                border: `1px solid ${t.border}`,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>
                  Konfirmasi Kehadiran Anda
                  {agenda.my_rsvp?.status === "attending" && (
                    <span style={{ marginLeft: 8, color: "#15803D", fontWeight: 600 }}>· Hadir</span>
                  )}
                  {agenda.my_rsvp?.status === "declined" && (
                    <span style={{ marginLeft: 8, color: "#B91C1C", fontWeight: 600 }}>· Tidak hadir</span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <TButton
                    t={t}
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={rsvpBusy}
                    onClick={() => kirimRsvp("attending")}
                    icon={<Check size={13} />}
                    style={
                      agenda.my_rsvp?.status === "attending"
                        ? { background: "#16A34A", borderColor: "#15803D", color: "#fff", boxShadow: "none" }
                        : { background: t.mode === "dark" ? "rgba(34,197,94,0.16)" : "#DCFCE7", borderColor: t.mode === "dark" ? "rgba(34,197,94,0.45)" : "#86EFAC", color: t.mode === "dark" ? "#86EFAC" : "#15803D", boxShadow: "none" }
                    }
                  >
                    Hadir
                  </TButton>
                  <TButton
                    t={t}
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={rsvpBusy}
                    onClick={() => setShowDeclineInput(true)}
                    icon={<XCircle size={13} />}
                    style={
                      agenda.my_rsvp?.status === "declined"
                        ? { background: "#DC2626", borderColor: "#B91C1C", color: "#fff", boxShadow: "none" }
                        : { background: t.mode === "dark" ? "rgba(239,68,68,0.16)" : "#FEE2E2", borderColor: t.mode === "dark" ? "rgba(239,68,68,0.45)" : "#FCA5A5", color: t.mode === "dark" ? "#FCA5A5" : "#B91C1C", boxShadow: "none" }
                    }
                  >
                    Tidak hadir
                  </TButton>
                </div>
              </div>
              {showDeclineInput && (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                    placeholder="Alasan tidak hadir (opsional)..."
                    style={{ ...inputStyle, height: 32, flex: 1 }}
                  />
                  <TButton
                    t={t}
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={rsvpBusy}
                    onClick={() => kirimRsvp("declined")}
                  >
                    Kirim
                  </TButton>
                </div>
              )}
            </div>
          )}

          {/* Judul & Jenis */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 160px", gap: 10 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Judul Agenda *
              </label>
              <TInput
                t={t}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nama agenda, misalnya Rapat evaluasi bulanan"
                disabled={!canEdit}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Jenis
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={!canEdit}
                style={inputStyle}
              >
                {KATEGORI_AGENDA.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tanggal */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Tanggal *
            </label>
            <DatePicker
              value={startDate}
              onChange={(v) => setStartDate(v)}
              disabled={!canEdit}
            />
          </div>

          {/* Waktu + Seharian */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Clock size={12} /> Waktu
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: t.textSecondary, cursor: canEdit ? "pointer" : "default" }}>
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  disabled={!canEdit}
                />
                Seharian
              </label>
            </div>
            {!allDay && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 8, alignItems: "center" }}>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  disabled={!canEdit}
                  style={inputStyle}
                />
                <span style={{ fontSize: 12, color: t.textMuted }}>sampai</span>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  disabled={!canEdit}
                  style={inputStyle}
                />
              </div>
            )}
          </div>

          {/* Tempat & Tautan online */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <MapPin size={12} /> Tempat
              </label>
              <TInput
                t={t}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ruang rapat, alamat, atau Online"
                disabled={!canEdit}
              />
            </div>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <LinkIcon size={12} /> Tautan online
              </label>
              <TInput
                t={t}
                value={onlineLink}
                onChange={(e) => setOnlineLink(e.target.value)}
                placeholder="https://meet.google.com/..."
                disabled={!canEdit}
              />
            </div>
          </div>

          {/* Kehadiran & Batas konfirmasi */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Kehadiran
              </label>
              <select
                value={attendanceType}
                onChange={(e) => setAttendanceType(e.target.value)}
                disabled={!canEdit}
                style={inputStyle}
              >
                <option value="required">Wajib hadir</option>
                <option value="optional">Opsional</option>
              </select>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Batas konfirmasi (opsional)
              </label>
              <DatePicker value={rsvpDeadline} onChange={(v) => setRsvpDeadline(v)} disabled={!canEdit} />
            </div>
          </div>

          {/* Yang disiapkan */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Yang disiapkan (opsional)
            </label>
            <TInput
              t={t}
              value={preparation}
              onChange={(e) => setPreparation(e.target.value)}
              placeholder="Laptop, laporan bulanan, seragam, dll."
              disabled={!canEdit}
            />
          </div>

          {/* Keterangan */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Keterangan / Pembahasan
            </label>
            <TTextarea
              t={t}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Agenda pembahasan atau keterangan lain"
              disabled={!canEdit}
            />
          </div>

          {/* Warna penanda kalender */}
          {canEdit && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Warna:</span>
              <div style={{ display: "flex", gap: 6 }}>
                {WARNA_AGENDA.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setColor(w)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 99,
                      background: w,
                      border: color === w ? `2px solid ${t.text}` : "2px solid transparent",
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Panel Penerima / Undangan — seragam dengan PengumumanModal (Semua | Per Divisi | Per Orang) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
                Penerima Undangan ({resolvedParticipantIds.length} orang)
              </label>
              {canEdit && targetMode !== "all" && resolvedParticipantIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDivIds([]);
                    setParticipantIds([]);
                  }}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: t.danger,
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Kosongkan
                </button>
              )}
            </div>

            {canEdit && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {[
                    { id: "all", label: "Semua", icon: Globe },
                    { id: "division", label: "Per Divisi", icon: Building2 },
                    { id: "members", label: "Cari Nama", icon: Users },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = targetMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTargetMode(opt.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          padding: "8px 10px",
                          borderRadius: t.radius.md,
                          border: `1px solid ${active ? t.accent : t.border}`,
                          background: active ? t.accentSoft : t.subtle,
                          color: active ? t.accent : t.textSecondary,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <Icon size={13} /> {opt.label}
                      </button>
                    );
                  })}
                </div>

                {targetMode === "all" && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: t.radius.md,
                      border: `1px solid ${t.border}`,
                      background: t.subtle,
                      fontSize: 12,
                      color: t.textSecondary,
                    }}
                  >
                    Mengundang seluruh <strong>{members.length} anggota aktif</strong> ke agenda ini.
                  </div>
                )}

                {targetMode === "division" && (
                  <div>
                    <div style={{ fontSize: 11.5, color: t.textMuted, marginBottom: 6 }}>
                      Pilih divisi ({selectedDivIds.length} divisi · {resolvedParticipantIds.length} orang):
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        padding: 10,
                        borderRadius: t.radius.md,
                        border: `1px solid ${t.border}`,
                        background: t.subtle,
                      }}
                    >
                      {divisions.map((d) => {
                        const chosen = selectedDivIds.includes(String(d.id));
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => toggleDivisi(d.id)}
                            style={{
                              padding: "5px 11px",
                              borderRadius: 99,
                              fontSize: 12,
                              fontWeight: chosen ? 700 : 500,
                              border: `1px solid ${chosen ? t.accent : t.border}`,
                              background: chosen ? t.accentSoft : t.card,
                              color: chosen ? t.accent : t.text,
                              cursor: "pointer",
                            }}
                          >
                            {d.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {targetMode === "members" && (
                  <div>
                    <TInput
                      t={t}
                      value={cariAnggota}
                      onChange={(e) => setCariAnggota(e.target.value)}
                      placeholder="Cari nama karyawan..."
                      style={{ marginBottom: 8 }}
                    />
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                        gap: 6,
                        maxHeight: 170,
                        overflowY: "auto",
                        padding: 8,
                        borderRadius: t.radius.md,
                        border: `1px solid ${t.border}`,
                        background: t.subtle,
                      }}
                    >
                      {anggotaTersaring.map((m) => {
                        const checked = participantIds.includes(String(m.id));
                        return (
                          <label
                            key={m.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              padding: "6px 8px",
                              borderRadius: t.radius.sm,
                              border: `1px solid ${checked ? t.accent : t.border}`,
                              background: checked ? t.accentSoft : t.card,
                              cursor: "pointer",
                              fontSize: 12,
                              color: t.text,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePeserta(m.id)}
                            />
                            <TAvatar t={t} name={m.name} size={20} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {m.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 10,
              borderTop: `1px solid ${t.border}`,
            }}
          >
            <div>
              {isEdit && canEdit && (
                <TButton t={t} type="button" size="sm" variant="danger" onClick={hapus} disabled={busy} icon={<Trash2 size={13} />}>
                  Hapus
                </TButton>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <TButton t={t} type="button" size="sm" variant="default" onClick={onClose} disabled={busy}>
                {canEdit ? "Batal" : "Tutup"}
              </TButton>
              {canEdit && (
                <TButton t={t} type="submit" size="sm" variant="primary" disabled={busy} style={{ boxShadow: "none" }}>
                  {busy ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Kirim undangan"}
                </TButton>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
