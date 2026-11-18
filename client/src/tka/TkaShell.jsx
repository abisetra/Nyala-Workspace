/**
 * Shell "fresh TKA": topbar 64px + sidebar 248px putih bergaya menu Ant Design,
 * dipakai halaman workspace versi baru supaya tidak lagi memakai chrome Nyala.
 */
import React from "react";
import {
  LayoutGrid, Target, Box, MessageSquare, Settings, Search, Bell, ChevronDown,
} from "lucide-react";
import { TAvatar } from "./kit.jsx";

const MENU = [
  { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { id: "okr", label: "OKR Monitoring", icon: Target },
  { id: "workspaces", label: "Workspaces", icon: Box },
  { id: "dm", label: "Direct Messages", icon: MessageSquare },
  { id: "settings", label: "Pengaturan", icon: Settings },
];

export default function TkaShell({ t, user, workspaces = [], activeId, onSelect, onHome, children }) {
  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column", background: t.page, fontFamily: t.font, color: t.text }}>
      {/* ------------------------------------------------------------- topbar */}
      <header
        style={{
          height: 64,
          flex: "none",
          display: "flex",
          alignItems: "center",
          gap: 12,
          paddingRight: 20,
          background: t.card,
          borderBottom: `1px solid ${t.border}`,
          position: "sticky",
          top: 0,
          zIndex: 30,
        }}>
        <div
          style={{
            width: 248,
            height: "100%",
            flex: "none",
            display: "flex",
            alignItems: "center",
            gap: 11,
            padding: "0 20px",
            borderRight: `1px solid ${t.border}`,
          }}>
          <span
            style={{
              width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center",
              background: `linear-gradient(140deg, ${t.accent}, ${t.primary400})`,
              color: t.onAccent, fontWeight: 900, fontSize: 15,
            }}>
            N
          </span>
          <span style={{ lineHeight: 1.1 }}>
            <span style={{ display: "block", fontSize: 16, fontWeight: 700, letterSpacing: "-.01em", color: t.text }}>
              Nyala
            </span>
            <span style={{ display: "block", fontSize: 10.5, fontWeight: 500, color: t.textMuted, letterSpacing: ".02em", textTransform: "uppercase" }}>
              Workspace
            </span>
          </span>
        </div>

        <div
          style={{
            display: "flex", alignItems: "center", gap: 9, height: 40, maxWidth: 420,
            flex: 1, padding: "0 12px", borderRadius: t.radius.md,
            background: t.subtle, border: `1px solid ${t.border}`, color: t.textMuted, fontSize: 13.5,
          }}>
          <Search size={16} />
          Cari task, workspace, atau anggota…
          <span
            style={{
              marginLeft: "auto", fontSize: 11, color: t.textMuted, background: t.card,
              border: `1px solid ${t.border}`, borderRadius: 6, padding: "1px 6px",
            }}>
            ⌘K
          </span>
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          <button
            style={{
              width: 40, height: 40, display: "grid", placeItems: "center", position: "relative",
              background: "transparent", border: 0, borderRadius: t.radius.md, color: t.textSecondary, cursor: "pointer",
            }}
            title="Notifikasi">
            <Bell size={18} />
            <span style={{ position: "absolute", top: 10, right: 11, width: 7, height: 7, borderRadius: "50%", background: t.danger, border: `2px solid ${t.card}` }} />
          </button>
          <span style={{ width: 1, height: 24, background: t.border, margin: "0 4px" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <TAvatar t={t} name={user?.name || "?"} size={32} />
            <span style={{ lineHeight: 1.15 }}>
              <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: t.text }}>{user?.name}</span>
              <span style={{ display: "block", fontSize: 11, color: t.textMuted }}>{user?.level || user?.role || "Staff"}</span>
            </span>
            <ChevronDown size={15} color={t.textMuted} />
          </div>
        </div>
      </header>

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* ------------------------------------------------------------ sidebar */}
        <aside
          style={{
            width: 248,
            flex: "none",
            background: t.card,
            borderRight: `1px solid ${t.border}`,
            padding: 12,
            overflowY: "auto",
          }}>
          <div style={{ padding: "14px 12px 6px", fontSize: 12, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: t.textMuted }}>
            Menu utama
          </div>

          {MENU.map((item) => {
            const active = item.id === "workspaces" && activeId !== undefined;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => (item.id === "workspaces" ? onHome?.() : undefined)}
                style={{
                  width: "100%",
                  display: "flex", alignItems: "center", gap: 10, height: 40, padding: "0 12px", margin: "2px 0",
                  borderRadius: t.radius.md, border: 0, cursor: "pointer", textAlign: "left",
                  background: active && !activeId ? t.accentSoft : "transparent",
                  color: active && !activeId ? t.accent : t.textSecondary,
                  fontFamily: t.font, fontSize: 14, fontWeight: 500,
                }}>
                <Icon size={18} style={{ color: active && !activeId ? t.accent : t.gray500 }} />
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
                  width: "100%",
                  display: "flex", alignItems: "center", gap: 9, height: 38, padding: "0 12px", margin: "2px 0",
                  borderRadius: t.radius.md, border: 0, cursor: "pointer", textAlign: "left",
                  background: active ? t.accentSoft : "transparent",
                  color: active ? t.accent : t.textSecondary,
                  fontFamily: t.font, fontSize: 13, fontWeight: active ? 700 : 500,
                }}>
                <span
                  style={{
                    width: 8, height: 8, borderRadius: 3, flex: "none",
                    background: w.color || t.primary400,
                  }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.name}</span>
              </button>
            );
          })}

          <div
            style={{
              marginTop: 18, padding: "14px 12px", borderRadius: t.radius.lg,
              background: t.primary50, border: `1px solid ${t.primary200}`,
            }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: t.accent }}>Mode pratinjau</div>
            <p style={{ margin: "4px 0 0", fontSize: 11.5, lineHeight: 1.5, color: t.textSecondary }}>
              Halaman workspace dengan design system TKA. Buka tanpa <code>?design=fresh</code> untuk
              membandingkan dengan tampilan lama.
            </p>
          </div>
        </aside>

        {/* ------------------------------------------------------------ content */}
        <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {children}
        </main>
      </div>
    </div>
  );
}
