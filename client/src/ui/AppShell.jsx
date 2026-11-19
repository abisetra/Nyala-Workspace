/**
 * Aplikasi versi baru: seluruh menu utama memakai design system internal
 * (bukan hanya halaman workspace). Aktif lewat URL `?design=fresh`.
 */
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Target, ChevronRight, CheckCircle2, TrendingUp, Wallet, Users, FolderOpen, Archive, ArchiveRestore, Plus, Trash2 } from "lucide-react";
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
        // ---- Mode tahunan: periode & KR tahunan, ranking per assignee ----
        if (okrModeDash === "yearly") {
          const yp = await api.getActiveYearlyPeriod().catch(() => null);
          if (batal) return;
          if (!yp) {
            setPeriod(null);
            setObjectives([]);
            setKrs([]);
            setPerformance([]);
            setHistory([]);
            return;
          }
          const krTahun = await api.getYearlyKeyResults({ period_id: yp.id }).catch(() => []);
          const mapped = (krTahun || []).map((k) => ({
            ...k,
            qty_result: Number(k.qty_result || 0),
            qty_target: Number(k.qty_target || 0),
            assignee_name:
              String(k.assignee_names || "").split(",")[0].trim() ||
              k.leader_name ||
              "Tanpa assignee",
          }));
          // Ranking tahunan dihitung per assignee (logika sama dengan klasik).
          const perOrang = new Map();
          mapped.forEach((kr) => {
            const kunci = kr.assignee_name;
            if (!perOrang.has(kunci)) {
              perOrang.set(kunci, { user_name: kunci, division_name: null, total: 0, nilai: 0, diisi: 0 });
            }
            const r = perOrang.get(kunci);
            r.total += 1;
            if (kr.qty_result > 0) r.diisi += 1;
            if (kr.qty_target > 0) r.nilai += Math.min(100, (kr.qty_result / kr.qty_target) * 100);
          });
          const rankingsTahunan = [...perOrang.values()].map((r) => ({
            user_name: r.user_name,
            division_name: r.division_name,
            performance_percent: r.total ? r.nilai / r.total : 0,
            filled_count: r.diisi,
          }));
          setPeriod({ ...yp, status: yp.status || "active" });
          setObjectives([]);
          setKrs(mapped);
          setPerformance(rankingsTahunan);
          setHistory([]);
          return;
        }
        // ---- Mode bulanan (sumber sama dengan klasik: active_okr_period) ----
        const p = await api.getActiveOKRPeriod().catch(() => null);
        if (batal) return;
        setPeriod(p);
        if (p?.id) {
          const params = { period_id: p.id };
          if (viewModeDash === "self" && currentUser) params.user_id = currentUser.id;
          const [objs, kr, perf, hist] = await Promise.all([
            api.getObjectives({ period_id: p.id }).catch(() => []),
            api.getKeyResults(params).catch(() => []),
            api.getDashboardPerformance(params).catch(() => null),
            api.getOKRTrend(6).catch(() => null),
          ]);
          if (batal) return;
          setObjectives(objs || []);
          setKrs(kr || []);
          // Endpoint performa mengembalikan { rankings: [...] }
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
          setHistory(Array.isArray(hist) ? hist : hist?.trend || []);
        }
      } catch (e) {
        showError("Gagal memuat data OKR: " + e.message);
      } finally {
        if (!batal) setLoading(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, [muatUlangOkr, okrModeDash, viewModeDash]);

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
  const selesai = objectives.filter((o) => objectivePct(o.id) >= 100).length;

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

    isi = (
      <div style={{ padding: 20, overflowY: "auto" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
          Dashboard OKR
        </h1>
        <p style={{ margin: "6px 0 16px", fontSize: 13, color: t.textSecondary }}>
          {`Periode aktif ${labelPeriode(period)}`}
          {period?.due_date ? ` · penutupan ${new Date(period.due_date).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}` : ""}
        </p>

        <div className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <TStatCard t={t} label="Objective" value={objectives.length} foot={`${selesai} tercapai`} icon={<Target size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Key Result" value={krs.length} foot="seluruh objective" icon={<TrendingUp size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Rata-rata progres" value={rataRata} suffix="%" foot={`${krs.length} key result`} icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard
            t={t}
            label="Revenue periode"
            value={rupiahJuta(period?.revenue_target)}
            foot={Number(period?.revenue_target) > 0 ? "target periode ini" : "belum diisi"}
            icon={<Wallet size={30} strokeWidth={1.6} />}
          />
        </div>

        {/* baris grafik */}
        <div className="mb-4">
          <TCard t={t}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
              <TrendingUp size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Tren rata-rata progres</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{tren.length} periode terakhir</span>
            </div>
            <div style={{ padding: "8px 12px 12px" }}>
              <AreaChart t={t} data={tren} />
            </div>
          </TCard>
        </div>

        {/* baris detail: kiri = objective + performa anggota, kanan = divisi */}
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
          <div style={{ display: "grid", gap: 16 }}>
            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
                <Target size={15} color={t.accent} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Progres per objective</span>
              </div>
              <div style={{ padding: "6px 16px 14px" }}>
                {objectives.length === 0 ? (
                  <TEmpty t={t} title="Belum ada objective" hint="Objective periode ini belum diisi." />
                ) : (
                  objectives.map((o) => {
                    const pct = objectivePct(o.id);
                    const daftar = krsByObjective[o.id] || [];
                    return (
                      <div key={o.id} style={{ padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {o.name}
                          </span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: t.accent, width: 42, textAlign: "right" }}>{pct}%</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                          <TProgress t={t} value={pct} width="100%" height={6} />
                          <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>{daftar.length} KR</span>
                        </div>

                        {/* rincian tiap key result */}
                        {daftar.length > 0 && (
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

            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
                <Users size={15} color={t.accent} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Performa anggota</span>
                <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>
                  {performance.length} anggota
                </span>
              </div>
              <div style={{ padding: "8px 16px 14px" }}>
                {performance.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada data performa</div>
                ) : (
                  performance.slice(0, 6).map((perfItem, i) => (
                    <div
                      key={perfItem.user_id || i}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, padding: "8px 0",
                        borderBottom: i < Math.min(5, performance.length - 1) ? `1px solid ${t.border}` : "none",
                      }}>
                      <TAvatar t={t} name={perfItem.user_name || "-"} size={26} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {perfItem.user_name || "-"}
                        </div>
                        <div style={{ fontSize: 10.5, color: t.textMuted }}>
                          {perfItem.division_name || "-"} · bobot {perfItem.total_bobot || 0}
                        </div>
                      </div>
                      <span style={{ width: 90 }}>
                        <TProgress t={t} value={perfItem.persen || 0} width={90} height={5} />
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: t.accent, width: 38, textAlign: "right" }}>
                        {perfItem.persen}%
                      </span>
                    </div>
                  ))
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
    isi = <MessagesPage t={t} currentUser={currentUser} />;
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
      onOpen={() => {
        setDmPopup(null);
        window.location.hash = "dm";
      }}
      onToggleMinimize={() => setDmPopup((p) => (p ? { ...p, minimized: !p.minimized } : p))}
      onClose={() => setDmPopup(null)}
    />
    <Shell
      t={t}
      user={currentUser}
      page={page}
      onNavigate={navigasi}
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
