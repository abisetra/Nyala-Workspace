/**
 * Shell aplikasi (satu-satunya sejak 2.4.0): sidebar, routing hash, dashboard,
 * dan wadah semua halaman. Halaman selain dashboard dimuat malas (React.lazy)
 * supaya muatan awal setelah login kecil.
 */
import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Target, ChevronRight, ChevronDown, CheckCircle2, TrendingUp, Wallet, Users, FolderOpen, Archive, ArchiveRestore, Plus, Trash2, CircleDot } from "lucide-react";
import { api } from "../api.js";
import { usePolling } from "../lib/usePolling.js";
import { getTheme, setTheme } from "../theme.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { themeTokens } from "./tokens.js";
import { TButton, TIconButton, TCard, TStatCard, TTag, TAvatar, TAvatarList, TProgress, TInput, TTextarea, TSelect, TEmpty, TDrawer } from "./kit.jsx";
import { rupiahSingkat, persenCapaian, formatPersen } from "../lib/rupiah.js";
import Shell from "./Shell.jsx";
import { AreaChart, BarList } from "./charts.jsx";
import DMChatPopup from "../components/DMChatPopup.jsx";

// Halaman dimuat saat dibuka (code splitting). Dashboard tetap statis karena
// itu halaman pertama setelah login.
const malas = (loader, nama) => React.lazy(() => loader().then((m) => ({ default: m[nama] })));
const RoleManagementPage = malas(() => import("../pages/RoleManagementPage.jsx"), "RoleManagementPage");
const PerdinPage = malas(() => import("../pages/PerdinPage.jsx"), "PerdinPage");
const OkrReportPage = malas(() => import("../pages/OkrReportPage.jsx"), "OkrReportPage");
const MessagesPage = malas(() => import("./MessagesPage.jsx"), "default");
const SettingsView = malas(() => import("./SettingsView.jsx"), "default");
const ActivityLogPage = malas(() => import("../pages/ActivityLogPage.jsx"), "ActivityLogPage");
const WorkspacePage = malas(() => import("./WorkspacePage.jsx"), "WorkspacePage");
const OkrMonitoring = malas(() => import("./OkrMonitoring.jsx"), "OkrMonitoring");
const PagesAdmin = malas(() => import("./PagesAdmin.jsx"), "PagesAdmin");
const PageViewer = malas(() => import("./PagesAdmin.jsx"), "PageViewer");
const KaryawanPage = malas(() => import("../pages/KaryawanPage.jsx"), "KaryawanPage");
const DivisiSayaPage = malas(() => import("../pages/DivisiSayaPage.jsx"), "DivisiSayaPage");
const WhatsAppPage = malas(() => import("../pages/WhatsAppPage.jsx"), "WhatsAppPage");
const AgendaPage = malas(() => import("../pages/AgendaPage.jsx"), "AgendaPage");
const KalenderPage = malas(() => import("../pages/KalenderPage.jsx"), "KalenderPage");
const PengumumanPage = malas(() => import("../pages/PengumumanPage.jsx"), "default");
import { TugasSayaPage } from "../pages/TugasSayaPage.jsx";
import { AchievementSection } from "../components/AchievementSection.jsx";
import { RankingPerforma } from "./RankingPerforma.jsx";
import { monitoringMeta, persenKr, krBerlaku, krTidakBerlaku, LABEL_NA } from "./monitoring.js";
import { bolehHalaman, akunEksternal } from "../lib/izin.js";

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

  // Semua halaman yang punya cabang render di bawah. "activity" dan
  // "role-management" sebelumnya tidak terdaftar sehingga refresh/deep-link
  // ke sana jatuh ke dashboard.
  const HALAMAN = ["tugas-saya", "pengumuman", "dashboard", "divisi-saya", "okr", "raport-okr", "workspaces", "agenda", "kalender", "karyawan", "perdin", "dm", "settings", "pages", "halaman", "whatsapp", "activity", "role-management"];

  // Routing sederhana lewat hash agar refresh/deep-link tetap di halaman yang sama.
  // Akun eksternal (mitra/vendor) hanya memakai Workspace & Pengaturan.
  const eksternal = akunEksternal(currentUser);
  const [page, setPage] = useState(() => {
    const h = String(window.location.hash || "").replace("#", "").split(":")[0];
    // Sub-halaman perdin memakai hash sendiri (#perdin-konfigurasi) tetapi
    // dirender oleh halaman induk "perdin".
    const induk = h.startsWith("perdin-") ? "perdin" : h;
    const awal = HALAMAN.includes(induk) ? induk : "tugas-saya";
    return eksternal && !bolehHalaman(currentUser, awal) ? "workspaces" : awal;
  });
  // Tautan/hash ke halaman lain (mis. #dashboard) dialihkan ke Workspaces.
  useEffect(() => {
    if (eksternal && !bolehHalaman(currentUser, page)) setPage("workspaces");
  }, [eksternal, page, currentUser]);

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
  const [modalWs, setModalWs] = useState(null); // { name, description, color, icon, is_private, member_ids }
  const [busyWs, setBusyWs] = useState(false);
  const [anggotaPilih, setAnggotaPilih] = useState([]); // daftar anggota untuk dipilih
  const [memuatAnggota, setMemuatAnggota] = useState(false);

  const WARNA_WS = ["#11267d", "#3e5bd6", "#b04557", "#2b8a57", "#e9943c", "#7f8a9e"];
  const IKON_WS = ["📁", "🚀", "🎯", "💼", "📊", "🛠️", "🎨", "🧩", "📣", "💡"];

  function bukaModalWorkspace() {
    setModalWs({ name: "", description: "", color: "#11267d", icon: "📁", is_private: false, member_ids: [] });
    setMemuatAnggota(true);
    api
      .members()
      .then((d) => {
        const daftar = Array.isArray(d) ? d : d?.members || [];
        setAnggotaPilih(
          daftar.filter(
            (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && String(m.id) !== String(currentUser?.id)
          )
        );
      })
      .catch(() => setAnggotaPilih([]))
      .finally(() => setMemuatAnggota(false));
  }

  // Daftar "Workspace aktif" di sidebar. Dulu memakai prop `workspaces` dari
  // App.jsx yang hanya dimuat sekali saat login, sehingga workspace yang baru
  // dibuat/diarsipkan/dihapus tidak berubah sampai halaman dimuat ulang (BUG-03).
  const [wsSidebar, setWsSidebar] = useState(workspaces);

  useEffect(() => {
    setDaftarWs(workspaces);
    setWsSidebar(workspaces);
  }, [workspaces]);

  async function muatWorkspace(status) {
    try {
      const data = await api.getPMWorkspaces(status);
      const daftar = Array.isArray(data) ? data : [];
      setDaftarWs(daftar);
      if (status === "active") setWsSidebar(daftar);
      else {
        const aktif = await api.getPMWorkspaces("active");
        setWsSidebar(Array.isArray(aktif) ? aktif : []);
      }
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
        color: modalWs.color || "#11267d",
        icon: modalWs.icon || "📁",
        is_private: !!modalWs.is_private,
        member_ids: modalWs.member_ids || [],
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

  // #workspaces:<id> (refresh, bookmark, tautan lama #pm-workspace-detail:<id>)
  // langsung membuka workspace tersebut. Nama dilengkapi setelah daftar dimuat.
  const idWsDariHash = () => {
    const m = String(window.location.hash || "").match(/^#workspaces:([^:]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  };
  const [workspace, setWorkspace] = useState(() => {
    const id = idWsDariHash();
    return id ? { id, name: "" } : null;
  });

  // Muat ulang daftar setiap kali halaman Workspaces dibuka, supaya workspace
  // yang dibuat/diubah orang lain sejak login ikut tampil.
  const bukaDaftarWs = page === "workspaces" && !workspace;
  useEffect(() => {
    if (bukaDaftarWs) muatWorkspace(tampilArsip ? "archived" : "active");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bukaDaftarWs]);
  useEffect(() => {
    if (!workspace || workspace.name) return;
    const lengkap = daftarWs.find((w) => String(w.id) === String(workspace.id));
    if (lengkap) setWorkspace(lengkap);
  }, [daftarWs, workspace]);

  useEffect(() => {
    const onHash = () => {
      const raw = String(window.location.hash || "").replace("#", "");
      const mentah = raw.split(":")[0];
      const h = mentah.startsWith("perdin-") ? "perdin" : mentah;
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
        else {
          const id = idWsDariHash();
          if (id) setWorkspace((w) => (w && String(w.id) === String(id) ? w : { id, name: "" }));
        }
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    halamanRef.current = halamanSlug;
  }, [halamanSlug]);

  useEffect(() => {
    // Jangan menimpa sub-tab pengaturan (#settings:<tab>) maupun deep link
    // perjalanan dinas (#perdin:<id>) — keduanya bagian dari halaman induknya.
    if (page === "settings" && String(window.location.hash).startsWith("#settings:")) return;
    if (page === "perdin" && /^#perdin(:|-)/.test(String(window.location.hash))) return;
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

  const cekDM = React.useCallback(async () => {
    if (page === "dm" || eksternal) return; // sedang membuka halaman pesan / akun eksternal
    try {
      const daftar = await api.getDMConversations();
      const belum = (daftar || []).find(
        (c) =>
          Number(c.unread_count) > 0 && (c.last_message_at || 0) > (dmSeenRef.current[c.id] || 0)
      );
      if (!belum) return;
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
  }, [page]);

  // Popup DM dipantau hanya saat pengguna tidak sedang di halaman pesan,
  // dan berhenti total ketika tab tersembunyi.
  React.useEffect(() => {
    cekDM();
  }, [cekDM]);
  usePolling(cekDM, 15000, { aktif: page !== "dm" && !eksternal });

  useEffect(() => {
    let batal = false;
    (async () => {
      // Akun eksternal tidak punya akses OKR; jangan memanggil API-nya.
      if (eksternal) {
        setLoading(false);
        return;
      }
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

  // `digit` = angka di belakang koma. Dashboard memakai 2; halaman OKR
  // Monitoring memanggil tanpa argumen sehingga tetap seperti sebelumnya.
  // Angka utama = rata-rata SEDERHANA (tiap KR setara). Nilai berbobot tetap
  // dihitung dan ditampilkan di sebelah kanan sebagai pembanding.
  const objectivePct = (id, digit = 2) => {
    // KR bertarget 0 = N/A: tidak ikut rata-rata.
    const list = krBerlaku(krsByObjective[id] || []);
    if (!list.length) return 0;
    const total = list.reduce((s, kr) => s + persenKr(kr, digit), 0);
    return Math.round((total / list.length) * 10 ** digit) / 10 ** digit;
  };

  const objectivePctBerbobot = (id, digit = 2) => {
    const list = krBerlaku(krsByObjective[id] || []);
    if (!list.length) return 0;
    const bobot = list.reduce((s, kr) => s + (Number(kr.bobot) || 1), 0);
    const total = list.reduce((s, kr) => s + persenKr(kr, digit) * (Number(kr.bobot) || 1), 0);
    return bobot ? Math.round((total / bobot) * 10 ** digit) / 10 ** digit : 0;
  };

  /** Objective yang seluruh KR-nya N/A tidak ikut rata-rata dashboard. */
  const objectiveNa = (id) => {
    const semua = krsByObjective[id] || [];
    return semua.length > 0 && krBerlaku(semua).length === 0;
  };
  const objectivesBerlaku = objectives.filter((o) => !objectiveNa(o.id));

  const rataRata = objectivesBerlaku.length
    ? Math.round((objectivesBerlaku.reduce((s, o) => s + objectivePct(o.id, 2), 0) / objectivesBerlaku.length) * 100) / 100
    : 0;

  const rataRataBerbobot = objectivesBerlaku.length
    ? Math.round((objectivesBerlaku.reduce((s, o) => s + objectivePctBerbobot(o.id, 2), 0) / objectivesBerlaku.length) * 100) / 100
    : 0;

  /* ------------------------------------------------------------- halaman */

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

  if (page === "tugas-saya") {
    isi = (
      <TugasSayaPage
        t={t}
        currentUser={currentUser}
        onNavigate={navigasi}
        onOpenWorkspace={(wsId) => {
          const found = daftarWs.find((w) => String(w.id) === String(wsId));
          setWorkspace(found || { id: wsId, name: "" });
          setPage("workspaces");
        }}
      />
    );
  } else if (page === "pengumuman") {
    isi = <PengumumanPage t={t} currentUser={currentUser} />;
  } else if (page === "agenda") {
    isi = <AgendaPage t={t} currentUser={currentUser} />;
  } else if (page === "kalender") {
    isi = (
      <KalenderPage
        t={t}
        currentUser={currentUser}
        onOpenWorkspace={(wsId) => {
          const found = daftarWs.find((w) => String(w.id) === String(wsId));
          setWorkspace(found || { id: wsId, name: "" });
          setPage("workspaces");
        }}
      />
    );
  } else if (page === "karyawan") {
    isi = <KaryawanPage t={t} currentUser={currentUser} />;
  } else if (page === "whatsapp") {
    isi = <WhatsAppPage t={t} currentUser={currentUser} />;
  } else if (page === "divisi-saya") {
    isi = (
      <DivisiSayaPage
        t={t}
        currentUser={currentUser}
        onNavigate={navigasi}
        onOpenWorkspace={(wsId) => {
          const found = daftarWsAktif.find((x) => String(x.id) === String(wsId));
          setWorkspace(found || { id: wsId, name: "" });
          navigasi("workspaces");
        }}
      />
    );
  } else if (page === "workspaces" && workspace) {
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
        // pakai nilai mentah (bukan `persen` yang sudah dibulatkan) agar
        // rata-rata divisi bisa ditampilkan dengan 2 desimal
        acc[key].total += Number(perfItem.performance_percent ?? perfItem.persen) || 0;
        acc[key].n += 1;
        return acc;
      }, {})
    )
      .map((d) => ({ label: d.label, value: d.total / d.n, jumlah: d.n }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    // --- statistik capaian (definisi sama dengan dashboard klasik) ---
    // KR N/A (target 0) tidak dihitung sebagai KR yang harus dicapai.
    // "Tercapai" = % final ≥ 100 (memakai persenKr), supaya tipe waktu
    // (makin cepat makin baik) dan "1 Atau 0" dinilai sama dengan OKR Monitoring.
    const krsAktif = krBerlaku(krs);
    const krTercapai = (kr) => persenKr(kr, 2) >= 100;
    const totalKR = krsAktif.length;
    const filledKR = krsAktif.filter((kr) => Number(kr.qty_result) > 0).length;
    const achievedKR = krsAktif.filter(krTercapai).length;
    const krStats = { total: totalKR, filled: filledKR, achieved: achievedKR, empty: totalKR - filledKR };

    const capaianObjective = new Map();
    krsAktif.forEach((kr) => {
      const key = kr.objective_id;
      if (!key) return;
      if (!capaianObjective.has(key)) capaianObjective.set(key, { total: 0, done: 0 });
      const o = capaianObjective.get(key);
      o.total += 1;
      if (krTercapai(kr)) o.done += 1;
    });
    const objectiveStats = {
      total: capaianObjective.size,
      achieved: [...capaianObjective.values()].filter((o) => o.total > 0 && o.done === o.total).length,
    };
    const pctObjective = objectiveStats.total ? (objectiveStats.achieved / objectiveStats.total) * 100 : 0;
    const pctKR = krStats.total ? (krStats.achieved / krStats.total) * 100 : 0;

    isi = (
      <div style={{ padding: "20px 24px 48px", overflowY: "auto" }}>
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
              onChange={(v) => setOkrModeDash(v)}
              options={[
                { id: "monthly", label: "OKR Bulanan" },
                { id: "yearly", label: "OKR Tahunan" },
              ]}
            />
            <DashToggle
              t={t}
              value={viewModeDash}
              onChange={(v) => setViewModeDash(v)}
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
          <TStatCard t={t} label="Rata-rata progres" value={formatPersen(rataRata, 2).replace(/%$/, "")} suffix="%" foot={`Berbobot ${formatPersen(rataRataBerbobot, 2)}`} icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard
            t={t}
            label="Revenue periode"
            value={rupiahSingkat(period?.revenue_actual)}
            foot={
              Number(period?.revenue_target) > 0 ? (
                <div style={{ width: "100%" }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: t.textSecondary }}>
                    dari target {rupiahSingkat(period?.revenue_target)}
                    <span style={{ color: t.accent }}> · {formatPersen(persenCapaian(period?.revenue_actual, period?.revenue_target), 2)}</span>
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <TProgress
                      t={t}
                      value={Math.max(0, Math.min(100, persenCapaian(period?.revenue_actual, period?.revenue_target)))}
                      width="100%"
                      height={6}
                      color={t.accent}
                    />
                  </div>
                </div>
              ) : (
                "target belum diisi"
              )
            }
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
                  {formatPersen(pctObjective, 2)} dari {objectiveStats.total} objective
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
                  {formatPersen(pctKR, 2)} target tercapai · {krStats.filled} dari {krStats.total} KR terisi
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

          <RankingPerforma t={t} rankings={performance} digit={2} periodLabel={`OKR Bulanan ${monthlyPeriod?.name || ""}`} height={380} />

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
                    const pct = objectivePct(o.id, 2);
                    const pctBerbobot = objectivePctBerbobot(o.id, 2);
                    const objNa = objectiveNa(o.id);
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
                          <span style={{ fontSize: 12, fontWeight: 700, color: objNa ? t.textMuted : t.accent, width: 66, textAlign: "right" }}>{objNa ? LABEL_NA : formatPersen(pct, 2)}</span>
                          <span style={{ fontSize: 10.5, color: t.textMuted, width: 104, textAlign: "right", whiteSpace: "nowrap" }}>
                            {objNa ? "N/A" : `Berbobot ${formatPersen(pctBerbobot, 2)}`}
                          </span>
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
                              const krNa = krTidakBerlaku(kr);
                              const pKr = krNa ? 0 : persenKr(kr, 2);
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
                                    <span
                                      title={krNa ? "Target 0: KR tidak berlaku periode ini (tidak dihitung)" : undefined}
                                      style={{
                                      fontSize: 12, fontWeight: 700, color: krNa ? t.textMuted : t.accent,
                                      width: 62, textAlign: "right",
                                    }}>
                                      {krNa ? LABEL_NA : formatPersen(pKr, 2)}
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
              <BarList t={t} items={perDivisi} max={100} digit={2} />
              <p style={{ margin: "12px 0 0", fontSize: 10.5, color: t.textMuted }}>
                {performance.length === 0
                  ? "Belum ada anggota dengan skor KR pada periode ini."
                  : "Sumber: skor KR tiap anggota (okr_kr_assignees) dikelompokkan menurut divisi anggota."}
              </p>
            </div>
          </TCard>
        </div>

        <div className="mt-4">
          <AchievementSection
            t={t}
            limit={12}
            onSelectMember={() => navigasi("karyawan")}
          />
        </div>
      </div>
    );

  } else if (page === "perdin") {
    isi = (
      <div style={{ padding: "20px 24px 48px", overflowY: "auto" }}>
        <PerdinPage currentUser={currentUser} />
      </div>
    );
  } else if (page === "workspaces") {
    isi = (
      <div style={{ padding: "20px 24px 48px", overflowY: "auto" }}>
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
          {!eksternal && <TButton t={t} variant="primary" icon={<Plus size={14} />} onClick={bukaModalWorkspace}>
            Workspace
          </TButton>}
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
                  display: "flex", flexDirection: "column", gap: 12,
                  textAlign: "left", cursor: "pointer", background: t.card,
                  border: `1px solid ${t.border}`, borderRadius: t.radius.lg, boxShadow: t.shadow.card,
                  padding: 16, fontFamily: t.font,
                }}>
                {/* Baris judul: ikon, nama, chevron. Tombol aksi dipindah ke footer
                    supaya tidak menabrak chevron di kanan. */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span style={{
                    width: 40, height: 40, flex: "none", borderRadius: t.radius.sm, display: "grid", placeItems: "center",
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
                  <ChevronRight size={16} color={t.textMuted} style={{ flex: "none" }} />
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto", flexWrap: "wrap" }}>
                  <TTag t={t} tone={w.status === "archived" ? "neutral" : "success"}>
                    {w.status === "archived" ? "Archived" : "Aktif"}
                  </TTag>
                  <TTag t={t} tone="brand">{Number(w.is_private) === 1 ? "Private" : "Public"}</TTag>
                  {w.okr_period_id && <TTag t={t} tone="warning">OKR Terintegrasi</TTag>}

                  {bolehKelolaWs(w) && (
                    <span style={{ marginLeft: "auto", display: "flex", gap: 2 }}>
                      {w.status === "archived" ? (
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
                    </span>
                  )}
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
  } else if (page === "raport-okr") {
    isi = <OkrReportPage currentUser={currentUser} />;
  } else if (page === "role-management") {
    isi = (
      <Suspense fallback={<div style={{ padding: 24, color: t.textMuted }}>Memuat…</div>}>
        <RoleManagementPage currentUser={currentUser} />
      </Suspense>
    );
  } else if (page === "settings") {
    isi = (
      <SettingsView t={t} currentUser={currentUser} />
    );
  } else if (page === "activity") {
    // Halaman ini punya daftar panjang: beri wadah yang bisa di-scroll sendiri
    // (`main` sengaja overflow:hidden, jadi tiap halaman wajib menyediakan
    // area gulirnya). Tanpa ini isi terpotong dan tidak bisa digulir.
    isi = (
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <ActivityLogPage currentUser={currentUser} />
      </div>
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
      workspaces={wsSidebar}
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
        width={520}
        footer={(
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <TButton t={t} onClick={() => setModalWs(null)}>Batal</TButton>
            <TButton t={t} variant="primary" disabled={busyWs || !modalWs?.name?.trim()} onClick={buatWorkspace}>
              {busyWs ? "Menyimpan…" : "Buat"}
            </TButton>
          </div>
        )}>
        <div style={{ display: "grid", gap: 14 }}>
          <TInput
            t={t}
            label="Nama workspace"
            value={modalWs?.name || ""}
            onChange={(e) => setModalWs((p) => ({ ...p, name: e.target.value }))}
            placeholder="Contoh: Marketing 2027"
            autoFocus
          />
          <TTextarea
            t={t}
            label="Deskripsi (opsional)"
            rows={2}
            value={modalWs?.description || ""}
            onChange={(e) => setModalWs((p) => ({ ...p, description: e.target.value }))}
            placeholder="Tujuan singkat workspace"
          />

          {/* Ikon */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Ikon</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {IKON_WS.map((ikon) => {
                const aktif = (modalWs?.icon || "📁") === ikon;
                return (
                  <button
                    key={ikon}
                    type="button"
                    onClick={() => setModalWs((p) => ({ ...p, icon: ikon }))}
                    style={{
                      width: 34, height: 34, borderRadius: t.radius.sm, cursor: "pointer", fontSize: 16,
                      background: aktif ? t.accentSoft : t.card,
                      border: `1px solid ${aktif ? t.accent : t.border}`,
                    }}
                    title={ikon}>
                    {ikon}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Warna */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Warna</div>
            <div style={{ display: "flex", gap: 8 }}>
              {WARNA_WS.map((warna) => (
                <button
                  key={warna}
                  type="button"
                  onClick={() => setModalWs((p) => ({ ...p, color: warna }))}
                  title={warna}
                  style={{
                    width: 28, height: 28, borderRadius: 8, background: warna, cursor: "pointer",
                    border: (modalWs?.color || "#11267d") === warna ? `2px solid ${t.text}` : `1px solid ${t.border}`,
                  }}
                />
              ))}
            </div>
          </div>

          {/* Visibilitas */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>Visibilitas</div>
            <div style={{ display: "flex", gap: 8 }}>
              {[
                { nilai: false, judul: "Public", ket: "Terlihat seluruh tim" },
                { nilai: true, judul: "Private", ket: "Hanya anggota workspace" },
              ].map((opsi) => {
                const aktif = !!modalWs?.is_private === opsi.nilai;
                return (
                  <button
                    key={opsi.judul}
                    type="button"
                    onClick={() => setModalWs((p) => ({ ...p, is_private: opsi.nilai }))}
                    style={{
                      flex: 1, textAlign: "left", cursor: "pointer", padding: "8px 10px",
                      borderRadius: t.radius.sm, fontFamily: t.font,
                      background: aktif ? t.accentSoft : t.card,
                      border: `1px solid ${aktif ? t.accent : t.border}`,
                    }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: aktif ? t.accent : t.text }}>{opsi.judul}</div>
                    <div style={{ fontSize: 10.5, color: t.textMuted }}>{opsi.ket}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Anggota */}
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Anggota</span>
              <span style={{ fontSize: 10.5, color: t.textMuted }}>
                {(modalWs?.member_ids || []).length
                  ? `${(modalWs?.member_ids || []).length} dipilih`
                  : "opsional - bisa ditambah nanti"}
              </span>
            </div>
            <div
              style={{
                maxHeight: 190, overflowY: "auto", border: `1px solid ${t.border}`,
                borderRadius: t.radius.sm, background: t.card,
              }}>
              {memuatAnggota && (
                <div style={{ padding: 12, fontSize: 11.5, color: t.textMuted }}>Memuat anggota...</div>
              )}
              {!memuatAnggota && anggotaPilih.length === 0 && (
                <div style={{ padding: 12, fontSize: 11.5, color: t.textMuted }}>Tidak ada anggota lain.</div>
              )}
              {!memuatAnggota && anggotaPilih.map((m) => {
                const dipilih = (modalWs?.member_ids || []).includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setModalWs((p) => {
                        const ada = (p.member_ids || []).includes(m.id);
                        return {
                          ...p,
                          member_ids: ada
                            ? (p.member_ids || []).filter((x) => x !== m.id)
                            : [...(p.member_ids || []), m.id],
                        };
                      })
                    }
                    style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left",
                      padding: "7px 10px", border: 0, borderTop: `1px solid ${t.border}`,
                      background: dipilih ? t.accentSoft : "transparent", cursor: "pointer", fontFamily: t.font,
                    }}>
                    <TAvatar t={t} name={m.name} size={24} />
                    <span style={{ minWidth: 0, flex: 1, fontSize: 12, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {m.name}
                      <span style={{ marginLeft: 6, fontSize: 10.5, color: t.textMuted }}>{m.level || m.division_name || ""}</span>
                    </span>
                    {dipilih && <CheckCircle2 size={15} color={t.accent} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </TDrawer>

      <Suspense fallback={<div style={{ padding: 24, color: t.textMuted, fontSize: 13 }}>Memuat halaman…</div>}>
      {!bolehHalaman(currentUser, page) ? (
        <div style={{ padding: 24, color: t.textMuted, fontSize: 13 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: t.text, marginBottom: 4 }}>Tidak punya akses</div>
          Level Anda belum diberi izin untuk halaman ini. Minta admin mengaturnya di menu Level &amp; Hak Akses.
        </div>
      ) : page === "okr" ? (
        <OkrMonitoring
          t={t}
          objectives={objectives}
          krsByObjective={krsByObjective}
          objectivePct={objectivePct}
          period={period}
          currentUser={currentUser}
          onReload={() => setMuatUlangOkr((n) => n + 1)}
          mode={okrModeDash}
          onModeChange={setOkrModeDash}
        />
      ) : (
        isi
      )}
      </Suspense>
    </Shell>
    </>
  );
}
