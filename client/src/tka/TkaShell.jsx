/**
 * Shell "fresh TKA": topbar 64px + sidebar 248px putih bergaya menu Ant Design.
 * Dipakai seluruh aplikasi versi baru (?design=fresh) — bukan hanya workspace.
 */
import React from "react";
import {
  LayoutGrid, Target, Box, Settings, Search, Bell, ChevronDown, Palette, MessageSquare,
  Moon, Sun, LogOut, User as UserIcon, Check,
} from "lucide-react";
import { TAvatar } from "./kit.jsx";

const MENU = [
  { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { id: "okr", label: "OKR Monitoring", icon: Target },
  { id: "workspaces", label: "Workspaces", icon: Box },
  { id: "dm", label: "Direct Messages", icon: MessageSquare },
  { id: "settings", label: "Pengaturan", icon: Settings },
];

const MENU_ADMIN = [{ id: "theme-design", label: "Tema & Desain", icon: Palette }];

export default function TkaShell({
  t,
  user,
  page,
  onNavigate,
  workspaces = [],
  activeId,
  onSelect,
  onToggleTheme,
  darkMode = false,
  onLogout,
  children,
}) {
  const [menuUser, setMenuUser] = React.useState(false);
  const menuRef = React.useRef(null);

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
    <div style={{ height: "100vh", display: "flex", flexDirection: "column", background: t.page, fontFamily: t.font, color: t.text }}>
      {/* topbar */}
      <header
        style={{
          height: 64, flex: "none", display: "flex", alignItems: "center", gap: 12,
          paddingRight: 20, background: t.card, borderBottom: `1px solid ${t.border}`,
          position: "sticky", top: 0, zIndex: 30,
        }}>
        <div
          style={{
            width: 248, height: "100%", flex: "none", display: "flex", alignItems: "center",
            gap: 11, padding: "0 20px", borderRight: `1px solid ${t.border}`,
          }}>
          <span style={{
            width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center",
            background: `linear-gradient(140deg, ${t.accent}, ${t.primary400})`,
            color: t.onAccent, fontWeight: 900, fontSize: 15,
          }}>
            N
          </span>
          <span style={{ lineHeight: 1.1 }}>
            <span style={{ display: "block", fontSize: 16, fontWeight: 700, letterSpacing: "-.01em", color: t.text }}>Nyala</span>
            <span style={{ display: "block", fontSize: 10.5, fontWeight: 500, color: t.textMuted, letterSpacing: ".02em", textTransform: "uppercase" }}>
              Workspace
            </span>
          </span>
        </div>

        <div
          style={{
            display: "flex", alignItems: "center", gap: 9, height: 40, maxWidth: 420, flex: 1,
            padding: "0 12px", borderRadius: t.radius.md, background: t.subtle,
            border: `1px solid ${t.border}`, color: t.textMuted, fontSize: 13.5,
          }}>
          <Search size={16} />
          Cari task, workspace, atau anggota…
          <span style={{
            marginLeft: "auto", fontSize: 11, color: t.textMuted, background: t.card,
            border: `1px solid ${t.border}`, borderRadius: 6, padding: "1px 6px",
          }}>
            ⌘K
          </span>
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          <button
            title="Notifikasi"
            onClick={() => onNavigate?.("settings")}
            style={{
              width: 40, height: 40, display: "grid", placeItems: "center", position: "relative",
              background: "transparent", border: 0, borderRadius: t.radius.md,
              color: t.textSecondary, cursor: "pointer",
            }}>
            <Bell size={18} />
          </button>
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
              <span style={{ lineHeight: 1.15, textAlign: "left" }}>
                <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: t.text }}>{user?.name}</span>
                <span style={{ display: "block", fontSize: 11, color: t.textMuted }}>{user?.level || user?.role || "Staff"}</span>
              </span>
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
                        onNavigate?.("settings");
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
                  <LogOut size={14} /> Keluar
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* sidebar */}
        <aside style={{
          width: 248, flex: "none", background: t.card, borderRight: `1px solid ${t.border}`,
          padding: 12, overflowY: "auto",
        }}>
          <div style={{ padding: "14px 12px 6px", fontSize: 12, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: t.textMuted }}>
            Menu utama
          </div>

          {[...MENU, ...(user?.is_admin || user?.role === "helpdesk" ? MENU_ADMIN : [])].map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button key={item.id} onClick={() => onNavigate?.(item.id)} style={itemStyle(active)}>
                <Icon size={18} style={{ color: active ? t.accent : t.gray500 }} />
                {item.label}
              </button>
            );
          })}

          <div style={{ padding: "14px 12px 6px", fontSize: 12, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: t.textMuted }}>
            Workspace aktif
          </div>

          {workspaces.map((w) => {
            const active = w.id === activeId;
            return (
              <button
                key={w.id}
                onClick={() => onSelect?.(w)}
                style={{
                  ...itemStyle(active),
                  height: 38,
                  fontSize: 13,
                }}>
                <span style={{ width: 8, height: 8, borderRadius: 3, flex: "none", background: w.color || t.primary400 }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.name}</span>
              </button>
            );
          })}

          {/* Bawah sidebar: switcher mode gelap */}
          <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${t.border}` }}>
            <button
              onClick={() => onToggleTheme?.()}
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "9px 12px",
                borderRadius: t.radius.md, border: `1px solid ${t.border}`, background: t.card,
                cursor: "pointer", fontFamily: t.font, color: t.textSecondary, fontSize: 12.5,
                fontWeight: 600,
              }}>
              {darkMode ? <Sun size={16} color={t.accent} /> : <Moon size={16} color={t.accent} />}
              Mode {darkMode ? "terang" : "gelap"}
              <span
                style={{
                  marginLeft: "auto", width: 34, height: 18, borderRadius: 999, position: "relative",
                  background: darkMode ? t.accent : t.gray200,
                }}>
                <span style={{
                  position: "absolute", top: 2, left: darkMode ? 18 : 2, width: 14, height: 14,
                  borderRadius: "50%", background: "#fff",
                }} />
              </span>
            </button>
          </div>
        </aside>

        <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {children}
        </main>
      </div>
    </div>
  );
}
