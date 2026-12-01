import React, { useState, useEffect, useCallback } from "react";
import { Calendar, CalendarPlus, Lock, Unlock, Eye, EyeOff, Save, Plus, Info, CheckCircle2, ChevronDown, ChevronRight, Wallet, Pencil, History, RefreshCw, FolderKanban } from "lucide-react";
import { C } from "../constants.js";
import { persenCapaian, formatPersen } from "../lib/rupiah.js";
import { showSuccess, showError, showWarning } from "../utils/alert.js";
import { api } from "../api.js";
import { DatePicker } from "./DatePicker.jsx";
import { FormDropdown } from "./FormDropdown.jsx";

// ============================================================================
// Pengaturan Periode OKR
//
// Hierarki: Periode Tahunan  →  Periode Bulanan.
// Tahun periode bulanan TIDAK diinput manual; diambil dari periode tahunan
// induknya sehingga bulan selalu menempel di tahun yang benar.
// Target revenue diatur di dua tingkat: tahunan (di header grup) dan bulanan.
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
  return { start, due: `${y}-${pad(m + 1)}-${pad(lastDay)}` };
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];

function fmtDate(iso) {
  if (!iso) return "belum diatur";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return String(iso);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

/** 150000000 -> "Rp 150 jt" ; 1800000000 -> "Rp 1,8 M" */
function rupiahJuta(value) {
  const n = Number(value) || 0;
  if (!n) return "belum diatur";
  const juta = n / 1_000_000;
  if (juta >= 1000) {
    const m = juta / 1000;
    return "Rp " + (Number.isInteger(m) ? m.toLocaleString("id-ID") : m.toFixed(1).replace(".", ",")) + " M";
  }
  return "Rp " + (Number.isInteger(juta) ? juta.toLocaleString("id-ID") : juta.toFixed(1).replace(".", ",")) + " jt";
}

function StatusPill({ status }) {
  const aktif = status === "active";
  return (
    <span
      className="rounded-full px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wide"
      style={{ background: (aktif ? C.green : C.mute) + "18", color: aktif ? C.green : C.mute }}>
      {aktif ? "aktif" : "ditutup"}
    </span>
  );
}

function LockPill() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wide"
      style={{ background: C.red + "16", color: C.red }}
      title="Periode sudah lewat — terkunci">
      <Lock size={8} />
      terkunci
    </span>
  );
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

export function OkrPeriodSettings({ currentUser }) {
  // Helpdesk = kasta tertinggi, satu-satunya yang boleh membuka kunci.
  const isSuperAdmin = !!currentUser?.is_admin || currentUser?.role === "helpdesk";
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const [groups, setGroups] = useState([]);
  const [activePeriod, setActivePeriod] = useState(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [collapsed, setCollapsed] = useState({});

  const [restructure, setRestructure] = useState({ start: "", end: "", isActive: false });

  const now = new Date();
  const [createType, setCreateType] = useState("monthly");
  const [parentId, setParentId] = useState("");
  const [newMonth, setNewMonth] = useState(now.getMonth());
  const [newYear, setNewYear] = useState(now.getFullYear());

  const [revEdit, setRevEdit] = useState({ key: null, value: "" });
  const [revBusy, setRevBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [grouped, active, status, settings] = await Promise.all([
        api.getGroupedPeriods().catch(() => []),
        api.getActiveOKRPeriod().catch(() => null),
        api.getRestructureStatus().catch(() => null),
        api.getAllSettings().catch(() => ({})),
      ]);

      setGroups(Array.isArray(grouped) ? grouped : []);
      setActivePeriod(active || null);
      setRestructure({
        start: status?.restructure_start_date || settings?.okr_restructure_start || "",
        end: status?.restructure_end_date || settings?.okr_restructure_end || "",
        isActive: !!status?.isRestructurePeriod,
      });

      const bulanPertama = (grouped || []).flatMap((g) => g.months || [])[0];
      setSelectedPeriodId((prev) => prev || active?.id || bulanPertama?.id || "");
      const indukPertama = (grouped || []).find((g) => g.id);
      setParentId((prev) => prev || (indukPertama ? indukPertama.id : ""));
    } catch (e) {
      showError("Gagal memuat pengaturan periode: " + e.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  /* ------------------------------- aksi ------------------------------- */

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
      showError("Gagal menyimpan: " + e.message);
    }
    setBusy("");
  }

  async function createPeriod() {
    setBusy("create");
    try {
      if (createType === "monthly") {
        if (!parentId) throw new Error("Pilih periode tahunan dulu");
        const induk = groups.find((g) => g.id === parentId);
        await api.createPeriod({ yearly_period_id: parentId, month: Number(newMonth) + 1 });
        showSuccess(`${MONTHS[newMonth]} ditambahkan ke ${induk?.name || "periode tahunan"}`);
      } else {
        const year = Number(newYear);
        await api.createYearlyPeriod({
          name: `OKR Tahunan ${year}`,
          year,
          start_date: `${year}-01-01`,
          due_date: `${year}-12-31`,
        });
        showSuccess(`Periode tahunan ${year} dibuat`);
      }
      await load();
    } catch (e) {
      showError("Gagal membuat periode: " + e.message);
    }
    setBusy("");
  }

  async function simpanRevenue(kind, id, key, field = "revenue_target") {
    setRevBusy(key);
    try {
      const nilai = Number(revEdit.value) || 0;
      if (kind === "yearly") await api.updateYearlyPeriod(id, { revenue_target: nilai });
      else await api.updatePeriodRevenue(id, { [field]: nilai });
      setRevEdit({ key: null, value: "" });
      await load();
      showSuccess(field === "revenue_actual" ? "Realisasi revenue disimpan" : "Target revenue disimpan");
    } catch (e) {
      showError("Gagal menyimpan revenue: " + e.message);
    }
    setRevBusy("");
  }

  async function ubahStatus(kind, row) {
    try {
      const berikut = row.status === "active" ? "closed" : "active";
      const fn = kind === "yearly" ? api.updateYearlyPeriod : api.updatePeriod;
      await fn(row.id, { status: berikut });
      await load();
      showSuccess(berikut === "closed" ? "Periode ditutup" : "Periode diaktifkan");
    } catch (e) {
      showError("Gagal mengubah status: " + e.message);
    }
  }

  async function toggleLock(kind, row) {
    try {
      const fn = kind === "yearly" ? api.updateYearlyPeriod : api.updatePeriod;
      await fn(row.id, { is_unlocked: row.is_locked ? 1 : 0 });
      await load();
      showSuccess(row.is_locked ? "Kunci periode dibuka" : "Periode dikunci kembali");
    } catch (e) {
      showError(e.message);
    }
  }

  async function toggleHidden(kind, row) {
    try {
      const fn = kind === "yearly" ? api.updateYearlyPeriod : api.updatePeriod;
      await fn(row.id, { is_hidden: row.is_hidden ? 0 : 1 });
      await load();
    } catch (e) {
      showError("Gagal mengubah visibilitas: " + e.message);
    }
  }

  async function sinkronkanWorkspace(m) {
    setBusy(`sync:${m.id}`);
    try {
      const res = await api.syncPeriodWorkspace(m.id);
      await load();
      showSuccess(`Workspace "${res?.workspace?.name || `[${m.name} Workspace]`}" tersinkronkan`);
    } catch (e) {
      showError("Gagal menyinkronkan workspace: " + e.message);
    }
    setBusy("");
  }

  /* ------------------------------ render ------------------------------ */

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => <div key={i} className="ui-card" style={{ height: 96 }} />)}
      </div>
    );
  }

  const indukList = groups.filter((g) => g.id);
  const semuaBulan = groups.flatMap((g) => g.months || []);
  const rangeBulanBaru = rangeFor(newYear, newMonth);

  return (
    <div className="space-y-3">
      {/* ---------------------------- PERIODE AKTIF --------------------------- */}
      <SectionCard
        icon={<Calendar size={14} />}
        title="Periode OKR Aktif"
        description="Dipakai Dashboard dan Monitoring. Pilihan dikelompokkan per periode tahunan."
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
          <div className="min-w-[280px] flex-1">
            <FormDropdown
              label="Pilih periode bulanan"
              value={selectedPeriodId}
              onChange={setSelectedPeriodId}
              searchable={semuaBulan.length >= 6}
              placeholder="Belum ada periode bulanan"
              options={
                semuaBulan.length === 0
                  ? [{ value: "", label: "Belum ada periode bulanan" }]
                  : groups.flatMap((g) =>
                      (g.months || []).map((m) => ({
                        value: m.id,
                        label: `${m.name} · ${fmtDate(m.start_date)} – ${fmtDate(m.due_date)}${
                          m.is_hidden ? " · disembunyikan" : ""
                        }`,
                        sub: `${g.name} (${g.year})`,
                      }))
                    )
              }
            />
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
            style={restructure.isActive
              ? { background: C.green + "18", color: C.green }
              : { background: C.paper, color: C.mute }}>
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
            <DatePicker
              value={restructure.start}
              onChange={(v) => setRestructure({ ...restructure, start: v })}
              style={{ width: 172 }}
            />
            <div className="mt-1 text-[11px] font-semibold" style={{ color: C.text, opacity: 0.72 }}>
              {fmtDate(restructure.start)}
            </div>
          </div>
          <div>
            <label className="ui-label">Selesai</label>
            <DatePicker
              value={restructure.end}
              onChange={(v) => setRestructure({ ...restructure, end: v })}
              style={{ width: 172 }}
            />
            <div className="mt-1 text-[11px] font-semibold" style={{ color: C.text, opacity: 0.72 }}>
              {fmtDate(restructure.end)}
            </div>
          </div>
          <button
            onClick={saveRestructure}
            disabled={busy === "restructure" || (!restructure.start && !restructure.end)}
            className="ui-btn ui-btn-primary disabled:cursor-not-allowed disabled:opacity-40">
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
        description="Tahun periode bulanan mengikuti periode tahunan yang dipilih."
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
                  style={on ? { background: C.card, color: C.text, boxShadow: "var(--sd-1)" } : { color: C.mute }}>
                  {opt.label}
                </button>
              );
            })}
          </div>
        }>
        {createType === "monthly" ? (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <FormDropdown
                label="Periode tahunan"
                value={parentId}
                onChange={setParentId}
                style={{ minWidth: 230, height: 34, padding: "0 10px" }}
                options={
                  indukList.length === 0
                    ? [{ value: "", label: "Belum ada periode tahunan" }]
                    : indukList.map((g) => ({
                        value: g.id,
                        label: `${g.name} · ${g.year} (${g.months?.length || 0} bulan)`,
                      }))
                }
              />
            </div>
            <div>
              <FormDropdown
                label="Bulan"
                value={String(newMonth)}
                onChange={(v) => setNewMonth(Number(v))}
                style={{ width: 155, height: 34, padding: "0 10px" }}
                options={MONTHS.map((m, i) => ({ value: String(i), label: m }))}
              />
            </div>
            <button onClick={createPeriod} disabled={busy === "create"} className="ui-btn ui-btn-primary">
              <Plus size={13} />
              {busy === "create" ? "Membuat…" : "Tambah Bulan"}
            </button>
            <div className="w-full text-[10.5px]" style={{ color: C.mute }}>
              Tahun diambil dari periode tahunan terpilih · rentang{" "}
              {rangeBulanBaru.start} — {rangeBulanBaru.due} (otomatis)
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="ui-label">Tahun</label>
              <input
                type="number"
                value={newYear}
                onChange={(e) => setNewYear(Number(e.target.value))}
                className="ui-input num"
                style={{ width: 100, height: 34 }}
              />
            </div>
            <button onClick={createPeriod} disabled={busy === "create"} className="ui-btn ui-btn-primary">
              <Plus size={13} />
              {busy === "create" ? "Membuat…" : `Tambah Tahun ${newYear}`}
            </button>
            <div className="w-full text-[10.5px]" style={{ color: C.mute }}>
              Rentang otomatis: {newYear}-01-01 — {newYear}-12-31
            </div>
          </div>
        )}
      </SectionCard>
      {/* ----------------------------- RIWAYAT PERIODE ----------------------- */}
      <SectionCard
        icon={<History size={14} />}
        title="Riwayat Periode"
        description="Revenue tahunan dihitung otomatis dari jumlah revenue bulanan. Periode yang sudah lewat terkunci."
        aside={
          <span className="text-[10.5px] font-semibold" style={{ color: C.mute }}>
            {indukList.length} tahun · {semuaBulan.length} bulan
          </span>
        }>
        {groups.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px]" style={{ color: C.mute }}>
            Belum ada periode. Buat periode tahunan dulu di kartu atas.
          </div>
        ) : (
          <div className="space-y-2">
            {groups.map((g) => {
              const key = g.id || `orphan-${g.year}`;
              const tutup = collapsed[key];
              const jumlahBulan = g.jumlah_bulan ?? (g.months || []).length;
              return (
                <div
                  key={key}
                  className="overflow-hidden rounded-ui border"
                  style={{ borderColor: C.line, opacity: g.is_locked ? 0.92 : 1 }}>
                  {/* Header periode tahunan */}
                  <div className="flex flex-wrap items-center gap-2 px-3 py-2.5" style={{ background: C.paper }}>
                    <button
                      onClick={() => setCollapsed({ ...collapsed, [key]: !tutup })}
                      className="grid h-6 w-6 place-items-center rounded-md"
                      style={{ color: C.mute }}
                      title={tutup ? "Buka" : "Tutup"}>
                      {tutup ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    </button>
                    <span
                      className="rounded-md px-1.5 py-[1px] text-[10px] font-extrabold"
                      style={{ background: C.flame + "1A", color: C.flame }}>
                      {g.year}
                    </span>
                    <span className="text-[12.5px] font-bold tracking-tight" style={{ color: C.text }}>
                      {g.name}
                    </span>
                    <StatusPill status={g.status} />
                    {g.is_locked && <LockPill />}
                    <span className="text-[10.5px]" style={{ color: C.mute }}>
                      {jumlahBulan} bulan
                    </span>

                    <div className="ml-auto flex items-center gap-1.5">
                      <span className="text-[9.5px] font-bold uppercase tracking-wider" style={{ color: C.mute }}>
                        Revenue tahunan
                      </span>
                      <span
                        className="flex items-center gap-1 rounded-md px-1.5 py-[2px] text-[11px] font-semibold"
                        style={{ background: C.card, color: g.revenue_target ? C.text : C.mute }}
                        title={`Jumlah otomatis dari ${jumlahBulan} revenue bulanan`}>
                        <Wallet size={10} />
                        {rupiahJuta(g.revenue_target)}
                        {Number(g.revenue_target) > 0 && (
                          <span className="text-[9px] font-normal" style={{ color: C.green }}>
                            · realisasi {rupiahJuta(g.revenue_actual)} ({formatPersen(persenCapaian(g.revenue_actual, g.revenue_target))})
                          </span>
                        )}
                        <span className="text-[9px] font-normal" style={{ color: C.mute }}>
                          ({jumlahBulan} bln)
                        </span>
                      </span>

                      {g.id && (
                        <>
                          <button
                            onClick={() => ubahStatus("yearly", g)}
                            disabled={g.is_locked}
                            className="ui-btn ui-btn-ghost ui-btn-sm disabled:opacity-40"
                            title={
                              g.is_locked
                                ? "Terkunci — hanya Helpdesk yang bisa membuka"
                                : g.status === "active"
                                ? "Tutup periode tahunan"
                                : "Aktifkan"
                            }>
                            {g.status === "active" ? <Lock size={12} /> : <Unlock size={12} />}
                          </button>
                          <button
                            onClick={() => toggleHidden("yearly", g)}
                            disabled={g.is_locked}
                            className="ui-btn ui-btn-ghost ui-btn-sm disabled:opacity-40"
                            title={g.is_locked ? "Terkunci" : g.is_hidden ? "Tampilkan" : "Sembunyikan"}>
                            {g.is_hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                          {isSuperAdmin && g.is_locked && (
                            <button
                              onClick={() => toggleLock("yearly", g)}
                              className="ui-btn ui-btn-secondary ui-btn-sm"
                              title="Buka kunci periode (Helpdesk)">
                              <Unlock size={12} />
                              Buka
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Bulan di dalamnya */}
                  {!tutup && (
                    (g.months || []).length === 0 ? (
                      <div className="px-3 py-3 text-[11.5px]" style={{ color: C.mute }}>
                        Belum ada bulan. Tambahkan lewat kartu “Tambah Periode” di atas.
                      </div>
                    ) : (
                      <table className="w-full">
                        <tbody>
                          {g.months.map((m) => {
                            const mKey = `m:${m.id}`;
                            const aktif = activePeriod?.id === m.id;
                            return (
                              <tr key={m.id} className="border-t" style={{ borderColor: C.line }}>
                                <td className="px-3 py-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[12px] font-semibold" style={{ color: C.text }}>
                                      {m.name}
                                    </span>
                                    {aktif ? (
                                      <span
                                        className="rounded-full px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wide"
                                        style={{ background: C.flame + "18", color: C.flame }}>
                                        periode aktif
                                      </span>
                                    ) : (
                                      <StatusPill status={m.status} />
                                    )}
                                    {m.is_locked && <LockPill />}
                                    {m.is_hidden ? (
                                      <span className="text-[9px] font-bold uppercase" style={{ color: C.mute }}>
                                        disembunyikan
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px]" style={{ color: C.mute }}>
                                    <span>{fmtDate(m.start_date)} – {fmtDate(m.due_date)}</span>
                                    {m.workspace_id ? (
                                      <a
                                        href={`#workspaces:${m.workspace_id}`}
                                        className="inline-flex items-center gap-1 rounded-full px-1.5 py-[1px] text-[10px] font-semibold transition-opacity hover:opacity-80"
                                        style={{ background: C.blue + "14", color: C.blue }}
                                        title="Buka Workspace OKR periode ini">
                                        <FolderKanban size={10} />
                                        {m.workspace_name || `[${m.name} Workspace]`}
                                      </a>
                                    ) : (
                                      <span className="text-[10px]" style={{ color: C.mute }}>
                                        Belum ada workspace OKR
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="w-[170px] px-3 py-2 text-right">
                                  {revEdit.key === mKey ? (
                                    <div className="flex items-center justify-end gap-1">
                                      <input
                                        type="number"
                                        autoFocus
                                        value={revEdit.value}
                                        onChange={(e) => setRevEdit({ key: mKey, value: e.target.value })}
                                        className="ui-input num"
                                        style={{ width: 110, padding: "3px 6px", fontSize: 11 }}
                                      />
                                      <button
                                        onClick={() => simpanRevenue("monthly", m.id, mKey)}
                                        disabled={revBusy === mKey}
                                        className="grid h-6 w-6 place-items-center rounded"
                                        style={{ background: C.green + "18", color: C.green }}
                                        title="Simpan">
                                        <CheckCircle2 size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => setRevEdit({ key: mKey, value: String(m.revenue_target || 0) })}
                                      disabled={m.is_locked}
                                      className="num inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 py-[2px] text-[11.5px] font-semibold transition-colors disabled:opacity-50"
                                      style={{
                                        color: m.revenue_target ? C.text : C.mute,
                                        borderColor: C.line,
                                      }}
                                      title={
                                        m.is_locked
                                          ? "Terkunci — hanya Helpdesk yang bisa membuka"
                                          : "Klik untuk mengubah target revenue bulan ini"
                                      }>
                                      {m.revenue_target ? rupiahJuta(m.revenue_target) : "atur revenue"}
                                      <Pencil size={9} style={{ opacity: 0.55 }} />
                                    </button>
                                  )}

                                  {/* Realisasi revenue bulan ini + persentase ke target */}
                                  <div className="mt-1 flex items-center justify-end">
                                    {revEdit.key === `${mKey}:aktual` ? (
                                      <div className="flex items-center justify-end gap-1">
                                        <input
                                          type="number"
                                          autoFocus
                                          value={revEdit.value}
                                          onChange={(e) => setRevEdit({ key: `${mKey}:aktual`, value: e.target.value })}
                                          className="ui-input num"
                                          style={{ width: 110, padding: "3px 6px", fontSize: 11 }}
                                        />
                                        <button
                                          onClick={() => simpanRevenue("monthly", m.id, `${mKey}:aktual`, "revenue_actual")}
                                          disabled={revBusy === `${mKey}:aktual`}
                                          className="grid h-6 w-6 place-items-center rounded"
                                          style={{ background: C.green + "18", color: C.green }}
                                          title="Simpan realisasi">
                                          <CheckCircle2 size={12} />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        onClick={() => setRevEdit({ key: `${mKey}:aktual`, value: String(m.revenue_actual || 0) })}
                                        disabled={m.is_locked}
                                        className="num inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 py-[2px] text-[10.5px] font-semibold transition-colors disabled:opacity-50"
                                        style={{ color: m.revenue_actual ? C.green : C.mute, borderColor: C.line }}
                                        title={
                                          m.is_locked
                                            ? "Terkunci — hanya Helpdesk yang bisa membuka"
                                            : "Klik untuk mengisi realisasi revenue bulan ini"
                                        }>
                                        realisasi {m.revenue_actual ? rupiahJuta(m.revenue_actual) : "—"}
                                        {m.revenue_target > 0 && ` · ${formatPersen(persenCapaian(m.revenue_actual, m.revenue_target))}`}
                                        <Pencil size={9} style={{ opacity: 0.55 }} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="w-[140px] px-3 py-2 text-right">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      onClick={() => sinkronkanWorkspace(m)}
                                      disabled={busy === `sync:${m.id}`}
                                      className="ui-btn ui-btn-ghost ui-btn-sm disabled:opacity-40"
                                      title={m.workspace_id ? "Sinkronkan ulang Workspace OKR (kategori & objective)" : "Buat Workspace OKR untuk bulan ini"}>
                                      <RefreshCw size={12} className={busy === `sync:${m.id}` ? "animate-spin" : ""} />
                                    </button>
                                    {isSuperAdmin && m.is_locked && (
                                      <button
                                        onClick={() => toggleLock("monthly", m)}
                                        className="ui-btn ui-btn-ghost ui-btn-sm"
                                        title="Buka kunci periode (Helpdesk)">
                                        <Unlock size={12} />
                                      </button>
                                    )}
                                    <button
                                      onClick={() => ubahStatus("monthly", m)}
                                      disabled={m.is_locked}
                                      className="ui-btn ui-btn-ghost ui-btn-sm disabled:opacity-40"
                                      title={m.is_locked ? "Terkunci" : m.status === "active" ? "Tutup bulan ini" : "Aktifkan"}>
                                      {m.status === "active" ? <Lock size={12} /> : <Unlock size={12} />}
                                    </button>
                                    <button
                                      onClick={() => toggleHidden("monthly", m)}
                                      disabled={m.is_locked}
                                      className="ui-btn ui-btn-ghost ui-btn-sm disabled:opacity-40"
                                      title={m.is_locked ? "Terkunci" : m.is_hidden ? "Tampilkan" : "Sembunyikan"}>
                                      {m.is_hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
