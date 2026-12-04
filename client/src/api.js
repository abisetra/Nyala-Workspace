// API client for Nyala Workspace

const BASE = "";

async function fetchJson(url, opts = {}) {
  const res = await fetch(BASE + url, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...opts.headers },
    ...opts,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}

const segarkanHitungan = (res) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("nyala:refresh-counts"));
  }
  return res;
};

export const api = {
  // Auth
  login: (email, password) =>
    fetchJson("/api/session/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  getPublicOkrSummary: () => fetchJson("/api/public/okr-summary"),

  getPublicOkrPerformance: () => fetchJson("/api/public/okr-performance"),

  getSession: () => fetchJson("/api/session"),

  logout: () => fetchJson("/api/session", { method: "DELETE" }),

  impersonate: (memberId) =>
    fetchJson("/api/session/impersonate", {
      method: "POST",
      body: JSON.stringify({ memberId }),
    }),

  changePassword: (data) =>
    fetchJson("/api/session/change-password", {
      method: "POST",
      body: JSON.stringify(data),
    }),


  updateProfile: (data) =>
    fetchJson("/api/session/profile", { method: "PATCH", body: JSON.stringify(data) }),

  updateNotificationSettings: (data) =>
    fetchJson("/api/session/notification-settings", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Members
  members: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/members${query ? "?" + query : ""}`);
  },
  createMember: (data) =>
    fetchJson("/api/members", { method: "POST", body: JSON.stringify(data) }),
  updateMember: (id, data) =>
    fetchJson(`/api/members/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteMember: (id) =>
    fetchJson(`/api/members/${id}`, { method: "DELETE" }),

  // Perjalanan Dinas
  perdinMeta: () => fetchJson("/api/perdin/meta"),
  perdinList: (q = {}) => fetchJson("/api/perdin?" + new URLSearchParams(q)),
  perdinGet: (id) => fetchJson(`/api/perdin/${id}`),
  perdinCreate: (data) => fetchJson("/api/perdin", { method: "POST", body: JSON.stringify(data) }),
  perdinDuplicate: (id) => fetchJson(`/api/perdin/${id}/duplicate`, { method: "POST", body: "{}" }),
  perdinUpdate: (id, data) => fetchJson(`/api/perdin/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  perdinDelete: (id) => fetchJson(`/api/perdin/${id}`, { method: "DELETE" }),
  perdinSubmit: (id, row_rev) =>
    fetchJson(`/api/perdin/${id}/submit`, { method: "POST", body: JSON.stringify({ row_rev }) }),
  perdinDecision: (id, data) =>
    fetchJson(`/api/perdin/${id}/decision`, { method: "POST", body: JSON.stringify(data) }),
  perdinCancel: (id, reason) =>
    fetchJson(`/api/perdin/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),
  perdinRevise: (id, reason) =>
    fetchJson(`/api/perdin/${id}/revise`, { method: "POST", body: JSON.stringify({ reason }) }),
  perdinEvents: (id) => fetchJson(`/api/perdin/${id}/events`),
  perdinVerifyCost: (id, costId, data) =>
    fetchJson(`/api/perdin/${id}/costs/${costId}/verify`, { method: "PUT", body: JSON.stringify(data) }),
  perdinVerifyAll: (id) => fetchJson(`/api/perdin/${id}/costs/verify-all`, { method: "POST", body: "{}" }),
  perdinAllowance: (id, pid, allowance_status) =>
    fetchJson(`/api/perdin/${id}/participants/${pid}/allowance`, {
      method: "PUT",
      body: JSON.stringify({ allowance_status }),
    }),
  perdinActual: (id, costId, amount_actual) =>
    fetchJson(`/api/perdin/${id}/costs/${costId}/actual`, { method: "PUT", body: JSON.stringify({ amount_actual }) }),
  perdinBooking: (id, costId, data) =>
    fetchJson(`/api/perdin/${id}/costs/${costId}/booking`, { method: "PUT", body: JSON.stringify(data) }),
  perdinStart: (id) => fetchJson(`/api/perdin/${id}/start`, { method: "POST", body: "{}" }),
  perdinComplete: (id) => fetchJson(`/api/perdin/${id}/complete`, { method: "POST", body: "{}" }),
  perdinPay: (id, data) => fetchJson(`/api/perdin/${id}/payments`, { method: "POST", body: JSON.stringify(data) }),
  perdinPayBatch: (id, data) =>
    fetchJson(`/api/perdin/${id}/payments/batch`, { method: "POST", body: JSON.stringify(data) }),
  perdinVoidPay: (id, payId, reason) =>
    fetchJson(`/api/perdin/${id}/payments/${payId}/void`, { method: "POST", body: JSON.stringify({ reason }) }),
  perdinVoidPayBatch: (id, data) =>
    fetchJson(`/api/perdin/${id}/payments/batch-void`, { method: "POST", body: JSON.stringify(data) }),
  perdinUpload: async (id, file, kind = "other") => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind);
    const res = await fetch(`/api/perdin/${id}/attachments`, { method: "POST", credentials: "include", body: fd });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || "Gagal mengunggah berkas");
    }
    return res.json();
  },
  perdinCsvUrl: (id, mode) => `/api/perdin/${id}/export.csv${mode ? `?mode=${encodeURIComponent(mode)}` : ""}`,
  perdinRekapCsvUrl: (q = {}) => "/api/perdin/export.csv?" + new URLSearchParams(q),
  perdinPrintUrl: (id) => `/api/perdin/${id}/print`,

  // Activity Log
  getActivityLog: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/activity-log${query ? "?" + query : ""}`);
  },
  getActivityEntities: () => fetchJson("/api/activity-log/entity"),
  activityLogExportUrl: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return `/api/activity-log/export.csv${query ? "?" + query : ""}`;
  },

  // Divisi Saya
  getDivisiSaya: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/divisi-saya${query ? "?" + query : ""}`);
  },

  // Divisions
  getDivisions: () => fetchJson("/api/divisions"),
  createDivision: (data) =>
    fetchJson("/api/divisions", { method: "POST", body: JSON.stringify(data) }),
  updateDivision: (id, data) =>
    fetchJson(`/api/divisions/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteDivision: (id) =>
    fetchJson(`/api/divisions/${id}`, { method: "DELETE" }),

  // OKR Periods
  getPeriods: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr/periods${query ? "?" + query : ""}`);
  },

  getGroupedPeriods: () => fetchJson("/api/okr/periods/grouped"),

  createPeriod: (data) =>
    fetchJson("/api/okr/periods", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Angka revenue satu periode (target & realisasi) lewat endpoint khusus.
  updatePeriodRevenue: (id, data) =>
    fetchJson(`/api/okr/periods/${id}/revenue`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  updatePeriod: (id, data) =>
    fetchJson(`/api/okr/periods/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  syncPeriodWorkspace: (id) =>
    fetchJson(`/api/okr/periods/${id}/sync-workspace`, {
      method: "POST",
      body: "{}",
    }),

  // OKR Objectives
  getObjectives: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr/objectives${query ? "?" + query : ""}`);
  },

  createObjective: (data) =>
    fetchJson("/api/okr/objectives", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateObjective: (id, data) =>
    fetchJson(`/api/okr/objectives/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deleteObjective: (id) =>
    fetchJson(`/api/okr/objectives/${id}`, { method: "DELETE" }),

  // OKR Key Results
  getKeyResults: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr/key-results${query ? "?" + query : ""}`);
  },

  createKeyResult: (data) =>
    fetchJson("/api/okr/key-results", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateKeyResult: (id, data) =>
    fetchJson(`/api/okr/key-results/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deleteKeyResult: (id) =>
    fetchJson(`/api/okr/key-results/${id}`, { method: "DELETE" }),


  // Page Control (halaman konten ala blog)
  getPages: (arsip = false) => fetchJson(`/api/pages${arsip ? "?arsip=1" : ""}`),
  restorePage: (id) => fetchJson(`/api/pages/${id}/pulihkan`, { method: "POST" }),
  getPageVersions: (id) => fetchJson(`/api/pages/${id}/versions`),
  getPageVersion: (id, versiId) => fetchJson(`/api/pages/${id}/versions/${versiId}`),
  restorePageVersion: (id, versiId) =>
    fetchJson(`/api/pages/${id}/versions/${versiId}/pulihkan`, { method: "POST" }),
  createPage: (data) => fetchJson("/api/pages", { method: "POST", body: JSON.stringify(data) }),
  updatePage: (id, data) =>
    fetchJson(`/api/pages/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deletePage: (id, permanen = false) =>
    fetchJson(`/api/pages/${id}${permanen ? "?permanen=1" : ""}`, { method: "DELETE" }),
  getSidebarPages: () => fetchJson("/api/pages/sidebar"),
  getPageCategories: () => fetchJson("/api/pages/categories"),
  addPageCategory: (name) =>
    fetchJson("/api/pages/categories", { method: "POST", body: JSON.stringify({ name }) }),
  renamePageCategory: (id, name) =>
    fetchJson(`/api/pages/categories/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  urutPageCategories: (urutan) =>
    fetchJson("/api/pages/categories/urutan", { method: "POST", body: JSON.stringify({ urutan }) }),
  deletePageCategory: (id) =>
    fetchJson(`/api/pages/categories/${id}`, { method: "DELETE" }),
  getPublicPage: (slug) => fetchJson(`/api/public/pages/${slug}`),
  // Antrean unduhan semua raport: buat pekerjaan → pantau → unduh berkas.
  mulaiUnduhSemuaRaport: (periodId) =>
    fetchJson("/api/okr/raport/unduh-semua", {
      method: "POST",
      body: JSON.stringify({ period_id: periodId }),
    }),
  statusUnduhSemuaRaport: (jobId) =>
    fetchJson(`/api/okr/raport/unduh-semua/${encodeURIComponent(jobId)}`),
  unduhSemuaRaportUrl: (jobId) =>
    `/api/okr/raport/unduh-semua/${encodeURIComponent(jobId)}/berkas`,
  kirimRaportOkr: (periodId, memberId = null) =>
    fetchJson("/api/okr/raport/kirim", {
      method: "POST",
      body: JSON.stringify({ period_id: periodId, member_id: memberId || null }),
    }),

  // Dashboard Performance
  getDashboardPerformance: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr/dashboard/performance${query ? "?" + query : ""}`);
  },

  // Tren progres dari service yang sama dengan landing publik.
  getOKRTrend: (batas = 6) => fetchJson(`/api/okr/trend?batas=${batas}`),

  getOkrActivityHistory: (limit = 40, offset = 0, q = "") => {
    const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (q) qs.set("q", q);
    return fetchJson(`/api/okr/activity-history?${qs.toString()}`);
  },
  reorderOkr: (entity, ids) =>
    fetchJson("/api/okr/reorder", { method: "POST", body: JSON.stringify({ entity, ids }) }),

  updateInitiative: (id, data) =>
    fetchJson(`/api/okr/initiatives/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  addInitiativeComment: (id, body) =>
    fetchJson(`/api/okr/initiatives/${id}/comments`, { method: "POST", body: JSON.stringify({ body }) }),
  getThresholds: () => fetchJson("/api/okr/thresholds"),

  updateThreshold: (id, data) =>
    fetchJson(`/api/okr/thresholds/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // OKR Yearly (Tahunan) - Periods
  getYearlyPeriods: () => fetchJson("/api/okr-yearly/periods"),

  getActiveYearlyPeriod: () => fetchJson("/api/okr-yearly/periods/active"),

  createYearlyPeriod: (data) =>
    fetchJson("/api/okr-yearly/periods", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateYearlyPeriod: (id, data) =>
    fetchJson(`/api/okr-yearly/periods/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // OKR Yearly - Objectives
  getYearlyObjectives: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr-yearly/objectives${query ? "?" + query : ""}`);
  },

  createYearlyObjective: (data) =>
    fetchJson("/api/okr-yearly/objectives", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateYearlyObjective: (id, data) =>
    fetchJson(`/api/okr-yearly/objectives/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deleteYearlyObjective: (id) =>
    fetchJson(`/api/okr-yearly/objectives/${id}`, { method: "DELETE" }),

  // OKR Yearly - Key Results
  getYearlyKeyResults: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/okr-yearly/key-results${query ? "?" + query : ""}`);
  },

  createYearlyKeyResult: (data) =>
    fetchJson("/api/okr-yearly/key-results", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateYearlyKeyResult: (id, data) =>
    fetchJson(`/api/okr-yearly/key-results/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deleteYearlyKeyResult: (id) =>
    fetchJson(`/api/okr-yearly/key-results/${id}`, { method: "DELETE" }),

  // Attachments
  uploadAttachment: async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/attachments/upload", {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || "Upload failed");
    }
    return res.json();
  },

  search: (q) => fetchJson(`/api/search?q=${encodeURIComponent(q)}`),

  // Notifications & Sidebar Unread Counts
  getSidebarCounts: () => fetchJson("/api/sidebar-counts"),
  getNotifications: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/notifications${query ? '?' + query : ''}`);
  },
  getUnreadCount: () => fetchJson('/api/notifications/unread-count'),
  markNotificationRead: (id) =>
    fetchJson(`/api/notifications/${id}/read`, { method: "PATCH" }),
  markAllNotificationsRead: () =>
    fetchJson('/api/notifications/mark-all-read', { method: "POST" }),
  getPMWorkspaces: (status = 'active') => fetchJson(`/api/pm/workspaces?status=${status}`),
  createPMWorkspace: (data) =>
    fetchJson("/api/pm/workspaces", { method: "POST", body: JSON.stringify(data) }),
  updatePMWorkspace: (id, data) =>
    fetchJson(`/api/pm/workspaces/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deletePMWorkspace: (id) =>
    fetchJson(`/api/pm/workspaces/${id}`, { method: "DELETE" }),

  // PM Workspace Members
  getPMWorkspaceMembers: (workspaceId) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/members`),
  addPMWorkspaceMember: (workspaceId, data) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/members`, { method: "POST", body: JSON.stringify(data) }),
  removePMWorkspaceMember: (workspaceId, memberId) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/members/${memberId}`, { method: "DELETE" }),

  // PM Categories
  getPMCategories: (workspaceId) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/categories`),
  createPMCategory: (workspaceId, data) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/categories`, { method: "POST", body: JSON.stringify(data) }),
  updatePMCategory: (id, data) =>
    fetchJson(`/api/pm/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deletePMCategory: (id) =>
    fetchJson(`/api/pm/categories/${id}`, { method: "DELETE" }),

  // PM Lists
  getPMLists: (workspaceId) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/lists`),
  createPMList: (workspaceId, data) =>
    fetchJson(`/api/pm/workspaces/${workspaceId}/lists`, { method: "POST", body: JSON.stringify(data) }),
  updatePMList: (id, data) =>
    fetchJson(`/api/pm/lists/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deletePMList: (id) =>
    fetchJson(`/api/pm/lists/${id}`, { method: "DELETE" }),

  // PM Tasks
  getPMTasks: (workspaceId, params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/pm/workspaces/${workspaceId}/tasks${query ? "?" + query : ""}`);
  },
  createPMTask: (listId, data) =>
    fetchJson(`/api/pm/lists/${listId}/tasks`, { method: "POST", body: JSON.stringify(data) }),
  updatePMTask: (id, data) =>
    fetchJson(`/api/pm/tasks/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deletePMTask: (id) =>
    fetchJson(`/api/pm/tasks/${id}`, { method: "DELETE" }),

  // PM Task Comments
  getPMTaskComments: (taskId) =>
    fetchJson(`/api/pm/tasks/${taskId}/comments`),
  addPMTaskComment: (taskId, content) =>
    fetchJson(`/api/pm/tasks/${taskId}/comments`, { method: "POST", body: JSON.stringify({ content }) }),
  deletePMTaskComment: (id) =>
    fetchJson(`/api/pm/comments/${id}`, { method: "DELETE" }),

  // PM Task Attachments
  getPMTaskAttachments: (taskId) =>
    fetchJson(`/api/pm/tasks/${taskId}/attachments`),
  uploadPMTaskAttachment: async (taskId, file, commentId = null) => {
    const formData = new FormData();
    formData.append("file", file);
    if (commentId) {
      formData.append("comment_id", commentId);
    }
    const res = await fetch(`/api/pm/tasks/${taskId}/attachments`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || "Upload failed");
    }
    return res.json();
  },
  downloadPMAttachment: (id) => `/api/pm/attachments/${id}/download`,
  deletePMAttachment: (id) =>
    fetchJson(`/api/pm/attachments/${id}`, { method: "DELETE" }),

  // Direct Messages
  getDMConversations: () => fetchJson("/api/dm-conversations"),
  createDMConversation: (data) =>
    fetchJson("/api/dm-conversations", { method: "POST", body: JSON.stringify(data) }),
  getDMMessages: (conversationId) => fetchJson(`/api/dm-conversations/${conversationId}/messages`),
  sendDMMessage: (data) =>
    fetchJson("/api/dm-messages", { method: "POST", body: JSON.stringify(data) }),
  /** Kirim pesan dengan lampiran (multipart/form-data). */
  sendDMAttachment: async (conversationId, file, message = "") => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("conversation_id", conversationId);
    if (message) fd.append("message", message);
    const res = await fetch("/api/dm-attachments", {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  },
  dmAttachmentUrl: (messageId) => `/api/dm-attachments/${messageId}`,
  getAllSettings: () => fetchJson("/api/settings"),

  /** Set satu system setting (dipakai untuk tanggal restrukturisasi global). */
  setSetting: (key, value) =>
    fetchJson(`/api/settings/${encodeURIComponent(key)}`, {
      method: "POST",
      body: JSON.stringify({ value }),
    }),

  /** Status periode restrukturisasi (global, berlaku untuk semua periode). */
  getRestructureStatus: () => fetchJson("/api/okr/periods/restructure-status"),
  getActiveOKRPeriod: () => fetchJson("/api/settings/okr-period"),
  setActiveOKRPeriod: (periodId) =>
    fetchJson("/api/settings/okr-period", { method: "POST", body: JSON.stringify({ periodId }) }),

  // Role & Permission Management (Helpdesk only)
  getRoles: () => fetchJson("/api/roles"),
  createRole: (data) =>
    fetchJson("/api/roles", { method: "POST", body: JSON.stringify(data) }),
  updateRole: (id, data) =>
    fetchJson(`/api/roles/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteRole: (id) =>
    fetchJson(`/api/roles/${id}`, { method: "DELETE" }),
  getPermissions: () => fetchJson("/api/permissions"),
  getRolePermissions: (roleId) => fetchJson(`/api/roles/${roleId}/permissions`),
  setRolePermissions: (roleId, permission_ids) =>
    fetchJson(`/api/roles/${roleId}/permissions`, { method: "PUT", body: JSON.stringify({ permission_ids }) }),

  // System Config (Dynamic Constants)
  getSystemConfig: () => fetchJson("/api/system-config"),
  getSystemConfigGrouped: () => fetchJson("/api/system-config/grouped"),
  updateSystemConfig: (id, value) =>
    fetchJson(`/api/system-config/${id}`, { method: "PUT", body: JSON.stringify({ value }) }),

  // Tugas Saya, Karyawan, & Kalender Agenda
  getSaya: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/saya${query ? "?" + query : ""}`);
  },
  getKaryawan: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/karyawan${query ? "?" + query : ""}`);
  },
  getKalender: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/kalender${query ? "?" + query : ""}`);
  },
  getAgendas: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/kalender/agendas${query ? "?" + query : ""}`);
  },
  createAgenda: (data) =>
    fetchJson("/api/kalender/agendas", { method: "POST", body: JSON.stringify(data) }),
  updateAgenda: (id, data) =>
    fetchJson(`/api/kalender/agendas/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  rsvpAgenda: (id, data) =>
    fetchJson(`/api/kalender/agendas/${id}/rsvp`, { method: "POST", body: JSON.stringify(data) }).then(segarkanHitungan),
  deleteAgenda: (id) =>
    fetchJson(`/api/kalender/agendas/${id}`, { method: "DELETE" }),

  // Subtugas PM, Initiatives KR, Check-in Mingguan KR (M1–M4), & Profil Karyawan
  getTaskSubtasks: (taskId) => fetchJson(`/api/pm/tasks/${taskId}/subtasks`),
  createTaskSubtask: (taskId, data) =>
    fetchJson(`/api/pm/tasks/${taskId}/subtasks`, { method: "POST", body: JSON.stringify(data) }),
  getKrDetail: (krId) => fetchJson(`/api/okr/key-results/${krId}/detail`),
  saveKrCheckin: (krId, data) =>
    fetchJson(`/api/okr/key-results/${krId}/checkins`, { method: "POST", body: JSON.stringify(data) }),
  createKrInitiative: (krId, data) =>
    fetchJson(`/api/okr/key-results/${krId}/initiatives`, { method: "POST", body: JSON.stringify(data) }),
  updateKrInitiative: (id, data) =>
    fetchJson(`/api/okr/initiatives/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteKrInitiative: (id) =>
    fetchJson(`/api/okr/initiatives/${id}`, { method: "DELETE" }),
  getKaryawanProfil: (id, params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/karyawan/${encodeURIComponent(id)}${query ? "?" + query : ""}`);
  },

  // Pengumuman (VP, Direksi, & HR)
  getAnnouncements: () => fetchJson("/api/announcements"),
  createAnnouncement: (data) =>
    fetchJson("/api/announcements", { method: "POST", body: JSON.stringify(data) }).then(segarkanHitungan),
  updateAnnouncement: (id, data) =>
    fetchJson(`/api/announcements/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteAnnouncement: (id) =>
    fetchJson(`/api/announcements/${id}`, { method: "DELETE" }).then(segarkanHitungan),
  markAnnouncementRead: (id) =>
    fetchJson(`/api/announcements/${id}/read`, { method: "POST", body: "{}" }).then(segarkanHitungan),
  getAnnouncementReaders: (id) =>
    fetchJson(`/api/announcements/${id}/readers`),

  // Achievement (Apresiasi Capaian Kerja)
  getAchievements: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return fetchJson(`/api/achievements${query ? "?" + query : ""}`);
  },
  createAchievement: (data) =>
    fetchJson("/api/achievements", { method: "POST", body: JSON.stringify(data) }).then(segarkanHitungan),
  addAchievementComment: (id, content) =>
    fetchJson(`/api/achievements/${id}/comments`, { method: "POST", body: JSON.stringify({ content }) }),
  deleteAchievement: (id) =>
    fetchJson(`/api/achievements/${id}`, { method: "DELETE" }),

  // WhatsApp Gateway (GOWA / WAHA) & Template Notifikasi
  getWhatsAppConfig: () => fetchJson("/api/whatsapp/config"),
  saveWhatsAppConfig: (data) =>
    fetchJson("/api/whatsapp/config", { method: "PUT", body: JSON.stringify(data) }),
  saveWhatsAppTemplate: (key, data) =>
    fetchJson(`/api/whatsapp/templates/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(data) }),
  resetWhatsAppTemplate: (key) =>
    fetchJson(`/api/whatsapp/templates/${encodeURIComponent(key)}/reset`, { method: "POST", body: "{}" }),
  testWhatsApp: (data) =>
    fetchJson("/api/whatsapp/test", { method: "POST", body: JSON.stringify(data) }),
  triggerWhatsAppDeadlines: (data = {}) =>
    fetchJson("/api/whatsapp/trigger-deadlines", { method: "POST", body: JSON.stringify(data) }),
  getWhatsAppOutbox: (params = {}) => {
    const query = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""))
    ).toString();
    return fetchJson(`/api/whatsapp/outbox${query ? "?" + query : ""}`);
  },
  retryWhatsAppOutbox: (id) =>
    fetchJson(`/api/whatsapp/outbox/${encodeURIComponent(id)}/retry`, { method: "POST", body: "{}" }),
  getWhatsAppMembers: () => fetchJson("/api/whatsapp/members"),
  updateWhatsAppMemberPhone: (id, data) =>
    fetchJson(`/api/whatsapp/members/${encodeURIComponent(id)}/phone`, { method: "PATCH", body: JSON.stringify(data) }),
  getWhatsAppInbox: (params = {}) => {
    const query = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""))
    ).toString();
    return fetchJson(`/api/whatsapp/inbox${query ? "?" + query : ""}`);
  },
  replyWhatsAppInbox: (id, data) =>
    fetchJson(`/api/whatsapp/inbox/${encodeURIComponent(id)}/reply`, { method: "POST", body: JSON.stringify(data) }),
  simulateWhatsAppWebhook: (data) =>
    fetchJson("/api/whatsapp/webhook/simulate", { method: "POST", body: JSON.stringify(data) }),

  // Google Calendar 2-Way Sync (1 Akun Terpusat)
  getGoogleCalendarConfig: () => fetchJson("/api/google-calendar/config"),
  saveGoogleCalendarConfig: (data) =>
    fetchJson("/api/google-calendar/config", { method: "PUT", body: JSON.stringify(data) }),
  testGoogleCalendar: () =>
    fetchJson("/api/google-calendar/test", { method: "POST", body: "{}" }),
  syncGoogleCalendar: (data = {}) =>
    fetchJson("/api/google-calendar/sync", { method: "POST", body: JSON.stringify(data) }),
  deleteGoogleCalendarSyncedAgendas: () =>
    fetchJson("/api/google-calendar/synced-agendas", { method: "DELETE" }),
};
