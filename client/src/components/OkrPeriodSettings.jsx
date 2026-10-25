import React, { useState, useEffect } from "react";
import {
  Calendar, CalendarPlus, Lock, Unlock, Eye, EyeOff, Save, Plus, Info, CheckCircle2, XCircle,
} from "lucide-react";
import { C } from "../constants.js";
import { showSuccess, showError, showWarning } from "../utils/alert.js";
import { api } from "../api.js";

// ============================================================================
// Pengaturan Periode OKR
//
// Menggabungkan tiga hal yang sebelumnya tersebar:
//  1. Periode aktif (bulanan)
//  2. Periode restrukturisasi — sekarang GLOBAL, sama untuk semua periode.
//     Hanya membatasi penambahan/penghapusan Objective; mengisi result KR bebas.
//  3. Pembuatan periode bulanan & tahunan (dulu hanya ada di halaman Master OKR).
// ============================================================================

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const pad = (n) => String(n).padStart(2, "0");

function rangeFor(year, monthIndex) {
  const y = Number(year);
  const m = Number(monthIndex); // 0-11
  const start = `${y}-${pad(m + 1)}-01`;
  const lastDay = new Date(y, m + 1, 0).getDate();
  const due = `${y}-${pad(m + 1)}-${pad(lastDay)}`;
  return { start, due };
}

const MONTH_SHORT = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Ags","Sep","Okt","Nov","Des"];

function fmtDate(iso) {
  if (!iso) return "belum diatur";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return String(iso);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

function fmtRange(start, due) {
  if (!start || !due) return "-";
  return `${fmtDate(start)} – ${fmtDate(due)}`;
}

function SectionCard({ title, description, icon, children, aside }) {
  return (
    <div className="ui-card" style={{ padding: 16 }}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {icon && (
            <span
              className="mt-[1px] grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg"
              style={{ background: C.flame + "16", color: C.flame }}>
              {icon}
            </span>
          )}
          <div>
            <div className="ui-card-title">{title}</div>
            {description && <div className="ui-card-sub">{description}</div>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

export function OkrPeriodSettings() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const [periods, setPeriods] = useState([]);
  const [yearlyPeriods, setYearlyPeriods] = useState([]);
  const [activePeriod, setActivePeriod] = useState(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");

  const [restructure, setRestructure] = useState({
    start: "",
    end: "",
    isActive: false,
  });

  const now = new Date();
  const [createType, setCreateType] = useState("monthly"); // monthly | yearly
  const [newPeriod, setNewPeriod] = useState(() => {
    const { start, due } = rangeFor(now.getFullYear(), now.getMonth());
    return { year: now.getFullYear(), month: now.getMonth(), start, due };
  });
  const [newYearly, setNewYearly] = useState(() => ({
    year: now.getFullYear(),
    start: `${now.getFullYear()}-01-01`,
    due: `${now.getFullYear()}-12-31`,
  }));

  const [revenueEdit, setRevenueEdit] = useState({ id: null, value: "" });

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const [active, monthly, yearly, status, settings] = await Promise.all([
        api.getActiveOKRPeriod().catch(() => null),
        api.getPeriods({ show_hidden: true }).catch(() => []),
        api.getYearlyPeriods().catch(() => []),
        api.getRestructureStatus().catch(() => null),
        api.getAllSettings().catch(() => ({})),
      ]);

      setActivePeriod(active);
      setPeriods(monthly || []);
      setYearlyPeriods(yearly || []);
      setSelectedPeriodId(active?.id || monthly?.[0]?.id || "");
      setRestructure({
        start: status?.restructure_start_date || settings?.okr_restructure_start || "",
        end: status?.restructure_end_date || settings?.okr_restructure_end || "",
        isActive: !!status?.isRestructurePeriod,
      });
    } catch (e) {
      console.error("Failed to load period settings:", e);
      showError("Gagal memuat pengaturan periode");
    }
    setLoading(false);
  }

  async function saveActivePeriod() {
    if (!selectedPeriodId) return showWarning("Pilih periode terlebih dahulu");
    setBusy("active");
    try {
      await api.setActiveOKRPeriod(selectedPeriodId);
      showSuccess("Periode OKR aktif disimpan");
      await load();
    } catch (e) {
      showError("Gagal menyimpan periode: " + e.message);
    }
    setBusy("");
  }

  async function saveRestructure() {
    if (restructure.start && restructure.end && restructure.start > restructure.end) {
      return showWarning("Tanggal mulai tidak boleh melebihi tanggal selesai");
    }
    setBusy("restructure");
    try {
      await api.setSetting("okr_restructure_start", restructure.start || "");
      await api.setSetting("okr_restructure_end", restructure.end || "");
      showSuccess("Periode restrukturisasi disimpan");
      await load();
    } catch (e) {
      showError("Gagal menyimpan periode restrukturisasi: " + e.message);
    }
    setBusy("");
  }

  async function createPeriod() {
    setBusy("create");
    try {
      if (createType === "monthly") {
        const year = Number(newPeriod.year);
        const monthIndex = Number(newPeriod.month);
        await api.createPeriod({
          name: `${MONTHS[monthIndex]} ${year}`,
          month: MONTHS[monthIndex],
          year,
          start_date: newPeriod.start,
          due_date: newPeriod.due,
        });
        showSuccess(`Periode ${MONTHS[monthIndex]} ${year} dibuat`);
      } else {
        const year = Number(newYearly.year);
        await api.createYearlyPeriod({
          name: `Tahun ${year}`,
          year,
          start_date: newYearly.start,
          due_date: newYearly.due,
        });
        showSuccess(`Periode tahunan ${year} dibuat`);
      }
      await load();
    } catch (e) {
      showError("Gagal membuat periode: " + e.message);
    }
    setBusy("");
  }

  async function toggleHidden(period) {
    try {
      await api.updatePeriod(period.id, { is_hidden: period.is_hidden ? 0 : 1 });
      await load();
    } catch (e) {
      showError("Gagal mengubah visibilitas: " + e.message);
    }
  }

  async function saveRevenue(periodId) {
    try {
      await api.updatePeriod(periodId, { revenue_target: Number(revenueEdit.value) || 0 });
      setRevenueEdit({ id: null, value: "" });
      await load();
      showSuccess("Revenue target disimpan");
    } catch (e) {
      showError("Gagal menyimpan revenue: " + e.message);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="ui-card" style={{ height: 96 }} />
        ))}
      </div>
    );
  }

  const monthlyRange = rangeFor(newPeriod.year, newPeriod.month);

  return (
    <div className="space-y-3">
      {/* ---------------------------- PERIODE AKTIF --------------------------- */}
      <SectionCard
        icon={<Calendar size={14} />}
        title="Periode OKR Aktif"
        description="Menentukan periode yang dipakai di Dashboard dan Monitoring."
        aside={
          activePeriod ? (
            <span
              className="rounded-full px-2 py-[3px] text-[10.5px] font-bold"
              style={{ background: C.green + "18", color: C.green }}>
              {activePeriod.name}
            </span>
          ) : null
        }>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[260px] flex-1">
            <label className="ui-label">Pilih periode bulanan</label>
            <select
              value={selectedPeriodId}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="ui-input">
              {periods.length === 0 && <option value="">Belum ada periode</option>}
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {fmtRange(p.start_date, p.due_date)}{p.is_hidden ? " · disembunyikan" : ""}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={saveActivePeriod}
            disabled={busy === "active"}
            className="ui-btn ui-btn-primary">
            <Save size={13} />
            {busy === "active" ? "Menyimpan…" : "Jadikan Aktif"}
          </button>
        </div>
      </SectionCard>

      {/* ------------------------- PERIODE RESTRUKTURISASI -------------------- */}
      <SectionCard
        icon={<Lock size={14} />}
        title="Periode Restrukturisasi"
        description="Berlaku untuk semua periode — tidak lagi diatur per bulan."
        aside={
          <span
            className="flex items-center gap-1.5 rounded-full px-2 py-[3px] text-[10.5px] font-bold"
            style={
              restructure.isActive
                ? { background: C.green + "18", color: C.green }
                : { background: C.paper, color: C.mute }
            }>
            {restructure.isActive ? <Unlock size={10} /> : <Lock size={10} />}
            {restructure.isActive ? "Sedang berlangsung" : "Tidak aktif"}
          </span>
        }>
        <div className="mb-3 flex items-start gap-2 rounded-ui px-3 py-2" style={{ background: C.paper }}>
          <Info size={13} style={{ color: C.blue, marginTop: 2, flexShrink: 0 }} />
          <p className="text-[11.5px] leading-relaxed" style={{ color: C.text }}>
            Periode ini <b>hanya</b> mengatur penambahan dan penghapusan{" "}
            <b>Objective</b>. Mengisi atau mengubah <b>Qty Result & Monitoring</b> pada Key Result{" "}
            <b>tidak dibatasi</b> tanggal ini.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="ui-label">Mulai</label>
            <input
              type="date"
              value={restructure.start}
              onChange={(e) => setRestructure({ ...restructure, start: e.target.value })}
              className="ui-input"
              style={{ width: 172 }}
            />
            <div className="mt-1 text-[11px] font-semibold" style={{ color: C.text, opacity: 0.72 }}>
              {fmtDate(restructure.start)}
            </div>
          </div>
          <div>
            <label className="ui-label">Selesai</label>
            <input
              type="date"
              value={restructure.end}
              onChange={(e) => setRestructure({ ...restructure, end: e.target.value })}
              className="ui-input"
              style={{ width: 172 }}
            />
            <div className="mt-1 text-[11px] font-semibold" style={{ color: C.text, opacity: 0.72 }}>
              {fmtDate(restructure.end)}
            </div>
          </div>
          <button
            onClick={saveRestructure}
            disabled={busy === "restructure" || (!restructure.start && !restructure.end)}
            className="ui-btn ui-btn-primary">
            <Save size={13} />
            {busy === "restructure" ? "Menyimpan…" : "Simpan"}
          </button>
          {(restructure.start || restructure.end) && (
            <button
              onClick={() => setRestructure({ start: "", end: "", isActive: false })}
              className="ui-btn ui-btn-ghost"
              title="Kosongkan tanggal">
              Reset
            </button>
          )}
        </div>

        <div className="mt-2 text-[10.5px]" style={{ color: C.mute }}>
          {restructure.isActive
            ? "Objective boleh ditambah/dihapus selama rentang ini."
            : "Di luar rentang ini, hanya admin yang bisa menambah/menghapus Objective."}
        </div>
      </SectionCard>

      {/* ----------------------------- TAMBAH PERIODE ------------------------ */}
      <SectionCard
        icon={<CalendarPlus size={14} />}
        title="Tambah Periode"
        description="Buat periode bulanan atau tahunan baru tanpa pindah halaman."
        aside={
          <div
            className="flex items-center rounded-ui border p-[2px]"
            style={{ background: C.paper, borderColor: C.line }}>
            {[
              { id: "monthly", label: "Bulanan" },
              { id: "yearly", label: "Tahunan" },
            ].map((opt) => {
              const on = createType === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => setCreateType(opt.id)}
                  className="rounded-[7px] px-2.5 py-[4px] text-[11px] font-semibold transition-all"
                  style={
                    on
                      ? { background: C.card, color: C.text, boxShadow: "var(--sd-1)" }
                      : { color: C.mute }
                  }>
                  {opt.label}
                </button>
              );
            })}
          </div>
        }>
        {createType === "monthly" ? (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="ui-label">Tahun</label>
              <input
                type="number"
                value={newPeriod.year}
                onChange={(e) => {
                  const year = Number(e.target.value);
                  const r = rangeFor(year, newPeriod.month);
                  setNewPeriod({ ...newPeriod, year, start: r.start, due: r.due });
                }}
                className="ui-input num"
                style={{ width: 100, height: 34 }}
              />
            </div>
            <div>
              <label className="ui-label">Bulan</label>
              <select
                value={newPeriod.month}
                onChange={(e) => {
                  const month = Number(e.target.value);
                  const r = rangeFor(newPeriod.year, month);
                  setNewPeriod({ ...newPeriod, month, start: r.start, due: r.due });
                }}
                className="ui-input"
                style={{ width: 150, height: 34, paddingTop: 0, paddingBottom: 0 }}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="ui-label">Mulai</label>
              <input
                type="date"
                value={newPeriod.start}
                onChange={(e) => setNewPeriod({ ...newPeriod, start: e.target.value })}
                className="ui-input"
                style={{ width: 168 }}
              />
            </div>
            <div>
              <label className="ui-label">Penutupan</label>
              <input
                type="date"
                value={newPeriod.due}
                onChange={(e) => setNewPeriod({ ...newPeriod, due: e.target.value })}
                className="ui-input"
                style={{ width: 168 }}
              />
            </div>
            <button onClick={createPeriod} disabled={busy === "create"} className="ui-btn ui-btn-primary">
              <Plus size={13} />
              {busy === "create" ? "Membuat…" : `Tambah ${MONTHS[newPeriod.month]} ${newPeriod.year}`}
            </button>
            <div className="w-full text-[10.5px]" style={{ color: C.mute }}>
              Rentang otomatis: {monthlyRange.start} — {monthlyRange.due} (bisa diubah manual)
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="ui-label">Tahun</label>
              <input
                type="number"
                value={newYearly.year}
                onChange={(e) => {
                  const year = Number(e.target.value);
                  setNewYearly({
                    year,
                    start: `${year}-01-01`,
                    due: `${year}-12-31`,
                  });
                }}
                className="ui-input num"
                style={{ width: 100 }}
              />
            </div>
            <div>
              <label className="ui-label">Mulai</label>
              <input
                type="date"
                value={newYearly.start}
                onChange={(e) => setNewYearly({ ...newYearly, start: e.target.value })}
                className="ui-input"
                style={{ width: 168 }}
              />
            </div>
            <div>
              <label className="ui-label">Penutupan</label>
              <input
                type="date"
                value={newYearly.due}
                onChange={(e) => setNewYearly({ ...newYearly, due: e.target.value })}
                className="ui-input"
                style={{ width: 168 }}
              />
            </div>
            <button onClick={createPeriod} disabled={busy === "create"} className="ui-btn ui-btn-primary">
              <Plus size={13} />
              {busy === "create" ? "Membuat…" : `Tambah Tahun ${newYearly.year}`}
            </button>
          </div>
        )}
      </SectionCard>

      {/* ----------------------------- DAFTAR PERIODE ------------------------ */}
      <SectionCard
        icon={<Eye size={14} />}
        title="Daftar Periode"
        description="Sembunyikan periode yang tidak dipakai agar dropdown tetap ringkas."
        aside={
          <span className="text-[10.5px] font-semibold" style={{ color: C.mute }}>
            {periods.length} periode bulanan · {yearlyPeriods.length} periode tahunan
          </span>
        }>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th className="ui-th">Periode</th>
                <th className="ui-th">Rentang</th>
                <th className="ui-th" style={{ width: 150 }}>Revenue target</th>
                <th className="ui-th" style={{ width: 110 }}>Status</th>
                <th className="ui-th" style={{ width: 110, textAlign: "right" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...periods.map((p) => ({ ...p, kind: "monthly" })),
                ...yearlyPeriods.map((p) => ({ ...p, kind: "yearly" })),
              ].map((p) => {
                const isActive = p.status === "active" && p.id === activePeriod?.id;
                return (
                  <tr key={p.id} className="ui-row">
                    <td className="ui-td">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold" style={{ color: C.text }}>
                          {p.name}
                        </span>
                        <span
                          className="rounded px-1.5 py-[1px] text-[9px] font-bold uppercase"
                          style={{ background: C.paper, color: C.mute }}>
                          {p.kind === "monthly" ? "bulan" : "tahun"}
                        </span>
                      </div>
                    </td>
                    <td className="ui-td" style={{ fontSize: 11 }}>
                      {fmtRange(p.start_date, p.due_date)}
                    </td>
                    <td className="ui-td">
                      {p.kind === "monthly" ? (
                        revenueEdit.id === p.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              value={revenueEdit.value}
                              onChange={(e) => setRevenueEdit({ id: p.id, value: e.target.value })}
                              className="ui-input num"
                              style={{ width: 100, padding: "4px 6px", fontSize: 11 }}
                              autoFocus
                            />
                            <button
                              onClick={() => saveRevenue(p.id)}
                              className="grid h-6 w-6 place-items-center rounded"
                              style={{ background: C.green + "18", color: C.green }}>
                              <CheckCircle2 size={12} />
                            </button>
                            <button
                              onClick={() => setRevenueEdit({ id: null, value: "" })}
                              className="grid h-6 w-6 place-items-center rounded"
                              style={{ background: C.red + "18", color: C.red }}>
                              <XCircle size={12} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() =>
                              setRevenueEdit({ id: p.id, value: String(p.revenue_target || 0) })
                            }
                            className="num text-[11.5px] font-semibold"
                            style={{ color: p.revenue_target ? C.text : C.mute }}>
                            {p.revenue_target
                              ? `Rp ${Number(p.revenue_target).toLocaleString("id-ID")}`
                              : "belum diatur"}
                          </button>
                        )
                      ) : (
                        <span className="text-[11px]" style={{ color: C.mute }}>
                          —
                        </span>
                      )}
                    </td>
                    <td className="ui-td">
                      {isActive ? (
                        <span
                          className="rounded-full px-2 py-[2px] text-[10px] font-bold"
                          style={{ background: C.flame + "18", color: C.flame }}>
                          Aktif
                        </span>
                      ) : p.is_hidden ? (
                        <span
                          className="rounded-full px-2 py-[2px] text-[10px] font-bold"
                          style={{ background: C.paper, color: C.mute }}>
                          Disembunyikan
                        </span>
                      ) : (
                        <span className="text-[11px]" style={{ color: C.mute }}>
                          Tersedia
                        </span>
                      )}
                    </td>
                    <td className="ui-td" style={{ textAlign: "right" }}>
                      {p.kind === "monthly" && (
                        <button
                          onClick={() => toggleHidden(p)}
                          className="ui-btn ui-btn-ghost ui-btn-sm"
                          title={p.is_hidden ? "Tampilkan" : "Sembunyikan"}>
                          {p.is_hidden ? <Eye size={12} /> : <EyeOff size={12} />}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {periods.length === 0 && yearlyPeriods.length === 0 && (
            <div className="py-8 text-center text-[12px]" style={{ color: C.mute }}>
              Belum ada periode. Buat lewat kartu "Tambah Periode" di atas.
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
