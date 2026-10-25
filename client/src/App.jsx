import React, { useState, useEffect } from "react";
import { LayoutDashboard, Target, Users, LogIn, Flame, Activity, Box, Zap, Settings, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Plus, Folder, CheckSquare, Edit2, Bell, X, Shield } from "lucide-react";
import { C, FONT_D, FONT_B } from "./constants.js";
import { Avatar } from "./components/UI.jsx";
import { ConfigProvider } from "./contexts/ConfigContext.jsx";
import { DashboardPage } from "./pages/DashboardPage.jsx";
import { MasterOKRPage } from "./pages/MasterOKRPage.jsx";
import { TeamPage } from "./pages/TeamPage.jsx";
import { ActivityLogPage } from "./pages/ActivityLogPage.jsx";
import { SettingsPage } from "./pages/SettingsPage.jsx";
import { OKRMonitoringPage } from "./pages/OKRMonitoringPage.jsx";
import { PMWorkspacesPage } from "./pages/PMWorkspacesPage.jsx";
import { PMWorkspaceDetailPage } from "./pages/PMWorkspaceDetailPage.jsx";
import { DirectMessagesPage } from "./pages/DirectMessagesPage.jsx";
import { RoleManagementPage } from "./pages/RoleManagementPage.jsx";
import { api } from "./api.js";

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  // Initialize nav from URL hash or default to dashboard.
  // Hash format: "<nav>" or "<nav>:<workspaceId>" (e.g. "pm-workspace-detail:123")
  const [nav, setNav] = useState(() => {
    const hash = window.location.hash.slice(1); // Remove #
    const [navPart] = hash.split(":");
    return navPart || "dashboard";
  });
  const [pendingWorkspaceId, setPendingWorkspaceId] = useState(() => {
    const hash = window.location.hash.slice(1); // Remove #
    const [, wsId] = hash.split(":");
    return wsId || null;
  });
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
  const [selectedPMWorkspace, setSelectedPMWorkspace] = useState(null);
  const [dmUnreadCount, setDmUnreadCount] = useState(0);

  // Update URL hash when nav or selected workspace changes
  useEffect(() => {
    if (nav === "pm-workspace-detail" && selectedPMWorkspace) {
      window.location.hash = `${nav}:${selectedPMWorkspace.id}`;
    } else {
      window.location.hash = nav;
    }
  }, [nav, selectedPMWorkspace]);

  useEffect(() => {
    checkSession();
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadWorkspaces();
    }
  }, [currentUser]);

  // Restore selected PM workspace from URL hash after workspaces are loaded (e.g. on browser refresh)
  useEffect(() => {
    if (!pendingWorkspaceId || selectedPMWorkspace) return;

    const ws = workspaces.find(w => String(w.id) === String(pendingWorkspaceId));
    if (ws) {
      setSelectedPMWorkspace(ws);
      setPendingWorkspaceId(null);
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
        });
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
    // Mark as read
    if (!notif.is_read) {
      try {
        await api.markNotificationRead(notif.id);
        await loadNotifications();
      } catch (e) {
        console.error("Failed to mark notification as read:", e);
      }
    }

    // Navigate based on notification type
    if (notif.link) {
      // Parse link format: "workspace:123" or "pm-workspace:456"
      const [type, id] = notif.link.split(':');

      if (type === 'pm-workspace' && id) {
        // Find the workspace and navigate to it
        const workspace = workspaces.find(ws => ws.id === id);
        if (workspace) {
          setSelectedPMWorkspace(workspace);
          setNav('pm-workspace-detail');
        }
      } else if (type === 'workspace' && id) {
        // Navigate to OKR workspace page
        setNav('dashboard');
      }

      setShowNotifications(false);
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

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ background: C.paper, color: C.mute, fontFamily: FONT_B }}>
        <div className="flex items-center gap-3">
          <Flame className="animate-pulse" size={24} style={{ color: C.flame }} />
          <span>Memuat Nyala Workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden" style={{ background: C.paper, color: C.text, fontFamily: FONT_B }}>
      {/* BLUR OVERLAY WHEN NOT LOGGED IN */}
      {!currentUser && (
        <div className="absolute inset-0 z-40" style={{ backdropFilter: "blur(8px)", background: "rgba(22,27,38,.6)" }} />
      )}
      {/* SIDEBAR */}
      <aside
        className="flex shrink-0 flex-col overflow-hidden transition-all duration-300"
        style={{
          background: C.ink,
          color: "#C9CFDC",
          width: sidebarCollapsed ? "72px" : "256px"
        }}>
        <div className="flex items-center gap-2.5 px-4 py-4" style={{ borderBottom: `1px solid ${C.inkLine}` }}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ background: `linear-gradient(135deg,${C.ember},${C.amber})` }}>
            <Flame size={17} color="#fff" fill="#fff" />
          </span>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div style={{ fontFamily: FONT_D, fontWeight: 700, fontSize: 16, color: "#fff", lineHeight: 1 }}>Nyala Workspace</div>
              <div className="text-xs" style={{ color: "#7C8598" }}>Workspace bersama</div>
            </div>
          )}
        </div>

        {currentUser && (
          <nav className="shrink-0 px-2 py-3 space-y-0.5">
            {[
              { id: "dashboard", icon: LayoutDashboard, label: "Dashboard", permission: "okr_monthly.view" },
              { id: "okr-monitoring", icon: Target, label: "OKR", permission: "okr_monthly.view" },
              { id: "pm-workspaces", icon: Box, label: "Workspaces", permission: "pm_workspace.view" },
              { id: "direct-messages", icon: Users, label: "Direct Messages", badge: dmUnreadCount, permission: "direct_messages.view" },
            //   { id: "activity", icon: Activity, label: "Activity Log", permission: "activity_log.view" },
              { id: "settings", icon: Settings, label: "Pengaturan", permission: "settings.view" },
              ...(currentUser?.role === "helpdesk" || currentUser?.role === "admin" ? [
                { id: "role-management", icon: Shield, label: "Role Management" }
              ] : []),
            ].filter((it) => {
              // Admin and helpdesk have all permissions
              if (currentUser?.permissions?.includes('*')) return true;
              // Role management is special - only for helpdesk/admin
              if (it.id === 'role-management') return true;
              // Check if user has required permission
              if (it.permission) {
                return currentUser?.permissions?.includes(it.permission);
              }
              return true;
            }).map((it) => {
              return (
                <button
                  key={it.id}
                  onClick={() => {
                    setNav(it.id);
                    if (it.id === "pm-workspaces") {
                      setSelectedPMWorkspace(null);
                    }
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${sidebarCollapsed ? "justify-center" : ""}`}
                  style={nav === it.id ? { background: C.flame + "26", color: "#FFB07A" } : { color: "#C9CFDC" }}
                  title={sidebarCollapsed ? it.label : ""}>
                  <div className="relative">
                    <it.icon size={16} />
                    {it.badge > 0 && sidebarCollapsed && (
                      <span
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
                        style={{ background: C.red }}>
                        {it.badge > 9 ? '9+' : it.badge}
                      </span>
                    )}
                  </div>
                  {!sidebarCollapsed && (
                    <div className="flex flex-1 items-center justify-between">
                      <span>{it.label}</span>
                      {it.badge > 0 && (
                        <span
                          className="flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-bold text-white"
                          style={{ background: C.red }}>
                          {it.badge > 99 ? '99+' : it.badge}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Active Workspaces Section */}
        {currentUser && !sidebarCollapsed && (
          <div className="shrink-0 px-2 py-2">
            <div className="mb-2 px-2 py-1" style={{ borderTop: `1px solid ${C.inkLine}`, paddingTop: 12 }}>
              <button
                onClick={() => setWorkspacesExpanded(!workspacesExpanded)}
                className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider transition-colors hover:opacity-80"
                style={{ color: "#7C8598" }}>
                <span>Active Workspaces</span>
                {workspacesExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>

            {workspacesExpanded && (
              <div className="space-y-0.5 max-h-64 overflow-y-auto">
                {workspaces.length === 0 ? (
                  <div className="px-3 py-2 text-xs" style={{ color: "#5A6376" }}>
                    Belum ada workspace aktif
                  </div>
                ) : (
                  workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => {
                        setSelectedPMWorkspace(ws);
                        setNav("pm-workspace-detail");
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/5"
                      style={selectedPMWorkspace?.id === ws.id && nav === "pm-workspace-detail" ? { background: C.flame + "15", color: "#FFB07A" } : { color: "#C9CFDC" }}>
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px]"
                        style={{ background: ws.color || C.ember }}>
                        {ws.icon || "📁"}
                      </div>
                      <span className="flex-1 truncate text-left">{ws.name}</span>
                      {ws.unread_count > 0 && (
                        <span className="flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                          style={{ background: C.red }}>
                          {ws.unread_count > 9 ? '9+' : ws.unread_count}
                        </span>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex-1" />

        {/* Notification Bell */}
        {currentUser && !sidebarCollapsed && (
          <div className="mx-2 mb-2 relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-white/5"
              style={{ color: "#C9CFDC" }}>
              <div className="relative">
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-white"
                    style={{ background: C.red }}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </div>
              <span>Notifikasi</span>
              {unreadCount > 0 && (
                <span className="ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                  style={{ background: C.red }}>
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {showNotifications && (
              <>
                {/* Backdrop */}
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowNotifications(false)}
                />

                {/* Dropdown Panel */}
                <div className="fixed left-64 bottom-20 w-96 rounded-xl shadow-2xl overflow-hidden z-50"
                  style={{ background: C.card, border: `1px solid ${C.line}` }}>
                  <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.paper }}>
                    <h3 className="font-bold" style={{ color: C.text }}>Notifikasi</h3>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkAllRead();
                          }}
                          className="text-xs font-medium transition-colors hover:opacity-80 px-2 py-1 rounded"
                          style={{ color: C.flame, background: C.flame + '15' }}>
                          Tandai dibaca
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowNotifications(false);
                        }}
                        className="rounded p-1 transition-colors hover:bg-white/5"
                        style={{ color: C.mute }}>
                        <X size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[32rem] overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                        <Bell size={48} style={{ color: C.mute, opacity: 0.3 }} className="mb-3" />
                        <p className="text-sm font-medium" style={{ color: C.mute }}>
                          Tidak ada notifikasi
                        </p>
                        <p className="text-xs mt-1" style={{ color: C.mute, opacity: 0.7 }}>
                          Notifikasi akan muncul di sini
                        </p>
                      </div>
                    ) : (
                      notifications.map((notif) => (
                        <button
                          key={notif.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleNotificationClick(notif);
                          }}
                          className="flex w-full items-start gap-3 px-4 py-3 text-left transition-all hover:bg-white/5 group"
                          style={{
                            borderBottom: `1px solid ${C.line}`,
                            background: notif.is_read ? 'transparent' : C.flame + '05'
                          }}>
                          <div className="shrink-0 mt-0.5">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg"
                              style={{ background: notif.is_read ? C.mute + '20' : C.flame + '20' }}>
                              <Bell size={14} style={{ color: notif.is_read ? C.mute : C.flame }} />
                            </div>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start gap-2 mb-1">
                              <h4 className="font-semibold text-sm flex-1" style={{ color: C.text, lineHeight: 1.3 }}>
                                {notif.title}
                              </h4>
                              {!notif.is_read && (
                                <span className="h-2 w-2 rounded-full shrink-0 mt-1" style={{ background: C.flame }} />
                              )}
                            </div>
                            <p className="text-xs mb-2 line-clamp-2" style={{ color: C.mute, lineHeight: 1.4 }}>
                              {notif.message}
                            </p>
                            <span className="text-[10px] font-medium" style={{ color: C.mute, opacity: 0.8 }}>
                              {new Date(notif.created_at).toLocaleString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Toggle Button */}
        <button
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="mx-2 mb-2 flex items-center justify-center rounded-lg py-2 text-sm font-medium transition-colors hover:bg-white/5"
          style={{ color: "#C9CFDC" }}>
          {sidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>

        <div style={{ borderTop: `1px solid ${C.inkLine}` }} className="mt-auto shrink-0">
          {!currentUser ? (
            <button
              onClick={() => setShowLogin(true)}
              className={`flex w-full items-center gap-2 px-4 py-3.5 text-sm font-semibold transition-colors hover:opacity-80 ${sidebarCollapsed ? "justify-center" : "justify-center"}`}
              style={{ color: "#FFB07A" }}
              title={sidebarCollapsed ? "Sign In" : ""}>
              <LogIn size={18} />
              {!sidebarCollapsed && "Sign In"}
            </button>
          ) : (
            <div className="px-4 py-3">
              {!sidebarCollapsed ? (
                <>
                  <div className="flex items-center gap-3 mb-2">
                    <Avatar user={currentUser} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate" style={{ color: "#fff" }}>{currentUser.name}</div>
                      <div className="text-xs" style={{ color: "#7C8598" }}>@{currentUser.short}</div>
                    </div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:opacity-80"
                    style={{ background: C.inkLine, color: "#C9CFDC" }}>
                    {currentUser.impersonated_by ? 'Leave Impersonate' : 'Logout'}
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Avatar user={currentUser} size={36} />
                  <button
                    onClick={handleLogout}
                    className="rounded-lg p-2 text-xs font-semibold transition-colors hover:opacity-80"
                    style={{ background: C.inkLine, color: "#C9CFDC" }}
                    title={currentUser.impersonated_by ? 'Leave Impersonate' : 'Logout'}>
                    <LogIn size={16} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* MAIN */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {currentUser?.impersonated_by && (
          <div className="flex items-center justify-between px-6 py-3 text-sm font-semibold" style={{ background: "#FFA500", color: "#000" }}>
            <span>⚠️ Mode Impersonating: Anda sedang melihat sebagai {currentUser.name}</span>
            <button
              onClick={handleLogout}
              className="rounded-lg px-3 py-1.5 font-bold transition-colors hover:bg-black/10"
              style={{ background: "rgba(0,0,0,0.1)" }}>
              Leave Impersonate
            </button>
          </div>
        )}
        {nav === "dashboard" && <DashboardPage currentUser={currentUser} />}
        {nav === "okr-monitoring" && <OKRMonitoringPage currentUser={currentUser} />}
        {nav === "pm-workspaces" && <PMWorkspacesPage currentUser={currentUser} onSelectWorkspace={(ws) => { setSelectedPMWorkspace(ws); setNav("pm-workspace-detail"); }} />}
        {nav === "pm-workspace-detail" && selectedPMWorkspace && <PMWorkspaceDetailPage currentUser={currentUser} workspace={selectedPMWorkspace} onBack={() => { setSelectedPMWorkspace(null); setNav("pm-workspaces"); }} />}
        {nav === "direct-messages" && <DirectMessagesPage currentUser={currentUser} />}
        {nav === "activity" && <ActivityLogPage currentUser={currentUser} />}
        {nav === "settings" && <SettingsPage currentUser={currentUser} onMemberUpdate={handleMemberUpdate} />}
        {nav === "role-management" && <RoleManagementPage currentUser={currentUser} />}
      </main>

      {/* LOGIN MODAL */}
      {!currentUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="w-full max-w-md rounded-2xl shadow-2xl" style={{ background: C.card }}>
            <div className="flex items-center justify-center gap-3 px-8 pt-8">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ background: `linear-gradient(135deg,${C.ember},${C.amber})` }}>
                <Flame size={24} color="#fff" fill="#fff" />
              </span>
              <div>
                <div style={{ fontFamily: FONT_D, fontWeight: 700, fontSize: 24, color: C.text }}>NyalaWorkspace</div>
                <div className="text-sm" style={{ color: C.mute }}>Internal Workspace</div>
              </div>
            </div>

            <form onSubmit={handleLogin} className="p-8">
              <div className="mb-5">
                <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>Email</label>
                <input
                  type="email"
                  value={loginForm.email}
                  onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  placeholder="user@nyalanesia.id"
                  required
                  autoFocus
                  className="w-full rounded-lg px-3 py-2.5 text-sm outline-none"
                  style={{ fontFamily: FONT_B, background: C.paper, border: `1.5px solid ${C.line}`, color: C.text }}
                />
              </div>

              <div className="mb-5">
                <label className="mb-1.5 block text-sm font-semibold" style={{ color: C.text }}>Password</label>
                <input
                  type="password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="••••••••"
                  required
                  className="w-full rounded-lg px-3 py-2.5 text-sm outline-none"
                  style={{ fontFamily: FONT_B, background: C.paper, border: `1.5px solid ${C.line}`, color: C.text }}
                />
              </div>

              {loginError && (
                <div className="mb-4 rounded-lg px-3 py-2 text-sm font-medium" style={{ background: C.red + "15", color: C.red }}>
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-lg px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
                style={{ background: `linear-gradient(135deg,${C.ember},${C.amber})` }}>
                Masuk
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
