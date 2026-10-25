import React, { useState, useEffect } from "react";
import { Activity, Filter } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, Avatar } from "../components/UI.jsx";
import { api } from "../api.js";

export function ActivityLogPage({ currentUser }) {
  const [logs, setLogs] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterActor, setFilterActor] = useState("");
  const [filterEntity, setFilterEntity] = useState("");
  const [limit, setLimit] = useState(50);

  const ENTITY_TYPES = [
    { value: "", label: "Semua Tipe" },
    { value: "task", label: "Task" },
    { value: "comment", label: "Comment" },
    { value: "member", label: "Member" },
    { value: "division", label: "Division" },
    { value: "goal", label: "Goal" },
    { value: "automation", label: "Automation" },
    { value: "okr_objective", label: "OKR Objective" },
    { value: "okr_key_result", label: "OKR Key Result" },
  ];

  useEffect(() => {
    loadData();
  }, [filterActor, filterEntity, limit]);

  useEffect(() => {
    loadMembers();
  }, []);

  async function loadMembers() {
    try {
      const membersData = await api.members();
      setMembers(membersData);
    } catch (e) {
      console.error("Failed to load members:", e);
    }
  }

  async function loadData() {
    setLoading(true);
    try {
      const params = { limit };
      if (filterActor) params.actorId = filterActor;
      if (filterEntity) params.entityType = filterEntity;

      const logsData = await api.getActivityLog(params);
      setLogs(logsData);
    } catch (e) {
      console.error("Failed to load activity log:", e);
    }
    setLoading(false);
  }

  function formatTimestamp(ts) {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now - d;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "baru saja";
    if (diffMins < 60) return `${diffMins} menit lalu`;
    if (diffHours < 24) return `${diffHours} jam lalu`;
    if (diffDays < 7) return `${diffDays} hari lalu`;
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }

  function getActionColor(action) {
    if (action === "create") return C.green;
    if (action === "update") return C.blue;
    if (action === "delete") return C.red;
    return C.mute;
  }

  function getActionLabel(action) {
    if (action === "create") return "Membuat";
    if (action === "update") return "Mengubah";
    if (action === "delete") return "Menghapus";
    return action;
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ color: C.mute }}>
        Memuat activity log...
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto pb-10" style={{ background: C.paper, fontFamily: FONT_B }}>
      {/* Header */}
      <div className="sticky top-0 z-10 px-8 py-6" style={{ background: C.paper, borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold tracking-widest" style={{ color: C.mute }}>
              ACTIVITY LOG
            </div>
            <h1 className="mt-1 text-2xl font-bold" style={{ color: C.text }}>
              Riwayat Aktivitas
            </h1>
          </div>
          <div className="flex gap-2 items-center">
            <Filter size={16} style={{ color: C.mute }} />
            <select
              value={filterActor}
              onChange={(e) => setFilterActor(e.target.value)}
              className="rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}>
              <option value="">Semua Anggota</option>
              {members.filter(m => !m.is_bot).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              value={filterEntity}
              onChange={(e) => setFilterEntity(e.target.value)}
              className="rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}>
              {ENTITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}>
              <option value={25}>25 entri</option>
              <option value={50}>50 entri</option>
              <option value={100}>100 entri</option>
              <option value={200}>200 entri</option>
            </select>
          </div>
        </div>
      </div>

      <div className="px-6 py-5">
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Activity size={18} style={{ color: C.flame }} />
            <div className="text-[14px] font-bold tracking-tight" style={{ color: C.text }}>
              Log Aktivitas ({logs.length})
            </div>
          </div>

          {logs.length === 0 ? (
            <div className="py-8 text-center" style={{ color: C.mute }}>
              Tidak ada aktivitas yang sesuai dengan filter
            </div>
          ) : (
            <div className="space-y-3">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start gap-3 rounded-lg px-4 py-3 transition-colors hover:bg-opacity-50"
                  style={{ background: C.card }}>
                  <Avatar
                    user={{
                      name: log.actor_name,
                      short: log.actor_short,
                      color: log.actor_color,
                      init: log.actor_init,
                    }}
                    size={36}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="font-semibold" style={{ color: C.text }}>
                        {log.actor_name}
                      </span>
                      <span
                        className="rounded px-2 py-0.5 text-xs font-semibold"
                        style={{ background: getActionColor(log.action) + "15", color: getActionColor(log.action) }}>
                        {getActionLabel(log.action)}
                      </span>
                      <span
                        className="rounded px-2 py-0.5 text-xs font-medium"
                        style={{ background: C.mute + "15", color: C.mute }}>
                        {log.entity_type}
                      </span>
                    </div>
                    <div className="text-sm mb-1" style={{ color: C.text }}>
                      {log.summary}
                    </div>
                    {log.entity_name && (
                      <div className="text-xs font-medium mb-1" style={{ color: C.mute }}>
                        "{log.entity_name}"
                      </div>
                    )}
                    {log.changes && (
                      <div className="text-xs mt-2 p-2 rounded" style={{ background: C.paper, color: C.mute }}>
                        <pre className="whitespace-pre-wrap font-mono">
                          {JSON.stringify(JSON.parse(log.changes), null, 2)}
                        </pre>
                      </div>
                    )}
                    <div className="text-xs mt-1" style={{ color: C.mute }}>
                      {formatTimestamp(log.created_at)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
