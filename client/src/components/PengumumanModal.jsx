/**
 * Modal buat/edit/hapus Pengumuman (khusus akun Direksi, HR, atau Admin/Helpdesk).
 * Target penerima: Semua Karyawan, Per Divisi, atau Per Orang.
 */
import React, { useEffect, useState } from "react";
import { X, Megaphone, Globe, Building2, Users, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { RecipientPicker } from "./RecipientPicker.jsx";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";

export function PengumumanModal({ t, announcement = null, onClose, onSaved }) {
  const isEdit = Boolean(announcement?.id);

  const [title, setTitle] = useState(announcement?.title || "");
  const [content, setContent] = useState(announcement?.content || "");
  const [targetType, setTargetType] = useState(announcement?.target_type || "all");
  const [targetIds, setTargetIds] = useState(() =>
    Array.isArray(announcement?.target_ids) ? announcement.target_ids.map(String) : []
  );
  const [expiresAt, setExpiresAt] = useState(announcement?.expires_at || "");

  const [divisions, setDivisions] = useState([]);
  const [members, setMembers] = useState([]);
  const [cariOrang, setCariOrang] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let batal = false;
    Promise.all([
      api.getDivisions().catch(() => []),
      api.members().catch(() => []),
    ]).then(([divs, mems]) => {
      if (batal) return;
      setDivisions(Array.isArray(divs) ? divs : divs?.divisions || []);
      const list = Array.isArray(mems) ? mems : mems?.members || [];
      setMembers(
        list.filter(
          (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && Number(m.is_external ?? 0) === 0
        )
      );
    });
    return () => {
      batal = true;
    };
  }, []);

  const toggleId = (id) => {
    const key = String(id);
    setTargetIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  async function simpan(e) {
    e.preventDefault();
    if (!title.trim()) return showError("Judul pengumuman wajib diisi");
    if (!content.trim()) return showError("Isi pengumuman wajib diisi");
    if (targetType !== "all" && targetIds.length === 0) {
      return showError(targetType === "division" ? "Pilih minimal 1 divisi" : "Pilih minimal 1 karyawan");
    }
    try {
      setBusy(true);
      const payload = {
        title: title.trim(),
        content: content.trim(),
        target_type: targetType,
        target_ids: targetType === "all" ? [] : targetIds,
        expires_at: expiresAt || null,
      };
      if (isEdit) {
        await api.updateAnnouncement(announcement.id, payload);
        showSuccess("Pengumuman diperbarui");
      } else {
        await api.createAnnouncement(payload);
        showSuccess("Pengumuman dipublikasikan");
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Gagal menyimpan pengumuman");
    } finally {
      setBusy(false);
    }
  }

  async function hapus() {
    const ok = await showConfirm(`Hapus pengumuman "${announcement.title}"?`);
    if (!ok.isConfirmed) return;
    try {
      setBusy(true);
      await api.deleteAnnouncement(announcement.id);
      showSuccess("Pengumuman dihapus");
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Gagal menghapus pengumuman");
    } finally {
      setBusy(false);
    }
  }

  const orangTersaring = members.filter((m) =>
    !cariOrang.trim()
      ? true
      : String(m.name || "").toLowerCase().includes(cariOrang.trim().toLowerCase())
  );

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
          maxWidth: 540,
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
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: "#FEF08A",
                color: "#A16207",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Megaphone size={15} />
            </span>
            <span style={{ fontSize: 15, fontWeight: 700 }}>
              {isEdit ? "Edit Pengumuman" : "Buat Pengumuman Baru"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={simpan} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Judul Pengumuman *
            </label>
            <TInput
              t={t}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Jadwal Townhall Bulanan / Kebijakan Baru…"
              autoFocus
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Isi Pengumuman *
            </label>
            <TTextarea
              t={t}
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Tulis isi pengumuman secara jelas dan ringkas…"
            />
          </div>

          <RecipientPicker
            t={t}
            label="Target Penerima *"
            members={members}
            divisions={divisions}
            mode={targetType}
            onModeChange={(nextMode) => {
              setTargetType(nextMode);
              setTargetIds([]);
            }}
            selectedMemberIds={targetType === "members" ? targetIds : []}
            onMemberIdsChange={(ids) => setTargetIds(ids)}
            selectedDivisionIds={targetType === "division" ? targetIds : []}
            onDivisionIdsChange={(ids) => setTargetIds(ids)}
            divisionMode="ids"
            tabOrder={["all", "division", "members"]}
            allDescription={`Pengumuman akan dikirim ke seluruh ${members.length} anggota aktif.`}
          />

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Tampil sampai tanggal (opsional)
            </label>
            <DatePicker value={expiresAt} onChange={(v) => setExpiresAt(v)} />
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 10, borderTop: `1px solid ${t.border}` }}>
            <div>
              {isEdit && (
                <TButton t={t} size="sm" type="button" variant="danger" onClick={hapus} disabled={busy}>
                  <Trash2 size={13} /> Hapus
                </TButton>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <TButton t={t} size="sm" type="button" variant="default" onClick={onClose} disabled={busy}>
                Batal
              </TButton>
              <TButton t={t} size="sm" type="submit" variant="primary" disabled={busy} style={{ boxShadow: "none" }}>
                {busy ? "Menyimpan…" : isEdit ? "Simpan Perubahan" : "Publikasikan"}
              </TButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
