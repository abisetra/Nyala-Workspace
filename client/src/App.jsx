import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import { LayoutDashboard, Target, Users, LogIn, Box, Plane, Settings, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Bell, X, Shield, Moon, Sun, LogOut, Hash, User, Palette, FileText, BarChart3 } from "lucide-react";
import { C, FONT_D } from "./constants.js";
import { getVariant, setVariant } from "./theme.js";
import { Avatar, IconButton, Button } from "./components/UI.jsx";
import { useTheme } from "./contexts/ThemeContext.jsx";
import { api } from "./api.js";
import { uraiTautan, judulNotif, simpanTujuan } from "./lib/notif.js";

// Halaman dimuat sesuai kebutuhan (code splitting). Sebelumnya semua halaman
// masuk satu bundel 913 kB sehingga halaman pertama ikut menunggu semuanya.
const lazyPage = (loader, name) =>
  lazy(() => loader().then((m) => ({ default: m[name] })));

const DashboardPage = lazyPage(() => import("./pages/DashboardPage.jsx"), "DashboardPage");
const ActivityLogPage = lazyPage(() => import("./pages/ActivityLogPage.jsx"), "ActivityLogPage");
const PerdinPage = lazyPage(() => import("./pages/PerdinPage.jsx"), "PerdinPage");
const SettingsPage = lazyPage(() => import("./pages/SettingsPage.jsx"), "SettingsPage");
const OKRMonitoringPage = lazyPage(() => import("./pages/OKRMonitoringPage.jsx"), "OKRMonitoringPage");
const OkrReportPage = lazyPage(() => import("./pages/OkrReportPage.jsx"), "OkrReportPage");
const PMWorkspacesPage = lazyPage(() => import("./pages/PMWorkspacesPage.jsx"), "PMWorkspacesPage");
const PagesAdminPage = lazyPage(() => import("./pages/PagesAdminPage.jsx"), "PagesAdminPage");
const PageViewPage = lazyPage(() => import("./pages/PagesAdminPage.jsx"), "PageViewPage");
const PMWorkspaceDetailPage = lazyPage(
  () => import("./pages/PMWorkspaceDetailPage.jsx"),
  "PMWorkspaceDetailPage"
);
// Halaman workspace versi fresh (design system internal sendiri) — dipilih lewat
// ?design=fresh agar halaman lama tetap bisa dibandingkan.
const AppShell = lazyPage(() => import("./ui/AppShell.jsx"), "default");
const ThemePanel = lazyPage(
  () => import("./ui/ThemePanel.jsx"),
  "default"
);
const PublicDashboard = lazyPage(() => import("./ui/PublicDashboard.jsx"), "default");
const LoginPage = lazyPage(() => import("./ui/LoginPage.jsx"), "default");
const DirectMessagesPage = lazyPage(() => import("./pages/DirectMessagesPage.jsx"), "DirectMessagesPage");
import DMChatPopup from "./components/DMChatPopup.jsx";
import { kelompokHalaman } from "./lib/pageGroups.js";
import { boleh } from "./lib/izin.js";
import { ErrorBoundary as FreshBoundary } from "./ui/kit.jsx";
const RoleManagementPage = lazyPage(() => import("./pages/RoleManagementPage.jsx"), "RoleManagementPage");

/* Fallback saat modul halaman sedang diunduh (biasanya < 100 ms). */
function PageLoading() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
        style={{ borderColor: C.line, borderTopColor: C.flame }}
      />
      <span className="text-[11.5px]" style={{ color: C.mute }}>
        Memuat halaman…
      </span>
    </div>
  );
}

// Halaman yang dikenal. Hash di luar daftar ini (mis. #workspaces) jatuh ke
// dashboard supaya area konten tidak pernah kosong.
const NAV_IDS = new Set([
  "dashboard",
  "okr-monitoring",
  "raport-okr",
  "pm-workspaces",
  "pm-workspace-detail",
  "perdin",
  "direct-messages",
  "activity",
  "settings",
  "role-management",
  "theme-design",
  "pages",
  "page",
]);

/**
 * Alias hash: tautan dari editor (Page Control) memakai `#halaman:<slug>`,
 * shell klasik memakai `#page:<slug>`. Keduanya harus sama-sama jalan.
 */
const normNav = (navPart) => (navPart === "halaman" ? "page" : navPart);

/** ?design=fresh / ?design=classic menimpa pengaturan global (untuk pratinjau). */
const DESIGN_PARAM =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("design")
    : null;

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  // Initialize nav from URL hash or default to dashboard.
  // Hash format: "<nav>" or "<nav>:<workspaceId>" (e.g. "pm-workspace-detail:123")
  const [nav, setNav] = useState(() => {
    const hash = window.location.hash.slice(1); // Remove #
    const [navPart] = hash.split(":");
    const target = normNav(navPart);
    return NAV_IDS.has(target) ? target : "dashboard";
  });
  const [pendingWorkspaceId, setPendingWorkspaceId] = useState(() => {
    const hash = window.location.hash.slice(1); // Remove #
    const [navPart, wsId] = hash.split(":");
    // Bagian kedua hash hanya berarti id workspace untuk halaman detail PM.
    return navPart === "pm-workspace-detail" ? wsId || null : null;
  });
  // Tab Pengaturan yang diminta lewat URL, mis. #settings:okr_period
  const [settingsTab, setSettingsTab] = useState(() => {
    const hash = window.location.hash.slice(1);
    const [navPart, extra] = hash.split(":");
    return navPart === "settings" ? extra || null : null;
  });
  // Halaman konten (Page Control): slug aktif + daftar untuk submenu sidebar.
  const [halamanSlug, setHalamanSlug] = useState(() => {
    const [navPart, extra] = window.location.hash.slice(1).split(":");
    return normNav(navPart) === "page" ? extra || null : null;
  });
  const [daftarHalaman, setDaftarHalaman] = useState([]);
  // Judul halaman konten yang sedang dibuka (dilaporkan oleh penampil halaman),
  // dipakai topbar klasik supaya tidak menampilkan "Dashboard".
  const [judulHalaman, setJudulHalaman] = useState("");
  // Riwayat halaman konten untuk tombol "Kembali ke post sebelumnya".
  const [riwayatHalaman, setRiwayatHalaman] = useState([]);
  const halamanRef = React.useRef(null);
  // Nilai freshMode TERKINI untuk listener yang dipasang sekali (deps []):
  // closure biasa akan menangkap nilai saat mount ("fresh" dari state awal)
  // sehingga klik tautan hash di mode klasik diabaikan selamanya.
  const freshModeRef = React.useRef(false);

  // Sinkronkan slug halaman terakhir (untuk riwayat "kembali ke post sebelumnya").
  React.useEffect(() => {
    halamanRef.current = halamanSlug;
  }, [halamanSlug]);
  const [showLogin, setShowLogin] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [workspacesExpanded, setWorkspacesExpanded] = useState(true);
  const [workspaces, setWorkspaces] = useState([]);
  const [editingTaskLabel, setEditingTaskLabel] = useState(null);
  const [taskLabelForm, setTaskLabelForm] = useState("");
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [selectedPMWorkspace, setSelectedPMWorkspace] = useState(null);
  // true selama workspace dari URL sedang dimuat (agar area konten tidak kosong)
  const [workspaceLoading, setWorkspaceLoading] = useState(() =>
    window.location.hash.startsWith("#pm-workspace-detail:")
  );
  // Tema & desain global (diatur admin di menu Tema & Desain).
  const [uiConfig, setUiConfig] = useState({ design: "fresh", variant: "navy" });
  // Normalisasi hash untuk mode fresh: #dashboard, #okr, #workspaces, #dm, #settings, #theme-design

  const [dmUnreadCount, setDmUnreadCount] = useState(0);
  const [dmPopup, setDmPopup] = useState(null);
  const [pendingDMConversation, setPendingDMConversation] = useState(null);
  const dmSeenRef = useRef({});   // id percakapan -> last_message_at yang sudah diberitahukan
  const navRef = useRef("dashboard");
  navRef.current = nav;

  const { theme, toggle: toggleTheme } = useTheme();
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  // Update URL hash when nav or selected workspace changes
  useEffect(() => {
    if (freshMode) return; // mode fresh punya routing sendiri (AppShell)
    if (nav === "pm-workspace-detail") {
      // Saat halaman detail dibuka ulang (refresh), hash masih memuat id
      // workspace. Jangan timpa hash sebelum workspace selesai dipulihkan --
      // kalau ditimpa, id hilang dan halaman jadi kosong.
      if (selectedPMWorkspace) {
        window.location.hash = `${nav}:${selectedPMWorkspace.id}`;
      }
      return;
    }
    if (nav === "settings" && settingsTab) {
      window.location.hash = `settings:${settingsTab}`;
    } else if (nav === "page" && halamanSlug) {
      window.location.hash = `halaman:${halamanSlug}`;
    } else {
      window.location.hash = nav;
    }
  }, [nav, selectedPMWorkspace, settingsTab, halamanSlug]);

  useEffect(() => {
    let batal = false;
    api.getSidebarPages()
      .then((rows) => { if (!batal) setDaftarHalaman(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (!batal) setDaftarHalaman([]); });
    return () => { batal = true; };
  }, [nav]);

  // Dukung tombol back/forward browser & URL yang dibuka langsung.
  useEffect(() => {
    function onHashChange() {
      if (freshModeRef.current) return; // ditangani AppShell (nilai terkini, bukan stale)
      const hash = window.location.hash.slice(1);
      const [navMentah, wsId] = hash.split(":");
      if (!navMentah) return;
      const navPart = normNav(navMentah);
      if (!NAV_IDS.has(navPart)) {
        setNav("dashboard");
        setPendingWorkspaceId(null);
        setSettingsTab(null);
        return;
      }
      setNav(navPart);
      if (navPart === "page") {
        const slugBaru = wsId || null;
        const lama = halamanRef.current;
        if (lama && slugBaru && lama !== slugBaru) setRiwayatHalaman((r) => [...r, lama]);
        setHalamanSlug(slugBaru);
      }
      if (navPart === "pm-workspace-detail" && wsId) {
        setWorkspaceLoading(true);
        // Hash berubah ke workspace lain: lepaskan pilihan lama agar
        // diambil ulang dari id di URL (bukan tetap di workspace sebelumnya).
        setSelectedPMWorkspace(prev =>
          prev && String(prev.id) === String(wsId) ? prev : null
        );
      }
      setPendingWorkspaceId(navPart === "pm-workspace-detail" ? wsId || null : null);
      setSettingsTab(navPart === "settings" ? wsId || null : null);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    checkSession();
  }, []);

  // Layar sempit: sidebar otomatis menciut jadi rail ikon supaya isi halaman
  // tidak terjepit (sebelumnya sidebar 252px memakan hampir seluruh layar HP).
  useEffect(() => {
    const ciutkanBilaSempit = () => {
      if (window.innerWidth < 1000) setSidebarCollapsed(true);
    };
    ciutkanBilaSempit();
    window.addEventListener("resize", ciutkanBilaSempit);
    return () => window.removeEventListener("resize", ciutkanBilaSempit);
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadWorkspaces();
    }
  }, [currentUser]);

  // Ambil tema/desain global lalu terapkan (varian warna disinkronkan sekali).
  useEffect(() => {
    if (!currentUser) return;
    let batal = false;
    (async () => {
      try {
        const cfg = await api.getUIDesign();
        if (batal || !cfg) return;
        setUiConfig({
          design: cfg.design === "fresh" ? "fresh" : "classic",
          variant: cfg.variant === "navy" ? "navy" : "nyala",
        });
        if (cfg.variant && cfg.variant !== getVariant()) {
          const kunci = `nyala-variant-sync-${cfg.variant}`;
          setVariant(cfg.variant);
          if (!sessionStorage.getItem(kunci)) {
            sessionStorage.setItem(kunci, "1");
            window.location.reload();
          }
        }
      } catch {
        /* pakai bawaan */
      }
    })();
    return () => {
      batal = true;
    };
  }, [currentUser]);

  // Klik di luar dropdown notifikasi menutupnya
  useEffect(() => {
    if (!showNotifications) return;
    const onDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showNotifications]);

  // Klik di luar / Escape menutup dropdown profil
  useEffect(() => {
    if (!showProfileMenu) return;
    function onDown(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    }
    function onKey(e) {
      if (e.key === "Escape") setShowProfileMenu(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [showProfileMenu]);

  // Restore selected PM workspace from URL hash after workspaces are loaded (e.g. on browser refresh)
  useEffect(() => {
    if (selectedPMWorkspace) return;
    if (!pendingWorkspaceId) {
      setWorkspaceLoading(false);
      return;
    }

    const ws = workspaces.find(w => String(w.id) === String(pendingWorkspaceId));
    if (ws) {
      setSelectedPMWorkspace(ws);
      setPendingWorkspaceId(null);
      setWorkspaceLoading(false);
      return;
    }

    // If workspaces are loaded but the workspace isn't in the active list,
    // try fetching it directly (e.g. it may be archived or the list hasn't loaded yet).
    if (workspaces.length > 0) {
      api.getPMWorkspace(pendingWorkspaceId)
        .then((directWs) => {
          if (directWs) {
            setSelectedPMWorkspace(directWs);
            setPendingWorkspaceId(null);
          } else {
            setPendingWorkspaceId(null);
            setNav("pm-workspaces");
          }
        })
        .catch(() => {
          setPendingWorkspaceId(null);
          setNav("pm-workspaces");
        })
        .finally(() => setWorkspaceLoading(false));
    }
  }, [pendingWorkspaceId, workspaces, selectedPMWorkspace]);

  async function checkSession() {
    try {
      const user = await api.getSession();
      setCurrentUser(user);
    } catch (e) {
      // 401 or no session is normal - user not logged in
      setCurrentUser(null);
    } finally {
      setAuthChecked(true);
    }
  }

  async function loadWorkspaces() {
    try {
      const data = await api.getPMWorkspaces();
      setWorkspaces(data || []);
    } catch (e) {
      console.error("Failed to load workspaces:", e);
    }
  }

  async function loadNotifications() {
    if (!currentUser) return;
    try {
      const [notifs, countData] = await Promise.all([
        api.getNotifications({ limit: 20 }),
        api.getUnreadCount()
      ]);
      setNotifications(notifs);
      setUnreadCount(countData.count);
    } catch (e) {
      console.error("Failed to load notifications:", e);
    }
  }

  async function loadDMUnreadCount() {
    if (!currentUser) return;
    try {
      const convs = await api.getDMConversations();
      const total = convs.reduce((sum, c) => sum + (c.unread_count || 0), 0);
      setDmUnreadCount(total);

      // ---- Popup pesan baru (kiri bawah) ----
      // Tidak ditampilkan saat pengguna sedang membuka halaman Direct Messages.
      const belumDibaca = convs.filter((c) => (c.unread_count || 0) > 0);
      if (belumDibaca.length && navRef.current !== "direct-messages") {
        const terbaru = belumDibaca.reduce((a, b) =>
          (b.last_message_at || 0) > (a.last_message_at || 0) ? b : a
        );
        const sudahDilihat = dmSeenRef.current[terbaru.id] || 0;
        if ((terbaru.last_message_at || 0) > sudahDilihat) {
          setDmPopup((prev) => ({
            conversationId: terbaru.id,
            name: terbaru.participant_name || "Anggota",
            init: terbaru.participant_init,
            color: terbaru.participant_color,
            message: terbaru.last_message || "",
            count: terbaru.unread_count || 1,
            time: terbaru.last_message_at,
            minimized: prev && prev.conversationId === terbaru.id ? prev.minimized : false,
          }));
        }
      }
    } catch (e) {
      console.error("Failed to load DM unread count:", e);
    }
  }

  // Poll notifications and DM count every 30 seconds
  useEffect(() => {
    if (!currentUser) return;

    // Initial load
    loadNotifications();
    loadDMUnreadCount();

    // Set up polling interval for realtime updates
    const interval = setInterval(() => {
      loadNotifications();
      loadDMUnreadCount();
    }, 5000); // 5 seconds for near-realtime updates

    return () => clearInterval(interval);
  }, [currentUser]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError("");
    try {
      const user = await api.login(loginForm.email, loginForm.password);
      setCurrentUser(user);
      setShowLogin(false);
      setLoginForm({ email: "", password: "" });
    } catch (e) {
      setLoginError("Email atau password salah");
    }
  }

  async function handleLogout() {
    try {
      const response = await api.logout();
      // If leaving impersonate, response contains original user session
      if (response && response.id) {
        setCurrentUser(response);
        setNav("dashboard");
      } else {
        setCurrentUser(null);
        setNav("dashboard");
      }
    } catch (e) {
      console.error("Logout failed:", e);
    }
  }

  function openEditTaskLabel(ws, e) {
    e.stopPropagation();
    setEditingTaskLabel(ws.id);
    setTaskLabelForm(ws.my_tasks_label || "My Tasks");
  }

  async function handleSaveTaskLabel(wsId) {
    if (!taskLabelForm.trim()) return;
    try {
      await api.updatePMWorkspace(wsId, { my_tasks_label: taskLabelForm });
      await loadWorkspaces();
      setEditingTaskLabel(null);
      // Update selected workspace if it's the one being edited
      if (selectedPMWorkspace?.id === wsId) {
        setSelectedPMWorkspace({ ...selectedPMWorkspace, my_tasks_label: taskLabelForm });
      }
    } catch (e) {
      console.error("Failed to update task label:", e);
    }
  }

  async function handleNotificationClick(notif) {
    if (!notif.is_read) {
      try {
        await api.markNotificationRead(notif.id);
        await loadNotifications();
      } catch (e) {
        console.error("Failed to mark notification as read:", e);
      }
    }

    const tujuan = uraiTautan(notif.link);
    setShowNotifications(false);

    if (tujuan.jenis === "task" || tujuan.jenis === "workspace") {
      simpanTujuan({ taskId: tujuan.taskId });
      const workspace = workspaces.find((ws) => String(ws.id) === String(tujuan.wsId));
      if (workspace) {
        setSelectedPMWorkspace(workspace);
      } else {
        // Belum ada di daftar (mis. halaman arsip): muat lewat id-nya.
        setSelectedPMWorkspace(null);
        setPendingWorkspaceId(tujuan.wsId);
      }
      setNav("pm-workspace-detail");
      return;
    }

    if (tujuan.jenis === "okr") {
      if (tujuan.krId) simpanTujuan({ krId: tujuan.krId });
      setNav("okr-monitoring");
      return;
    }

    if (tujuan.jenis === "dm") {
      setNav("direct-messages");
      return;
    }

    if (tujuan.jenis === "hash") {
      window.location.hash = tujuan.hash;
      return;
    }

    if (tujuan.jenis === "lain" && notif.link) {
      window.location.hash = tujuan.teks.replace(/^#/, "");
    }
  }


  async function handleMarkAllRead() {
    try {
      await api.markAllNotificationsRead();
      await loadNotifications();
    } catch (e) {
      console.error("Failed to mark all as read:", e);
    }
  }

  async function handleMemberUpdate(updatedMemberId) {
    // If the updated member is the current user, reload session and workspaces
    if (currentUser && updatedMemberId === currentUser.id) {
      await checkSession();
      await loadWorkspaces();
    }
  }

  const freshMode =
    DESIGN_PARAM === "fresh" ||
    (DESIGN_PARAM !== "classic" && uiConfig.design === "fresh");
  // Selalu simpan nilai terakhir agar listener ber-deps [] membaca yang benar.
  freshModeRef.current = freshMode;

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-mute">
          <img
            src="/favicon-48.png"
            alt=""
            width={22}
            height={22}
            className="animate-pulse"
            style={{ width: 22, height: 22, objectFit: "contain", display: "block" }}
          />
          <span className="text-[13px] font-medium">Memuat Nyala Workspace…</span>
        </div>
      </div>
    );
  }

  /* ------------------------------- NAV ITEMS ------------------------------- */
  const navigasiHalaman = (id) => {
    const teks = String(id);
    if (teks.startsWith("page:") || teks.startsWith("halaman:")) {
      const slug = teks.split(":").slice(1).join(":");
      if (nav === "page" && halamanSlug && halamanSlug !== slug) {
        setRiwayatHalaman((r) => [...r, halamanSlug]);
      }
      setHalamanSlug(slug);
      setNav("page");
      return;
    }
    setNav(id);
    if (id !== "page") setRiwayatHalaman([]);
  };

  const kembaliHalaman = () => {
    setRiwayatHalaman((r) => {
      if (!r.length) return r;
      const sebelumnya = r[r.length - 1];
      setHalamanSlug(sebelumnya);
      setNav("page");
      return r.slice(0, -1);
    });
  };

  // Menu administrasi: admin/helpdesk atau pemegang izin hasil plotting.
  const bolehMenuAdmin = (izin) =>
    !!(currentUser?.is_admin || currentUser?.role === "helpdesk" || boleh(currentUser, izin));

  const navItems = [
    { id: "dashboard", icon: LayoutDashboard, label: "Dashboard", permission: "okr_monthly.view" },
    { id: "okr-monitoring", icon: Target, label: "OKR Monitoring", permission: "okr_monthly.view" },
    { id: "raport-okr", icon: BarChart3, label: "Raport OKR", khusus: "hr" },
    { id: "pm-workspaces", icon: Box, label: "Workspaces", permission: "pm_workspace.view" },
    { id: "perdin", icon: Plane, label: "Perjalanan Dinas", permission: "perdin.view" },
    {
      id: "direct-messages",
      icon: Users,
      label: "Direct Messages",
      badge: dmUnreadCount,
      permission: "direct_messages.view",
    },
    { id: "settings", icon: Settings, label: "Pengaturan", permission: "settings.view" },
    // Menu administrasi mengikuti plotting Level & Hak Akses.
    ...(bolehMenuAdmin("role_management.view") ? [{ id: "role-management", icon: Shield, label: "Level & Hak Akses" }] : []),
    ...(bolehMenuAdmin("settings.edit") ? [{ id: "theme-design", icon: Palette, label: "Tema & Desain" }] : []),
    ...(bolehMenuAdmin("settings.edit") ? [{ id: "pages", icon: FileText, label: "Page Control" }] : []),
  ].filter((it) => {
    // Menu Raport OKR: hanya HR, helpdesk, dan admin.
    if (it.khusus === "hr") {
      return !!(
        currentUser?.is_admin ||
        currentUser?.role === "helpdesk" ||
        Number(currentUser?.is_hr) === 1
      );
    }
    if (currentUser?.permissions?.includes("*")) return true;
    if (it.permission) return currentUser?.permissions?.includes(it.permission);
    return true;
  });

  const activeItem = navItems.find((i) => i.id === nav);
  // Halaman konten (Page Control) tidak ada di navItems: judulnya diambil dari
  // daftar halaman agar topbar menampilkan nama halaman, bukan "Dashboard".
  const halamanAktif = daftarHalaman.find((h) => String(h.slug) === String(halamanSlug));
  const pageTitle = nav === "page"
    ? (judulHalaman || halamanAktif?.title || "Halaman")
    : (activeItem?.label || "Dashboard");

  /* --------------------------------- SHELL --------------------------------- */
  // Tampilan baru: memakai shell sendiri, chrome lama dilewati.
  const _jalur = String(window.location.pathname);
  const diHalamanLogin = _jalur === "/login" || _jalur === "/login/";

  // Halaman login terpisah (gaya baru). Pengguna yang sudah masuk diarahkan ke dashboard.
  if (freshMode && diHalamanLogin) {
    if (currentUser) {
      window.location.replace("/");
      return null;
    }
    return (
      <Suspense fallback={<div style={{ height: "100vh", background: "#f3f5f9" }} />}>
        <LoginPage onLoggedIn={() => window.location.replace("/")} />
      </Suspense>
    );
  }

  // Belum login + mode fresh -> landing page berisi dashboard OKR publik.
  if (freshMode && !currentUser) {
    return (
      <Suspense fallback={<div style={{ height: "100vh", background: "#f3f5f9" }} />}>
        <PublicDashboard />
      </Suspense>
    );
  }

  if (freshMode && currentUser) {
    return (
      <Suspense fallback={<div style={{ height: "100vh", background: "#f3f5f9" }} />}>
        <FreshBoundary>
        <AppShell currentUser={currentUser} workspaces={workspaces} />
        </FreshBoundary>
      </Suspense>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas text-txt">
      {/* Overlay blur saat belum login.
          z-[45] sengaja di atas header (z-40) supaya header ikut ter-blur,
          tapi tetap di bawah modal login (z-50). */}
      {!currentUser && (
        <div
          className="fixed inset-0 z-[45]"
          style={{ backdropFilter: "blur(10px) saturate(120%)", background: "rgba(11,14,20,.55)" }}
        />
      )}

      {/* ------------------------------ SIDEBAR ------------------------------ */}
      <aside
        className="flex shrink-0 flex-col overflow-hidden border-r transition-[width] duration-300"
        style={{
          width: sidebarCollapsed ? 72 : 252,
          background: `linear-gradient(180deg,${C.ink},${C.inkLine})`,
          borderColor: "rgba(255,255,255,.06)",
        }}>
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2.5 px-[18px] pb-4 pt-5">
          <img
            src="/favicon-48.png"
            alt="Nyala Workspace"
            width={34}
            height={34}
            className="shrink-0"
            style={{ width: 34, height: 34, borderRadius: 9, objectFit: "contain", display: "block" }}
          />
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div
                className="truncate text-[14px] font-bold leading-tight text-white"
                style={{ fontFamily: FONT_D, letterSpacing: "-.25px" }}>
                Nyala Workspace
              </div>
              <div className="mt-0.5 text-[10.5px] font-medium" style={{ color: "#8B95A7" }}>
                Workspace bersama
              </div>
            </div>
          )}
        </div>

        {/* Nav */}
        {currentUser && (
          <nav className="flex shrink-0 flex-col gap-px px-2.5 pb-2">
            {!sidebarCollapsed && (
              <div
                className="px-2.5 pb-1.5 pt-3 text-[9.5px] font-bold uppercase"
                style={{ color: "#6B7688", letterSpacing: ".1em" }}>
                Menu Utama
              </div>
            )}
            {navItems.map((it) => {
              const on = nav === it.id;
              return (
                <button
                  key={it.id}
                  onClick={() => {
                    setNav(it.id);
                    if (it.id === "pm-workspaces") setSelectedPMWorkspace(null);
                  }}
                  className={`ui-nav-item ${on ? "ui-nav-item-active" : ""} ${
                    sidebarCollapsed ? "justify-center" : ""
                  }`}
                  title={sidebarCollapsed ? it.label : undefined}>
                  <span className="relative shrink-0">
                    <it.icon size={16} style={{ opacity: on ? 1 : 0.85 }} />
                    {it.badge > 0 && sidebarCollapsed && (
                      <span
                        className="absolute -right-1.5 -top-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full px-1 text-[9px] font-bold text-white"
                        style={{ background: C.red }}>
                        {it.badge > 9 ? "9+" : it.badge}
                      </span>
                    )}
                  </span>
                  {!sidebarCollapsed && (
                    <>
                      <span className="flex-1 truncate text-left">{it.label}</span>
                      {it.badge > 0 && (
                        <span
                          className="grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[9.5px] font-bold text-white"
                          style={{ background: C.red }}>
                          {it.badge > 99 ? "99+" : it.badge}
                        </span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Halaman konten (Page Control) — hanya yang terbit & tampil di sidebar */}
        {currentUser && !sidebarCollapsed && daftarHalaman.length > 0 && (
          <div className="mt-1 border-t px-2.5 pb-1 pt-2" style={{ borderColor: "rgba(255,255,255,.06)" }}>
            {kelompokHalaman(daftarHalaman).map(({ kategori, halaman }) => (
                <div key={kategori}>
                  <div className="px-2 pb-0.5 pt-1.5 text-[9.5px] font-bold uppercase" style={{ color: "#6B7688", letterSpacing: ".08em" }}>
                    {kategori}
                  </div>
                  {halaman
                    .map((h) => {
                      const on = nav === "page" && String(halamanSlug) === String(h.slug);
                      return (
                        <button
                          key={h.id}
                          onClick={() => {
                            setHalamanSlug(h.slug);
                            setNav("page");
                          }}
                          className={`ui-nav-item ${on ? "ui-nav-item-active" : ""}`}
                          title={h.title}>
                          <span style={{ fontSize: 13, lineHeight: 1 }}>{h.icon || "📄"}</span>
                          <span className="flex-1 truncate text-left">{h.title}</span>
                        </button>
                      );
                    })}
                </div>
              ))}
          </div>
        )}

        {/* Active workspaces */}
        {currentUser && !sidebarCollapsed && (
          <div className="shrink-0 px-2.5 pb-2">
            <div className="mt-1 border-t pt-3" style={{ borderColor: "rgba(255,255,255,.06)" }}>
              <button
                onClick={() => setWorkspacesExpanded(!workspacesExpanded)}
                className="flex w-full items-center justify-between px-2.5 pb-1.5 text-[9.5px] font-bold uppercase transition-opacity hover:opacity-80"
                style={{ color: "#6B7688", letterSpacing: ".08em" }}>
                <span>Active Workspaces</span>
                {workspacesExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>

            {workspacesExpanded && (
              <div className="max-h-56 space-y-px overflow-y-auto">
                {workspaces.length === 0 ? (
                  <div className="px-2.5 py-2 text-[11px]" style={{ color: "#8B95A7" }}>
                    Belum ada workspace aktif
                  </div>
                ) : (
                  workspaces.map((ws) => {
                    const on = selectedPMWorkspace?.id === ws.id && nav === "pm-workspace-detail";
                    return (
                      <button
                        key={ws.id}
                        onClick={() => {
                          setSelectedPMWorkspace(ws);
                          setNav("pm-workspace-detail");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors"
                        style={
                          on
                            ? { background: C.flame + "26", color: "#FFB07A" }
                            : { color: "#9AA5B5" }
                        }>
                        <span
                          className="grid h-5 w-5 shrink-0 place-items-center rounded text-[10px]"
                          style={{ background: ws.color || C.ember }}>
                          {ws.icon || "📁"}
                        </span>
                        <span className="flex-1 truncate text-left">{ws.name}</span>
                        {ws.unread_count > 0 && (
                          <span
                            className="grid h-4 min-w-[16px] shrink-0 place-items-center rounded-full px-1 text-[9px] font-bold text-white"
                            style={{ background: C.red }}>
                            {ws.unread_count > 9 ? "9+" : ws.unread_count}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex-1" />

        {/* Collapse toggle */}
        <button
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="mx-2.5 mb-1.5 mt-1 flex items-center justify-center rounded-lg py-2 transition-colors"
          style={{ color: "#9AA5B5" }}
          title={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}>
          {sidebarCollapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
        </button>

        {/* User / Sign in */}
        <div style={{ borderTop: "1px solid rgba(255,255,255,.06)" }} className="shrink-0">
          {!currentUser ? (
            <button
              onClick={() => setShowLogin(true)}
              className="flex w-full items-center justify-center gap-2 px-4 py-3.5 text-[13px] font-semibold transition-opacity hover:opacity-80"
              style={{ color: "#FFB07A" }}>
              <LogIn size={17} />
              {!sidebarCollapsed && "Sign In"}
            </button>
          ) : sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2 px-2 py-3">
              <Avatar user={currentUser} size={34} />
              <button
                onClick={handleLogout}
                className="rounded-lg p-2 transition-colors"
                style={{ background: "rgba(255,255,255,.06)", color: "#C9CFDC" }}
                title={currentUser.impersonated_by ? "Leave Impersonate" : "Logout"}>
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <div className="p-3">
              <div className="flex items-center gap-2.5 rounded-ui px-1.5 py-1.5">
                <Avatar user={currentUser} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-semibold text-white">
                    {currentUser.name}
                  </div>
                  <div className="mt-0.5 text-[10px]" style={{ color: "#8B95A7" }}>
                    {currentUser.level || `@${currentUser.short}`}
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="grid h-7 w-7 place-items-center rounded-lg transition-colors"
                  style={{ color: "#8B95A7" }}
                  title={currentUser.impersonated_by ? "Leave Impersonate" : "Logout"}>
                  <LogOut size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* ------------------------------- MAIN -------------------------------- */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Topbar */}
        <header
          className="relative z-40 flex h-[54px] shrink-0 items-center gap-3 border-b px-5"
          style={{
            borderColor: C.line,
            background: `color-mix(in srgb, ${C.card} 82%, transparent)`,
            backdropFilter: "blur(12px)",
          }}>
          <div className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium" style={{ color: C.mute }}>
            <Hash size={12} style={{ opacity: 0.6 }} />
            <span>Workspace</span>
            <span style={{ color: C.line }}>/</span>
            <span className="truncate font-semibold" style={{ color: C.text }}>
              {nav === "pm-workspace-detail" && selectedPMWorkspace
                ? selectedPMWorkspace.name
                : pageTitle}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <IconButton
              title={theme === "dark" ? "Mode terang" : "Mode gelap"}
              onClick={toggleTheme}>
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </IconButton>

            {currentUser && (
              <div className="relative" ref={notifRef}>
                <IconButton
                  title="Notifikasi"
                  active={showNotifications}
                  badge={unreadCount}
                  onClick={() => setShowNotifications((v) => !v)}>
                  <Bell size={15} />
                </IconButton>

                {showNotifications && (
                  <div
                    className="absolute right-0 top-[42px] z-[60] w-[380px] animate-slide-up overflow-hidden rounded-card border shadow-pop"
                    style={{ background: C.card, borderColor: C.line }}>
                    <div
                      className="flex items-center justify-between px-4 py-3"
                      style={{ borderBottom: `1px solid ${C.line}` }}>
                      <div className="text-[12.5px] font-bold" style={{ color: C.text }}>
                        Notifikasi
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            onClick={handleMarkAllRead}
                            className="rounded-md px-2 py-1 text-[10.5px] font-semibold"
                            style={{ color: C.flame, background: C.flame + "15" }}>
                            Tandai dibaca
                          </button>
                        )}
                        <button
                          onClick={() => setShowNotifications(false)}
                          className="grid h-6 w-6 place-items-center rounded"
                          style={{ color: C.mute }}>
                          <X size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-[26rem] overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                          <Bell size={40} style={{ color: C.mute, opacity: 0.25 }} className="mb-3" />
                          <p className="text-[12.5px] font-semibold" style={{ color: C.text }}>
                            Tidak ada notifikasi
                          </p>
                          <p className="mt-1 text-[11px]" style={{ color: C.mute }}>
                            Notifikasi baru akan muncul di sini
                          </p>
                        </div>
                      ) : (
                        notifications.map((notif) => (
                          <button
                            key={notif.id}
                            onClick={() => handleNotificationClick(notif)}
                            className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors"
                            style={{
                              borderBottom: `1px solid ${C.line}`,
                              background: notif.is_read ? "transparent" : C.flame + "08",
                            }}>
                            <div
                              className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                              style={{
                                background: notif.is_read ? C.paper : C.flame + "18",
                                color: notif.is_read ? C.mute : C.flame,
                              }}>
                              <Bell size={13} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-2">
                                <h4
                                  className="flex-1 text-[12px] font-semibold leading-snug"
                                  style={{ color: C.text }}>
                                  <span dangerouslySetInnerHTML={{ __html: judulNotif(notif.title) }} />
                                </h4>
                                {!notif.is_read && (
                                  <span
                                    className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                                    style={{ background: C.flame }}
                                  />
                                )}
                              </div>
                              <p
                                className="mt-1 line-clamp-2 text-[11px] leading-relaxed"
                                style={{ color: C.mute }}>
                                {notif.message}
                              </p>
                              <span className="mt-1.5 block text-[9.5px] font-medium" style={{ color: C.mute, opacity: 0.8 }}>
                                {new Date(notif.created_at).toLocaleString("id-ID", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {currentUser && (
              <div className="relative" ref={profileRef}>
                <button
                  onClick={() => setShowProfileMenu((v) => !v)}
                  className="flex items-center gap-2 rounded-full py-[3px] pl-[3px] pr-2 transition-colors"
                  style={{
                    background: showProfileMenu ? C.paper : "transparent",
                  }}
                  title="Menu profil"
                  aria-haspopup="menu"
                  aria-expanded={showProfileMenu}>
                  <Avatar user={currentUser} size={30} />
                  <ChevronDown
                    size={13}
                    style={{
                      color: C.mute,
                      transform: showProfileMenu ? "rotate(180deg)" : "none",
                      transition: "transform .15s",
                    }}
                  />
                </button>

                {showProfileMenu && (
                  <div
                    className="absolute right-0 top-[46px] z-[60] w-[248px] animate-slide-up overflow-hidden rounded-card border shadow-pop"
                    style={{ background: C.card, borderColor: C.line }}
                    role="menu">
                    {/* Identitas */}
                    <div
                      className="flex items-center gap-2.5 px-3.5 py-3"
                      style={{ borderBottom: `1px solid ${C.line}` }}>
                      <Avatar user={currentUser} size={34} />
                      <div className="min-w-0">
                        <div
                          className="truncate text-[12.5px] font-bold leading-tight"
                          style={{ color: C.text }}>
                          {currentUser.name}
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px]" style={{ color: C.mute }}>
                          {currentUser.level || currentUser.role}
                          {currentUser.email ? ` · ${currentUser.email}` : ""}
                        </div>
                      </div>
                    </div>

                    {/* Aksi */}
                    <div className="p-1.5">
                      {[
                        {
                          label: "Profil saya",
                          icon: User,
                          onClick: () => {
                            setSettingsTab("profile");
                            setNav("settings");
                            setShowProfileMenu(false);
                          },
                        },
                        {
                          label: "Notifikasi",
                          icon: Bell,
                          onClick: () => {
                            setShowProfileMenu(false);
                            setShowNotifications(true);
                          },
                        },
                        {
                          label: "Pengaturan",
                          icon: Settings,
                          onClick: () => {
                            setSettingsTab(null);
                            setNav("settings");
                            setShowProfileMenu(false);
                          },
                        },
                      ].map((item) => (
                        <button
                          key={item.label}
                          onClick={item.onClick}
                          role="menuitem"
                          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[12px] font-medium transition-colors"
                          style={{ color: C.text }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = C.paper)}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                          <item.icon size={14} style={{ color: C.mute }} />
                          {item.label}
                        </button>
                      ))}
                    </div>

                    {/* Keluar */}
                    <div className="p-1.5 pt-0" style={{ borderTop: `1px solid ${C.line}` }}>
                      <button
                        onClick={() => {
                          setShowProfileMenu(false);
                          handleLogout();
                        }}
                        role="menuitem"
                        className="mt-1.5 flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[12px] font-semibold transition-colors"
                        style={{ color: C.red }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = C.red + "14")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                        <LogOut size={14} />
                        {currentUser.impersonated_by ? "Keluar dari Impersonate" : "Keluar"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Impersonate banner */}
        {currentUser?.impersonated_by && (
          <div
            className="flex shrink-0 items-center justify-between px-5 py-2.5 text-[12px] font-semibold"
            style={{ background: "#FFA500", color: "#1A1200" }}>
            <span>⚠️ Mode Impersonating — Anda melihat sebagai {currentUser.name}</span>
            <button
              onClick={handleLogout}
              className="rounded-lg px-3 py-1 text-[11.5px] font-bold"
              style={{ background: "rgba(0,0,0,.12)" }}>
              Leave Impersonate
            </button>
          </div>
        )}

        {/* Pages */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={<PageLoading />}>
            {nav === "dashboard" && <DashboardPage currentUser={currentUser} />}
          {nav === "okr-monitoring" && <OKRMonitoringPage currentUser={currentUser} />}
          {nav === "raport-okr" && <OkrReportPage currentUser={currentUser} />}
          {nav === "pm-workspaces" && (
            <PMWorkspacesPage
              currentUser={currentUser}
              onSelectWorkspace={(ws) => {
                setSelectedPMWorkspace(ws);
                setNav("pm-workspace-detail");
              }}
            />
          )}
          {nav === "pages" && (
            <PagesAdminPage onNavigate={navigasiHalaman} />
          )}
          {nav === "page" && (
            <PageViewPage
              slug={halamanSlug}
              onJudul={setJudulHalaman}
              onKembali={riwayatHalaman.length ? kembaliHalaman : null}
              kembaliLabel="Kembali ke post sebelumnya"
            />
          )}
          {nav === "pm-workspace-detail" && !selectedPMWorkspace && (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
              {workspaceLoading ? (
                <>
                  <div
                    className="h-6 w-6 animate-spin rounded-full border-2 border-t-transparent"
                    style={{ borderColor: C.line, borderTopColor: C.flame }}
                  />
                  <p className="text-[12px]" style={{ color: C.mute }}>
                    Memuat workspace…
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[12.5px] font-semibold" style={{ color: C.text }}>
                    Workspace tidak ditemukan
                  </p>
                  <p className="text-[11.5px]" style={{ color: C.mute }}>
                    Workspace mungkin sudah dihapus atau Anda tidak punya akses.
                  </p>
                  <button
                    onClick={() => setNav("pm-workspaces")}
                    className="ui-btn ui-btn-primary"
                    style={{ height: 34 }}>
                    Kembali ke daftar Workspaces
                  </button>
                </>
              )}
            </div>
          )}
          {nav === "pm-workspace-detail" && selectedPMWorkspace && (
            <PMWorkspaceDetailPage
              currentUser={currentUser}
              workspace={selectedPMWorkspace}
              onBack={() => {
                setSelectedPMWorkspace(null);
                setNav("pm-workspaces");
              }}
            />
          )}
          {nav === "direct-messages" && (
            <DirectMessagesPage
              currentUser={currentUser}
              openConversationId={pendingDMConversation}
              onConversationOpened={() => setPendingDMConversation(null)}
            />
          )}
          {nav === "perdin" && <PerdinPage currentUser={currentUser} />}
          {nav === "activity" && <ActivityLogPage currentUser={currentUser} />}
          {nav === "settings" && (
            <SettingsPage
              currentUser={currentUser}
              onMemberUpdate={handleMemberUpdate}
              initialTab={settingsTab}
            />
          )}
          {nav === "role-management" && <RoleManagementPage currentUser={currentUser} />}
          {nav === "theme-design" && <ThemePanel currentUser={currentUser} />}
          </Suspense>
        </div>
      </main>

      {/* ------------------- POPUP PESAN LANGSUNG MASUK ------------------- */}
      <DMChatPopup
        data={dmPopup}
        currentUser={currentUser}
        onOpen={() => {
          if (!dmPopup) return;
          dmSeenRef.current[dmPopup.conversationId] = dmPopup.time || Date.now();
          setPendingDMConversation(dmPopup.conversationId);
          setNav("direct-messages");
          setDmPopup(null);
        }}
        onToggleMinimize={() =>
          setDmPopup((prev) => (prev ? { ...prev, minimized: !prev.minimized } : prev))
        }
        onClose={() => {
          if (dmPopup) dmSeenRef.current[dmPopup.conversationId] = dmPopup.time || Date.now();
          setDmPopup(null);
        }}
      />

      {/* ----------------------------- LOGIN MODAL ---------------------------- */}
      {!currentUser && (
        <div className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center p-4">
          <div
            className="w-full max-w-[420px] animate-slide-up overflow-hidden rounded-card border"
            style={{ background: C.card, borderColor: C.line, boxShadow: "var(--sd-pop)" }}>
            <div className="px-8 pb-7 pt-9 text-center">
              <img
                src="/favicon-48.png"
                alt="Nyala Workspace"
                width={48}
                height={48}
                className="mx-auto"
                style={{ width: 48, height: 48, borderRadius: 12, objectFit: "contain", display: "block" }}
              />
              <h1
                className="mt-4 text-[21px] font-extrabold tracking-tight"
                style={{ color: C.text, fontFamily: FONT_D, letterSpacing: "-.6px" }}>
                Nyala Workspace
              </h1>
              <p className="mt-1 text-[12px]" style={{ color: C.mute }}>
                Masuk untuk melanjutkan ke workspace
              </p>
            </div>

            <form onSubmit={handleLogin} className="px-8 pb-8">
              <div className="mb-4">
                <label className="ui-label">Email</label>
                <input
                  type="email"
                  value={loginForm.email}
                  onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  placeholder="user@nyalanesia.id"
                  required
                  autoFocus
                  onKeyDown={(e) => {
                    // Enter di kolom email langsung kirim form
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  className="ui-input"
                  style={{ padding: "10px 12px", fontSize: 13 }}
                />
              </div>

              <div className="mb-4">
                <label className="ui-label">Password</label>
                <input
                  type="password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="••••••••"
                  required
                  onKeyDown={(e) => {
                    // Enter di kolom password langsung login
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  className="ui-input"
                  style={{ padding: "10px 12px", fontSize: 13 }}
                />
              </div>

              {loginError && (
                <div
                  className="mb-4 rounded-ui px-3 py-2 text-[11.5px] font-semibold"
                  style={{ background: C.red + "15", color: C.red }}>
                  {loginError}
                </div>
              )}

              <Button type="submit" className="w-full ui-btn-lg" style={{ width: "100%" }}>
                Masuk
              </Button>

              <div className="mt-4 flex items-center justify-between">
                <p className="text-[10.5px]" style={{ color: C.mute }}>
                  Lupa password? Hubungi Helpdesk.
                </p>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center gap-1.5 text-[10.5px] font-semibold"
                  style={{ color: C.mute }}>
                  {theme === "dark" ? <Sun size={12} /> : <Moon size={12} />}
                  {theme === "dark" ? "Terang" : "Gelap"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
