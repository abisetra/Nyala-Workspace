/**
 * Panel rincian initiative/subtugas: status, prioritas, leader, assignee
 * (multi-pilih, menggabungkan kolaborator menjadi assignee), list Workspace OKR,
 * tanggal, target & realisasi, serta komentar.
 */
import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { TInput, TSelect, TTextarea } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { AssigneePicker } from "./AssigneePicker.jsx";
import { MentionInput } from "./MentionInput.jsx";
import { RichText } from "./RichText.jsx";
import { showError, showSuccess } from "../utils/alert.js";

const STATUS = [
  { value: "todo", label: "Belum Mulai" },
  { value: "in_progress", label: "Dikerjakan" },
  { value: "review", label: "Ditinjau" },
  { value: "blocked", label: "Tertahan" },
  { value: "done", label: "Selesai" },
];
const PRIORITAS = [
  { value: "low", label: "Rendah" },
  { value: "medium", label: "Sedang" },
  { value: "high", label: "Tinggi" },
  { value: "urgent", label: "Mendesak" },
];

function kumpulkanAssigneeIds(ini) {
  if (Array.isArray(ini?.assignee_ids) && ini.assignee_ids.length) {
    return [...new Set(ini.assignee_ids.map(String).filter(Boolean))];
  }
  const ids = [];
  if (ini?.assignee_id) ids.push(String(ini.assignee_id));
  if (Array.isArray(ini?.collaborators)) {
    for (const c of ini.collaborators) {
      const cid = String(c?.member_id || c?.id || "");
      if (cid) ids.push(cid);
    }
  }
  return [...new Set(ids)];
}

export function InisiatifDetail({ t, inisiatif, members = [], okrWorkspace = null, currentUserId = null, canInteract = true, onBerubah }) {
  const [form, setForm] = useState({
    title: inisiatif.title || "",
    description: inisiatif.description || "",
    status: inisiatif.status || "todo",
    priority: inisiatif.priority || "medium",
    leader_id: inisiatif.leader_id || "",
    assignee_ids: kumpulkanAssigneeIds(inisiatif),
    pm_list_id: inisiatif.pm_list_id || "",
    start_date: inisiatif.start_date || "",
    due_date: inisiatif.due_date || "",
    qty_target: inisiatif.qty_target ?? "",
    qty_result: inisiatif.qty_result ?? "",
    unit: inisiatif.unit || "",
  });
  const [komentar, setKomentar] = useState("");
  const [kirim, setKirim] = useState(false);
  const [statusSimpan, setStatusSimpan] = useState(""); // "" | "saving" | "saved"

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      title: inisiatif.title || "",
      description: inisiatif.description || "",
    }));
  }, [inisiatif.id, inisiatif.title, inisiatif.description]);

  async function simpanOtomatis(nextForm) {
    if (!canInteract) return;
    const judulBersih = String(nextForm.title ?? inisiatif.title ?? "").trim();
    if (!judulBersih) {
      setForm((prev) => ({ ...prev, title: inisiatif.title || "" }));
      return;
    }
    setStatusSimpan("saving");
    try {
      await api.updateInitiative(inisiatif.id, {
        ...nextForm,
        title: judulBersih,
        description: String(nextForm.description || "").trim() || null,
        assignee_id: nextForm.assignee_ids[0] || null,
        assignee_ids: nextForm.assignee_ids,
        qty_target: nextForm.qty_target === "" ? null : Number(nextForm.qty_target),
        qty_result: nextForm.qty_result === "" ? null : Number(nextForm.qty_result),
      });
      setStatusSimpan("saved");
      onBerubah?.();
      setTimeout(() => setStatusSimpan((cur) => (cur === "saved" ? "" : cur)), 1800);
    } catch (err) {
      setStatusSimpan("");
      showError("Gagal menyimpan rincian: " + err.message);
    }
  }

  // Untuk dropdown, date picker, assignee, list: langsung simpan otomatis tanpa klik tombol Simpan
  const ubahLangsung = (kunci, nilai) => {
    const next = { ...form, [kunci]: nilai };
    setForm(next);
    simpanOtomatis(next);
  };

  // Untuk input teks/angka: simpan saat blur (atau Enter)
  const ubah = (kunci, nilai) => setForm((prev) => ({ ...prev, [kunci]: nilai }));

  async function kirimKomentar() {
    const isi = komentar.trim();
    if (!isi) return;
    setKirim(true);
    try {
      await api.addInitiativeComment(inisiatif.id, isi);
      setKomentar("");
      onBerubah?.();
    } catch (err) {
      showError("Gagal mengirim komentar: " + err.message);
    } finally {
      setKirim(false);
    }
  }

  const target = Number(form.qty_target) || 0;
  const hasil = Number(form.qty_result) || 0;
  const persen = target > 0 ? Math.min(100, Math.round((hasil / target) * 100)) : null;

  const gayaInput = {
    height: 30,
    fontSize: 12,
    padding: "0 8px",
    borderRadius: 8,
    border: `1px solid ${t.border}`,
    background: t.card,
    color: t.text,
    width: "100%",
  };
  const label = { fontSize: 10.5, color: t.textMuted, marginBottom: 2, display: "block" };

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${t.border}`, display: "grid", gap: 8 }}>
      {statusSimpan && (
        <div style={{ fontSize: 10.5, fontWeight: 600, color: statusSimpan === "saved" ? "#16A34A" : t.textMuted, textAlign: "right" }}>
          {statusSimpan === "saving" ? "Menyimpan perubahan…" : "✓ Tersimpan otomatis"}
        </div>
      )}
      <div>
        <span style={label}>{inisiatif.parent_id ? "Judul Subtugas" : "Judul Initiative"}</span>
        <TInput
          t={t}
          value={form.title}
          disabled={!canInteract}
          onChange={(e) => ubah("title", e.target.value)}
          onBlur={() => {
            if (form.title.trim() !== (inisiatif.title || "").trim()) {
              simpanOtomatis(form);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          placeholder={inisiatif.parent_id ? "Nama subtugas…" : "Nama initiative…"}
          style={{ height: 32, fontSize: 12.5, fontWeight: 600 }}
        />
      </div>
      <div>
        <span style={label}>Catatan / Deskripsi</span>
        {canInteract ? (
          <TTextarea
            t={t}
            rows={2}
            value={form.description}
            onChange={(e) => ubah("description", e.target.value)}
            onBlur={() => {
              if ((form.description || "").trim() !== (inisiatif.description || "").trim()) {
                simpanOtomatis(form);
              }
            }}
            placeholder="Tambahkan catatan atau langkah kerja…"
            style={{ fontSize: 12 }}
          />
        ) : (
          <div style={{
            fontSize: 12, color: form.description ? t.text : t.textMuted,
            padding: "6px 8px", borderRadius: 8, background: t.card, border: `1px solid ${t.border}`,
            whiteSpace: "pre-wrap", lineHeight: 1.5,
          }}>
            {form.description || "Belum ada catatan."}
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
        <div>
          <span style={label}>Status</span>
          <TSelect t={t} value={form.status} disabled={!canInteract} onChange={(e) => ubahLangsung("status", e.target.value)}>
            {STATUS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </TSelect>
        </div>
        <div>
          <span style={label}>Prioritas</span>
          <TSelect t={t} value={form.priority} disabled={!canInteract} onChange={(e) => ubahLangsung("priority", e.target.value)}>
            {PRIORITAS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </TSelect>
        </div>
        <div>
          <span style={label}>Leader</span>
          <AssigneePicker
            t={t}
            members={members}
            value={form.leader_id ? [form.leader_id] : []}
            currentUserId={currentUserId}
            disabled={!canInteract}
            single
            onChange={(id) => ubahLangsung("leader_id", id)}
            placeholder="Pilih Leader…"
          />
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <span style={label}>Assignee ({form.assignee_ids.length} dipilih)</span>
          <AssigneePicker
            t={t}
            members={members}
            value={form.assignee_ids}
            currentUserId={currentUserId}
            disabled={!canInteract}
            onChange={(ids) => ubahLangsung("assignee_ids", ids)}
            placeholder="Pilih Assignee…"
          />
        </div>
        {(okrWorkspace?.lists || []).length > 0 && (
          <div style={{ gridColumn: "1 / -1" }}>
            <span style={label}>
              Masuk ke List ({okrWorkspace?.workspace?.name || "Workspace OKR"})
            </span>
            <TSelect t={t} value={form.pm_list_id} disabled={!canInteract} onChange={(e) => ubahLangsung("pm_list_id", e.target.value)}>
              <option value="">— Tidak masuk Workspace —</option>
              {(okrWorkspace?.categories || []).map((cat) => {
                const katLists = (okrWorkspace?.lists || []).filter((l) => l.category_id === cat.id);
                if (!katLists.length) return null;
                return (
                  <optgroup key={cat.id} label={cat.name}>
                    {katLists.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </optgroup>
                );
              })}
              {(okrWorkspace?.lists || [])
                .filter((l) => !l.category_id)
                .map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
            </TSelect>
          </div>
        )}
        <div>
          <span style={label}>Mulai</span>
          <DatePicker value={form.start_date} disabled={!canInteract} onChange={(v) => ubahLangsung("start_date", v)} />
        </div>
        <div>
          <span style={label}>Tenggat</span>
          <DatePicker value={form.due_date} disabled={!canInteract} onChange={(v) => ubahLangsung("due_date", v)} />
        </div>
        <div>
          <span style={label}>Target</span>
          <TInput
            t={t}
            type="number"
            value={form.qty_target}
            disabled={!canInteract}
            onChange={(e) => ubah("qty_target", e.target.value)}
            onBlur={() => simpanOtomatis(form)}
          />
        </div>
        <div>
          <span style={label}>Realisasi</span>
          <TInput
            t={t}
            type="number"
            value={form.qty_result}
            disabled={!canInteract}
            onChange={(e) => ubah("qty_result", e.target.value)}
            onBlur={() => simpanOtomatis(form)}
          />
        </div>
        <div>
          <span style={label}>Satuan</span>
          <TInput
            t={t}
            value={form.unit}
            disabled={!canInteract}
            placeholder="mis. peserta"
            onChange={(e) => ubah("unit", e.target.value)}
            onBlur={() => simpanOtomatis(form)}
          />
        </div>
      </div>

      {persen !== null && (
        <div>
          <div style={{ height: 6, borderRadius: 999, background: t.subtle, overflow: "hidden" }}>
            <div style={{ width: `${persen}%`, height: "100%", background: persen >= 100 ? "#16A34A" : t.accent }} />
          </div>
          <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 2 }}>
            {hasil} / {target} {form.unit || ""} · {persen}%
          </div>
        </div>
      )}

      <div>
        <span style={label}>Komentar ({(inisiatif.comments || []).length})</span>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 160, overflowY: "auto" }}>
          {(inisiatif.comments || []).map((k) => (
            <div key={k.id} style={{ fontSize: 11.5, color: t.text }}>
              <b style={{ color: k.author_color || t.accent }}>{k.author_short || k.author_name || "—"}</b>{" "}
              <span style={{ color: t.textMuted }}>
                {new Date(k.created_at).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
              <div style={{ fontSize: 12, whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                <RichText text={k.body} members={members} t={t} />
              </div>
            </div>
          ))}
          {(inisiatif.comments || []).length === 0 && <span style={{ fontSize: 11, color: t.textMuted }}>Belum ada komentar.</span>}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <MentionInput
            t={t}
            value={komentar}
            onChange={setKomentar}
            onSubmit={kirimKomentar}
            members={members}
            placeholder="Tulis komentar… ketik @ untuk mention"
            inputHeight={32}
          />
          <button
            type="button"
            onClick={kirimKomentar}
            disabled={kirim || !komentar.trim()}
            style={{ height: 32, padding: "0 10px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 11.5, cursor: "pointer" }}
          >
            Kirim
          </button>
        </div>
      </div>
    </div>
  );
}

export default InisiatifDetail;
