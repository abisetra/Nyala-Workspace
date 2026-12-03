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
  Lock,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea, TAvatar } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { TimePicker } from "./TimePicker.jsx";
import { RecipientPicker } from "./RecipientPicker.jsx";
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
  const isLocked = Boolean(isEdit && agenda?.is_locked);
  const canEdit = !isEdit || (!isLocked && Boolean(agenda?.can_edit));
  const canDelete = isEdit && Boolean(agenda?.can_delete ?? canEdit);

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
    const divMemberIds = members
      .filter((m) => m.division_id && String(m.division_id) === sid)
      .map((m) => String(m.id));
    if (divMemberIds.length === 0) return;

    setParticipantIds((prev) => {
      const set = new Set(prev);
      const allSelected = divMemberIds.every((id) => set.has(id));
      if (allSelected) {
        divMemberIds.forEach((id) => set.delete(id));
      } else {
        divMemberIds.forEach((id) => set.add(id));
      }
      return [...set];
    });
  };

  const ubahModePenerima = (nextMode) => {
    if (targetMode === "all" && nextMode !== "all" && participantIds.length === 0 && members.length > 0) {
      setParticipantIds(members.map((m) => String(m.id)));
    }
    setTargetMode(nextMode);
  };

  const resolvedParticipantIds = useMemo(() => {
    if (targetMode === "all") return members.map((m) => String(m.id));
    return participantIds;
  }, [targetMode, members, participantIds]);

  async function simpan(e) {
    e.preventDefault();
    if (!title.trim()) return showError("Judul agenda wajib diisi");
    if (!startDate) return showError("Tanggal mulai wajib diisi");
    if (targetMode === "division" && resolvedParticipantIds.length === 0) {
      return showError("Pilih minimal 1 divisi");
    }
    if (onlineLink.trim()) {
      const s = onlineLink.trim();
      const validUrl =
        /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s) ||
        /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(s);
      if (!validUrl) {
        return showError("Tautan online harus berupa URL yang valid (mis. https://meet.google.com/...)");
      }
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
            {isLocked ? <Lock size={15} color={t.textMuted} /> : <Calendar size={16} color={t.accent} />}
            <span style={{ fontSize: 15, fontWeight: 700, color: t.text }}>
              {isEdit ? (canEdit ? "Edit Agenda" : "Detail Agenda") : "Agenda baru"}
            </span>
            {isLocked && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 99,
                  background: t.subtle,
                  border: `1px solid ${t.border}`,
                  color: t.textMuted,
                }}
              >
                <Lock size={10} /> Terkunci
              </span>
            )}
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
          {/* Banner terkunci bila agenda sudah terlewat */}
          {isLocked && (
            <div
              style={{
                padding: "10px 13px",
                borderRadius: t.radius.md,
                background: t.subtle,
                border: `1px dashed ${t.borderStrong || t.border}`,
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12.5,
                color: t.textSecondary,
              }}
            >
              <Lock size={14} style={{ flexShrink: 0, color: t.textMuted }} />
              <span>Agenda ini sudah terlewat dan terkunci. Detail maupun konfirmasi kehadiran tidak dapat diubah.</span>
            </div>
          )}

          {/* Banner Konfirmasi Kehadiran bila membuka agenda yang sudah ada */}
          {isEdit && !isLocked && (agenda?.can_rsvp || agenda?.my_rsvp?.status === "attending" || agenda?.my_rsvp?.status === "declined") && (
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
                    <span style={{ marginLeft: 8, color: "#15803D", fontWeight: 600 }}>· Hadir (Terkunci)</span>
                  )}
                  {agenda.my_rsvp?.status === "declined" && (
                    <span style={{ marginLeft: 8, color: "#B91C1C", fontWeight: 600 }}>· Tidak hadir (Terkunci)</span>
                  )}
                </div>
                {agenda.my_rsvp?.status === "attending" || agenda.my_rsvp?.status === "declined" ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      height: 28,
                      padding: "0 10px",
                      borderRadius: t.radius.sm,
                      background: agenda.my_rsvp.status === "attending" ? "#DCFCE7" : "#FEE2E2",
                      border: `1px solid ${agenda.my_rsvp.status === "attending" ? "#86EFAC" : "#FCA5A5"}`,
                      color: agenda.my_rsvp.status === "attending" ? "#15803D" : "#B91C1C",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    <Lock size={12} /> {agenda.my_rsvp.status === "attending" ? "Hadir" : "Tidak hadir"}
                  </span>
                ) : (
                  <div style={{ display: "flex", gap: 6 }}>
                    <TButton
                      t={t}
                      type="button"
                      size="sm"
                      variant="default"
                      disabled={rsvpBusy}
                      onClick={() => kirimRsvp("attending")}
                      icon={<Check size={13} />}
                      style={{
                        background: t.mode === "dark" ? "rgba(34,197,94,0.16)" : "#DCFCE7",
                        borderColor: t.mode === "dark" ? "rgba(34,197,94,0.45)" : "#86EFAC",
                        color: t.mode === "dark" ? "#86EFAC" : "#15803D",
                        boxShadow: "none",
                      }}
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
                      style={{
                        background: t.mode === "dark" ? "rgba(239,68,68,0.16)" : "#FEE2E2",
                        borderColor: t.mode === "dark" ? "rgba(239,68,68,0.45)" : "#FCA5A5",
                        color: t.mode === "dark" ? "#FCA5A5" : "#B91C1C",
                        boxShadow: "none",
                      }}
                    >
                      Tidak hadir
                    </TButton>
                  </div>
                )}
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
                <TimePicker
                  t={t}
                  value={startTime}
                  onChange={setStartTime}
                  disabled={!canEdit}
                  placeholder="Jam mulai"
                />
                <span style={{ fontSize: 12, color: t.textMuted }}>sampai</span>
                <TimePicker
                  t={t}
                  value={endTime}
                  onChange={setEndTime}
                  disabled={!canEdit}
                  placeholder="Jam selesai"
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
            <TTextarea
              t={t}
              rows={3}
              value={preparation}
              onChange={(e) => setPreparation(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.stopPropagation();
              }}
              placeholder={"- Laptop & charger\n- Laporan bulanan\n- Seragam / atribut"}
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
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.stopPropagation();
              }}
              placeholder={"1. Evaluasi progres\n2. Pembahasan kendala\n3. Rencana tindak lanjut"}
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

          {/* Panel Penerima / Undangan — komponen terpusat RecipientPicker */}
          <RecipientPicker
            t={t}
            label="Penerima Undangan"
            members={members}
            divisions={divisions}
            mode={targetMode}
            onModeChange={setTargetMode}
            selectedMemberIds={participantIds}
            onMemberIdsChange={setParticipantIds}
            divisionMode="members"
            tabOrder={["all", "division", "members"]}
            allDescription={`Mengundang seluruh ${members.length} anggota aktif ke agenda ini.`}
            disabled={!canEdit}
          />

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
              {canDelete && (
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
