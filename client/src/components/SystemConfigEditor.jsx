import React, { useState, useEffect } from "react";
import { Save, Plus, Trash2, RotateCcw, Code2, Info, AlertTriangle } from "lucide-react";
import { C } from "../constants.js";
import { showSuccess, showError } from "../utils/alert.js";
import { api } from "../api.js";
import { PerdinConfigEditor } from "./PerdinConfigEditor.jsx";

// ============================================================================
// Editor Konfigurasi Sistem — ramah pengguna non-teknis.
//
// Sebelumnya semua nilai ditampilkan sebagai JSON mentah di textarea. Sekarang:
//  - daftar teks biasa  → chip yang bisa ditambah/dihapus
//  - daftar status      → baris berwarna (label + kode + warna)
//  - angka              → input angka
//  - JSON mentah tetap tersedia lewat tombol "JSON" untuk pengguna teknis
// ============================================================================

const HINTS = {
  types: "Muncul di dropdown Tipe OKR saat membuat Key Result.",
  capping_options: "Batas nilai maksimum yang bisa dipilih pada Key Result.",
  monitoring_status: "Status yang muncul di kolom Monitoring halaman OKR.",
  approval_status: "Status persetujuan objective (diajukan/disetujui/revisi).",
};

const CATEGORY_META = {
  okr: { title: "Pilihan OKR", desc: "Daftar opsi yang muncul di form Objective & Key Result." },
  performance: {
    title: "Ambang Status Performa",
    desc: "Batas nilai untuk menentukan label performa (Bad/Low/Middle/High).",
  },
};

const FALLBACK_COLOR = "#6B7280";

function isObjectList(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    typeof value[0] === "object" &&
    value[0] !== null &&
    "label" in value[0]
  );
}

function parseValue(item) {
  if (item.type === "json_array" || item.type === "json_object") {
    try {
      return JSON.parse(item.value);
    } catch {
      return null;
    }
  }
  return item.value;
}

function Row({ children, last }) {
  return (
    <div
      className="py-3"
      style={{ borderBottom: last ? "none" : `1px solid ${C.line}` }}>
      {children}
    </div>
  );
}

export function SystemConfigEditor() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [dirty, setDirty] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [raw, setRaw] = useState({}); // id -> bool (mode JSON)
  const [rawText, setRawText] = useState({}); // id -> string
  const [newTag, setNewTag] = useState({}); // id -> string

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const data = await api.getSystemConfig();
      setItems(data || []);
      const d = {};
      (data || []).forEach((it) => {
        d[it.id] = parseValue(it);
      });
      setDrafts(d);
      setDirty({});
      setRaw({});
      setRawText({});
    } catch (e) {
      console.error("Failed to load system config:", e);
      showError("Gagal memuat konfigurasi sistem");
    }
    setLoading(false);
  }

  function setDraft(id, value) {
    setDrafts((prev) => ({ ...prev, [id]: value }));
    setDirty((prev) => ({ ...prev, [id]: true }));
  }

  async function save(item) {
    setSavingId(item.id);
    try {
      let payload = drafts[item.id];
      if (raw[item.id]) {
        const text = rawText[item.id] ?? "";
        try {
          payload = JSON.parse(text);
        } catch {
          setSavingId(null);
          return showError("JSON tidak valid — periksa tanda kutip dan koma.");
        }
      }
      await api.updateSystemConfig(item.id, payload);
      showSuccess(`"${item.label}" disimpan`);
      await load();
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    }
    setSavingId(null);
  }

  function reset(item) {
    setDrafts((prev) => ({ ...prev, [item.id]: parseValue(item) }));
    setDirty((prev) => ({ ...prev, [item.id]: false }));
    setRaw((prev) => ({ ...prev, [item.id]: false }));
  }

  function toggleRaw(item) {
    const next = !raw[item.id];
    setRaw((prev) => ({ ...prev, [item.id]: next }));
    if (next) {
      setRawText((prev) => ({
        ...prev,
        [item.id]: JSON.stringify(drafts[item.id], null, 2),
      }));
    }
  }

  /* ----------------------------- editor per tipe ---------------------------- */

  function renderEditor(item) {
    const value = drafts[item.id];

    if (raw[item.id]) {
      return (
        <textarea
          value={rawText[item.id] ?? ""}
          onChange={(e) => {
            setRawText((prev) => ({ ...prev, [item.id]: e.target.value }));
            setDirty((prev) => ({ ...prev, [item.id]: true }));
          }}
          rows={7}
          spellCheck={false}
          className="ui-input"
          style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, lineHeight: 1.6 }}
        />
      );
    }

    // ---- daftar objek (label + kode + warna) ----
    if (Array.isArray(value) && isObjectList(value)) {
      return (
        <div className="space-y-1.5">
          <div
            className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wide"
            style={{ color: C.mute }}>
            <span style={{ width: 30 }}>Warna</span>
            <span style={{ width: 190 }}>Nama yang dilihat user</span>
            <span style={{ width: 130 }}>Kode sistem</span>
          </div>
          {value.map((row, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-1.5">
              <input
                type="color"
                value={row.color || FALLBACK_COLOR}
                onChange={(e) => {
                  const next = [...value];
                  next[idx] = { ...row, color: e.target.value };
                  setDraft(item.id, next);
                }}
                className="h-[26px] w-[30px] cursor-pointer rounded border"
                style={{ borderColor: C.line, background: C.card, padding: 1 }}
                title="Warna"
              />
              <input
                value={row.label || ""}
                onChange={(e) => {
                  const next = [...value];
                  next[idx] = { ...row, label: e.target.value };
                  setDraft(item.id, next);
                }}
                placeholder="Label yang dilihat user"
                className="ui-input"
                style={{ width: 190, padding: "5px 8px", fontSize: 11.5 }}
              />
              <input
                value={row.value || ""}
                onChange={(e) => {
                  const next = [...value];
                  next[idx] = { ...row, value: e.target.value };
                  setDraft(item.id, next);
                }}
                placeholder="kode"
                className="ui-input"
                style={{
                  width: 130,
                  padding: "5px 8px",
                  fontSize: 11.5,
                  fontFamily: "ui-monospace, monospace",
                }}
              />
              <button
                onClick={() => setDraft(item.id, value.filter((_, i) => i !== idx))}
                className="grid h-[26px] w-[26px] place-items-center rounded-md"
                style={{ background: C.red + "14", color: C.red }}
                title="Hapus">
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          <button
            onClick={() =>
              setDraft(item.id, [
                ...value,
                { value: "", label: "", color: FALLBACK_COLOR },
              ])
            }
            className="ui-btn ui-btn-secondary ui-btn-sm">
            <Plus size={12} />
            Tambah status
          </button>
        </div>
      );
    }

    // ---- daftar teks ----
    if (Array.isArray(value)) {
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          {value.map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              className="inline-flex items-center gap-1.5 rounded-full px-2 py-[3px] text-[11px] font-semibold"
              style={{ background: C.flame + "14", color: C.flame }}>
              {String(tag)}
              <button
                onClick={() => setDraft(item.id, value.filter((_, i) => i !== idx))}
                className="grid h-[15px] w-[15px] place-items-center rounded-full text-[10px] leading-none transition-colors"
                style={{ background: "rgba(0,0,0,.10)" }}
                title={`Hapus "${tag}"`}>
                ✕
              </button>
            </span>
          ))}
          <input
            value={newTag[item.id] || ""}
            onChange={(e) => setNewTag((p) => ({ ...p, [item.id]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newTag[item.id]?.trim()) {
                e.preventDefault();
                setDraft(item.id, [...value, newTag[item.id].trim()]);
                setNewTag((p) => ({ ...p, [item.id]: "" }));
              }
            }}
            placeholder="Tambah item…"
            className="ui-input"
            style={{ width: 180, padding: "5px 9px", fontSize: 11.5 }}
          />
          <button
            onClick={() => {
              const v = (newTag[item.id] || "").trim();
              if (!v) return;
              setDraft(item.id, [...value, v]);
              setNewTag((p) => ({ ...p, [item.id]: "" }));
            }}
            className="ui-btn ui-btn-secondary ui-btn-sm"
            title="Tambah item">
            <Plus size={12} />
          </button>
        </div>
      );
    }

    // ---- angka ----
    if (item.type === "number") {
      return (
        <div className="flex items-center gap-2">
          <input
            type="number"
            step="0.1"
            value={value ?? ""}
            onChange={(e) => setDraft(item.id, e.target.value)}
            className="ui-input num"
            style={{ width: 130, padding: "5px 9px" }}
          />
          <span className="text-[11px]" style={{ color: C.mute }}>
            persen
          </span>
        </div>
      );
    }

    // ---- teks ----
    return (
      <input
        value={value ?? ""}
        onChange={(e) => setDraft(item.id, e.target.value)}
        className="ui-input"
        style={{ padding: "5px 9px" }}
      />
    );
  }

  /* --------------------------------- render -------------------------------- */

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <div key={i} className="ui-card" style={{ height: 140 }} />
        ))}
      </div>
    );
  }

  const categories = [...new Set(items.map((i) => i.category))];

  return (
    <div className="space-y-3">
      {/* Penjelasan singkat */}
      <div
        className="flex items-start gap-2.5 rounded-ui border px-3.5 py-3"
        style={{ background: C.blue + "10", borderColor: C.blue + "30" }}>
        <Info size={14} style={{ color: C.blue, marginTop: 1, flexShrink: 0 }} />
        <div className="text-[11.5px] leading-relaxed" style={{ color: C.text }}>
          Isi di bawah mengatur <b>pilihan yang muncul di form OKR</b>. Perubahan langsung terlihat
          setelah disimpan. Tidak perlu mengerti JSON — gunakan tombol tambah/hapus. Tombol{" "}
          <b>JSON</b> hanya untuk pengguna teknis.
        </div>
      </div>

      {categories.includes("perdin") && (
        <PerdinConfigEditor
          items={items.filter((i) => i.category === "perdin")}
          onSave={async (item, nilai) => {
            await api.updateSystemConfig(item.id, nilai);
            await load();
          }}
        />
      )}

      {categories.filter((c) => c !== "perdin").map((category) => {
        const meta = CATEGORY_META[category] || { title: category, desc: "" };
        const rows = items.filter((i) => i.category === category);

        return (
          <div key={category} className="ui-card" style={{ padding: 16 }}>
            <div className="mb-1">
              <div className="ui-card-title">{meta.title}</div>
              {meta.desc && <div className="ui-card-sub">{meta.desc}</div>}
            </div>

            {rows.map((item, idx) => {
              const isRaw = !!raw[item.id];
              const canRaw =
                item.type === "json_array" || item.type === "json_object";
              return (
                <Row key={item.id} last={idx === rows.length - 1}>
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12px] font-bold" style={{ color: C.text }}>
                          {item.label}
                        </span>
                        <span
                          className="rounded px-1.5 py-[1px] text-[9px] font-bold uppercase"
                          style={{ background: C.paper, color: C.mute }}>
                          {item.type === "number"
                            ? "angka"
                            : item.type === "json_object"
                            ? "objek"
                            : item.type === "json_array"
                            ? "daftar"
                            : "teks"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10.5px]" style={{ color: C.mute }}>
                        {HINTS[item.key] || item.description || ""}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {canRaw && (
                        <button
                          onClick={() => toggleRaw(item)}
                          className="grid h-7 w-7 place-items-center rounded-md"
                          style={{ color: isRaw ? C.flame : C.mute, background: isRaw ? C.flame + "14" : "transparent" }}
                          title={
                            isRaw
                              ? "Kembali ke editor ramah"
                              : "Mode JSON — khusus pengguna teknis"
                          }>
                          <Code2 size={13} />
                        </button>
                      )}
                      {dirty[item.id] && (
                        <button
                          onClick={() => reset(item)}
                          className="ui-btn ui-btn-ghost ui-btn-sm"
                          title="Batalkan perubahan">
                          <RotateCcw size={12} />
                        </button>
                      )}
                      <button
                        onClick={() => save(item)}
                        disabled={!dirty[item.id] || savingId === item.id}
                        className={`ui-btn ui-btn-sm ${
                          dirty[item.id] ? "ui-btn-primary" : "ui-btn-secondary"
                        }`}>
                        <Save size={12} />
                        {savingId === item.id ? "Menyimpan…" : "Simpan"}
                      </button>
                    </div>
                  </div>

                  {renderEditor(item)}

                  {dirty[item.id] && (
                    <div
                      className="mt-2 flex items-center gap-1.5 text-[10.5px] font-semibold"
                      style={{ color: C.yellow }}>
                      <AlertTriangle size={11} />
                      Ada perubahan belum disimpan
                    </div>
                  )}
                </Row>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
