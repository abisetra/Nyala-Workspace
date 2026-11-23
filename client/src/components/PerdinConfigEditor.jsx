import React, { useEffect, useMemo, useState } from "react";
import { Save, Plus, Trash2, CalendarDays, Utensils, ShieldCheck, Info } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Button, Input } from "./UI.jsx";
import { api } from "../api.js";
import { showError, showSuccess } from "../utils/alert.js";

/**
 * Editor khusus konfigurasi modul Perjalanan Dinas (kategori `perdin`).
 * Dipasang di atas editor generik pada halaman Konfigurasi Sistem.
 *
 * Nilai yang diatur di sini: tarif uang makan (area × level), hari libur,
 * SLA per tahap, dan sakelar kebijakan approval.
 */
export function PerdinConfigEditor({ items, onSave }) {
  const peta = useMemo(() => Object.fromEntries((items || []).map((it) => [it.key, it])), [items]);
  const [meal, setMeal] = useState({});
  const [holidays, setHolidays] = useState([]);
  const [sla, setSla] = useState({});
  const [kebijakan, setKebijakan] = useState({ vp_project_required: true, skip_vp_if_pic_is_vp: true, allow_record_on_behalf: false });
  const [material, setMaterial] = useState(10);
  const [tanggalBaru, setTanggalBaru] = useState("");
  const [menyimpan, setMenyimpan] = useState(null);
  const [approver, setApprover] = useState([]);

  useEffect(() => {
    const baca = (key, fallback) => {
      const it = peta[key];
      if (!it) return fallback;
      try {
        return typeof it.value === "string" ? JSON.parse(it.value) : it.value;
      } catch {
        return fallback;
      }
    };
    setMeal(baca("meal_rates", {}));
    setHolidays(Array.isArray(baca("holidays", [])) ? baca("holidays", []) : []);
    setSla(baca("sla_days", {}));
    setKebijakan({
      vp_project_required: String(peta.vp_project_required?.value ?? "true") !== "false",
      skip_vp_if_pic_is_vp: String(peta.skip_vp_if_pic_is_vp?.value ?? "true") !== "false",
      allow_record_on_behalf: String(peta.allow_record_on_behalf?.value ?? "false") === "true",
    });
    setMaterial(Number(peta.material_change_pct?.value ?? 10));
  }, [peta]);

  useEffect(() => {
    const daftar = peta.final_approver_ids;
    if (!daftar) return;
    let ids = [];
    try {
      ids = JSON.parse(daftar.value);
    } catch {
      ids = [];
    }
    if (!Array.isArray(ids) || ids.length === 0) return setApprover([]);
    api
      .members()
      .then((rows) => setApprover(rows.filter((m) => ids.includes(m.id)).map((m) => m.name)))
      .catch(() => setApprover([]));
  }, [peta]);

  async function simpan(key, nilai) {
    const item = peta[key];
    if (!item) return showError(`Konfigurasi "${key}" tidak ditemukan`);
    setMenyimpan(key);
    try {
      await onSave(item, nilai);
      showSuccess(`"${item.label}" disimpan`);
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    }
    setMenyimpan(null);
  }

  const area = Object.keys(meal || {});
  const level = ["Staff", "Manager", "Vice President", "Direksi"];

  return (
    <div className="space-y-4 rounded-xl p-4" style={{ background: C.card, border: `1px solid ${C.line}` }}>
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
          <Utensils size={15} /> Perjalanan Dinas
        </div>
        <p className="mt-1 text-xs" style={{ color: C.mute }}>
          Tarif uang makan, hari libur (dipakai hitung SLA &amp; peringatan tanggal), dan kebijakan approval.
        </p>
      </div>

      {/* Tarif uang makan */}
      <div>
        <div className="mb-2 text-xs font-semibold" style={{ color: C.mute }}>
          Tarif uang makan (Rp per makan)
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead>
              <tr style={{ color: C.mute }}>
                <th className="px-2 py-1 text-left text-xs">Area</th>
                {level.map((l) => (
                  <th key={l} className="px-2 py-1 text-left text-xs">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {area.map((a) => (
                <tr key={a}>
                  <td className="px-2 py-1" style={{ color: C.text }}>
                    {a}
                  </td>
                  {level.map((l) => (
                    <td key={l} className="px-2 py-1">
                      <input
                        type="number"
                        className="ui-input"
                        style={{ width: 110 }}
                        value={meal[a]?.[l] ?? 0}
                        onChange={(e) =>
                          setMeal((m) => ({ ...m, [a]: { ...m[a], [l]: Math.max(0, Math.round(Number(e.target.value) || 0)) } }))
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-2">
          <Button disabled={menyimpan === "meal_rates"} onClick={() => simpan("meal_rates", meal)}>
            <Save size={13} className="mr-1" /> Simpan tarif
          </Button>
        </div>
      </div>

      {/* Hari libur */}
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold" style={{ color: C.mute }}>
          <CalendarDays size={13} /> Hari libur (SLA &amp; peringatan tanggal)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            className="ui-input"
            style={{ width: 170 }}
            value={tanggalBaru}
            onChange={(e) => setTanggalBaru(e.target.value)}
          />
          <Button
            variant="secondary"
            disabled={!tanggalBaru}
            onClick={() => {
              if (!tanggalBaru || holidays.includes(tanggalBaru)) return;
              setHolidays((h) => [...h, tanggalBaru].sort());
              setTanggalBaru("");
            }}>
            <Plus size={13} className="mr-1" /> Tambah
          </Button>
          <Button disabled={menyimpan === "holidays"} onClick={() => simpan("holidays", holidays)}>
            <Save size={13} className="mr-1" /> Simpan libur
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {holidays.length === 0 ? (
            <span className="text-xs" style={{ color: C.mute }}>
              Belum ada hari libur.
            </span>
          ) : (
            holidays.map((h) => (
              <span
                key={h}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs"
                style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
                {h}
                <button onClick={() => setHolidays((list) => list.filter((x) => x !== h))} title="Hapus">
                  <Trash2 size={11} style={{ color: C.mute }} />
                </button>
              </span>
            ))
          )}
        </div>
      </div>

      {/* SLA & kebijakan */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-2 text-xs font-semibold" style={{ color: C.mute }}>
            SLA per tahap (hari kerja)
          </div>
          <div className="space-y-1.5">
            {[
              ["pic_confirm", "Konfirmasi PIC"],
              ["hcga_review", "Verifikasi HCGA"],
              ["vp_review", "Persetujuan VP"],
              ["director_review", "Persetujuan akhir"],
            ].map(([k, label]) => (
              <div key={k} className="flex items-center gap-2">
                <span className="text-xs" style={{ color: C.text, width: 130 }}>
                  {label}
                </span>
                <input
                  type="number"
                  className="ui-input"
                  style={{ width: 80 }}
                  value={sla[k] ?? 0}
                  onChange={(e) => setSla((s) => ({ ...s, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))}
                />
              </div>
            ))}
          </div>
          <div className="mt-2">
            <Button variant="secondary" disabled={menyimpan === "sla_days"} onClick={() => simpan("sla_days", sla)}>
              <Save size={13} className="mr-1" /> Simpan SLA
            </Button>
          </div>
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold" style={{ color: C.mute }}>
            Kebijakan approval
          </div>
          <label className="flex items-start gap-2 text-sm" style={{ color: C.text }}>
            <input
              type="checkbox"
              className="mt-1"
              checked={kebijakan.vp_project_required}
              onChange={(e) => setKebijakan((k) => ({ ...k, vp_project_required: e.target.checked }))}
            />
            <span>
              VP project wajib diisi saat submit
              <span className="block text-xs" style={{ color: C.mute }}>
                Bila dimatikan, tahap VP bisa dilewati.
              </span>
            </span>
          </label>
          <label className="mt-2 flex items-start gap-2 text-sm" style={{ color: C.text }}>
            <input
              type="checkbox"
              className="mt-1"
              checked={kebijakan.skip_vp_if_pic_is_vp}
              onChange={(e) => setKebijakan((k) => ({ ...k, skip_vp_if_pic_is_vp: e.target.checked }))}
            />
            <span>
              Lewati tahap VP bila PIC = VP project
              <span className="block text-xs" style={{ color: C.mute }}>
                Menghindari persetujuan diri sendiri.
              </span>
            </span>
          </label>
          <label className="mt-2 flex items-start gap-2 text-sm" style={{ color: C.text }}>
            <input
              type="checkbox"
              className="mt-1"
              checked={kebijakan.allow_record_on_behalf}
              onChange={(e) => setKebijakan((k) => ({ ...k, allow_record_on_behalf: e.target.checked }))}
            />
            <span>
              Izinkan Record Approval on Behalf
              <span className="block text-xs" style={{ color: C.mute }}>
                Mencatat keputusan pihak lain dengan bukti tertulis. Aktifkan setelah disahkan manajemen.
              </span>
            </span>
          </label>

          <div className="mt-3 flex items-center gap-2">
            <span className="text-xs" style={{ color: C.text }}>
              Ambang perubahan material (%)
            </span>
            <input
              type="number"
              className="ui-input"
              style={{ width: 80 }}
              value={material}
              onChange={(e) => setMaterial(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              disabled={menyimpan === "kebijakan"}
              onClick={async () => {
                setMenyimpan("kebijakan");
                try {
                  if (peta.vp_project_required) await onSave(peta.vp_project_required, String(kebijakan.vp_project_required));
                  if (peta.skip_vp_if_pic_is_vp) await onSave(peta.skip_vp_if_pic_is_vp, String(kebijakan.skip_vp_if_pic_is_vp));
                  if (peta.allow_record_on_behalf) await onSave(peta.allow_record_on_behalf, String(kebijakan.allow_record_on_behalf));
                  if (peta.material_change_pct) await onSave(peta.material_change_pct, String(material));
                  showSuccess("Kebijakan approval disimpan");
                } catch (e) {
                  showError("Gagal menyimpan: " + e.message);
                }
                setMenyimpan(null);
              }}>
              <Save size={13} className="mr-1" /> Simpan kebijakan
            </Button>
          </div>
        </div>
      </div>

      {/* Approver final (read-only di sini) */}
      <div className="rounded-lg p-3 text-xs" style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
        <div className="flex items-center gap-1.5 font-semibold" style={{ color: C.text }}>
          <ShieldCheck size={13} /> Approver final
        </div>
        <div className="mt-1">
          {approver.length ? approver.join(", ") : "Belum ada — atur lewat Pengaturan → Anggota & Tim → Edit anggota."}
        </div>
        <div className="mt-1 flex items-center gap-1">
          <Info size={11} /> Peran HR, Finance, dan approver final diatur per anggota agar tercatat di Activity Log.
        </div>
      </div>
    </div>
  );
}
