import React, { useState, useEffect, useMemo } from "react";
import { Trophy, Target, TrendingUp, CircleDot, AlertCircle, Users, ChevronDown, ChevronUp, Inbox, Wallet } from "lucide-react";
import { C } from "../constants.js";
import { Avatar, EmptyState, Skeleton } from "../components/UI.jsx";
import { api } from "../api.js";
import { rupiahSingkat, persenCapaian, formatPersen } from "../lib/rupiah.js";
import { AssigneeStack } from "../components/UI.jsx";
import { persenKr } from "../ui/monitoring.js";

// ============================================================================
// Dashboard OKR — mengikuti mockup design/mockups/5-clean-saas-v2.html
// Perbedaan penting vs versi lama:
//  - "0%" karena belum diisi TIDAK lagi divonis "Bad Performer"
//  - angka rata kolom (tabular-nums), progress punya penanda target
//  - filter divisi yang benar-benar bekerja
// ============================================================================

const STATUS_TONE = {
  super: { fg: "#7C3AED", light: "#F5F0FF", dark: "rgba(167,139,250,.14)", label: "Super" },
  high: { fg: "#059669", light: "#E9FBF3", dark: "rgba(52,211,153,.13)", label: "High" },
  middle: { fg: "#2563EB", light: "#EEF0FF", dark: "rgba(139,139,255,.14)", label: "Middle" },
  low: { fg: "#D97706", light: "#FFF7E6", dark: "rgba(251,191,36,.13)", label: "Low" },
  bad: { fg: "#DC2626", light: "#FEF1F1", dark: "rgba(255,107,107,.13)", label: "Bad" },
};

/** Format rupiah ringkas — sama persis dengan dashboard modern. */
function rupiahJuta(n) {
  const v = Number(n) || 0;
  if (!v) return "—";
  const jt = v / 1_000_000;
  if (jt >= 1000) {
    const m = jt / 1000;
    return `Rp ${m.toFixed(m % 1 ? 1 : 0).replace(".", ",")} M`;
  }
  return `Rp ${jt.toFixed(jt % 1 ? 1 : 0).replace(".", ",")} jt`;
}

function toneOf(statusLabel) {
  const s = (statusLabel || "").toLowerCase();
  if (s.includes("super")) return "super";
  if (s.includes("high")) return "high";
  if (s.includes("middle")) return "middle";
  if (s.includes("low")) return "low";
  if (s.includes("bad")) return "bad";
  return null;
}

function isDarkTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark";
}

/* ------------------------------- komponen kecil ---------------------------- */

function ProgressBar({ value, max = 100, color, showTarget = true, height = 6 }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const track = isDarkTheme() ? "rgba(255,255,255,.10)" : "#E9ECF2";
  return (
    <div
      className="relative w-full overflow-visible rounded-full"
      style={{ height, background: track }}>
      <i
        className="block h-full rounded-full transition-[width] duration-500"
        style={{ width: `${pct}%`, background: color }}
      />
      {showTarget && (
        <span
          className="absolute -bottom-[3px] -top-[3px] w-[2px] rounded-sm"
          style={{ left: "100%", background: C.mute, opacity: 0.65 }}
        />
      )}
    </div>
  );
}

function KpiCard({ label, value, suffix, children, icon, tone = "brand", footer, className = "" }) {
  const tones = {
    brand: { bg: C.flame + "18", fg: C.flame },
    info: { bg: C.blue + "18", fg: C.blue },
    ok: { bg: C.green + "18", fg: C.green },
    warn: { bg: C.red + "18", fg: C.red },
  };
  const t = tones[tone];
  return (
    <div
      className={`ui-card relative overflow-hidden transition-transform duration-200 hover:-translate-y-px ${className}`}
      style={{ padding: "15px 16px 14px" }}>
      <div className="mb-2.5 flex items-center justify-between">
        <span
          className="text-[10.5px] font-semibold uppercase tracking-wide"
          style={{ color: C.mute }}>
          {label}
        </span>
        <span
          className="grid h-[27px] w-[27px] place-items-center rounded-lg"
          style={{ background: t.bg, color: t.fg }}>
          {icon}
        </span>
      </div>
      <div className="flex items-baseline gap-1">
        <b className="num text-[27px] font-extrabold leading-none tracking-tight" style={{ color: C.text }}>
          {value}
        </b>
        {suffix && (
          <i className="num text-[12.5px] font-bold not-italic" style={{ color: C.mute }}>
            {suffix}
          </i>
        )}
      </div>
      <div className="mt-2.5 flex items-end justify-between gap-2">{children}</div>
      {footer && (
        <div
          className="mt-2.5 border-t pt-2 text-[10px] font-medium"
          style={{ borderColor: C.line, color: C.mute }}>
          {footer}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- halaman -------------------------------- */

export function DashboardPage({ currentUser }) {
  const [activePeriod, setActivePeriod] = useState(null);
  // Periode bulanan tetap dipakai untuk Rangking Performa meski dashboard
  // sedang menampilkan OKR tahunan (performa anggota = OKR bulanan).
  const [monthlyPeriod, setMonthlyPeriod] = useState(null);
  const [performance, setPerformance] = useState(null);
  const [keyResults, setKeyResults] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("all"); // all | self
  const [division, setDivision] = useState("all");
  const [sortBy, setSortBy] = useState("score");
  const [sortOrder, setSortOrder] = useState("desc");
  const [halRank, setHalRank] = useState(1);
  const [bukaObjective, setBukaObjective] = useState({});
  const PER_HAL_RANK = 10;
  // Mode dashboard: OKR bulanan (default) atau OKR tahunan.
  const [okrMode, setOkrMode] = useState("monthly"); // monthly | yearly

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, currentUser, okrMode]);

  async function loadData() {
    setLoading(true);

    // ---- Mode tahunan: pakai periode & KR tahunan ----
    if (okrMode === "yearly") {
      try {
        const yp = await api.getActiveYearlyPeriod().catch(() => null);
        if (!yp) {
          setActivePeriod(null);
          setPerformance(null);
          setKeyResults([]);
          setLoading(false);
          return;
        }
        setActivePeriod(yp);

        const krParams = { period_id: yp.id };
        if (viewMode === "self" && currentUser) krParams.assignee_id = currentUser.id;
        const krs = await api.getYearlyKeyResults(krParams).catch(() => []);
        const mapped = (krs || []).map((kr) => {
          const nama =
            String(kr.assignee_names || "").split(",")[0].trim() ||
            kr.leader_name ||
            "Tanpa assignee";
          return {
            ...kr,
            qty_result: Number(kr.qty_result || 0),
            qty_target: Number(kr.qty_target || 0),
            assignee_name: nama,
          };
        });
        setKeyResults(mapped);

        // Rangking performa selalu dari OKR bulanan, bukan KR tahunan.
        const mp = await api.getActiveOKRPeriod().catch(() => null);
        setMonthlyPeriod(mp);
        let perf = null;
        if (mp?.id) {
          const params = { period_id: mp.id };
          if (viewMode === "self" && currentUser) params.user_id = currentUser.id;
          perf = await api.getDashboardPerformance(params).catch(() => null);
        }
        setPerformance(perf || { rankings: [], average: 0, status_distribution: {} });
        setHistory([]);
      } catch (e) {
        console.error("Failed to load yearly dashboard:", e);
      }
      setLoading(false);
      return;
    }

    try {
      const period = await api.getActiveOKRPeriod();
      if (!period) {
        setActivePeriod(null);
        setLoading(false);
        return;
      }
      setActivePeriod(period);
      setMonthlyPeriod(period);

      const params = { period_id: period.id };
      if (viewMode === "self" && currentUser) params.user_id = currentUser.id;

      const [perf, krs, hist] = await Promise.all([
        api.getDashboardPerformance(params),
        api.getKeyResults(params),
        api.getHistory(viewMode === "self" && currentUser ? { user_id: currentUser.id } : {}),
      ]);

      setPerformance(perf);
      setKeyResults(krs || []);
      setHistory(hist || []);
    } catch (e) {
      console.error("Failed to load dashboard:", e);
    }
    setLoading(false);
  }

  /* ------------------------------ turunan data ----------------------------- */

  const rankings = performance?.rankings || [];
  const average = Number(performance?.average || 0);
  const statusDist = performance?.status_distribution || {};

  // Siapa yang sudah mengisi angka — untuk membedakan "belum ada data" vs 0%.
  // Sumbernya ranking performa (OKR bulanan) supaya status di tabel konsisten
  // dengan skor yang ditampilkan, termasuk saat dashboard dalam mode tahunan.
  const punyaData = (r) =>
    Number(r?.performance_percent) > 0 ||
    (Array.isArray(r?.key_results) && r.key_results.some((k) => Number(k.qty_result) > 0));

  const krStats = useMemo(() => {
    const total = keyResults.length;
    const filled = keyResults.filter((kr) => Number(kr.qty_result) > 0).length;
    const achieved = keyResults.filter(
      (kr) => Number(kr.qty_target) > 0 && Number(kr.qty_result) >= Number(kr.qty_target)
    ).length;
    return { total, filled, achieved, empty: total - filled };
  }, [keyResults]);

  const objectiveStats = useMemo(() => {
    const map = new Map();
    keyResults.forEach((kr) => {
      const key = kr.objective_name || "Tanpa Objective";
      if (!map.has(key)) map.set(key, { name: key, total: 0, done: 0 });
      const o = map.get(key);
      o.total += 1;
      if (Number(kr.qty_target) > 0 && Number(kr.qty_result) >= Number(kr.qty_target)) o.done += 1;
    });
    const list = [...map.values()];
    return {
      total: list.length,
      achieved: list.filter((o) => o.total > 0 && o.done === o.total).length,
      list,
    };
  }, [keyResults]);

  const divisions = useMemo(() => {
    const names = new Set();
    rankings.forEach((r) => r.division_name && names.add(r.division_name));
    return [...names].sort();
  }, [rankings]);

  const visibleRankings = useMemo(() => {
    let rows = [...rankings];
    if (division !== "all") rows = rows.filter((r) => r.division_name === division);
    // Sembunyikan anggota yang OKR-nya belum diatur / belum diisi sama sekali.
    rows = rows.filter(punyaData);
    rows.sort((a, b) => {
      if (sortBy === "name") {
        return sortOrder === "asc"
          ? (a.user_name || "").localeCompare(b.user_name || "")
          : (b.user_name || "").localeCompare(a.user_name || "");
      }
      const av = Number(a.performance_percent || 0);
      const bv = Number(b.performance_percent || 0);
      return sortOrder === "asc" ? av - bv : bv - av;
    });
    return rows;
  }, [rankings, division, sortBy, sortOrder]);

  useEffect(() => {
    setHalRank(1);
  }, [division, sortBy, sortOrder]);

  const totalHalamanRank = Math.max(1, Math.ceil(visibleRankings.length / PER_HAL_RANK));
  const rankTampil = visibleRankings.slice(
    (halRank - 1) * PER_HAL_RANK,
    halRank * PER_HAL_RANK
  );

  const previousAverage = useMemo(() => {
    const rows = (history || []).filter(
      (h) => h.period_id !== activePeriod?.id && Number.isFinite(Number(h.average_percent))
    );
    if (!rows.length) return null;
    return Number(rows[0].average_percent);
  }, [history, activePeriod]);

  const deltaAverage = previousAverage === null ? null : average - previousAverage;

  const chartPoints = useMemo(() => {
    const rows = (history || [])
      .filter((h) => Number.isFinite(Number(h.average_percent)))
      .slice(0, 6)
      .reverse();
    const mapped = rows.map((h) => ({
      label: (h.period_name || "").trim().split(" ")[0].slice(0, 3) || "?",
      value: Number(h.average_percent),
    }));
    if (!rows.some((h) => h.period_id === activePeriod?.id)) {
      mapped.push({ label: (activePeriod?.month || "Kini").slice(0, 3), value: average });
    }
    return mapped;
  }, [history, activePeriod, average]);

  // User tanpa data tidak boleh divonis "Bad Performer".
  function displayStatus(r) {
    if (!punyaData(r)) {
      return { label: "Belum diisi", fg: C.mute, bg: C.paper };
    }
    const t = STATUS_TONE[toneOf(r.status_label)];
    if (!t) return { label: r.status_label || "-", fg: r.status_color || C.mute, bg: C.paper };
    return { label: t.label, fg: t.fg, bg: isDarkTheme() ? t.dark : t.light };
  }

  function handleSort(col) {
    if (sortBy === col) setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    else {
      setSortBy(col);
      setSortOrder(col === "name" ? "asc" : "desc");
    }
  }

  /* --------------------------------- states -------------------------------- */

  if (loading) {
    return (
      <div className="h-full overflow-y-auto px-6 py-5">
        <div className="mb-5 space-y-2">
          <Skeleton h={26} w={260} />
          <Skeleton h={12} w={340} />
        </div>
        <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ui-card" style={{ padding: 16, height: 122 }}>
              <Skeleton h={10} w={90} />
              <div className="mt-4">
                <Skeleton h={26} w={80} />
              </div>
            </div>
          ))}
        </div>
        <div className="ui-card" style={{ padding: 16, height: 240 }}>
          <Skeleton h={12} w={140} />
        </div>
      </div>
    );
  }

  if (!activePeriod) {
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="ui-card w-full max-w-md">
          <EmptyState
            icon={<Inbox size={20} />}
            title="Belum ada periode OKR aktif"
            description="Hubungi admin untuk membuat atau mengaktifkan periode OKR terlebih dahulu."
          />
        </div>
      </div>
    );
  }

  // Ringkasan OKR — angka sama dengan dashboard tampilan modern.
  const ringkasOKR = (() => {
    const krs = Array.isArray(keyResults) ? keyResults : [];
    const perObjective = new Map();
    krs.forEach((kr) => {
      const kunci = kr.objective_id || kr.objective_name || "lain";
      if (!perObjective.has(kunci)) perObjective.set(kunci, []);
      perObjective.get(kunci).push(kr);
    });

    const persenObjective = [...perObjective.values()].map((daftar) => {
      const bobot = daftar.reduce((n, kr) => n + (Number(kr.bobot) || 1), 0);
      const skor = daftar.reduce((n, kr) => n + persenKr(kr) * (Number(kr.bobot) || 1), 0);
      // dibulatkan per objective agar sama dengan dashboard modern
      return bobot ? Math.round(skor / bobot) : 0;
    });

    const rata = persenObjective.length
      ? Math.round(persenObjective.reduce((a, b) => a + b, 0) / persenObjective.length)
      : 0;

    return {
      objective: perObjective.size,
      keyResult: krs.length,
      rata,
      revenue: Number(activePeriod?.revenue_target) || 0,
      revenueAktual: Number(activePeriod?.revenue_actual) || 0,
      revenuePersen: persenCapaian(activePeriod?.revenue_actual, activePeriod?.revenue_target),
    };
  })();

  // Kelompokkan KR per objective untuk blok "Progres per objective" (gaya modern).
  const kelompokObjective = (() => {
    const peta = new Map();
    (Array.isArray(keyResults) ? keyResults : []).forEach((kr) => {
      const kunci = kr.objective_id || kr.objective_name || "lain";
      if (!peta.has(kunci)) {
        peta.set(kunci, { id: kunci, nama: kr.objective_name || "Objective", krs: [] });
      }
      peta.get(kunci).krs.push(kr);
    });

    return [...peta.values()].map((o) => {
      const bobot = o.krs.reduce((n, kr) => n + (Number(kr.bobot) || 1), 0);
      const skor = o.krs.reduce((n, kr) => n + persenKr(kr) * (Number(kr.bobot) || 1), 0);
      return {
        ...o,
        persen: bobot ? Math.round(skor / bobot) : 0,
      };
    });
  })();

  // Sebaran status dihitung ulang dari baris ranking agar konsisten dengan badge
  // di tabel: yang belum mengisi dipisah, tidak dicampur ke "Bad Performer".
  const buckets = new Map();
  let unfilledCount = 0;
  rankings.forEach((r) => {
    if (!punyaData(r)) {
      unfilledCount += 1;
      return;
    }
    const tone = toneOf(r.status_label) || "bad";
    const t = STATUS_TONE[tone];
    if (!t) return;
    if (!buckets.has(tone)) buckets.set(tone, { key: tone, label: t.label, color: t.fg, count: 0 });
    buckets.get(tone).count += 1;
  });
  const statusRows = [...buckets.values()];
  if (unfilledCount > 0) {
    statusRows.push({ key: "empty", label: "Belum diisi", color: C.mute, count: unfilledCount });
  }
  const statusTotal = statusRows.reduce((s, v) => s + v.count, 0);
  const statusAssessed = statusTotal - unfilledCount;

  return (
    <div className="h-full overflow-y-auto bg-canvas">
      <div className="px-6 py-5">
        {/* -------------------------- RINGKASAN OKR --------------------------- */}
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Objective", value: ringkasOKR.objective, suffix: "", foot: "periode aktif", icon: Target },
            { label: "Key Result", value: ringkasOKR.keyResult, suffix: "", foot: "seluruh objective", icon: CircleDot },
            { label: "Rata-rata progres", value: ringkasOKR.rata, suffix: "%", foot: "berbobot", icon: TrendingUp },
            {
              label: "Revenue periode",
              value: rupiahSingkat(ringkasOKR.revenueAktual),
              suffix: "",
              foot: Number(ringkasOKR.revenue) > 0
                ? `dari target ${rupiahSingkat(ringkasOKR.revenue)} · ${formatPersen(ringkasOKR.revenuePersen)}`
                : "target belum diisi",
              icon: Wallet,
            },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div
                key={k.label}
                className="ui-card relative overflow-hidden"
                style={{ padding: "14px 15px 13px", minHeight: 104 }}>
                {/* ikon besar transparan seperti kartu statistik di tampilan modern */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute"
                  style={{ right: 12, top: 10, color: C.flame, opacity: 0.14 }}>
                  <Icon size={34} strokeWidth={1.5} />
                </span>
                <div className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: C.mute }}>
                  {k.label}
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-[22px] font-extrabold leading-none" style={{ color: C.text }}>
                    {k.value}
                  </span>
                  {k.suffix ? (
                    <span className="text-[13px] font-bold" style={{ color: C.flame }}>
                      {k.suffix}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: C.mute }}>
                  {k.foot}
                </div>
              </div>
            );
          })}
        </div>

        {/* ------------------------------ HEADER ------------------------------ */}
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h1
              className="text-[25px] font-extrabold leading-tight tracking-tight"
              style={{ color: C.text }}>
              Dashboard OKR
            </h1>
            <p className="mt-1.5 text-[12.5px]" style={{ color: C.mute }}>
              {viewMode === "self" ? "Performa Anda" : "Ringkasan performa organisasi"} ·{" "}
              <b style={{ color: C.text }}>{activePeriod.name}</b> ·{" "}
              {okrMode === "yearly" ? "periode tahunan berakhir" : "penutupan"}{" "}
              {activePeriod.due_date || "-"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              className="flex items-center rounded-ui border p-[2px]"
              style={{ background: C.paper, borderColor: C.line }}>
              {[
                { id: "monthly", label: "OKR Bulanan" },
                { id: "yearly", label: "OKR Tahunan" },
              ].map((opt) => {
                const on = okrMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setOkrMode(opt.id)}
                    className="rounded-[7px] px-2.5 py-[5px] text-[11.5px] font-semibold transition-all"
                    style={
                      on
                        ? { background: C.card, color: C.flame, boxShadow: "var(--sd-1)" }
                        : { color: C.mute }
                    }>
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div
              className="flex items-center rounded-ui border p-[2px]"
              style={{ background: C.paper, borderColor: C.line }}>
              {[
                { id: "all", label: "Semua OKR" },
                { id: "self", label: "OKR Saya" },
              ].map((opt) => {
                const on = viewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setViewMode(opt.id)}
                    className="rounded-[7px] px-2.5 py-[5px] text-[11.5px] font-semibold transition-all"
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
            <div
              className="flex items-center gap-1.5 rounded-ui border px-2.5 py-[7px] text-[11.5px] font-semibold"
              style={{ borderColor: C.line, background: C.card, color: C.mute }}>
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ background: activePeriod.status === "active" ? C.green : C.mute }}
              />
              {activePeriod.status === "active" ? "Berlaku" : "Ditutup"}
            </div>
          </div>
        </div>

        {/* Penjelasan state data kosong — supaya 0% tidak disalahartikan sebagai gagal */}
        {krStats.total > 0 && krStats.filled === 0 && (
          <div
            className="mb-3 flex items-start gap-2.5 rounded-ui border px-3.5 py-2.5"
            style={{ background: C.blue + "12", borderColor: C.blue + "33" }}>
            <AlertCircle size={14} style={{ color: C.blue, marginTop: 1, flexShrink: 0 }} />
            <div className="text-[11.5px] leading-relaxed" style={{ color: C.text }}>
              <b>Belum ada progress yang diisi</b> pada periode ini. Angka 0% di bawah berarti
              datanya belum diisi, <b>bukan</b> penilaian gagal — status "Belum diisi" dipakai
              untuk membedakannya.
            </div>
          </div>
        )}

        {/* -------------------------------- KPI ------------------------------ */}
        {/* Baris 1 — Revenue + Sebaran Status */}
        <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Revenue */}
          <div className="ui-card flex flex-col justify-between" style={{ padding: "16px 18px" }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className="grid h-7 w-7 place-items-center rounded-lg"
                  style={{ background: C.green + "18", color: C.green }}>
                  <Wallet size={13} />
                </span>
                <span
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: C.mute }}>
                  Revenue {okrMode === "yearly" ? "Tahunan" : "Bulanan"}
                </span>
              </div>
              <span className="text-[9.5px] font-semibold" style={{ color: C.accent }}>
                {Number(activePeriod?.revenue_target || 0) > 0
                  ? formatPersen(persenCapaian(activePeriod?.revenue_actual, activePeriod?.revenue_target))
                  : ""}
              </span>
            </div>

            <div
              className="num mt-3 text-[26px] font-extrabold leading-none tracking-tight"
              style={{ color: C.text }}>
              {(() => {
                const nilai = Number(activePeriod?.revenue_actual || 0);
                if (!nilai) return "\u2014";
                const jt = nilai / 1_000_000;
                if (jt >= 1000) {
                  const m = jt / 1000;
                  return (
                    "Rp " +
                    (Number.isInteger(m) ? m.toLocaleString("id-ID") : m.toFixed(1).replace(".", ",")) +
                    " M"
                  );
                }
                return (
                  "Rp " +
                  (Number.isInteger(jt) ? jt.toLocaleString("id-ID") : jt.toFixed(1).replace(".", ",")) +
                  " jt"
                );
              })()}
            </div>

            <div className="mt-2 text-[10.5px]" style={{ color: C.mute }}>
              {Number(activePeriod?.revenue_target || 0) > 0
                ? `dari target ${rupiahSingkat(activePeriod?.revenue_target)}`
                : "Belum diatur — atur di Pengaturan → Periode OKR"}
            </div>
            {Number(activePeriod?.revenue_target || 0) > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full" style={{ background: C.line }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, persenCapaian(activePeriod?.revenue_actual, activePeriod?.revenue_target)))}%`,
                    background: C.green,
                  }}
                />
              </div>
            )}
          </div>

          {/* Sebaran Status */}
          <div className="ui-card" style={{ padding: "14px 16px 16px" }}>
            <div className="flex items-start justify-between">
              <div>
                <div className="ui-card-title">Sebaran Status</div>
                <div className="ui-card-sub">
                  {statusAssessed} dinilai
                  {unfilledCount > 0 ? ` · ${unfilledCount} belum diisi` : ""}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-4">
              <Donut
                rows={statusRows}
                total={statusTotal}
                value={`${average.toFixed(1)}%`}
                empty={statusTotal === 0}
              />
              <div className="flex-1 space-y-2">
                {statusRows.length === 0 && (
                  <div className="text-[11px]" style={{ color: C.mute }}>
                    Belum ada data untuk dibagi.
                  </div>
                )}
                {statusRows.map((row) => (
                  <div key={row.key} className="flex items-center gap-2 text-[11px] font-medium">
                    <span
                      className="h-[7px] w-[7px] shrink-0 rounded-sm"
                      style={{ background: row.color }}
                    />
                    <span className="shrink-0" style={{ color: C.text }}>
                      {row.label}
                    </span>
                    {statusRows.length > 1 && (
                      <span
                        className="h-1 flex-1 overflow-hidden rounded-full"
                        style={{ background: C.paper, minWidth: 16 }}>
                        <i
                          className="block h-full rounded-full"
                          style={{
                            width: `${(row.count / Math.max(1, statusTotal)) * 100}%`,
                            background: row.color,
                          }}
                        />
                      </span>
                    )}
                    <span
                      className="num ml-auto shrink-0 text-[10.5px] font-semibold"
                      style={{ color: C.mute }}>
                      {Math.round((row.count / Math.max(1, statusTotal)) * 100)}%
                    </span>
                    <b
                      className="num text-[11px] font-bold"
                      style={{ color: C.text, minWidth: 16, textAlign: "right" }}>
                      {row.count}
                    </b>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Baris 2 — Objective & Key Result */}
        <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <KpiCard
            label="Objective Tercapai"
            value={objectiveStats.achieved}
            suffix={`/${objectiveStats.total}`}
            icon={<Target size={14} />}
            tone="info"
            footer={`${objectiveStats.total - objectiveStats.achieved} objective masih berjalan`}>
            <div className="w-full">
              <ProgressBar
                value={objectiveStats.total ? (objectiveStats.achieved / objectiveStats.total) * 100 : 0}
                color={C.blue}
                showTarget={false}
              />
              <div className="mt-1.5 text-[10.5px] font-semibold" style={{ color: C.mute }}>
                {objectiveStats.total
                  ? Math.round((objectiveStats.achieved / objectiveStats.total) * 100)
                  : 0}
                % dari {objectiveStats.total} objective
              </div>
            </div>
          </KpiCard>

          <KpiCard
            label="Key Result Tercapai"
            value={krStats.achieved}
            suffix={`/${krStats.total}`}
            icon={<CircleDot size={14} />}
            tone="ok"
            footer={`${krStats.filled} dari ${krStats.total} KR sudah ada progress${
              krStats.empty > 0 ? ` · ${krStats.empty} belum diisi` : ""
            }`}>
            <div className="w-full">
              <ProgressBar
                value={krStats.total ? (krStats.achieved / krStats.total) * 100 : 0}
                color={C.green}
                showTarget={false}
              />
              <div className="mt-1.5 text-[10.5px] font-semibold" style={{ color: C.mute }}>
                {krStats.total ? Math.round((krStats.achieved / krStats.total) * 100) : 0}% target
                tercapai
              </div>
            </div>
          </KpiCard>
        </div>

        {/* ---------------------------- RANKING ----------------------------- */}
        <div className="ui-card mb-3 overflow-hidden">
          <div className="flex items-start justify-between gap-3" style={{ padding: "14px 16px 0" }}>
            <div>
              <div className="ui-card-title flex items-center gap-1.5">
                <Trophy size={13} style={{ color: C.flame }} />
                Rangking Performa
              </div>
              <div className="ui-card-sub">
                {visibleRankings.length} anggota
                {division !== "all" ? ` · divisi ${division}` : ""}
                {monthlyPeriod?.name ? ` · OKR Bulanan ${monthlyPeriod.name}` : " · OKR Bulanan"}
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold" style={{ color: C.mute }}>
              <i
                className="inline-block h-[7px] w-[7px] rounded-[1px]"
                style={{ background: C.mute, transform: "rotate(45deg)" }}
              />
              Target 100%
            </div>
          </div>

          {divisions.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1.5 overflow-x-auto border-b px-4 py-2.5"
              style={{ borderColor: C.line }}>
              <button
                onClick={() => setDivision("all")}
                className={`ui-chip shrink-0 ${division === "all" ? "ui-chip-active" : ""}`}>
                Semua divisi
              </button>
              {divisions.map((d) => (
                <button
                  key={d}
                  onClick={() => setDivision(d)}
                  className={`ui-chip shrink-0 ${division === d ? "ui-chip-active" : ""}`}>
                  {d}
                </button>
              ))}
            </div>
          )}

          {visibleRankings.length === 0 ? (
            <EmptyState
              icon={<Users size={20} />}
              title="Belum ada data performa"
              description="Angka muncul setelah Key Result diisi dan disetujui."
            />
          ) : (
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th className="ui-th" style={{ width: 46 }}>
                      #
                    </th>
                    <th className="ui-th">
                      <button
                        onClick={() => handleSort("name")}
                        className="inline-flex items-center gap-1"
                        style={{ color: "inherit" }}>
                        Nama &amp; Divisi
                        {sortBy === "name" &&
                          (sortOrder === "asc" ? <ChevronUp size={10} /> : <ChevronDown size={10} />)}
                      </button>
                    </th>
                    <th className="ui-th" style={{ width: 200 }}>
                      <button
                        onClick={() => handleSort("score")}
                        className="inline-flex items-center gap-1"
                        style={{ color: "inherit" }}>
                        Progress
                        {sortBy === "score" &&
                          (sortOrder === "asc" ? <ChevronUp size={10} /> : <ChevronDown size={10} />)}
                      </button>
                    </th>
                    <th className="ui-th" style={{ width: 92, textAlign: "right" }}>
                      Skor
                    </th>
                    <th className="ui-th" style={{ width: 118 }}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rankTampil.map((r, idx) => {
                    const pct = Number(r.performance_percent || 0);
                    const st = displayStatus(r);
                    const nomor = (halRank - 1) * PER_HAL_RANK + idx + 1;
                    const medal =
                      division === "all" && sortBy === "score" && sortOrder === "desc" ? nomor : null;
                    return (
                      <tr key={r.user_id} className="ui-row">
                        <td className="ui-td">
                          <div
                            className="grid h-[22px] w-[22px] place-items-center rounded-[7px] text-[10px] font-extrabold"
                            style={
                              medal === 1
                                ? { background: "linear-gradient(135deg,#FDE68A,#F59E0B)", color: "#7C2D12" }
                                : medal === 2
                                ? { background: "linear-gradient(135deg,#E5E7EB,#9CA3AF)", color: "#1F2937" }
                                : medal === 3
                                ? { background: "linear-gradient(135deg,#FED7AA,#EA580C)", color: "#431407" }
                                : { background: C.paper, color: C.mute }
                            }>
                            {medal ?? nomor}
                          </div>
                        </td>
                        <td className="ui-td">
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              user={{
                                name: r.user_name,
                                short: r.user_short,
                                color: r.user_color,
                                init: (r.user_short || "").slice(0, 2).toUpperCase(),
                              }}
                              size={30}
                            />
                            <div className="min-w-0">
                              <div
                                className="truncate text-[12px] font-semibold leading-tight"
                                style={{ color: C.text }}>
                                {r.user_name}
                              </div>
                              <div
                                className="mt-1 text-[10.5px] leading-none"
                                style={{ color: C.mute }}>
                                {r.division_name || "Tanpa divisi"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="ui-td">
                          <div className="flex items-center gap-2">
                            <ProgressBar
                              value={Math.min(pct, 100)}
                              color={pct >= 100 ? C.green : pct > 0 ? C.flame : C.line}
                              height={7}
                            />
                            <em
                              className="num shrink-0 text-[10.5px] font-bold not-italic"
                              style={{ color: C.text, minWidth: 38, textAlign: "right" }}>
                              {pct.toFixed(1)}%
                            </em>
                          </div>
                        </td>
                        <td className="ui-td text-right">
                          <b
                            className="num text-[12.5px] font-bold"
                            style={{ color: pct > 0 ? C.text : C.mute }}>
                            {pct.toFixed(1)}
                          </b>
                        </td>
                        <td className="ui-td">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2 py-[3px] text-[10.5px] font-bold"
                            style={{
                              color: st.fg,
                              background: st.bg,
                              boxShadow: `inset 0 0 0 1px ${st.fg}45`,
                            }}>
                            <span
                              className="h-[5px] w-[5px] rounded-full"
                              style={{ background: st.fg }}
                            />
                            {st.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
            {visibleRankings.length > PER_HAL_RANK && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5"
                style={{ borderColor: C.line }}>
                <span className="text-[11px]" style={{ color: C.mute }}>
                  {(halRank - 1) * PER_HAL_RANK + 1}–
                  {Math.min(halRank * PER_HAL_RANK, visibleRankings.length)} dari{" "}
                  {visibleRankings.length} anggota
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setHalRank((p) => Math.max(1, p - 1))}
                    disabled={halRank <= 1}
                    className="ui-chip"
                    style={{
                      opacity: halRank <= 1 ? 0.45 : 1,
                      cursor: halRank <= 1 ? "default" : "pointer",
                    }}>
                    Sebelumnya
                  </button>
                  <span className="num px-1 text-[11px] font-bold" style={{ color: C.text }}>
                    {halRank} / {totalHalamanRank}
                  </span>
                  <button
                    onClick={() => setHalRank((p) => Math.min(totalHalamanRank, p + 1))}
                    disabled={halRank >= totalHalamanRank}
                    className="ui-chip"
                    style={{
                      opacity: halRank >= totalHalamanRank ? 0.45 : 1,
                      cursor: halRank >= totalHalamanRank ? "default" : "pointer",
                    }}>
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
        </div>

{/* -------------------- PROGRES PER OBJECTIVE (modern) ----------------- */}
        {kelompokObjective.length > 0 && (
          <div className="ui-card mb-4" style={{ padding: 0, overflow: "hidden" }}>
            <div
              className="flex items-center gap-2 border-b px-4 py-3"
              style={{ borderColor: C.line }}>
              <span className="text-[12.5px] font-bold" style={{ color: C.text }}>
                Progres per objective
              </span>
              <span className="text-[11px]" style={{ color: C.mute }}>
                {kelompokObjective.length} objective · {keyResults.length} key result
              </span>
              {kelompokObjective.length > 0 && (
                <button
                  onClick={() => {
                    const semua = kelompokObjective.every((o) => bukaObjective[o.id]);
                    setBukaObjective(
                      semua ? {} : Object.fromEntries(kelompokObjective.map((o) => [o.id, true]))
                    );
                  }}
                  className="ml-auto text-[10.5px] font-semibold"
                  style={{ border: 0, background: "transparent", color: C.flame, cursor: "pointer" }}>
                  {kelompokObjective.every((o) => bukaObjective[o.id]) ? "Tutup semua" : "Buka semua"}
                </button>
              )}
            </div>

            <div style={{ padding: "4px 16px 10px" }}>
              {kelompokObjective.map((o) => {
                const terbuka = !!bukaObjective[o.id];
                return (
                <div key={o.id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.line}` }}>
                  <button
                    onClick={() => setBukaObjective((v) => ({ ...v, [o.id]: !v[o.id] }))}
                    className="flex w-full items-center gap-2 text-left"
                    style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0 }}>
                    <span
                      className="min-w-0 flex-1 truncate text-[12.5px] font-semibold"
                      style={{ color: C.text }}>
                      {o.nama}
                    </span>
                    <span className="text-[12px] font-bold" style={{ color: C.flame }}>
                      {o.persen}%
                    </span>
                    <ChevronDown
                      size={14}
                      style={{
                        color: C.mute,
                        flexShrink: 0,
                        transform: terbuka ? "rotate(180deg)" : "none",
                        transition: "transform .15s",
                      }}
                    />
                  </button>

                  <div className="mt-1.5 flex items-center gap-2.5">
                    <ProgressBar value={o.persen} color={C.flame} height={6} showTarget={false} />
                    <span className="whitespace-nowrap text-[10.5px]" style={{ color: C.mute }}>
                      {o.krs.length} KR
                    </span>
                  </div>

                  {terbuka && (
                  <div className="mt-2.5 space-y-2">
                    {o.krs.map((kr) => {
                      const persen = persenKr(kr);
                      const namaAssignee = String(kr.assignee_names || "")
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean);
                      const warnaAssignee = String(kr.assignee_colors || "")
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean);

                      return (
                        <div
                          key={kr.id}
                          className="rounded-ui border px-3 py-2"
                          style={{ borderColor: C.line, background: C.paper }}>
                          <div className="flex items-center gap-2">
                            <span
                              className="min-w-0 flex-1 truncate text-[12px] font-semibold"
                              style={{ color: C.text }}
                              title={kr.name}>
                              {kr.name}
                            </span>
                            <span
                              className="whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                background:
                                  (String(kr.monitoring).toLowerCase() === "on track" && C.green + "18") ||
                                  (String(kr.monitoring).toLowerCase() === "problem" && C.red + "18") ||
                                  (String(kr.monitoring).toLowerCase() === "tertinggal" && C.red + "18") ||
                                  C.blue + "18",
                                color:
                                  (String(kr.monitoring).toLowerCase() === "on track" && C.green) ||
                                  (String(kr.monitoring).toLowerCase() === "problem" && C.red) ||
                                  (String(kr.monitoring).toLowerCase() === "tertinggal" && C.red) ||
                                  C.blue,
                              }}>
                              {kr.monitoring || "kick off"}
                            </span>
                            <span className="text-[11.5px] font-bold" style={{ color: C.flame }}>
                              {persen}%
                            </span>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px]" style={{ color: C.mute }}>
                            <span className="flex items-center gap-1.5">
                              Assignee <AssigneeStack names={namaAssignee} colors={warnaAssignee} />
                            </span>
                            <span>Leader <b style={{ color: C.text, fontWeight: 600 }}>{kr.leader_name || "—"}</b></span>
                            <span>Bobot <b style={{ color: C.text, fontWeight: 600 }}>{kr.bobot ?? 1}</b></span>
                            <span>Target <b style={{ color: C.text, fontWeight: 600 }}>{kr.qty_target ?? 0}</b></span>
                            <span>Hasil <b style={{ color: C.text, fontWeight: 600 }}>{kr.qty_result ?? 0}</b></span>
                          </div>

                          <div className="mt-1.5">
                            <ProgressBar value={persen} color={C.flame} height={5} showTarget={false} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------- sub-komponen ------------------------------ */

function Donut({ rows, total, value, empty }) {
  if (empty || total === 0) {
    return (
      <div
        className="grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full"
        style={{ background: C.paper }}>
        <span className="text-[10px] font-bold" style={{ color: C.mute }}>
          kosong
        </span>
      </div>
    );
  }
  let acc = 0;
  const stops = rows.map((r) => {
    const from = (acc / total) * 100;
    acc += r.count;
    const to = (acc / total) * 100;
    return `${r.color} ${from}% ${to}%`;
  });
  return (
    <div
      className="relative grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(${stops.join(",")})` }}>
      <div className="absolute inset-[14px] rounded-full" style={{ background: C.card }} />
      <div className="relative text-center">
        <div
          className="num text-[16px] font-extrabold leading-none tracking-tight"
          style={{ color: C.text }}>
          {value}
        </div>
        <div
          className="mt-1 text-[8px] font-bold uppercase"
          style={{ color: C.mute, letterSpacing: ".1em" }}>
          Rerata
        </div>
      </div>
    </div>
  );
}
