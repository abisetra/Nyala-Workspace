/**
 * Shell "fresh TKA": topbar 64px + sidebar 248px putih bergaya menu Ant Design.
 * Dipakai seluruh aplikasi versi baru (?design=fresh) — bukan hanya workspace.
 */
import React from "react";
import {
  LayoutGrid, Target, Box, Settings, Search, Bell, ChevronDown, Palette, MessageSquare,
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
  children,
}) {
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
          <button
            onClick={() => onNavigate?.("settings")}
            style={{
              display: "flex", alignItems: "center", gap: 9, background: "transparent",
              border: 0, cursor: "pointer", fontFamily: t.font,
            }}>
            <TAvatar t={t} name={user?.name || "?"} size={32} />
            <span style={{ lineHeight: 1.15, textAlign: "left" }}>
              <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: t.text }}>{user?.name}</span>
              <span style={{ display: "block", fontSize: 11, color: t.textMuted }}>{user?.level || user?.role || "Staff"}</span>
            </span>
            <ChevronDown size={15} color={t.textMuted} />
          </button>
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

          <div style={{
            marginTop: 18, padding: "14px 12px", borderRadius: t.radius.lg,
            background: t.primary50, border: `1px solid ${t.primary200}`,
          }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: t.accent }}>Tampilan baru</div>
            <p style={{ margin: "4px 0 0", fontSize: 11.5, lineHeight: 1.5, color: t.textSecondary }}>
              Design system TKA. Tema &amp; desain aplikasi diatur oleh helpdesk.
            </p>
          </div>
        </aside>

        <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {children}
        </main>
      </div>
    </div>
  );
}
