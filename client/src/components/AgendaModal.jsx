/**
 * Modal tambah/edit/hapus Agenda Kalender (dipakai bersama oleh Kalender & Tugas Saya).
 * Agenda yang dibuat di sini otomatis tampil di Kalender dan halaman Tugas Saya.
 */
import React, { useEffect, useState } from "react";
import { X, Calendar, Clock, MapPin, Users, Trash2, Globe, Lock } from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea, TAvatar } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";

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
  const [description, setDescription] = useState(agenda?.description || "");
  const [startDate, setStartDate] = useState(agenda?.start_date || defaultDate || new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(agenda?.end_date || agenda?.start_date || defaultDate || new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState(agenda?.start_time || "");
  const [endTime, setEndTime] = useState(agenda?.end_time || "");
  const [location, setLocation] = useState(agenda?.location || "");
  const [color, setColor] = useState(agenda?.color || "#2F5BEA");
  const [scope, setScope] = useState(agenda?.scope || "personal");
  const [participantIds, setParticipantIds] = useState(() =>
    Array.isArray(agenda?.participants) ? agenda.participants.map((p) => p.id) : []
  );

  const [members, setMembers] = useState([]);
  const [cariAnggota, setCariAnggota] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let batal = false;
    api
      .members()
      .then((d) => {
        if (batal) return;
        const list = Array.isArray(d) ? d : d?.members || [];
        setMembers(
          list.filter(
            (m) =>
              !m.is_bot &&
              Number(m.is_active ?? 1) !== 0 &&
              Number(m.is_external ?? 0) === 0 &&
              String(m.id) !== String(currentUser?.id)
          )
        );
      })
      .catch(() => !batal && setMembers([]));
    return () => {
      batal = true;
    };
  }, [currentUser?.id]);

  const togglePeserta = (id) => {
    if (!canEdit) return;
    setParticipantIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  async function simpan(e) {
    e.preventDefault();
    if (!title.trim()) return showError("Judul agenda wajib diisi");
    if (!startDate) return showError("Tanggal mulai wajib diisi");
    try {
      setBusy(true);
      const payload = {
        title: title.trim(),
        description: description.trim(),
        start_date: startDate,
        end_date: endDate && endDate >= startDate ? endDate : startDate,
        start_time: startTime || null,
        end_time: endTime || null,
        location: location.trim(),
        color,
        scope,
        participant_ids: participantIds,
      };
      if (isEdit) {
        await api.updateAgenda(agenda.id, payload);
        showSuccess("Agenda diperbarui");
      } else {
        await api.createAgenda(payload);
        showSuccess("Agenda dibuat");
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
    const ok = await showConfirm(`Hapus agenda "${agenda.title}"?`);
    if (!ok.isConfirmed) return;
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

  const anggotaTersaring = members.filter((m) =>
    !cariAnggota.trim()
      ? true
      : String(m.name || "").toLowerCase().includes(cariAnggota.trim().toLowerCase())
  );

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "rgba(15, 23, 42, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 520,
          maxHeight: "90vh",
          overflowY: "auto",
          background: t.card,
          color: t.text,
          borderRadius: t.radius.lg,
          border: `1px solid ${t.border}`,
          boxShadow: "0 20px 50px rgba(0,0,0,0.22)",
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
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: 99, background: color }} />
            <span style={{ fontSize: 15, fontWeight: 700 }}>
              {isEdit ? (canEdit ? "Edit Agenda" : "Detail Agenda") : "Agenda Baru"}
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
            <X size={18} />
          </button>
        </div>

        <form onSubmit={simpan} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Judul Agenda *
            </label>
            <TInput
              t={t}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Weekly Sync Divisi, Review OKR, Kunjungan Klien…"
              disabled={!canEdit}
              autoFocus
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <Calendar size={12} /> Tanggal Mulai *
              </label>
              <DatePicker
                value={startDate}
                onChange={(v) => {
                  setStartDate(v);
                  if (!endDate || endDate < v) setEndDate(v);
                }}
                disabled={!canEdit}
              />
            </div>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <Calendar size={12} /> Tanggal Selesai
              </label>
              <DatePicker
                value={endDate}
                onChange={(v) => setEndDate(v)}
                disabled={!canEdit}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <Clock size={12} /> Jam Mulai (opsional)
              </label>
              <TInput
                t={t}
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <Clock size={12} /> Jam Selesai (opsional)
              </label>
              <TInput
                t={t}
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={!canEdit}
              />
            </div>
          </div>

          <div>
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              <MapPin size={12} /> Lokasi / Tautan Meeting
            </label>
            <TInput
              t={t}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ruang Rapat Lt. 2 atau https://meet.google.com/…"
              disabled={!canEdit}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Visibilitas
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              {[
                { id: "personal", label: "Pribadi & Peserta", icon: Lock },
                { id: "all", label: "Semua Tim (Publik)", icon: Globe },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setScope(opt.id)}
                    style={{
                      flex: 1,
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
                      fontWeight: 600,
                      cursor: canEdit ? "pointer" : "default",
                    }}
                  >
                    <Icon size={13} /> {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>
              Warna Label
            </label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {WARNA_AGENDA.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setColor(c)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 99,
                    background: c,
                    border: color === c ? `2px solid ${t.text}` : "2px solid transparent",
                    cursor: canEdit ? "pointer" : "default",
                    boxShadow: color === c ? "0 0 0 2px rgba(47,91,234,0.25)" : "none",
                  }}
                />
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              <Users size={12} /> Undang Peserta ({participantIds.length} dipilih)
            </label>
            {canEdit && (
              <TInput
                t={t}
                value={cariAnggota}
                onChange={(e) => setCariAnggota(e.target.value)}
                placeholder="Cari nama rekan tim…"
                style={{ marginBottom: 6 }}
              />
            )}
            <div
              style={{
                maxHeight: 130,
                overflowY: "auto",
                border: `1px solid ${t.border}`,
                borderRadius: t.radius.md,
                padding: 6,
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                background: t.subtle,
              }}
            >
              {anggotaTersaring.map((m) => {
                const chosen = participantIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => togglePeserta(m.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 8px",
                      borderRadius: 99,
                      border: `1px solid ${chosen ? t.accent : t.border}`,
                      background: chosen ? t.accentSoft : t.card,
                      color: chosen ? t.accent : t.text,
                      fontSize: 11.5,
                      fontWeight: chosen ? 600 : 500,
                      cursor: canEdit ? "pointer" : "default",
                    }}
                  >
                    <TAvatar t={t} name={m.name} size={18} />
                    <span>{m.short || m.name}</span>
                  </button>
                );
              })}
              {anggotaTersaring.length === 0 && (
                <span style={{ fontSize: 12, color: t.textMuted, padding: 4 }}>Tidak ada anggota ditemukan</span>
              )}
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Catatan / Deskripsi
            </label>
            <TTextarea
              t={t}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detail agenda atau poin pembahasan…"
              disabled={!canEdit}
            />
          </div>

          {isEdit && agenda?.creator_name && (
            <div style={{ fontSize: 11.5, color: t.textMuted }}>
              Dibuat oleh <strong>{agenda.creator_name}</strong>
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 8, borderTop: `1px solid ${t.border}` }}>
            <div>
              {isEdit && canEdit && (
                <TButton t={t} size="sm" type="button" variant="danger" onClick={hapus} disabled={busy}>
                  <Trash2 size={14} /> Hapus
                </TButton>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <TButton t={t} size="sm" type="button" variant="default" onClick={onClose} disabled={busy}>
                {canEdit ? "Batal" : "Tutup"}
              </TButton>
              {canEdit && (
                <TButton t={t} size="sm" type="submit" variant="primary" disabled={busy}>
                  {busy ? "Menyimpan…" : isEdit ? "Simpan Perubahan" : "Simpan Agenda"}
                </TButton>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
