import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { C } from "../constants.js";
import { daftarChecklist } from "../ui/monitoring.js";

/**
 * Editor checklist untuk Master OKR (klasik) — sama dengan pola di OKR
 * Monitoring: tambah item, centang, ubah teks, hapus. Bukan textarea
 * "satu item per baris".
 */
export function ChecklistEditor({ items, onChange }) {
  const list = daftarChecklist({ checklist: items });
  const ubah = (next) => onChange(next);
  const selesai = list.filter((x) => x && x.done).length;

  const tambah = () =>
    ubah([
      ...list,
      {
        id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        label: "",
        done: false,
      },
    ]);

  return (
    <div>
      <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
        Daftar item ({selesai}/{list.length} selesai)
      </label>

      <div className="space-y-2">
        {list.map((item, idx) => (
          <div key={item.id || idx} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={!!item.done}
              onChange={(e) =>
                ubah(list.map((x, i) => (i === idx ? { ...x, done: e.target.checked } : x)))
              }
              style={{ width: 16, height: 16, accentColor: C.flame, cursor: "pointer", flexShrink: 0 }}
            />
            <input
              value={item.label || ""}
              onChange={(e) =>
                ubah(list.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
              }
              placeholder={`Item ${idx + 1}`}
              className="ui-input"
              style={{
                flex: 1,
                minWidth: 0,
                height: 34,
                textDecoration: item.done ? "line-through" : "none",
                opacity: item.done ? 0.65 : 1,
              }}
            />
            <button
              type="button"
              onClick={() => ubah(list.filter((_, i) => i !== idx))}
              title="Hapus item"
              className="rounded p-1 hover:bg-red-50"
              style={{ border: `1px solid ${C.line}`, color: C.red, flexShrink: 0 }}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={tambah}
        className="mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
        style={{ border: `1px solid ${C.line}`, color: C.flame, background: C.card }}>
        <Plus size={13} /> Tambah item
      </button>
    </div>
  );
}
