/**
 * Aplikasi versi baru: seluruh menu utama memakai design system internal
 * (bukan hanya halaman workspace). Aktif lewat URL `?design=fresh`.
 */
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Target, ChevronRight, ChevronLeft, ChevronUp, ChevronDown, CheckCircle2, TrendingUp, Wallet, Users, FolderOpen, Archive, ArchiveRestore, Plus, Trash2, Trophy, CircleDot } from "lucide-react";
import { api } from "../api.js";
import { getTheme, setTheme } from "../theme.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { themeTokens } from "./tokens.js";
import { TButton, TIconButton, TCard, TStatCard, TTag, TAvatar, TAvatarList, TProgress, TInput, TEmpty, TDrawer } from "./kit.jsx";
import Shell from "./Shell.jsx";
import { AreaChart, BarList } from "./charts.jsx";
import ThemePanel from "./ThemePanel.jsx";
import MessagesPage from "./MessagesPage.jsx";
import SettingsView from "./SettingsView.jsx";
import DMChatPopup from "../components/DMChatPopup.jsx";

const RoleManagementPage = React.lazy(() =>
  import("../pages/RoleManagementPage.jsx").then((m) => ({ default: m.RoleManagementPage }))
);
import { WorkspacePage } from "./WorkspacePage.jsx";
import { OkrMonitoring } from "./OkrMonitoring.jsx";
import { PagesAdmin, PageViewer } from "./PagesAdmin.jsx";
import { monitoringMeta, persenKr } from "./monitoring.js";

const labelPeriode = (p) => {
  if (!p) return "Belum ada periode aktif";
  const nama = String(p.name || "");
  return nama.includes(String(p.year)) ? nama : `${nama} ${p.year || ""}`.trim();
};

const rupiahJuta = (n) => {
  const v = Number(n) || 0;
  if (!v) return "—";
  const jt = v / 1_000_000;
  if (jt >= 1000) return `Rp ${(jt / 1000).toFixed(jt / 1000 % 1 ? 1 : 0).replace(".", ",")} M`;
  return `Rp ${jt.toFixed(jt % 1 ? 1 : 0).replace(".", ",")} jt`;
};

const krPct = (kr) => persenKr(kr);

// Nada status performa anggota (sama dengan dashboard klasik).
const STATUS_TONE_DASH = {
  super: { fg: "#7C3AED", light: "#F5F0FF", dark: "rgba(167,139,250,.14)", label: "Super" },
  high: { fg: "#059669", light: "#E9FBF3", dark: "rgba(52,211,153,.13)", label: "High" },
  middle: { fg: "#2563EB", light: "#EEF0FF", dark: "rgba(139,139,255,.14)", label: "Middle" },
  low: { fg: "#D97706", light: "#FFF7E6", dark: "rgba(251,191,36,.13)", label: "Low" },
  bad: { fg: "#DC2626", light: "#FEF1F1", dark: "rgba(255,107,107,.13)", label: "Bad" },
};
const toneOfDash = (statusLabel) => {
  const s = (statusLabel || "").toLowerCase();
  if (s.includes("super")) return "super";
  if (s.includes("high")) return "high";
  if (s.includes("middle")) return "middle";
  if (s.includes("low")) return "low";
  if (s.includes("bad")) return "bad";
  return null;
};

/** Kontrol segmented kecil untuk switcher dashboard modern. */
function DashToggle({ t, value, onChange, options }) {
  return (
    <div
      style={{
        display: "inline-flex",
        gap: 2,
        padding: 2,
        borderRadius: t.radius.md,
        background: t.subtle,
        border: `1px solid ${t.border}`,
      }}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            style={{
              height: 26,
              padding: "0 10px",
              border: 0,
              borderRadius: t.radius.sm,
              cursor: "pointer",
              fontFamily: t.font,
              fontSize: 11,
              fontWeight: 600,
              whiteSpace: "nowrap",
              background: on ? t.card : "transparent",
              color: on ? t.accent : t.textSecondary,
              boxShadow: on ? t.shadow.card : "none",
            }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function AppShell({ currentUser, workspaces = [] }) {
  const [mode, setMode] = useState(() =>
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
  );
  const t = useMemo(() => themeTokens(mode), [mode]);

  const HALAMAN = ["dashboard", "okr", "workspaces", "dm", "settings", "theme-design", "pages", "halaman"];

  // Routing sederhana lewat hash agar refresh/deep-link tetap di halaman yang sama.
  const [page, setPage] = useState(() => {
    const h = String(window.location.hash || "").replace("#", "").split(":")[0];
    return HALAMAN.includes(h) ? h : "dashboard";
  });

  // Halaman konten (Page Control) yang sedang dibuka.
  // Riwayat halaman konten: untuk tombol "Kembali ke post sebelumnya".
  const [riwayatHalaman, setRiwayatHalaman] = useState([]);
  const halamanRef = React.useRef(null);

  const [halamanSlug, setHalamanSlug] = useState(() => {
    const raw = String(window.location.hash || "").replace("#", "");
    return raw.startsWith("halaman:") ? raw.split(":").slice(1).join(":") : null;
  });

  /* ------------------------------------------------- pengelolaan workspace */
  const [daftarWs, setDaftarWs] = useState(workspaces);
  const [tampilArsip, setTampilArsip] = useState(false);
  const [modalWs, setModalWs] = useState(null); // { name, description }
  const [busyWs, setBusyWs] = useState(false);

  useEffect(() => {
    setDaftarWs(workspaces);
  }, [workspaces]);

  async function muatWorkspace(status) {
    try {
      const data = await api.getPMWorkspaces(status);
      setDaftarWs(Array.isArray(data) ? data : []);
    } catch (e) {
      showError("Gagal memuat workspace: " + e.message);
    }
  }

  async function arsipkanWorkspace(w) {
    const ok = await showConfirm(`Arsipkan workspace "${w.name}"? Workspace akan disembunyikan dari daftar aktif.`);
    if (!ok.isConfirmed) return;
    try {
      await api.updatePMWorkspace(w.id, { status: "archived" });
      await muatWorkspace(tampilArsip ? "archived" : "active");
      showSuccess("Workspace diarsipkan");
    } catch (e) {
      showError("Gagal mengarsipkan workspace: " + e.message);
    }
  }

  async function pulihkanWorkspace(w) {
    const ok = await showConfirm(`Pulihkan workspace "${w.name}" ke daftar aktif?`);
    if (!ok.isConfirmed) return;
    try {
      await api.updatePMWorkspace(w.id, { status: "active" });
      await muatWorkspace(tampilArsip ? "archived" : "active");
      showSuccess("Workspace dipulihkan");
    } catch (e) {
      showError("Gagal memulihkan workspace: " + e.message);
    }
  }

  async function hapusWorkspace(w) {
    const ok = await showConfirm(`Hapus permanen workspace "${w.name}" beserta category, list, dan task di dalamnya?`);
    if (!ok.isConfirmed) return;
    try {
      await api.deletePMWorkspace(w.id);
      await muatWorkspace(tampilArsip ? "archived" : "active");
      showSuccess("Workspace dihapus");
    } catch (e) {
      showError("Gagal menghapus workspace: " + e.message);
    }
  }

  async function buatWorkspace() {
    if (!modalWs?.name?.trim()) return;
    try {
      setBusyWs(true);
      await api.createPMWorkspace({
        name: modalWs.name.trim(),
        description: modalWs.description || "",
        color: "#11267d",
        icon: "📁",
        is_private: false,
      });
      setModalWs(null);
      await muatWorkspace("active");
      setTampilArsip(false);
      showSuccess("Workspace dibuat");
    } catch (e) {
      showError("Gagal membuat workspace: " + e.message);
    } finally {
      setBusyWs(false);
    }
  }

  /** Hanya owner workspace (atau helpdesk) yang boleh arsip/hapus. */
  const bolehKelolaWs = (w) => {
    const admin = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");
    return admin || w.my_role === "owner" || String(w.owner_id) === String(currentUser?.id);
  };

  function gantiTampilArsip(nilai) {
    setTampilArsip(nilai);
    muatWorkspace(nilai ? "archived" : "active");
  }

  const [workspace, setWorkspace] = useState(null);

  useEffect(() => {
    const onHash = () => {
      const raw = String(window.location.hash || "").replace("#", "");
      const h = raw.split(":")[0];
      if (HALAMAN.includes(h) || h === "page") {
        const target = h === "page" ? "halaman" : h;
        setPage(target);
        if (target === "halaman") {
          const slugBaru = raw.split(":").slice(1).join(":") || null;
          const lama = halamanRef.current;
          if (lama && slugBaru && lama !== slugBaru) {
            setRiwayatHalaman((r) => [...r, lama]);
          }
          setHalamanSlug(slugBaru);
        }
        if (target !== "workspaces") setWorkspace(null);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    halamanRef.current = halamanSlug;
  }, [halamanSlug]);

  useEffect(() => {
    // Jangan menimpa sub-tab pengaturan (#settings:<tab>).
    if (page === "settings" && String(window.location.hash).startsWith("#settings:")) return;
    const target =
      page === "halaman" && halamanSlug
        ? `#halaman:${halamanSlug}`
        : workspace && page === "workspaces"
        ? `#workspaces:${workspace.id}`
        : `#${page}`;
    if (window.location.hash !== target) window.location.hash = target;
  }, [page, workspace, halamanSlug]);

  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState(null);
  // Periode bulanan tetap dipakai untuk Rangking Performa walau dashboard
  // sedang menampilkan OKR tahunan (performa anggota = OKR bulanan).
  const [monthlyPeriod, setMonthlyPeriod] = useState(null);
  const [objectives, setObjectives] = useState([]);
  const [krs, setKrs] = useState([]);
  const [performance, setPerformance] = useState([]);
  const [history, setHistory] = useState([]);
  // Integrasi dashboard dengan klasik: mode (bulanan/tahunan) & cakupan
  // (semua/OKR saya) sama, angka pun wajib sama.
  const [okrModeDash, setOkrModeDash] = useState("monthly"); // monthly | yearly
  const [viewModeDash, setViewModeDash] = useState("all"); // all | self
  const [divisionDash, setDivisionDash] = useState("all");
  const [sortByDash, setSortByDash] = useState("score");
  const [sortOrderDash, setSortOrderDash] = useState("desc");
  const [halRankDash, setHalRankDash] = useState(1);
  const PER_HAL_RANK = 10;

  useEffect(() => {
    const m = new MutationObserver(() =>
      setMode(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light")
    );
    m.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => m.disconnect();
  }, []);

  const [muatUlangOkr, setMuatUlangOkr] = useState(0);

  // Popup pesan langsung masuk (sama seperti tampilan klasik).
  const [dmPopup, setDmPopup] = useState(null);
  const [pendingDMConversation, setPendingDMConversation] = useState(null);
  const [bukaObjective, setBukaObjective] = useState({});
  const dmSeenRef = React.useRef({});

  React.useEffect(() => {
    let batal = false;

    async function cekDM() {
      if (page === "dm") return; // sedang membuka halaman pesan
      try {
        const daftar = await api.getDMConversations();
        const belum = (daftar || []).find(
          (c) =>
            Number(c.unread_count) > 0 &&
            (c.last_message_at || 0) > (dmSeenRef.current[c.id] || 0)
        );
        if (!belum || batal) return;
        dmSeenRef.current[belum.id] = belum.last_message_at || Date.now();
        setDmPopup({
          conversationId: belum.id,
          name: belum.participant_name || "Anggota",
          init: belum.participant_init,
          color: belum.participant_color,
          message: belum.last_message || "",
          time: belum.last_message_at,
          count: belum.unread_count || 1,
          minimized: false,
        });
      } catch {
        /* diamkan bila gagal */
      }
    }

    cekDM();
    const timer = setInterval(cekDM, 15000);
    return () => {
      batal = true;
      clearInterval(timer);
    };
  }, [page]);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        setLoading(true);

        // ---- Rangking performa SELALU dari OKR bulanan ----
        const p = await api.getActiveOKRPeriod().catch(() => null);
        if (batal) return;
        setMonthlyPeriod(p);

        let perf = null;
        if (p?.id) {
          const perfParams = { period_id: p.id };
          if (viewModeDash === "self" && currentUser) perfParams.user_id = currentUser.id;
          perf = await api.getDashboardPerformance(perfParams).catch(() => null);
        }
        if (batal) return;
        const rankings = Array.isArray(perf) ? perf : perf?.rankings || [];
        setPerformance(
          rankings.map((r) => ({
            ...r,
            persen: r.total_bobot ? Math.round((r.total_skor / r.total_bobot) * 100) : 0,
            performance_percent: Number(
              r.performance_percent ?? (r.total_bobot ? (r.total_skor / r.total_bobot) * 100 : 0)
            ),
          }))
        );

        // Tren juga selalu bulanan (endpoint /api/okr/trend).
        const hist = await api.getOKRTrend(6).catch(() => null);
        if (batal) return;
        setHistory(Array.isArray(hist) ? hist : hist?.trend || []);

        // ---- Mode tahunan ----
        if (okrModeDash === "yearly") {
          const yp = await api.getActiveYearlyPeriod().catch(() => null);
          if (batal) return;
          if (!yp) {
            setPeriod(null);
            setObjectives([]);
            setKrs([]);
            return;
          }
          const krParams = { period_id: yp.id };
          if (viewModeDash === "self" && currentUser) krParams.assignee_id = currentUser.id;
          const [objs, kr] = await Promise.all([
            api.getYearlyObjectives({ period_id: yp.id }).catch(() => []),
            api.getYearlyKeyResults(krParams).catch(() => []),
          ]);
          if (batal) return;
          const mapped = (kr || []).map((k) => ({
            ...k,
            qty_result: Number(k.qty_result || 0),
            qty_target: Number(k.qty_target || 0),
            assignee_name:
              String(k.assignee_names || "").split(",")[0].trim() ||
              k.leader_name ||
              "Tanpa assignee",
          }));
          const ids = new Set(mapped.map((k) => k.objective_id));
          setPeriod({ ...yp, status: yp.status || "active" });
          setObjectives((objs || []).filter((o) => ids.has(o.id)));
          setKrs(mapped);
          return;
        }

        // ---- Mode bulanan ----
        if (!p?.id) {
          setPeriod(null);
          setObjectives([]);
          setKrs([]);
          return;
        }
        const krParams = { period_id: p.id };
        if (viewModeDash === "self" && currentUser) krParams.user_id = currentUser.id;
        const [objs, kr] = await Promise.all([
          api.getObjectives({ period_id: p.id }).catch(() => []),
          api.getKeyResults(krParams).catch(() => []),
        ]);
        if (batal) return;
        const ids = new Set((kr || []).map((k) => k.objective_id));
        setPeriod(p);
        setObjectives((objs || []).filter((o) => ids.has(o.id)));
        setKrs(kr || []);
      } catch (e) {
        showError("Gagal memuat data OKR: " + e.message);
      } finally {
        if (!batal) setLoading(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, [muatUlangOkr, okrModeDash, viewModeDash, currentUser]);

  const krsByObjective = useMemo(() => {
    const map = {};
    krs.forEach((kr) => {
      (map[kr.objective_id] = map[kr.objective_id] || []).push(kr);
    });
    return map;
  }, [krs]);

  const objectivePct = (id) => {
    const list = krsByObjective[id] || [];
    if (!list.length) return 0;
    const bobot = list.reduce((s, kr) => s + (Number(kr.bobot) || 1), 0);
    const total = list.reduce((s, kr) => s + krPct(kr) * (Number(kr.bobot) || 1), 0);
    return bobot ? Math.round(total / bobot) : 0;
  };

  const rataRata = objectives.length
    ? Math.round(objectives.reduce((s, o) => s + objectivePct(o.id), 0) / objectives.length)
    : 0;

  /* ------------------------------------------------------------- halaman */
  const bolehTema = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");

  const navigasi = (id) => {
    const teks = String(id);
    if (teks.startsWith("page:") || teks.startsWith("halaman:")) {
      const slug = teks.split(":").slice(1).join(":");
      if (page === "halaman" && halamanSlug && halamanSlug !== slug) {
        setRiwayatHalaman((r) => [...r, halamanSlug]);
      }
      setHalamanSlug(slug);
      setPage("halaman");
      setWorkspace(null);
      return;
    }
    setPage(id);
    if (id !== "halaman") {
      setHalamanSlug(null);
      setRiwayatHalaman([]);
    }
    setWorkspace(null);
  };

  const kembaliHalaman = () => {
    setRiwayatHalaman((r) => {
      if (!r.length) return r;
      const sebelumnya = r[r.length - 1];
      setHalamanSlug(sebelumnya);
      setPage("halaman");
      return r.slice(0, -1);
    });
  };

  /** Dari hasil pencarian anggota: buka DM dengan anggota tersebut. */
  async function bukaDM(member) {
    if (!member?.id) return;
    if (String(member.id) === String(currentUser?.id)) {
      setPage("settings");
      setWorkspace(null);
      return;
    }
    try {
      const { id } = await api.createDMConversation({ participant_id: member.id });
      setPendingDMConversation(id);
      setPage("dm");
      setWorkspace(null);
    } catch (e) {
      showError("Gagal membuka Direct Messages: " + e.message);
    }
  }

  let isi = null;

  if (page === "workspaces" && workspace) {
    isi = (
      <WorkspacePage
        embedded
        currentUser={currentUser}
        workspaces={workspaces}
        workspace={workspace}
        onSelectWorkspace={setWorkspace}
        onBack={() => setWorkspace(null)}
      />
    );
  } else if (page === "dashboard") {
    // --- data untuk grafik ---
    const bulanUrut = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const tren = (Array.isArray(history) ? [...history] : [])
      .map((h) => ({
        // /api/okr/trend mengirim { label, value }; endpoint lama mengirim
        // { month, year, average_percent } — keduanya didukung.
        label: h.label || String(h.month || "").slice(0, 3) + " " + String(h.year || "").slice(2),
        value: Number(h.value ?? h.average_percent) || 0,
        kunci: (Number(h.year) || 0) * 12 + Math.max(0, bulanUrut.indexOf(h.month)),
      }))
      .sort((a, b) => a.kunci - b.kunci);

    const perDivisi = Object.values(
      performance.reduce((acc, perfItem) => {
        const key = perfItem.division_name || "Tanpa divisi";
        acc[key] = acc[key] || { label: key, total: 0, n: 0 };
        acc[key].total += perfItem.persen || 0;
        acc[key].n += 1;
        return acc;
      }, {})
    )
      .map((d) => ({ label: d.label, value: Math.round(d.total / d.n), jumlah: d.n }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    // --- statistik capaian (definisi sama dengan dashboard klasik) ---
    const totalKR = krs.length;
    const filledKR = krs.filter((kr) => Number(kr.qty_result) > 0).length;
    const achievedKR = krs.filter(
      (kr) => Number(kr.qty_target) > 0 && Number(kr.qty_result) >= Number(kr.qty_target)
    ).length;
    const krStats = { total: totalKR, filled: filledKR, achieved: achievedKR, empty: totalKR - filledKR };

    const capaianObjective = new Map();
    krs.forEach((kr) => {
      const key = kr.objective_id;
      if (!key) return;
      if (!capaianObjective.has(key)) capaianObjective.set(key, { total: 0, done: 0 });
      const o = capaianObjective.get(key);
      o.total += 1;
      if (Number(kr.qty_target) > 0 && Number(kr.qty_result) >= Number(kr.qty_target)) o.done += 1;
    });
    const objectiveStats = {
      total: capaianObjective.size,
      achieved: [...capaianObjective.values()].filter((o) => o.total > 0 && o.done === o.total).length,
    };
    const pctObjective = objectiveStats.total
      ? Math.round((objectiveStats.achieved / objectiveStats.total) * 100)
      : 0;
    const pctKR = krStats.total ? Math.round((krStats.achieved / krStats.total) * 100) : 0;

    // --- ranking performa (sumber: OKR bulanan, sama dengan klasik) ---
    const punyaDataRank = (r) =>
      Number(r.performance_percent) > 0 ||
      (Array.isArray(r.key_results) && r.key_results.some((k) => Number(k.qty_result) > 0));
    const daftarDivisi = [...new Set(performance.map((r) => r.division_name).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    let rankingTampil = performance.filter(punyaDataRank);
    if (divisionDash !== "all") rankingTampil = rankingTampil.filter((r) => r.division_name === divisionDash);
    rankingTampil = [...rankingTampil].sort((a, b) => {
      if (sortByDash === "name") {
        return sortOrderDash === "asc"
          ? String(a.user_name || "").localeCompare(String(b.user_name || ""))
          : String(b.user_name || "").localeCompare(String(a.user_name || ""));
      }
      const av = Number(a.performance_percent || 0);
      const bv = Number(b.performance_percent || 0);
      return sortOrderDash === "asc" ? av - bv : bv - av;
    });
    const totalHalamanRank = Math.max(1, Math.ceil(rankingTampil.length / PER_HAL_RANK));
    const halamanRankAktif = Math.min(halRankDash, totalHalamanRank);
    const rankTampil = rankingTampil.slice(
      (halamanRankAktif - 1) * PER_HAL_RANK,
      halamanRankAktif * PER_HAL_RANK
    );

    const urutRanking = (kolom) => {
      if (sortByDash === kolom) setSortOrderDash((o) => (o === "asc" ? "desc" : "asc"));
      else {
        setSortByDash(kolom);
        setSortOrderDash(kolom === "name" ? "asc" : "desc");
      }
      setHalRankDash(1);
    };

    const statusRank = (r) => {
      if (!punyaDataRank(r)) return { label: "Belum diisi", fg: t.textMuted, bg: t.subtle };
      const meta = STATUS_TONE_DASH[toneOfDash(r.status_label)];
      if (!meta) return { label: r.status_label || "-", fg: r.status_color || t.textMuted, bg: t.subtle };
      return { label: meta.label, fg: meta.fg, bg: mode === "dark" ? meta.dark : meta.light };
    };

    isi = (
      <div style={{ padding: 20, overflowY: "auto" }}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
              Dashboard OKR
            </h1>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: t.textSecondary }}>
              {viewModeDash === "self" ? "Performa Anda" : "Ringkasan performa organisasi"} ·{" "}
              {okrModeDash === "yearly" ? null : "OKR Bulanan "}
              <b style={{ color: t.text }}>{labelPeriode(period)}</b>
              {period?.due_date
                ? ` · ${okrModeDash === "yearly" ? "berakhir" : "penutupan"} ${new Date(period.due_date).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DashToggle
              t={t}
              value={okrModeDash}
              onChange={(v) => {
                setOkrModeDash(v);
                setHalRankDash(1);
              }}
              options={[
                { id: "monthly", label: "OKR Bulanan" },
                { id: "yearly", label: "OKR Tahunan" },
              ]}
            />
            <DashToggle
              t={t}
              value={viewModeDash}
              onChange={(v) => {
                setViewModeDash(v);
                setHalRankDash(1);
              }}
              options={[
                { id: "all", label: "Semua OKR" },
                { id: "self", label: "OKR Saya" },
              ]}
            />
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "0 10px",
                height: 30,
                borderRadius: t.radius.md,
                border: `1px solid ${t.border}`,
                background: t.card,
                color: t.textMuted,
                fontSize: 11,
                fontWeight: 600,
              }}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: period?.status === "active" ? t.success : t.textMuted,
                }}
              />
              {period?.status === "active" ? "Berlaku" : "Ditutup"}
            </div>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <TStatCard t={t} label="Objective" value={objectives.length} foot="periode aktif" icon={<Target size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Key Result" value={krs.length} foot="seluruh objective" icon={<TrendingUp size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Rata-rata progres" value={rataRata} suffix="%" foot="berbobot" icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard
            t={t}
            label="Revenue periode"
            value={rupiahJuta(period?.revenue_target)}
            foot={Number(period?.revenue_target) > 0 ? "target periode ini" : "belum diisi"}
            icon={<Wallet size={30} strokeWidth={1.6} />}
          />
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <TStatCard
            t={t}
            label="Objective Tercapai"
            value={objectiveStats.achieved}
            suffix={`/${objectiveStats.total}`}
            icon={<Target size={30} strokeWidth={1.6} />}
            foot={
              <div style={{ width: "100%" }}>
                <TProgress t={t} value={pctObjective} width="100%" height={6} color={t.info} />
                <div style={{ marginTop: 6, fontSize: 11, fontWeight: 600 }}>
                  {pctObjective}% dari {objectiveStats.total} objective
                </div>
              </div>
            }
          />
          <TStatCard
            t={t}
            label="Key Result Tercapai"
            value={krStats.achieved}
            suffix={`/${krStats.total}`}
            icon={<CircleDot size={30} strokeWidth={1.6} />}
            foot={
              <div style={{ width: "100%" }}>
                <TProgress t={t} value={pctKR} width="100%" height={6} color={t.success} />
                <div style={{ marginTop: 6, fontSize: 11, fontWeight: 600 }}>
                  {pctKR}% target tercapai · {krStats.filled} dari {krStats.total} KR terisi
                </div>
              </div>
            }
          />
        </div>

        {/* 70% tren + 30% ranking performa (tinggi kedua kartu sama) */}
        <div className="mb-4 grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[7fr_3fr]">
          <TCard t={t} style={{ height: 380, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}`, flexShrink: 0 }}>
              <TrendingUp size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Tren rata-rata progres</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{tren.length} periode terakhir</span>
            </div>
            <div style={{ padding: "8px 12px 12px", flex: 1, minHeight: 0 }}>
              <AreaChart t={t} data={tren} height={300} />
            </div>
          </TCard>

          <TCard t={t} style={{ height: 380, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}`, flexShrink: 0 }}>
              <Trophy size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Rangking Performa</span>
              <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>{rankingTampil.length} anggota</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 16px", borderBottom: `1px solid ${t.border}`, flexShrink: 0 }}>
              <select
                value={divisionDash}
                onChange={(e) => {
                  setDivisionDash(e.target.value);
                  setHalRankDash(1);
                }}
                style={{
                  height: 24,
                  maxWidth: 150,
                  padding: "0 4px",
                  borderRadius: t.radius.sm,
                  border: `1px solid ${t.border}`,
                  background: t.card,
                  color: t.textSecondary,
                  fontFamily: t.font,
                  fontSize: 10,
                }}>
                <option value="all">Semua divisi</option>
                {daftarDivisi.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <span style={{ marginLeft: "auto", fontSize: 9.5, color: t.textMuted, whiteSpace: "nowrap" }}>
                OKR Bulanan {monthlyPeriod?.name || ""}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "24px minmax(0,1fr) 44px 64px", gap: 6, padding: "5px 16px", borderBottom: `1px solid ${t.border}`, flexShrink: 0, fontSize: 9.5, fontWeight: 700, color: t.textMuted }}>
              <span>#</span>
              <button
                type="button"
                onClick={() => urutRanking("name")}
                style={{ display: "inline-flex", alignItems: "center", gap: 2, padding: 0, border: 0, background: "transparent", color: "inherit", font: "inherit", cursor: "pointer" }}>
                Nama
                {sortByDash === "name" && (sortOrderDash === "asc" ? <ChevronUp size={9} /> : <ChevronDown size={9} />)}
              </button>
              <button
                type="button"
                onClick={() => urutRanking("score")}
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 2, padding: 0, border: 0, background: "transparent", color: "inherit", font: "inherit", cursor: "pointer" }}>
                Skor
                {sortByDash === "score" && (sortOrderDash === "asc" ? <ChevronUp size={9} /> : <ChevronDown size={9} />)}
              </button>
              <span style={{ textAlign: "right" }}>Status</span>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
              {rankTampil.length === 0 ? (
                <div style={{ padding: 16, fontSize: 11.5, color: t.textMuted }}>Belum ada data performa.</div>
              ) : (
                rankTampil.map((r, idx) => {
                  const pct = Number(r.performance_percent || 0);
                  const st = statusRank(r);
                  const nomor = (halamanRankAktif - 1) * PER_HAL_RANK + idx + 1;
                  const medal =
                    divisionDash === "all" && sortByDash === "score" && sortOrderDash === "desc" ? nomor : null;
                  return (
                    <div
                      key={r.user_id || r.user_name}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "24px minmax(0,1fr) 44px 64px",
                        gap: 6,
                        alignItems: "center",
                        padding: "3px 16px",
                        minHeight: 24,
                        borderBottom: `1px solid ${t.border}`,
                      }}>
                      <span
                        style={{
                          display: "grid",
                          placeItems: "center",
                          width: 18,
                          height: 18,
                          borderRadius: 5,
                          fontSize: 9,
                          fontWeight: 800,
                          background:
                            medal === 1
                              ? "linear-gradient(135deg,#FDE68A,#F59E0B)"
                              : medal === 2
                              ? "linear-gradient(135deg,#E5E7EB,#9CA3AF)"
                              : medal === 3
                              ? "linear-gradient(135deg,#FED7AA,#EA580C)"
                              : t.subtle,
                          color: medal ? "#431407" : t.textMuted,
                        }}>
                        {medal ?? nomor}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <TAvatar t={t} name={r.user_name || "-"} size={20} />
                        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 10.5, fontWeight: 600, color: t.text }}>
                          {r.user_name || "-"}
                          <span style={{ color: t.textMuted, fontWeight: 400 }}>
                            {r.division_name ? ` · ${r.division_name}` : ""}
                          </span>
                        </span>
                      </div>
                      <span style={{ fontSize: 10.5, fontWeight: 700, textAlign: "right", whiteSpace: "nowrap", color: pct > 0 ? t.text : t.textMuted }}>
                        {pct.toFixed(1)}%
                      </span>
                      <span
                        style={{
                          justifySelf: "end",
                          maxWidth: 64,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontSize: 9,
                          fontWeight: 700,
                          padding: "1px 5px",
                          borderRadius: 999,
                          color: st.fg,
                          background: st.bg,
                          border: `1px solid ${st.fg}45`,
                        }}>
                        {st.label}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, padding: "5px 16px", borderTop: `1px solid ${t.border}`, flexShrink: 0 }}>
              <span style={{ fontSize: 9.5, color: t.textMuted }}>
                {rankingTampil.length
                  ? `${(halamanRankAktif - 1) * PER_HAL_RANK + 1}–${Math.min(
                      halamanRankAktif * PER_HAL_RANK,
                      rankingTampil.length
                    )} dari ${rankingTampil.length}`
                  : "0 anggota"}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <button
                  type="button"
                  onClick={() => setHalRankDash((p) => Math.max(1, p - 1))}
                  disabled={halamanRankAktif <= 1}
                  style={{
                    width: 20,
                    height: 20,
                    display: "grid",
                    placeItems: "center",
                    border: `1px solid ${t.border}`,
                    borderRadius: 5,
                    background: t.card,
                    color: t.textSecondary,
                    cursor: halamanRankAktif <= 1 ? "default" : "pointer",
                    opacity: halamanRankAktif <= 1 ? 0.4 : 1,
                  }}>
                  <ChevronLeft size={12} />
                </button>
                <span style={{ fontSize: 9.5, fontWeight: 700, color: t.text }}>
                  {halamanRankAktif}/{totalHalamanRank}
                </span>
                <button
                  type="button"
                  onClick={() => setHalRankDash((p) => Math.min(totalHalamanRank, p + 1))}
                  disabled={halamanRankAktif >= totalHalamanRank}
                  style={{
                    width: 20,
                    height: 20,
                    display: "grid",
                    placeItems: "center",
                    border: `1px solid ${t.border}`,
                    borderRadius: 5,
                    background: t.card,
                    color: t.textSecondary,
                    cursor: halamanRankAktif >= totalHalamanRank ? "default" : "pointer",
                    opacity: halamanRankAktif >= totalHalamanRank ? 0.4 : 1,
                  }}>
                  <ChevronRight size={12} />
                </button>
              </div>
            </div>
          </TCard>
        </div>

        {/* baris detail: kiri = objective, kanan = divisi */}
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
          <div style={{ display: "grid", gap: 16 }}>
            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
                <Target size={15} color={t.accent} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Progres per objective</span>
                {objectives.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const semua = objectives.every((o) => bukaObjective[o.id]);
                      setBukaObjective(semua ? {} : Object.fromEntries(objectives.map((o) => [o.id, true])));
                    }}
                    style={{ marginLeft: "auto", border: 0, background: "transparent", color: t.accent, fontSize: 10.5, fontWeight: 600, cursor: "pointer", fontFamily: t.font }}>
                    {objectives.every((o) => bukaObjective[o.id]) ? "Tutup semua" : "Buka semua"}
                  </button>
                )}
              </div>
              <div style={{ padding: "6px 16px 14px" }}>
                {objectives.length === 0 ? (
                  <TEmpty t={t} title="Belum ada objective" hint="Objective periode ini belum diisi." />
                ) : (
                  objectives.map((o) => {
                    const pct = objectivePct(o.id);
                    const daftar = krsByObjective[o.id] || [];
                    const terbuka = !!bukaObjective[o.id];
                    return (
                      <div key={o.id} style={{ padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
                        <button
                          type="button"
                          onClick={() => setBukaObjective((v) => ({ ...v, [o.id]: !v[o.id] }))}
                          style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: 0, border: 0, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: t.font }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {o.name}
                          </span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: t.accent, width: 42, textAlign: "right" }}>{pct}%</span>
                          <ChevronDown size={15} style={{ color: t.textMuted, flexShrink: 0, transform: terbuka ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
                        </button>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                          <TProgress t={t} value={pct} width="100%" height={6} />
                          <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>{daftar.length} KR</span>
                        </div>

                        {/* rincian tiap key result */}
                        {terbuka && daftar.length > 0 && (
                          <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                            {daftar.map((kr) => {
                              const pKr = krPct(kr);
                              const monMeta = monitoringMeta(kr.monitoring);
                              const assignee = (kr.assignee_names || "").split(",").filter(Boolean);
                              const warnaBar = monMeta.warna;
                              const chip = {
                                display: "inline-flex", alignItems: "center", gap: 5,
                                padding: "3px 8px", borderRadius: 999, background: t.card,
                                border: `1px solid ${t.border}`, fontSize: 10.5, color: t.textMuted,
                                whiteSpace: "nowrap",
                              };
                              return (
                                <div
                                  key={kr.id}
                                  style={{
                                    padding: "10px 12px", borderRadius: t.radius.md,
                                    background: t.subtle, border: `1px solid ${t.border}`,
                                  }}>
                                  {/* baris 1: nama + status + persen */}
                                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <span style={{
                                      flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: t.text,
                                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                    }}>
                                      {kr.name}
                                    </span>
                                    <span style={{
                                      fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999,
                                      background: `color-mix(in srgb, ${monMeta.warna} 14%, transparent)`,
                                      color: monMeta.warna, whiteSpace: "nowrap",
                                    }}>
                                      {monMeta.label}
                                    </span>
                                    <span style={{
                                      fontSize: 12, fontWeight: 700, color: t.accent,
                                      width: 36, textAlign: "right",
                                    }}>
                                      {pKr}%
                                    </span>
                                  </div>

                                  {/* baris 2: meta sebagai chip terpisah */}
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                                    <span style={chip}>
                                      <TAvatarList t={t} names={assignee} size={16} emptyText="tanpa assignee" />
                                    </span>
                                    <span style={chip}>Leader: <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.leader_name || "—"}</b></span>
                                    <span style={chip}>Bobot <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.bobot ?? "—"}</b></span>
                                    <span style={chip}>Target <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.qty_target ?? "—"}</b></span>
                                    <span style={chip}>Hasil <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.qty_result ?? "—"}</b></span>
                                  </div>

                                  {/* baris 3: progress penuh */}
                                  <div style={{ marginTop: 9 }}>
                                    <TProgress t={t} value={pKr} width="100%" height={6} color={warnaBar} />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </TCard>


          </div>

          <TCard t={t}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
              <Users size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Rata-rata progres divisi</span>
            </div>
            <div style={{ padding: "14px 16px 16px" }}>
              <p style={{ margin: "0 0 12px", fontSize: 11, lineHeight: 1.5, color: t.textMuted }}>
                Rata-rata skor KR anggota per divisi (skor = progres KR berbobot bobot KR).
              </p>
              <BarList t={t} items={perDivisi} max={100} />
              <p style={{ margin: "12px 0 0", fontSize: 10.5, color: t.textMuted }}>
                {performance.length === 0
                  ? "Belum ada anggota dengan skor KR pada periode ini."
                  : "Sumber: skor KR tiap anggota (okr_kr_assignees) dikelompokkan menurut divisi anggota."}
              </p>
            </div>
          </TCard>
        </div>
      </div>
    );

  } else if (page === "workspaces") {
    isi = (
      <div style={{ padding: 20, overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
              Workspaces
            </h1>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: t.textSecondary }}>
              Kelola proyek, task, dan kolaborasi tim Anda
            </p>
          </div>
          <div style={{ display: "inline-flex", gap: 2, padding: 3, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
            {[
              { id: false, label: "Aktif" },
              { id: true, label: "Arsip" },
            ].map((f) => (
              <button
                key={String(f.id)}
                onClick={() => gantiTampilArsip(f.id)}
                style={{
                  height: 28, padding: "0 12px", borderRadius: t.radius.sm, border: 0, cursor: "pointer",
                  fontFamily: t.font, fontSize: 11.5, fontWeight: 600,
                  background: tampilArsip === f.id ? t.card : "transparent",
                  color: tampilArsip === f.id ? t.accent : t.textSecondary,
                  boxShadow: tampilArsip === f.id ? t.shadow.card : "none",
                }}>
                {f.label}
              </button>
            ))}
          </div>
          <TButton t={t} variant="primary" icon={<Plus size={14} />} onClick={() => setModalWs({ name: "", description: "" })}>
            Workspace
          </TButton>
        </div>
        <div style={{ height: 16 }} />

        {daftarWs.length === 0 ? (
          <TCard t={t} padding={26}>
            <TEmpty
              t={t}
              title={tampilArsip ? "Tidak ada workspace diarsipkan" : "Belum ada workspace"}
              hint={tampilArsip ? "Workspace yang diarsipkan akan muncul di sini." : "Buat workspace pertama lewat tombol Workspace di atas."}
            />
          </TCard>
        ) : (
          <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))" }}>
            {daftarWs.map((w) => (
              <div
                key={w.id}
                onClick={() => setWorkspace(w)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter") setWorkspace(w); }}
                style={{
                  position: "relative", textAlign: "left", cursor: "pointer", background: t.card,
                  border: `1px solid ${t.border}`, borderRadius: t.radius.lg, boxShadow: t.shadow.card,
                  padding: 16, fontFamily: t.font,
                }}>
                <div style={{ position: "absolute", top: 10, right: 10, display: "flex", gap: 2 }}>
                  {!bolehKelolaWs(w) ? null : w.status === "archived" ? (
                    <>
                      <TIconButton t={t} title="Pulihkan workspace" onClick={(e) => { e.stopPropagation(); pulihkanWorkspace(w); }} style={{ width: 26, height: 26 }}>
                        <ArchiveRestore size={13} />
                      </TIconButton>
                      <TIconButton t={t} title="Hapus permanen" onClick={(e) => { e.stopPropagation(); hapusWorkspace(w); }} style={{ width: 26, height: 26, color: t.danger }}>
                        <Trash2 size={13} />
                      </TIconButton>
                    </>
                  ) : (
                    <>
                      <TIconButton t={t} title="Arsipkan workspace" onClick={(e) => { e.stopPropagation(); arsipkanWorkspace(w); }} style={{ width: 26, height: 26 }}>
                        <Archive size={13} />
                      </TIconButton>
                      <TIconButton t={t} title="Hapus workspace" onClick={(e) => { e.stopPropagation(); hapusWorkspace(w); }} style={{ width: 26, height: 26, color: t.danger }}>
                        <Trash2 size={13} />
                      </TIconButton>
                    </>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{
                    width: 40, height: 40, borderRadius: t.radius.sm, display: "grid", placeItems: "center",
                    background: t.accentSoft, color: t.accent, border: `1px solid ${t.primary200}`, fontSize: 18,
                  }}>
                    {w.icon || <FolderOpen size={18} />}
                  </span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {w.name}
                    </span>
                    <span style={{ display: "block", fontSize: 11.5, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {w.description || "Workspace"}
                    </span>
                  </span>
                  <ChevronRight size={16} color={t.textMuted} />
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
                  <TTag t={t} tone={w.status === "archived" ? "neutral" : "success"}>
                    {w.status === "archived" ? "Archived" : "Aktif"}
                  </TTag>
                  <TTag t={t} tone="brand">{w.visibility === "private" ? "Private" : "Public"}</TTag>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  } else if (page === "dm") {
    isi = (
      <MessagesPage
        t={t}
        currentUser={currentUser}
        openConversationId={pendingDMConversation}
        onConversationOpened={() => setPendingDMConversation(null)}
      />
    );
  } else if (page === "role-management") {
    isi = (
      <Suspense fallback={<div style={{ padding: 24, color: t.textMuted }}>Memuat…</div>}>
        <RoleManagementPage currentUser={currentUser} />
      </Suspense>
    );
  } else if (page === "theme-design") {
    isi = <ThemePanel currentUser={currentUser} />;
  } else if (page === "settings") {
    isi = (
      <SettingsView t={t} currentUser={currentUser} />
    );
  } else if (page === "pages") {
    isi = <PagesAdmin t={t} onNavigate={navigasi} />;
  } else if (page === "halaman") {
    isi = (
      <PageViewer
        t={t}
        slug={halamanSlug}
        onKembali={riwayatHalaman.length ? kembaliHalaman : null}
        kembaliLabel="Kembali ke post sebelumnya"
      />
    );
  }

  return (
    <>
    <DMChatPopup
      data={dmPopup}
      currentUser={currentUser}
      onOpen={() => {
        if (dmPopup) setPendingDMConversation(dmPopup.conversationId);
        setDmPopup(null);
        setPage("dm");
      }}
      onToggleMinimize={() => setDmPopup((p) => (p ? { ...p, minimized: !p.minimized } : p))}
      onClose={() => setDmPopup(null)}
    />
    <Shell
      t={t}
      user={currentUser}
      page={page}
      onNavigate={navigasi}
      onOpenDM={bukaDM}
      halamanAktif={halamanSlug}
      darkMode={mode === "dark"}
      onToggleTheme={() => {
        const next = getTheme() === "dark" ? "light" : "dark";
        setTheme(next);
        setMode(next);
      }}
      onLogout={async () => {
        try {
          await api.logout();
        } catch {
          /* abaikan */
        }
        window.location.href = window.location.pathname;
      }}
      workspaces={workspaces}
      activeId={workspace?.id}
      onSelect={(w) => {
        setPage("workspaces");
        setWorkspace(w);
      }}>
      <TDrawer
        t={t}
        open={!!modalWs}
        onClose={() => setModalWs(null)}
        title="Workspace baru"
        footer={(
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <TButton t={t} onClick={() => setModalWs(null)}>Batal</TButton>
            <TButton t={t} variant="primary" disabled={busyWs || !modalWs?.name?.trim()} onClick={buatWorkspace}>
              {busyWs ? "Menyimpan…" : "Buat"}
            </TButton>
          </div>
        )}>
        <div style={{ display: "grid", gap: 12 }}>
          <TInput
            t={t}
            label="Nama workspace"
            value={modalWs?.name || ""}
            onChange={(e) => setModalWs((p) => ({ ...p, name: e.target.value }))}
            placeholder="Contoh: Marketing 2027"
            autoFocus
          />
          <TInput
            t={t}
            label="Deskripsi (opsional)"
            value={modalWs?.description || ""}
            onChange={(e) => setModalWs((p) => ({ ...p, description: e.target.value }))}
            placeholder="Tujuan singkat workspace"
          />
        </div>
      </TDrawer>

      {page === "okr" ? (
        <OkrMonitoring
          t={t}
          objectives={objectives}
          krsByObjective={krsByObjective}
          objectivePct={objectivePct}
          period={period}
          currentUser={currentUser}
          onReload={() => setMuatUlangOkr((n) => n + 1)}
        />
      ) : (
        isi
      )}
    </Shell>
    </>
  );
}
