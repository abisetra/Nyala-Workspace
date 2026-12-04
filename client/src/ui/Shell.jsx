/**
 * Shell "tampilan baru": topbar 64px + sidebar 248px putih bergaya menu Ant Design.
 * Kerangka (sidebar + topbar) satu-satunya shell aplikasi sejak 2.4.0.
 */
import React from "react";
import { bolehHalaman, akunEksternal } from "../lib/izin.js";
import { LayoutGrid, Target, Box, Settings, Search, Bell, ChevronDown, MessageSquare, MessageCircle, Moon, Sun, LogOut, User as UserIcon, Check, X, CheckCheck, FolderOpen, Menu, User as UserRound, Undo2, ShieldAlert, FileText, BarChart3, History, Plane, CheckSquare, Calendar, CalendarCheck, Users, Megaphone, Building2 } from "lucide-react";
import { TAvatar } from "./kit.jsx";
import { api } from "../api.js";
import { usePolling } from "../lib/usePolling.js";
import { uraiTautan, judulNotif, simpanTujuan } from "../lib/notif.js";
import { showError } from "../utils/alert.js";
import { kelompokHalaman } from "../lib/pageGroups.js";

const GRUP_MENU = [
  {
    key: "kerja-harian",
    label: "Kerja Harian",
    items: [
      { id: "tugas-saya", label: "Tugas Saya", icon: CheckSquare },
      { id: "workspaces", label: "Workspace", icon: Box },
      { id: "pengumuman", label: "Pengumuman", icon: Megaphone },
      { id: "agenda", label: "Agenda", icon: CalendarCheck },
      { id: "kalender", label: "Kalender", icon: Calendar },
      { id: "dm", label: "Direct Messages", icon: MessageSquare },
    ],
  },
  {
    key: "okr-performa",
    label: "OKR & Performa",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
      { id: "divisi-saya", label: "Divisi Saya", icon: Building2 },
      { id: "okr", label: "OKR Monitoring", icon: Target },
      { id: "raport-okr", label: "Raport OKR", icon: BarChart3 },
      { id: "karyawan", label: "Karyawan", icon: Users },
    ],
  },
  {
    key: "operasional",
    label: "Operasional",
    items: [
      {
        id: "perdin",
        label: "Perjalanan Dinas",
        icon: Plane,
        // Submenu konfigurasi: izin perdin.config (atau HR/admin/helpdesk).
        submenu: [
          { id: "perdin", label: "Pengajuan" },
          { id: "perdin-konfigurasi", label: "Konfigurasi" },
        ],
      },
      { id: "settings", label: "Pengaturan", icon: Settings },
    ],
  },
  {
    key: "administrasi",
    label: "Administrasi",
    items: [
      { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
      { id: "activity", label: "Activity Log", icon: History },
      { id: "role-management", label: "Level & Hak Akses", icon: ShieldAlert },
      { id: "pages", label: "Page Control", icon: FileText },
    ],
  },
];

// Default collapse sidebar: hanya Kerja Harian & Workspace aktif yang terbuka.
const DEFAULT_BAGIAN_TUTUP = {
  "kerja-harian": false,
  "okr-performa": true,
  operasional: true,
  administrasi: true,
};
const SIDEBAR_COLLAPSED_KEY = "nyala-sidebar-collapsed-v2";

/** Menu & submenu mengikuti peta izin halaman (lib/izin.js → Level & Hak Akses). */
const menuBoleh = (item, user) => bolehHalaman(user, item.id);

export default function Shell({
  t,
  user,
  page,
  onNavigate,
  workspaces = [],
  activeId,
  onSelect,
  onOpenDM,
  halamanAktif = null,
  onToggleTheme,
  darkMode = false,
  onLogout,
  children,
}) {
  const [menuUser, setMenuUser] = React.useState(false);
  // Hash dipakai agar submenu bisa menandai halaman aktif (Pengajuan/Konfigurasi).
  const [hashKini, setHashKini] = React.useState(() => String(window.location.hash || ""));
  const [bukaSubmenu, setBukaSubmenu] = React.useState(() => String(window.location.hash || "").startsWith("#perdin"));

  React.useEffect(() => {
    const onHash = () => {
      const h = String(window.location.hash || "");
      setHashKini(h);
      if (h.startsWith("#perdin")) setBukaSubmenu(true);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [halaman, setHalaman] = React.useState([]);
  const [kecil, setKecil] = React.useState(() => (typeof window !== "undefined" ? window.innerWidth < 1024 : false));
  const [menuMobil, setMenuMobil] = React.useState(false);
  const [bukaWs, setBukaWs] = React.useState(() => {
    try {
      return localStorage.getItem("nyala-sidebar-ws") !== "tutup";
    } catch {
      return true;
    }
  });
  const [bagianTutup, setBagianTutup] = React.useState(() => {
    try {
      const raw = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });

  function isBagianTutup(kunci) {
    if (bagianTutup[kunci] !== undefined) return Boolean(bagianTutup[kunci]);
    return DEFAULT_BAGIAN_TUTUP[kunci] ?? true;
  }

  function toggleBagian(kunci) {
    setBagianTutup((prev) => {
      const saatIniTutup = prev[kunci] !== undefined ? Boolean(prev[kunci]) : (DEFAULT_BAGIAN_TUTUP[kunci] ?? true);
      const next = { ...prev, [kunci]: !saatIniTutup };
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        /* localStorage tidak tersedia */
      }
      return next;
    });
  }

  React.useEffect(() => {
    let batal = false;
    // Akun eksternal tidak melihat halaman konten internal (Page Control).
    if (akunEksternal(user)) return undefined;
    api.getSidebarPages()
      .then((rows) => { if (!batal) setHalaman(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (!batal) setHalaman([]); });
    return () => { batal = true; };
  }, [page]);

  React.useEffect(() => {
    const onResize = () => {
      const sempit = window.innerWidth < 1024;
      setKecil(sempit);
      if (!sempit) setMenuMobil(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const menuRef = React.useRef(null);

  /* ------------------------------------------------------------ pencarian */
  const [cari, setCari] = React.useState("");
  const [hasil, setHasil] = React.useState(null);
  const [cariLoading, setCariLoading] = React.useState(false);
  const cariRef = React.useRef(null);
  const inputCariRef = React.useRef(null);

  React.useEffect(() => {
    const kata = cari.trim();
    if (kata.length < 2) {
      setHasil(null);
      return undefined;
    }
    let batal = false;
    setCariLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await api.search(kata);
        if (!batal) setHasil(data);
      } catch {
        if (!batal) setHasil(null);
      } finally {
        if (!batal) setCariLoading(false);
      }
    }, 250);
    return () => {
      batal = true;
      clearTimeout(timer);
    };
  }, [cari]);

  // ⌘K / Ctrl+K memfokuskan kolom pencarian
  React.useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === "k") {
        e.preventDefault();
        inputCariRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* --------------------------------------------------------- notifikasi */
  const [notifBuka, setNotifBuka] = React.useState(false);
  const [notifs, setNotifs] = React.useState([]);
  const [unread, setUnread] = React.useState(0);
  const [sidebarCounts, setSidebarCounts] = React.useState({ pengumuman: 0, agenda: 0, dm: 0, tugas_saya: 0 });
  const [notifLoading, setNotifLoading] = React.useState(false);
  const notifRef = React.useRef(null);

  const muatUnread = React.useCallback(async () => {
    try {
      const [d, sc] = await Promise.all([
        api.getUnreadCount().catch(() => null),
        api.getSidebarCounts().catch(() => null),
      ]);
      if (d) setUnread(Number(d?.count) || 0);
      if (sc) {
        setSidebarCounts({
          pengumuman: Number(sc.pengumuman) || 0,
          agenda: Number(sc.agenda) || 0,
          dm: Number(sc.dm) || 0,
          tugas_saya: Number(sc.tugas_saya) || 0,
        });
      }
    } catch {
      /* diamkan bila gagal */
    }
  }, []);

  // Polling berhenti saat tab tersembunyi (lihat lib/usePolling.js).
  React.useEffect(() => {
    muatUnread();
  }, [muatUnread, page]);
  React.useEffect(() => {
    const onRefresh = () => muatUnread();
    window.addEventListener("nyala:refresh-counts", onRefresh);
    return () => window.removeEventListener("nyala:refresh-counts", onRefresh);
  }, [muatUnread]);
  usePolling(muatUnread, 60000);

  const muatNotif = React.useCallback(async () => {
    try {
      setNotifLoading(true);
      const d = await api.getNotifications({ limit: 20 });
      setNotifs(Array.isArray(d) ? d : []);
    } catch (e) {
      showError("Gagal memuat notifikasi: " + e.message);
    } finally {
      setNotifLoading(false);
    }
  }, []);

  function bukaNotif() {
    const next = !notifBuka;
    setNotifBuka(next);
    if (next) muatNotif();
  }

  async function tandaiSemua() {
    try {
      await api.markAllNotificationsRead();
      setNotifs((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnread(0);
    } catch (e) {
      showError("Gagal menandai notifikasi: " + e.message);
    }
  }

  async function bukaNotifikasi(n) {
    try {
      if (!n.is_read) {
        await api.markNotificationRead(n.id);
        setNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
        setUnread((u) => Math.max(0, u - 1));
      }
    } catch {
      /* abaikan, tetap navigasi */
    }
    setNotifBuka(false);

    const tujuan = uraiTautan(n.link, n.type);

    if (tujuan.jenis === "pengumuman") {
      const judulBersih = String(n.title || "").replace(/^Pengumuman:\s*/i, "").trim();
      simpanTujuan({
        announcementId: tujuan.announcementId,
        announcementTitle: tujuan.announcementId ? null : judulBersih || null,
      });
      onNavigate?.("pengumuman");
      return;
    }

    if (tujuan.jenis === "agenda") {
      const cocokJudul = String(n.message || "").match(/agenda\s+"([^"]+)"/i);
      simpanTujuan({
        agendaId: tujuan.agendaId,
        agendaTitle: tujuan.agendaId ? null : cocokJudul?.[1] || null,
      });
      onNavigate?.("agenda");
      return;
    }

    if (tujuan.jenis === "task") {
      simpanTujuan({ taskId: tujuan.taskId });
      const w =
        workspaces.find((x) => String(x.id) === String(tujuan.wsId)) ||
        { id: tujuan.wsId, name: n.title };
      onSelect?.(w);
      return;
    }

    if (tujuan.jenis === "task-only") {
      simpanTujuan({ taskId: tujuan.taskId });
      onNavigate?.("workspaces");
      return;
    }

    if (tujuan.jenis === "okr") {
      if (tujuan.krId) simpanTujuan({ krId: tujuan.krId });
      onNavigate?.("okr");
      return;
    }

    if (tujuan.jenis === "workspace") {
      const w =
        workspaces.find((x) => String(x.id) === String(tujuan.wsId)) ||
        { id: tujuan.wsId, name: n.title };
      onSelect?.(w);
      return;
    }

    if (tujuan.jenis === "dm" || n.type === "dm") {
      onNavigate?.("dm");
      return;
    }

    if (tujuan.jenis === "halaman") {
      onNavigate?.(tujuan.page);
      return;
    }

    if (tujuan.jenis === "hash") {
      const [indukMentah] = String(tujuan.hash || "").split(":");
      const induk = indukMentah.startsWith("perdin-") ? "perdin" : indukMentah;
      if (induk) onNavigate?.(induk);
      window.location.hash = tujuan.hash;
      return;
    }

    if (["task", "okr", "workspace"].includes(n.type)) {
      onNavigate?.(n.type === "okr" ? "okr" : "workspaces");
    }
  }


  // tutup pencarian/notifikasi saat klik di luar atau Escape
  React.useEffect(() => {
    const onDown = (e) => {
      if (cariRef.current && !cariRef.current.contains(e.target)) setCari("");
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifBuka(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setCari("");
        setNotifBuka(false);
        setMenuUser(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  /** Buka hasil pencarian. */
  function pilihHasil(jenis, item) {
    setCari("");
    setHasil(null);
    if (jenis === "task") {
      const w = workspaces.find((x) => String(x.id) === String(item.workspace_id)) ||
        { id: item.workspace_id, name: item.workspace_name };
      onSelect?.(w);
    } else if (jenis === "workspace") {
      const w = workspaces.find((x) => String(x.id) === String(item.id)) || item;
      onSelect?.(w);
    } else if (jenis === "member") {
      // Klik anggota lain = buka Direct Messages dengan orang tersebut.
      if (String(item?.id) === String(user?.id)) onNavigate?.("settings");
      else onOpenDM?.(item);
    } else if (jenis === "objective") {
      onNavigate?.("okr");
    }
  }

  const adaHasil =
    hasil &&
    (hasil.tasks?.length || hasil.workspaces?.length || hasil.members?.length || hasil.objectives?.length);

  React.useEffect(() => {
    if (!menuUser) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuUser(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setMenuUser(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuUser]);
  const itemStyle = (active) => ({
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 10,
    height: 40,
    padding: "0 12px",
    margin: "2px 0",
    borderRadius: t.radius.md,
    border: 0,
    cursor: "pointer",
    textAlign: "left",
    background: active ? t.accentSoft : "transparent",
    color: active ? t.accent : t.textSecondary,
    fontFamily: t.font,
    fontSize: 14,
    fontWeight: active ? 700 : 500,
  });

  return (
    <div id="nyala-shell" className="nyala-shell" data-component="Shell" style={{ height: "100vh", display: "flex", flexDirection: "column", background: t.page, fontFamily: t.font, color: t.text }}>
      {/* topbar */}
      <header
        id="nyala-topbar"
        className="nyala-topbar"
        data-component="ShellTopbar"
        style={{
          height: 64, flex: "none", display: "flex", alignItems: "center", gap: 12,
          paddingRight: 20, background: t.card, borderBottom: `1px solid ${t.border}`,
          position: "sticky", top: 0, zIndex: 30,
        }}>
        <div
          id="nyala-brand-wrap"
          className="nyala-brand-wrap"
          style={{
            width: kecil ? "auto" : 248, height: "100%", flex: "none", display: "flex",
            alignItems: "center", gap: 10, padding: kecil ? "0 4px 0 8px" : "0 20px",
            borderRight: kecil ? "none" : `1px solid ${t.border}`,
          }}>
          {kecil && (
            <button
              id="nyala-mobile-menu-btn"
              className="nyala-icon-btn"
              onClick={() => setMenuMobil((v) => !v)}
              title="Menu"
              style={{
                width: 38, height: 38, display: "grid", placeItems: "center",
                background: "transparent", border: 0, borderRadius: t.radius.md,
                color: t.textSecondary, cursor: "pointer",
              }}>
              <Menu size={19} />
            </button>
          )}
          <button
            id="nyala-brand"
            className="nyala-brand"
            data-component="ShellBrand"
            type="button"
            onClick={() => {
              onNavigate?.(akunEksternal(user) ? "workspaces" : "dashboard");
              setMenuMobil(false);
            }}
            title={akunEksternal(user) ? "Ke Workspaces" : "Ke Dashboard"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "transparent",
              border: 0,
              padding: 0,
              cursor: "pointer",
              textAlign: "left",
            }}>
            <img
              src="/favicon-48.png"
              alt="Nyalaspace"
              width={34}
              height={34}
              style={{ width: 34, height: 34, borderRadius: 9, objectFit: "contain", display: "block" }}
            />
            {!kecil && (
              <span style={{ lineHeight: 1.15 }}>
                <span style={{ display: "block", fontSize: 16, fontWeight: 400, letterSpacing: ".01em", color: t.text }}>
                  <span style={{ color: "#DB2827", fontWeight: 800 }}>NYALA</span>SPACE
                </span>
                <span style={{ display: "block", fontSize: 9.5, fontWeight: 500, lineHeight: 1.25, color: t.textMuted, marginTop: 1 }}>
                  Kolaborasi dalam Satu Ruang dan Visi
                </span>
              </span>
            )}
          </button>
        </div>

        <div id="nyala-global-search" ref={cariRef} className="nyala-global-search" data-component="GlobalSearch" style={{ position: "relative", flex: 1, minWidth: 0, maxWidth: 420 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 9, height: 40,
            padding: "0 12px", borderRadius: t.radius.md, background: t.subtle,
            border: `1px solid ${cari ? t.accent : t.border}`, color: t.textMuted, fontSize: 13.5,
          }}>
            <Search size={16} />
            <input
              ref={inputCariRef}
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder={kecil ? "Cari…" : "Cari task, workspace, atau anggota…"}
              style={{
                flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent",
                color: t.text, fontSize: 13.5, fontFamily: t.font,
              }}
            />
            {cari ? (
              <button
                onClick={() => { setCari(""); setHasil(null); }}
                title="Bersihkan"
                style={{ border: 0, background: "transparent", cursor: "pointer", color: t.textMuted, display: "flex" }}>
                <X size={14} />
              </button>
            ) : (
              !kecil && (
                <span style={{
                  fontSize: 11, color: t.textMuted, background: t.card,
                  border: `1px solid ${t.border}`, borderRadius: 6, padding: "1px 6px",
                }}>
                  ⌘K
                </span>
              )
            )}
          </div>

          {cari.trim().length >= 2 && (
            <div style={{
              position: "absolute", left: 0, right: 0, top: "calc(100% + 8px)", zIndex: 70,
              background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.md,
              boxShadow: t.shadow.pop, maxHeight: 420, overflowY: "auto", fontFamily: t.font,
            }}>
              {cariLoading && (
                <div style={{ padding: "10px 14px", fontSize: 12, color: t.textMuted }}>Mencari…</div>
              )}
              {!cariLoading && !adaHasil && (
                <div style={{ padding: "12px 14px", fontSize: 12, color: t.textMuted }}>
                  Tidak ada hasil untuk “{cari.trim()}”.
                </div>
              )}

              {hasil?.tasks?.length > 0 && (
                <div>
                  <div style={{ padding: "8px 14px 4px", fontSize: 10, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: t.textMuted }}>Task</div>
                  {hasil.tasks.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => pilihHasil("task", item)}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "8px 14px",
                        background: "transparent", border: 0, cursor: "pointer", textAlign: "left", fontFamily: t.font,
                      }}>
                      <Check size={13} color={item.status === "done" ? t.success : t.gray400} />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ display: "block", fontSize: 12.5, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.name}
                        </span>
                        <span style={{ display: "block", fontSize: 10.5, color: t.textMuted }}>
                          {item.workspace_name || "Workspace"}{item.list_name ? ` · ${item.list_name}` : ""}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {hasil?.workspaces?.length > 0 && (
                <div>
                  <div style={{ padding: "8px 14px 4px", fontSize: 10, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: t.textMuted }}>Workspace</div>
                  {hasil.workspaces.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => pilihHasil("workspace", item)}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "8px 14px",
                        background: "transparent", border: 0, cursor: "pointer", textAlign: "left", fontFamily: t.font,
                      }}>
                      <FolderOpen size={13} color={t.accent} />
                      <span style={{ fontSize: 12.5, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {hasil?.members?.length > 0 && (
                <div>
                  <div style={{ padding: "8px 14px 4px", fontSize: 10, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: t.textMuted }}>Anggota</div>
                  {hasil.members.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => pilihHasil("member", item)}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "8px 14px",
                        background: "transparent", border: 0, cursor: "pointer", textAlign: "left", fontFamily: t.font,
                      }}>
                      <TAvatar t={t} name={item.name} size={20} />
                      <span style={{ fontSize: 12.5, color: t.text }}>{item.name}</span>
                      <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>{item.role || ""}</span>
                    </button>
                  ))}
                </div>
              )}

              {hasil?.objectives?.length > 0 && (
                <div>
                  <div style={{ padding: "8px 14px 4px", fontSize: 10, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: t.textMuted }}>Objective</div>
                  {hasil.objectives.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => pilihHasil("objective", item)}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "8px 14px",
                        background: "transparent", border: 0, cursor: "pointer", textAlign: "left", fontFamily: t.font,
                      }}>
                      <UserRound size={13} color={t.textMuted} />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ display: "block", fontSize: 12.5, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.name}
                        </span>
                        {item.period_name && (
                          <span style={{ display: "block", fontSize: 10.5, color: t.textMuted }}>{item.period_name}</span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          <div ref={notifRef} style={{ position: "relative" }}>
            <button
              title="Notifikasi"
              onClick={bukaNotif}
              style={{
                width: 40, height: 40, display: "grid", placeItems: "center", position: "relative",
                background: notifBuka ? t.subtle : "transparent", border: 0, borderRadius: t.radius.md,
                color: t.textSecondary, cursor: "pointer",
              }}>
              <Bell size={18} />
              {unread > 0 && (
                <span style={{
                  position: "absolute", top: 5, right: 4, minWidth: 16, height: 16, padding: "0 4px",
                  borderRadius: 999, background: t.danger, color: "#fff", fontSize: 9.5, fontWeight: 700,
                  display: "grid", placeItems: "center",
                }}>
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>

            {notifBuka && (
              <div style={{
                position: "absolute", right: 0, top: "calc(100% + 8px)", width: 340, zIndex: 70,
                background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.md,
                boxShadow: t.shadow.pop, overflow: "hidden", fontFamily: t.font,
              }}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "11px 13px",
                  borderBottom: `1px solid ${t.border}`,
                }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Notifikasi</span>
                  {unread > 0 && (
                    <span style={{ fontSize: 10.5, color: t.textMuted }}>{unread} belum dibaca</span>
                  )}
                  <button
                    onClick={tandaiSemua}
                    title="Tandai semua dibaca"
                    style={{
                      marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4,
                      border: 0, background: "transparent", cursor: "pointer",
                      fontSize: 11, fontWeight: 600, color: t.accent, fontFamily: t.font,
                    }}>
                    <CheckCheck size={13} /> Semua dibaca
                  </button>
                </div>

                <div style={{ maxHeight: 360, overflowY: "auto" }}>
                  {notifLoading && (
                    <div style={{ padding: "12px 13px", fontSize: 12, color: t.textMuted }}>Memuat…</div>
                  )}
                  {!notifLoading && notifs.length === 0 && (
                    <div style={{ padding: "18px 13px", fontSize: 12, color: t.textMuted, textAlign: "center" }}>
                      Belum ada notifikasi.
                    </div>
                  )}
                  {notifs.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => bukaNotifikasi(n)}
                      style={{
                        width: "100%", display: "flex", gap: 9, padding: "10px 13px", textAlign: "left",
                        background: n.is_read ? "transparent" : t.accentSoft,
                        border: 0, borderBottom: `1px solid ${t.border}`, cursor: "pointer", fontFamily: t.font,
                      }}>
                      <span style={{
                        width: 7, height: 7, borderRadius: 999, marginTop: 5, flex: "none",
                        background: n.is_read ? t.gray300 : t.accent,
                      }} />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.text }}>
                          <span dangerouslySetInnerHTML={{ __html: judulNotif(n.title) }} />
                        </span>
                        {n.message && (
                          <span style={{ display: "block", marginTop: 2, fontSize: 11, color: t.textSecondary, lineHeight: 1.45 }}>
                            {n.message}
                          </span>
                        )}
                        <span style={{ display: "block", marginTop: 3, fontSize: 10, color: t.textMuted }}>
                          {n.created_at ? new Date(n.created_at).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <span style={{ width: 1, height: 24, background: t.border, margin: "0 4px" }} />
          <div ref={menuRef} style={{ position: "relative" }}>
            <button
              onClick={() => setMenuUser((v) => !v)}
              style={{
                display: "flex", alignItems: "center", gap: 9, background: menuUser ? t.subtle : "transparent",
                border: 0, cursor: "pointer", fontFamily: t.font, padding: "4px 8px 4px 4px",
                borderRadius: t.radius.pill,
              }}>
              <TAvatar t={t} name={user?.name || "?"} size={30} />
              {!kecil && (
                <span style={{ lineHeight: 1.15, textAlign: "left" }}>
                  <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: t.text }}>{user?.name}</span>
                  <span style={{ display: "block", fontSize: 11, color: t.textMuted }}>{user?.level || user?.role || "Staff"}</span>
                </span>
              )}
              <ChevronDown
                size={15}
                color={t.textMuted}
                style={{ transform: menuUser ? "rotate(180deg)" : "none", transition: "transform .15s" }}
              />
            </button>

            {menuUser && (
              <div
                style={{
                  position: "absolute", right: 0, top: "calc(100% + 8px)", width: 236,
                  background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.md,
                  boxShadow: t.shadow.pop, zIndex: 60, overflow: "hidden", fontFamily: t.font,
                }}>
                <div style={{ padding: "12px 14px", borderBottom: `1px solid ${t.border}` }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>{user?.name}</div>
                  <div style={{ fontSize: 11, color: t.textMuted }}>{user?.email || user?.short}</div>
                </div>
                {[
                  { id: "profil", label: "Profil saya", icon: UserIcon },
                  { id: "pengaturan", label: "Pengaturan", icon: Settings },
                ].map((it) => {
                  const Icon = it.icon;
                  return (
                    <button
                      key={it.id}
                      onClick={() => {
                        setMenuUser(false);
                        if (it.id === "profil" && user?.id) {
                          try {
                            sessionStorage.setItem("nyala-open-karyawan-id", String(user.id));
                          } catch {
                            /* ignore storage error */
                          }
                          onNavigate?.("karyawan");
                          window.dispatchEvent(
                            new CustomEvent("nyala:open-karyawan", { detail: { memberId: String(user.id) } })
                          );
                        } else {
                          onNavigate?.("settings");
                        }
                      }}
                      style={{
                        width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "9px 14px",
                        background: "transparent", border: 0, cursor: "pointer", color: t.text,
                        fontSize: 12.5, fontFamily: t.font, textAlign: "left",
                      }}>
                      <Icon size={14} color={t.textMuted} /> {it.label}
                    </button>
                  );
                })}
                <button
                  onClick={() => {
                    setMenuUser(false);
                    onToggleTheme?.();
                  }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "9px 14px",
                    background: "transparent", border: 0, cursor: "pointer", color: t.text,
                    fontSize: 12.5, fontFamily: t.font, textAlign: "left",
                    borderTop: `1px solid ${t.border}`,
                  }}>
                  {darkMode ? <Sun size={14} color={t.textMuted} /> : <Moon size={14} color={t.textMuted} />}
                  Mode {darkMode ? "terang" : "gelap"}
                </button>
                <button
                  onClick={() => {
                    setMenuUser(false);
                    onLogout?.();
                  }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "9px 14px",
                    background: "transparent", border: 0,
                    borderTop: `1px solid ${t.border}`, cursor: "pointer", color: t.danger,
                    fontSize: 12.5, fontWeight: 600, fontFamily: t.font, textAlign: "left",
                  }}>
                  <LogOut size={14} /> {user?.impersonated_by ? "Kembali ke akun saya" : "Keluar"}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Banner impersonasi: helpdesk sedang melihat sebagai pengguna lain */}
      {user?.impersonated_by && (
        <div style={{
          flex: "none", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
          padding: "7px 14px", background: "#F6B23B", color: "#1A1200",
          borderBottom: "1px solid rgba(0,0,0,.12)", fontSize: 12, fontWeight: 600,
        }}>
          <ShieldAlert size={15} />
          <span style={{ minWidth: 0 }}>
            Mode impersonasi — Anda melihat sebagai <b>{user?.name}</b>
          </span>
          <button
            onClick={() => onLogout?.()}
            style={{
              marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6,
              height: 28, padding: "0 12px", borderRadius: 999, cursor: "pointer",
              border: "1px solid rgba(0,0,0,.18)", background: "rgba(0,0,0,.10)",
              color: "#1A1200", fontSize: 11.5, fontWeight: 700, fontFamily: t.font,
            }}>
            <Undo2 size={13} /> Kembali ke akun saya
          </button>
        </div>
      )}

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* sidebar */}
        {kecil && menuMobil && (
          <div
            onClick={() => setMenuMobil(false)}
            // Mulai dari bawah header (64px). Dengan `inset: 0` scrim menutupi
            // topbar: header jadi gelap dan tombol menu/tema tidak bisa diklik.
            style={{ position: "fixed", top: 64, left: 0, right: 0, bottom: 0, background: "rgba(10,17,48,.42)", zIndex: 70 }}
          />
        )}
        {(!kecil || menuMobil) && (
        <aside id="nyala-sidebar" className="nyala-sidebar" data-component="ShellSidebar" style={{
          width: 248, flex: "none", background: t.card, borderRight: `1px solid ${t.border}`,
          padding: 12, display: "flex", flexDirection: "column", minHeight: 0,
          ...(kecil
            ? { position: "fixed", top: 64, bottom: 0, left: 0, zIndex: 80, boxShadow: t.shadow.pop }
            : {}),
        }}>
          <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
          {GRUP_MENU.map((grup) => {
            const visibleItems = grup.items.filter((m) => menuBoleh(m, user));
            if (visibleItems.length === 0) return null;
            const terbukaGrup = !isBagianTutup(grup.key);
            return (
              <div key={grup.key}>
                <button
                  type="button"
                  onClick={() => toggleBagian(grup.key)}
                  aria-expanded={terbukaGrup}
                  title={terbukaGrup ? `Sembunyikan ${grup.label}` : `Tampilkan ${grup.label}`}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 6,
                    padding: "12px 12px 5px", background: "transparent", border: 0,
                    cursor: "pointer", fontFamily: t.font, textAlign: "left",
                    fontSize: 11.5, fontWeight: 700, letterSpacing: ".04em",
                    textTransform: "uppercase", color: t.textMuted,
                  }}>
                  {grup.label}
                  <ChevronDown
                    size={13}
                    style={{
                      marginLeft: "auto",
                      transform: terbukaGrup ? "rotate(0deg)" : "rotate(-90deg)",
                      transition: "transform .18s ease",
                    }}
                  />
                </button>

                {terbukaGrup && visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = page === item.id;

                  const anakMenu = (item.submenu || []).filter((a) => menuBoleh(a, user));
                  if (item.submenu?.length && anakMenu.length > 1) {
                    const anak = anakMenu;
                    const terbuka = bukaSubmenu;
                    const aktifAnak =
                      anak.find((a) => (a.id === "perdin" ? hashKini === "" || hashKini === "#perdin" : hashKini === `#${a.id}`))?.id ||
                      (page === item.id ? anak[0]?.id : null);

                    return (
                      <div key={item.id}>
                        <button
                          onClick={() => {
                            const jadi = !terbuka;
                            setBukaSubmenu(jadi);
                            if (jadi) {
                              onNavigate?.(item.id);
                              setMenuMobil(false);
                            }
                          }}
                          style={itemStyle(active)}>
                          <Icon size={17} style={{ color: active ? t.accent : t.gray500 }} />
                          <span style={{ flex: 1, textAlign: "left" }}>{item.label}</span>
                          <ChevronDown
                            size={14}
                            style={{
                              color: t.gray500,
                              transition: "transform .15s",
                              transform: terbuka ? "rotate(180deg)" : "none",
                            }}
                          />
                        </button>

                        {terbuka && (
                          <div style={{ marginLeft: 30, marginTop: 2, display: "grid", gap: 2 }}>
                            {anak.map((a) => {
                              const aktifAnakIni = aktifAnak === a.id;
                              return (
                                <button
                                  key={a.id}
                                  onClick={() => {
                                    onNavigate?.("perdin");
                                    window.location.hash = a.id === "perdin" ? "perdin" : a.id;
                                    setMenuMobil(false);
                                  }}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                    padding: "7px 10px",
                                    borderRadius: t.radius.sm,
                                    border: 0,
                                    cursor: "pointer",
                                    fontFamily: t.font,
                                    fontSize: 12.5,
                                    textAlign: "left",
                                    background: aktifAnakIni ? t.subtle : "transparent",
                                    color: aktifAnakIni ? t.text : t.textSecondary,
                                    fontWeight: aktifAnakIni ? 600 : 500,
                                  }}>
                                  <span
                                    style={{
                                      width: 5,
                                      height: 5,
                                      borderRadius: 999,
                                      background: aktifAnakIni ? t.accent : t.border,
                                      flex: "none",
                                    }}
                                  />
                                  {a.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const badgeMap = {
                    pengumuman: { count: sidebarCounts.pengumuman, urgent: true },
                    agenda: { count: sidebarCounts.agenda, urgent: true },
                    dm: { count: sidebarCounts.dm, urgent: true },
                    "tugas-saya": { count: sidebarCounts.tugas_saya, urgent: false },
                  };
                  const badge = badgeMap[item.id];
                  const showBadge = badge && badge.count > 0;

                  return (
                    <button key={item.id} onClick={() => { onNavigate?.(item.id); setMenuMobil(false); }} style={itemStyle(active)}>
                      <Icon size={17} style={{ color: active ? t.accent : t.gray500, flex: "none" }} />
                      <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.label}
                      </span>
                      {showBadge && (
                        <span style={{
                          minWidth: 19, height: 19, padding: "0 6px", borderRadius: 999,
                          background: badge.urgent ? t.danger : t.subtle,
                          color: badge.urgent ? "#fff" : t.textSecondary,
                          border: badge.urgent ? "none" : `1px solid ${t.border}`,
                          fontSize: 10.5, fontWeight: 700,
                          display: "inline-flex", alignItems: "center", justifyContent: "center",
                          flex: "none",
                        }}>
                          {badge.count > 99 ? "99+" : badge.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}

          {halaman.length > 0 && (
            <>
              {kelompokHalaman(halaman).map(({ kategori, halaman: isiKategori }) => {
                const keyKat = `kat:${kategori}`;
                const terbuka = !isBagianTutup(keyKat);
                return (
                  <div key={kategori}>
                    <button
                      type="button"
                      onClick={() => toggleBagian(keyKat)}
                      aria-expanded={terbuka}
                      title={terbuka ? `Sembunyikan ${kategori}` : `Tampilkan ${kategori}`}
                      style={{
                        width: "100%", display: "flex", alignItems: "center", gap: 6,
                        padding: "14px 12px 6px", background: "transparent", border: 0,
                        cursor: "pointer", fontFamily: t.font, textAlign: "left",
                        fontSize: 12, fontWeight: 700, letterSpacing: ".04em",
                        textTransform: "uppercase", color: t.textMuted,
                      }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{kategori}</span>
                      <span style={{
                        marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4,
                        fontSize: 10.5, fontWeight: 700, letterSpacing: 0, textTransform: "none",
                        color: t.textMuted, flex: "none",
                      }}>
                        {isiKategori.length}
                        <ChevronDown
                          size={14}
                          style={{
                            transform: terbuka ? "rotate(0deg)" : "rotate(-90deg)",
                            transition: "transform .18s ease",
                          }}
                        />
                      </span>
                    </button>
                    {terbuka && isiKategori
                      .map((h) => {
                        const aktif = page === "halaman" && String(halamanAktif) === String(h.slug);
                        return (
                          <button
                            key={h.id}
                            onClick={() => { onNavigate?.(`halaman:${h.slug}`); setMenuMobil(false); }}
                            title={h.title}
                            style={{ ...itemStyle(aktif), fontSize: 13 }}>
                            <span style={{ fontSize: 13, lineHeight: 1 }}>{h.icon || "📄"}</span>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {h.title}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                );
              })}
            </>
          )}

          <button
            onClick={() => {
              const berikut = !bukaWs;
              setBukaWs(berikut);
              try {
                localStorage.setItem("nyala-sidebar-ws", berikut ? "buka" : "tutup");
              } catch {
                /* localStorage tidak tersedia */
              }
            }}
            aria-expanded={bukaWs}
            title={bukaWs ? "Sembunyikan workspace aktif" : "Tampilkan workspace aktif"}
            style={{
              width: "100%", display: "flex", alignItems: "center", gap: 6,
              padding: "14px 12px 6px", background: "transparent", border: 0,
              cursor: "pointer", fontFamily: t.font, textAlign: "left",
              fontSize: 12, fontWeight: 700, letterSpacing: ".04em",
              textTransform: "uppercase", color: t.textMuted,
            }}>
            Workspace aktif
            <span style={{
              marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4,
              fontSize: 10.5, fontWeight: 700, letterSpacing: 0, textTransform: "none",
              color: t.textMuted,
            }}>
              {workspaces.length}
              <ChevronDown
                size={14}
                style={{
                  transform: bukaWs ? "rotate(0deg)" : "rotate(-90deg)",
                  transition: "transform .18s ease",
                }}
              />
            </span>
          </button>

          {bukaWs && [...workspaces]
            .sort((a, b) => (b.okr_period_id ? 1 : 0) - (a.okr_period_id ? 1 : 0))
            .map((w) => {
              const active = w.id === activeId;
              return (
                <button
                  key={w.id}
                  onClick={() => { onSelect?.(w); setMenuMobil(false); }}
                  style={{
                    ...itemStyle(active),
                    height: 36,
                    fontSize: 12.5,
                  }}>
                  <span style={{ width: 8, height: 8, borderRadius: 3, flex: "none", background: w.color || t.primary400 }} />
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.name}</span>
                  {w.okr_period_id && (
                    <span style={{
                      fontSize: 9.5, fontWeight: 700, padding: "1px 5px", borderRadius: 99,
                      background: t.accentSoft, color: t.accent, flex: "none",
                    }}>
                      OKR
                    </span>
                  )}
                  {Number(w.unread_count) > 0 && (
                    <span style={{
                      minWidth: 18, height: 18, padding: "0 5px", borderRadius: 999,
                      background: t.danger, color: "#fff",
                      fontSize: 10, fontWeight: 700,
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      flex: "none",
                    }}>
                      {w.unread_count > 99 ? "99+" : w.unread_count}
                    </span>
                  )}
                </button>
              );
            })}

          </div>

          {/* Ujung bawah sidebar: switcher tema (ikon saja) */}
          <div style={{
            flex: "none", display: "flex", justifyContent: "flex-start",
            paddingTop: 10, marginTop: 8, borderTop: `1px solid ${t.border}`,
          }}>
            <button
              onClick={() => onToggleTheme?.()}
              title={darkMode ? "Mode terang" : "Mode gelap"}
              aria-label={darkMode ? "Mode terang" : "Mode gelap"}
              style={{
                width: 36, height: 36, display: "grid", placeItems: "center",
                borderRadius: t.radius.md, border: `1px solid ${t.border}`,
                background: t.subtle, color: t.accent, cursor: "pointer",
              }}>
              {darkMode ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </aside>
        )}

        <main id="nyala-main" className="nyala-main" data-component="ShellMain" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {children}
        </main>
      </div>
    </div>
  );
}
