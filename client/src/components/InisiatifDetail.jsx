/**
 * Panel rincian initiative/subtugas: status, prioritas, leader, assignee,
 * kolaborator (boleh di luar assignee OKR), tanggal, target & realisasi,
 * serta komentar. Ditampilkan saat kartu initiative diklik.
 */
import React, { useState } from "react";
import { api } from "../api.js";
import { TInput, TSelect } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { showError, showSuccess } from "../utils/alert.js";

const STATUS = ["todo", "in_progress", "review", "blocked", "done"];
const PRIORITAS = ["low", "medium", "high", "urgent"];

export function InisiatifDetail({ t, inisiatif, members = [], okrWorkspace = null, canInteract = true, onBerubah }) {
  const [form, setForm] = useState({
    status: inisiatif.status || "todo",
    priority: inisiatif.priority || "medium",
    leader_id: inisiatif.leader_id || "",
    assignee_id: inisiatif.assignee_id || "",
    pm_list_id: inisiatif.pm_list_id || "",
    start_date: inisiatif.start_date || "",
    due_date: inisiatif.due_date || "",
    qty_target: inisiatif.qty_target ?? "",
    qty_result: inisiatif.qty_result ?? "",
    unit: inisiatif.unit || "",
    collaborator_ids: Array.isArray(inisiatif.collaborators)
      ? inisiatif.collaborators.map((c) => String(c.id))
      : [],
  });
  const [komentar, setKomentar] = useState("");
  const [kirim, setKirim] = useState(false);

  const ubah = (kunci, nilai) => setForm((prev) => ({ ...prev, [kunci]: nilai }));

  const toggleKolab = (mid) => {
    const sid = String(mid);
    setForm((prev) => ({
      ...prev,
      collaborator_ids: prev.collaborator_ids.includes(sid)
        ? prev.collaborator_ids.filter((x) => x !== sid)
        : [...prev.collaborator_ids, sid],
    }));
  };

  async function simpan() {
    setKirim(true);
    try {
      await api.updateInitiative(inisiatif.id, {
        ...form,
        qty_target: form.qty_target === "" ? null : Number(form.qty_target),
        qty_result: form.qty_result === "" ? null : Number(form.qty_result),
      });
      showSuccess("Rincian tersimpan");
      onBerubah?.();
    } catch (err) {
      showError("Gagal menyimpan rincian: " + err.message);
    } finally {
      setKirim(false);
    }
  }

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
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
        <div>
          <span style={label}>Status</span>
          <TSelect t={t} value={form.status} disabled={!canInteract} onChange={(e) => ubah("status", e.target.value)}>
            {STATUS.map((v) => <option key={v} value={v}>{v}</option>)}
          </TSelect>
        </div>
        <div>
          <span style={label}>Prioritas</span>
          <TSelect t={t} value={form.priority} disabled={!canInteract} onChange={(e) => ubah("priority", e.target.value)}>
            {PRIORITAS.map((v) => <option key={v} value={v}>{v}</option>)}
          </TSelect>
        </div>
        <div>
          <span style={label}>Leader</span>
          <TSelect t={t} value={form.leader_id} disabled={!canInteract} onChange={(e) => ubah("leader_id", e.target.value)}>
            <option value="">—</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </TSelect>
        </div>
        <div>
          <span style={label}>Assignee</span>
          <TSelect t={t} value={form.assignee_id} disabled={!canInteract} onChange={(e) => ubah("assignee_id", e.target.value)}>
            <option value="">—</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </TSelect>
        </div>
        {(okrWorkspace?.lists || []).length > 0 && (
          <div style={{ gridColumn: "1 / -1" }}>
            <span style={label}>
              Masuk ke List ({okrWorkspace?.workspace?.name || "Workspace OKR"})
            </span>
            <TSelect t={t} value={form.pm_list_id} disabled={!canInteract} onChange={(e) => ubah("pm_list_id", e.target.value)}>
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
          <DatePicker value={form.start_date} disabled={!canInteract} onChange={(v) => ubah("start_date", v)} />
        </div>
        <div>
          <span style={label}>Tenggat</span>
          <DatePicker value={form.due_date} disabled={!canInteract} onChange={(v) => ubah("due_date", v)} />
        </div>
        <div>
          <span style={label}>Target</span>
          <TInput t={t} type="number" value={form.qty_target} disabled={!canInteract} onChange={(e) => ubah("qty_target", e.target.value)} />
        </div>
        <div>
          <span style={label}>Realisasi</span>
          <TInput t={t} type="number" value={form.qty_result} disabled={!canInteract} onChange={(e) => ubah("qty_result", e.target.value)} />
        </div>
        <div>
          <span style={label}>Satuan</span>
          <TInput t={t} value={form.unit} disabled={!canInteract} placeholder="mis. peserta" onChange={(e) => ubah("unit", e.target.value)} />
        </div>
      </div>

      {members.length > 0 && (
        <div>
          <span style={label}>Kolaborator ({form.collaborator_ids.length} dipilih)</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 84, overflowY: "auto" }}>
            {members.map((m) => {
              const aktif = form.collaborator_ids.includes(String(m.id));
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!canInteract}
                  onClick={() => canInteract && toggleKolab(m.id)}
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 99,
                    border: `1px solid ${aktif ? t.accent : t.border}`,
                    background: aktif ? t.accentSoft : t.card,
                    color: aktif ? t.accent : t.textSecondary,
                    fontWeight: aktif ? 600 : 400,
                    cursor: canInteract ? "pointer" : "default",
                  }}
                >
                  {m.short || m.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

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

      {canInteract && (
        <div>
          <button
            type="button"
            onClick={simpan}
            disabled={kirim}
            style={{ height: 30, padding: "0 12px", borderRadius: 8, border: 0, background: t.accent, color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
          >
            {kirim ? "Menyimpan…" : "Simpan rincian"}
          </button>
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
              <div style={{ fontSize: 12 }}>{k.body}</div>
            </div>
          ))}
          {(inisiatif.comments || []).length === 0 && <span style={{ fontSize: 11, color: t.textMuted }}>Belum ada komentar.</span>}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <TInput
            t={t}
            value={komentar}
            onChange={(e) => setKomentar(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") kirimKomentar(); }}
            placeholder="Tulis komentar…"
            style={{ flex: 1 }}
          />
          <button
            type="button"
            onClick={kirimKomentar}
            disabled={kirim || !komentar.trim()}
            style={{ height: 30, padding: "0 10px", borderRadius: 8, border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 11.5, cursor: "pointer" }}
          >
            Kirim
          </button>
        </div>
      </div>
    </div>
  );
}

export default InisiatifDetail;
