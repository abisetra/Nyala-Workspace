/**
 * Halaman "WhatsApp" (#whatsapp) — Manajemen Notifikasi WhatsApp (GOWA / WAHA):
 * 1. Pengaturan & Koneksi (Switcher GOWA | WAHA, URL, Auth, Anti-Spam, Toggle Kategori, Uji Kirim)
 * 2. Template Pesan (Editor template 4 kategori + chip variabel + Live Preview bubble WA + Reset Default)
 * 3. Nomor Karyawan (Isi/edit nomor WhatsApp & opt-in per anggota aktif internal)
 * 4. Log Pengiriman (Outbox: status terkirim/antrean/gagal, retry, & trigger pengingat tenggat)
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  MessageCircle,
  Settings,
  FileText,
  Users,
  History,
  Send,
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Save,
  Play,
  Inbox,
  Copy,
  Reply,
  Bot,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard, TInput, TTextarea, TAvatar, TTag } from "../ui/kit.jsx";
import { showError, showSuccess } from "../utils/alert.js";

const SAMPLE_VARS = {
  nama: "Budi Santoso",
  pengirim: "Wildan Ibnu Chory",
  pesan: "Halo Budi, mohon dicek dokumen OKR bulan ini ya.",
  judul: "Rapat Evaluasi OKR Bulanan",
  kategori: "Meeting",
  sifat: "Wajib hadir",
  tanggal: "2026-12-03",
  jam: "09.00–10.00 WIB",
  lokasi: "Ruang Rapat Lt. 1",
  penyelenggara: "Tim Manajemen",
  isi: "Jadwal pengumpulan laporan bulanan paling lambat hari Jumat pukul 17.00 WIB.",
  jumlah_terlambat: "1",
  jumlah_hari_ini: "2",
  jumlah_segera: "1",
  daftar_tugas: "🔴 Follow up sekolah mitra (Lewat: 2026-12-01)\n🟡 Rekap laporan mingguan (Hari ini)",
  tautan: "https://workspace.nyalanesia.id/#tugas-saya",
};

function renderPreview(body) {
  return String(body || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) =>
    SAMPLE_VARS[k] !== undefined ? SAMPLE_VARS[k] : `{{${k}}}`
  );
}

function fmtTime(ms) {
  if (!ms) return "—";
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function WhatsAppPage({ t }) {
  const [tab, setTab] = useState("config"); // config | templates | members | outbox
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [config, setConfig] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [stats, setStats] = useState({ sent: 0, pending: 0, failed: 0, total_members: 0, with_phone: 0 });

  // Test send state
  const [testPhone, setTestPhone] = useState("");
  const [testTplKey, setTestTplKey] = useState("dm");
  const [testing, setTesting] = useState(false);

  // Template editor state
  const [activeTplKey, setActiveTplKey] = useState("dm");
  const [tplDraft, setTplDraft] = useState("");
  const [tplActive, setTplActive] = useState(true);
  const [savingTpl, setSavingTpl] = useState(false);

  // Members phone tab
  const [members, setMembers] = useState([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [phoneDrafts, setPhoneDrafts] = useState({});
  const [savingMemberId, setSavingMemberId] = useState(null);

  // Outbox tab
  const [outbox, setOutbox] = useState([]);
  const [outboxFilter, setOutboxFilter] = useState("");
  const [loadingOutbox, setLoadingOutbox] = useState(false);
  const [triggeringDeadline, setTriggeringDeadline] = useState(false);

  // Inbox & Webhook tab
  const [inbox, setInbox] = useState([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [inboxSearch, setInboxSearch] = useState("");
  const [replyTargetId, setReplyTargetId] = useState(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [simPhone, setSimPhone] = useState("");
  const [simMessage, setSimMessage] = useState("/tugas");
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState(null);

  const isDark = t.mode === "dark";

  const muatConfig = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getWhatsAppConfig();
      setConfig(res.config);
      setTemplates(res.templates || []);
      setStats(res.stats || { sent: 0, pending: 0, failed: 0, total_members: 0, with_phone: 0 });
      const first = (res.templates || []).find((x) => x.key === activeTplKey) || res.templates?.[0];
      if (first) {
        setActiveTplKey(first.key);
        setTplDraft(first.body || "");
        setTplActive(Boolean(first.is_active));
      }
    } catch (e) {
      showError("Gagal memuat pengaturan WhatsApp: " + e.message);
    } finally {
      setLoading(false);
    }
  }, [activeTplKey]);

  const muatMembers = useCallback(async () => {
    try {
      const res = await api.getWhatsAppMembers();
      const list = res.members || [];
      setMembers(list);
      const drafts = {};
      list.forEach((m) => {
        drafts[m.id] = m.whatsapp_phone || "";
      });
      setPhoneDrafts(drafts);
    } catch (e) {
      showError("Gagal memuat daftar karyawan: " + e.message);
    }
  }, []);

  const muatOutbox = useCallback(async (st = outboxFilter) => {
    try {
      setLoadingOutbox(true);
      const res = await api.getWhatsAppOutbox({ status: st || undefined, limit: 80 });
      setOutbox(res.rows || []);
    } catch (e) {
      showError("Gagal memuat log pengiriman: " + e.message);
    } finally {
      setLoadingOutbox(false);
    }
  }, [outboxFilter]);

  const muatInbox = useCallback(async (q = inboxSearch) => {
    try {
      setLoadingInbox(true);
      const res = await api.getWhatsAppInbox({ search: q || undefined, limit: 80 });
      setInbox(res.rows || []);
    } catch (e) {
      showError("Gagal memuat pesan masuk: " + e.message);
    } finally {
      setLoadingInbox(false);
    }
  }, [inboxSearch]);

  useEffect(() => {
    muatConfig();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab === "members") muatMembers();
    if (tab === "outbox") muatOutbox(outboxFilter);
    if (tab === "inbox") muatInbox(inboxSearch);
  }, [tab, outboxFilter, inboxSearch, muatMembers, muatOutbox, muatInbox]);

  const activeTemplate = useMemo(
    () => templates.find((x) => x.key === activeTplKey) || null,
    [templates, activeTplKey]
  );

  function pilihTemplate(tpl) {
    setActiveTplKey(tpl.key);
    setTplDraft(tpl.body || "");
    setTplActive(Boolean(tpl.is_active));
  }

  async function simpanConfig(e) {
    e?.preventDefault();
    if (!config) return;
    try {
      setSaving(true);
      const res = await api.saveWhatsAppConfig(config);
      setConfig(res.config);
      showSuccess("Pengaturan WhatsApp disimpan");
    } catch (err) {
      showError("Gagal menyimpan pengaturan: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  async function kirimUji() {
    if (!testPhone.trim()) return showError("Masukkan nomor WhatsApp tujuan uji");
    try {
      setTesting(true);
      await api.testWhatsApp({ phone: testPhone.trim(), template_key: testTplKey });
      showSuccess("Pesan uji berhasil dikirim!");
      muatConfig();
    } catch (err) {
      showError("Gagal mengirim pesan uji: " + err.message);
    } finally {
      setTesting(false);
    }
  }

  async function simpanTemplate() {
    if (!activeTemplate) return;
    try {
      setSavingTpl(true);
      const res = await api.saveWhatsAppTemplate(activeTemplate.key, {
        body: tplDraft,
        is_active: tplActive,
      });
      setTemplates((prev) => prev.map((x) => (x.key === activeTemplate.key ? res.template : x)));
      showSuccess(`Template "${activeTemplate.label}" disimpan`);
    } catch (err) {
      showError("Gagal menyimpan template: " + err.message);
    } finally {
      setSavingTpl(false);
    }
  }

  async function resetTemplate() {
    if (!activeTemplate) return;
    try {
      setSavingTpl(true);
      const res = await api.resetWhatsAppTemplate(activeTemplate.key);
      setTemplates((prev) => prev.map((x) => (x.key === activeTemplate.key ? res.template : x)));
      setTplDraft(res.template.body || "");
      setTplActive(Boolean(res.template.is_active));
      showSuccess("Template dikembalikan ke teks bawaan");
    } catch (err) {
      showError("Gagal mereset template: " + err.message);
    } finally {
      setSavingTpl(false);
    }
  }

  async function simpanNomorMember(m, overrideEnabled = undefined) {
    try {
      setSavingMemberId(m.id);
      const res = await api.updateWhatsAppMemberPhone(m.id, {
        whatsapp_phone: phoneDrafts[m.id] ?? "",
        wa_notif_enabled: overrideEnabled !== undefined ? overrideEnabled : Boolean(m.wa_notif_enabled),
      });
      setMembers((prev) =>
        prev.map((x) =>
          x.id === m.id
            ? { ...x, whatsapp_phone: res.member.whatsapp_phone, wa_notif_enabled: res.member.wa_notif_enabled }
            : x
        )
      );
      setPhoneDrafts((prev) => ({ ...prev, [m.id]: res.member.whatsapp_phone || "" }));
      showSuccess(`Nomor WA ${m.short || m.name} diperbarui`);
    } catch (err) {
      showError("Gagal menyimpan nomor: " + err.message);
    } finally {
      setSavingMemberId(null);
    }
  }

  async function picuPengingatTenggat() {
    try {
      setTriggeringDeadline(true);
      const res = await api.triggerWhatsAppDeadlines({ force: true });
      showSuccess(`Pengingat tenggat dipicu: ${res.queued} pesan masuk antrean (dari ${res.total_members_checked || 0} karyawan bernomor WA)`);
      muatOutbox(outboxFilter);
      muatConfig();
    } catch (err) {
      showError("Gagal memicu pengingat: " + err.message);
    } finally {
      setTriggeringDeadline(false);
    }
  }

  async function ulangiKirim(id) {
    try {
      await api.retryWhatsAppOutbox(id);
      showSuccess("Pesan dimasukkan kembali ke antrean");
      muatOutbox(outboxFilter);
    } catch (err) {
      showError("Gagal mengulang pengiriman: " + err.message);
    }
  }

  async function simulasikanWebhook(e) {
    e?.preventDefault();
    if (!simPhone.trim() || !simMessage.trim()) {
      return showError("Isi nomor pengirim & pesan simulasi terlebih dahulu");
    }
    try {
      setSimulating(true);
      const res = await api.simulateWhatsAppWebhook({
        phone: simPhone.trim(),
        message: simMessage.trim(),
      });
      setSimResult(res);
      showSuccess(`Simulasi diproses: ${res.action_detail || res.action_taken}`);
      muatInbox(inboxSearch);
      muatConfig();
    } catch (err) {
      showError("Gagal menjalankan simulasi: " + err.message);
    } finally {
      setSimulating(false);
    }
  }

  async function kirimBalasanInbox(inboxId) {
    if (!replyDraft.trim()) return showError("Isi balasan tidak boleh kosong");
    try {
      setSendingReply(true);
      await api.replyWhatsAppInbox(inboxId, { message: replyDraft.trim() });
      showSuccess("Balasan WhatsApp berhasil dikirim!");
      setReplyTargetId(null);
      setReplyDraft("");
      muatInbox(inboxSearch);
      muatConfig();
    } catch (err) {
      showError("Gagal mengirim balasan: " + err.message);
    } finally {
      setSendingReply(false);
    }
  }

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        (m.name || "").toLowerCase().includes(q) ||
        (m.division_name || "").toLowerCase().includes(q) ||
        (m.whatsapp_phone || "").includes(q)
    );
  }, [members, memberSearch]);

  const toggleStyle = (on) => ({
    width: 38,
    height: 22,
    borderRadius: 99,
    border: 0,
    padding: 2,
    background: on ? "#16A34A" : t.borderStrong || t.border,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: on ? "flex-end" : "flex-start",
    transition: "background .15s",
    flexShrink: 0,
  });

  const knobStyle = {
    width: 18,
    height: 18,
    borderRadius: 99,
    background: "#fff",
    boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
  };

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", width: "100%", boxSizing: "border-box" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#16A34A" }}>
              <MessageCircle size={14} /> Integrasi WhatsApp Gateway (GOWA / WAHA)
            </div>
            <h1 style={{ margin: "2px 0 0", fontSize: 22, fontWeight: 800, color: t.text, letterSpacing: "-.02em" }}>
              WhatsApp
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: t.textSecondary }}>
              Kirim notifikasi DM, pengingat tenggat, undangan agenda, dan pengumuman penting langsung ke WhatsApp karyawan.
            </p>
          </div>
          {config && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: config.enabled ? "#16A34A" : t.textMuted }}>
                {config.enabled ? `Aktif · ${String(config.provider || "gowa").toUpperCase()}` : "Nonaktif"}
              </span>
              <button
                type="button"
                aria-label="Aktifkan WhatsApp"
                onClick={() => setConfig((prev) => ({ ...prev, enabled: prev.enabled ? 0 : 1 }))}
                style={toggleStyle(Boolean(config.enabled))}
              >
                <span style={knobStyle} />
              </button>
            </div>
          )}
        </div>

        {/* 4 Summary Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <TCard t={t} padding={14}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted }}>Provider Aktif</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: t.text, marginTop: 4 }}>
              {String(config?.provider || "gowa").toUpperCase()}
            </div>
            <div style={{ fontSize: 11, color: config?.base_url ? "#16A34A" : t.textMuted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {config?.base_url || "Base URL belum diisi"}
            </div>
          </TCard>
          <TCard t={t} padding={14}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted }}>Pesan Terkirim</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#16A34A", marginTop: 4 }}>{stats.sent}</div>
            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>Total riwayat berhasil</div>
          </TCard>
          <TCard t={t} padding={14}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted }}>Antrean / Gagal</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: stats.failed > 0 ? "#DC2626" : t.text, marginTop: 4 }}>
              {stats.pending} / {stats.failed}
            </div>
            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>Pending vs gagal kirim</div>
          </TCard>
          <TCard t={t} padding={14}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted }}>Nomor WA Karyawan</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: t.accent, marginTop: 4 }}>
              {stats.with_phone}/{stats.total_members}
            </div>
            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>Anggota aktif bernomor WA</div>
          </TCard>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}`, alignSelf: "flex-start", flexWrap: "wrap" }}>
          {[
            { id: "config", label: "Pengaturan & Koneksi", icon: Settings },
            { id: "templates", label: "Template Pesan", icon: FileText },
            { id: "members", label: "Nomor Karyawan", icon: Users },
            { id: "inbox", label: `Pesan Masuk & Webhook${stats.inbox ? ` (${stats.inbox})` : ""}`, icon: Inbox },
            { id: "outbox", label: "Log Pengiriman", icon: History },
          ].map((tb) => {
            const Icon = tb.icon;
            const active = tab === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => setTab(tb.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  height: 32,
                  padding: "0 13px",
                  borderRadius: t.radius.sm,
                  border: 0,
                  background: active ? t.card : "transparent",
                  color: active ? t.text : t.textSecondary,
                  boxShadow: active ? "0 1px 2px rgba(15,23,42,.08)" : "none",
                  fontSize: 12.5,
                  fontWeight: active ? 700 : 500,
                  cursor: "pointer",
                  fontFamily: t.font,
                }}
              >
                <Icon size={14} /> {tb.label}
              </button>
            );
          })}
        </div>

        {loading && !config ? (
          <div style={{ padding: 36, textAlign: "center", color: t.textMuted }}>Memuat pengaturan WhatsApp...</div>
        ) : (
          <>
            {/* TAB 1: PENGATURAN & KONEKSI */}
            {tab === "config" && config && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16 }}>
                <TCard t={t} padding={18}>
                  <form onSubmit={simpanConfig} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>Pilih Service Gateway</div>

                    {/* Provider Cards: GOWA vs WAHA */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      {[
                        {
                          id: "gowa",
                          name: "GOWA",
                          desc: "go-whatsapp-web-multidevice (POST /send/message)",
                        },
                        {
                          id: "waha",
                          name: "WAHA",
                          desc: "WhatsApp HTTP API (POST /api/sendText)",
                        },
                      ].map((p) => {
                        const chosen = config.provider === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setConfig((prev) => ({ ...prev, provider: p.id }))}
                            style={{
                              textAlign: "left",
                              padding: "12px 13px",
                              borderRadius: t.radius.md,
                              border: `1.5px solid ${chosen ? "#16A34A" : t.border}`,
                              background: chosen ? (isDark ? "rgba(22,163,74,0.14)" : "#F0FDF4") : t.subtle,
                              cursor: "pointer",
                              fontFamily: t.font,
                            }}
                          >
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: chosen ? "#15803D" : t.text }}>
                              {p.name}
                            </div>
                            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 3 }}>{p.desc}</div>
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                        Base URL {config.provider === "waha" ? "WAHA" : "GOWA"} *
                      </label>
                      <TInput
                        t={t}
                        value={config.base_url || ""}
                        onChange={(e) => setConfig((prev) => ({ ...prev, base_url: e.target.value }))}
                        placeholder={config.provider === "waha" ? "http://waha:3000" : "http://gowa:3000"}
                      />
                    </div>

                    {config.provider === "waha" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div>
                          <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                            Session Name
                          </label>
                          <TInput
                            t={t}
                            value={config.session_name || "default"}
                            onChange={(e) => setConfig((prev) => ({ ...prev, session_name: e.target.value }))}
                            placeholder="default"
                          />
                        </div>
                        <div>
                          <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                            X-Api-Key (Opsional)
                          </label>
                          <TInput
                            t={t}
                            type="password"
                            value={config.api_key === "__UNCHANGED__" ? "" : config.api_key || ""}
                            onChange={(e) => setConfig((prev) => ({ ...prev, api_key: e.target.value }))}
                            placeholder={config.has_api_key ? "•••••••• (tersimpan)" : "Masukkan API Key WAHA"}
                          />
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div>
                          <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                            Basic Auth Username (Opsional)
                          </label>
                          <TInput
                            t={t}
                            value={config.username || ""}
                            onChange={(e) => setConfig((prev) => ({ ...prev, username: e.target.value }))}
                            placeholder="admin"
                          />
                        </div>
                        <div>
                          <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                            Basic Auth Password (Opsional)
                          </label>
                          <TInput
                            t={t}
                            type="password"
                            value={config.password === "__UNCHANGED__" ? "" : config.password || ""}
                            onChange={(e) => setConfig((prev) => ({ ...prev, password: e.target.value }))}
                            placeholder={config.has_password ? "•••••••• (tersimpan)" : "Password GOWA"}
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                        URL Aplikasi (untuk tautan di pesan WA)
                      </label>
                      <TInput
                        t={t}
                        value={config.app_url || ""}
                        onChange={(e) => setConfig((prev) => ({ ...prev, app_url: e.target.value }))}
                        placeholder="https://workspace.nyalanesia.id"
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                      <div>
                        <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          Cooldown DM (menit)
                        </label>
                        <TInput
                          t={t}
                          type="number"
                          min={0}
                          max={120}
                          value={config.dm_cooldown_minutes ?? 5}
                          onChange={(e) => setConfig((prev) => ({ ...prev, dm_cooldown_minutes: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          Jeda Anti-Spam (ms)
                        </label>
                        <TInput
                          t={t}
                          type="number"
                          min={500}
                          max={30000}
                          value={config.delay_min_ms ?? 2000}
                          onChange={(e) => setConfig((prev) => ({ ...prev, delay_min_ms: e.target.value, delay_max_ms: Math.max(Number(e.target.value) + 1500, Number(prev.delay_max_ms || 4500)) }))}
                        />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          Jam Pengingat (WIB)
                        </label>
                        <TInput
                          t={t}
                          type="number"
                          min={0}
                          max={23}
                          value={config.deadline_hour_wib ?? 8}
                          onChange={(e) => setConfig((prev) => ({ ...prev, deadline_hour_wib: e.target.value }))}
                        />
                      </div>
                    </div>

                    {/* Toggle per kategori notifikasi */}
                    <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 9 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Jenis Notifikasi Aktif</div>
                      {[
                        { key: "enabled_dm", label: "Direct Messages (DM)", sub: "Notifikasi WA 1 arah saat ada pesan langsung baru (tanpa balas 2 arah demi privasi)" },
                        { key: "enabled_agenda", label: "Undangan Agenda", sub: "Kirim WA + Polling RSVP otomatis saat peserta diundang ke agenda" },
                        { key: "enabled_announcement", label: "Pengumuman Penting", sub: "Kirim WA + Polling konfirmasi baca ke target penerima pengumuman baru" },
                        { key: "enabled_announcement_question", label: "Pertanyaan Pengumuman", sub: "Kirim WA ke pembuat pengumuman saat penerima bertanya lewat Polling Pengumuman" },
                        { key: "enabled_deadline", label: "Pengingat Tenggat Harian", sub: "Rangkuman tugas lewat / hari ini / H-1 setiap pagi WIB" },
                      ].map((item) => (
                        <div key={item.key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                          <div>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: t.text }}>{item.label}</div>
                            <div style={{ fontSize: 11, color: t.textMuted }}>{item.sub}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setConfig((prev) => ({ ...prev, [item.key]: prev[item.key] ? 0 : 1 }))}
                            style={toggleStyle(Boolean(config[item.key]))}
                          >
                            <span style={knobStyle} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 6 }}>
                      <TButton t={t} type="submit" variant="primary" disabled={saving} icon={<Save size={14} />}>
                        {saving ? "Menyimpan..." : "Simpan Pengaturan"}
                      </TButton>
                    </div>
                  </form>
                </TCard>

                {/* Panel Uji Kirim */}
                <TCard t={t} padding={18}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>Uji Kirim Pesan WhatsApp</div>
                    <p style={{ margin: 0, fontSize: 12.5, color: t.textSecondary }}>
                      Simpan pengaturan koneksi terlebih dahulu, lalu masukkan nomor WhatsApp Anda untuk menguji koneksi ke {String(config.provider || "gowa").toUpperCase()}.
                    </p>
                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                        Nomor WhatsApp Tujuan Uji
                      </label>
                      <TInput
                        t={t}
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        placeholder="081234567890 atau 6281234567890"
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                        Pilih Template Uji
                      </label>
                      <select
                        value={testTplKey}
                        onChange={(e) => setTestTplKey(e.target.value)}
                        style={{
                          width: "100%",
                          height: 36,
                          padding: "0 10px",
                          borderRadius: t.radius.sm,
                          border: `1px solid ${t.border}`,
                          background: t.card,
                          color: t.text,
                          fontSize: 13,
                          fontFamily: t.font,
                        }}
                      >
                        {templates.map((tpl) => (
                          <option key={tpl.key} value={tpl.key}>{tpl.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* Preview bubble */}
                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: 12,
                        background: isDark ? "rgba(22,163,74,0.14)" : "#DCF8C6",
                        border: `1px solid ${isDark ? "rgba(22,163,74,0.35)" : "#BBF7D0"}`,
                        fontSize: 12,
                        lineHeight: 1.55,
                        color: isDark ? "#E2E8F0" : "#111827",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {renderPreview(templates.find((x) => x.key === testTplKey)?.body || "")}
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <TButton t={t} variant="primary" disabled={testing} onClick={kirimUji} icon={<Send size={14} />}>
                        {testing ? "Mengirim..." : "Kirim Pesan Uji"}
                      </TButton>
                      <TButton t={t} variant="default" disabled={triggeringDeadline} onClick={picuPengingatTenggat} icon={<Play size={13} />}>
                        {triggeringDeadline ? "Memproses..." : "Uji Pengingat Tenggat"}
                      </TButton>
                    </div>
                  </div>
                </TCard>
              </div>
            )}

            {/* TAB 2: TEMPLATE PESAN */}
            {tab === "templates" && (
              <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 260px) minmax(0, 1fr)", gap: 16 }}>
                <TCard t={t} padding={12}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, padding: "4px 6px 8px" }}>
                    PILIH TEMPLATE
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {templates.map((tpl) => {
                      const active = tpl.key === activeTplKey;
                      return (
                        <button
                          key={tpl.key}
                          type="button"
                          onClick={() => pilihTemplate(tpl)}
                          style={{
                            textAlign: "left",
                            padding: "10px 11px",
                            borderRadius: t.radius.sm,
                            border: `1px solid ${active ? t.accent : "transparent"}`,
                            background: active ? t.accentSoft : "transparent",
                            color: active ? t.accent : t.text,
                            cursor: "pointer",
                            fontFamily: t.font,
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 700 }}>{tpl.label}</div>
                          <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>
                            {tpl.is_active ? "Aktif" : "Nonaktif"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </TCard>

                {activeTemplate && (
                  <TCard t={t} padding={18}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>{activeTemplate.label}</div>
                          <div style={{ fontSize: 12, color: t.textMuted }}>{activeTemplate.description}</div>
                        </div>
                        <button type="button" onClick={() => setTplActive((v) => !v)} style={toggleStyle(tplActive)}>
                          <span style={knobStyle} />
                        </button>
                      </div>

                      {/* Chip variabel */}
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted, marginBottom: 6 }}>
                          Klik variabel untuk menyisipkan ke template:
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {(activeTemplate.placeholders || []).map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setTplDraft((prev) => `${prev}{{${v}}}`)}
                              style={{
                                padding: "3px 8px",
                                borderRadius: 99,
                                border: `1px solid ${t.border}`,
                                background: t.subtle,
                                color: t.accent,
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                                fontFamily: "monospace",
                              }}
                            >
                              {`{{${v}}}`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <TTextarea
                        t={t}
                        rows={8}
                        value={tplDraft}
                        onChange={(e) => setTplDraft(e.target.value)}
                        style={{ fontFamily: "monospace", fontSize: 12.5 }}
                      />

                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted, marginBottom: 6 }}>
                          Pratinjau Pesan WhatsApp:
                        </div>
                        <div
                          style={{
                            padding: "12px 14px",
                            borderRadius: 12,
                            background: isDark ? "rgba(22,163,74,0.14)" : "#DCF8C6",
                            border: `1px solid ${isDark ? "rgba(22,163,74,0.35)" : "#BBF7D0"}`,
                            fontSize: 12.5,
                            lineHeight: 1.55,
                            color: isDark ? "#E2E8F0" : "#111827",
                            whiteSpace: "pre-wrap",
                          }}
                        >
                          {renderPreview(tplDraft)}
                        </div>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <TButton t={t} variant="default" disabled={savingTpl} onClick={resetTemplate} icon={<RotateCcw size={13} />}>
                          Reset Default
                        </TButton>
                        <TButton t={t} variant="primary" disabled={savingTpl} onClick={simpanTemplate} icon={<Save size={14} />}>
                          {savingTpl ? "Menyimpan..." : "Simpan Template"}
                        </TButton>
                      </div>
                    </div>
                  </TCard>
                )}
              </div>
            )}

            {/* TAB 3: NOMOR KARYAWAN */}
            {tab === "members" && (
              <TCard t={t} padding={16}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: t.text }}>
                    Nomor WhatsApp Karyawan Aktif ({filteredMembers.length})
                  </div>
                  <TInput
                    t={t}
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Cari nama, divisi, atau nomor..."
                    style={{ maxWidth: 280 }}
                  />
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                        <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>KARYAWAN</th>
                        <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>DIVISI</th>
                        <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>NOMOR WHATSAPP (628...)</th>
                        <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted, textAlign: "center" }}>NOTIF WA</th>
                        <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted, textAlign: "right" }}>AKSI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMembers.map((m) => (
                        <tr key={m.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                          <td style={{ padding: "8px 10px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <TAvatar t={t} name={m.name} short={m.short} color={m.color} size={24} />
                              <span style={{ fontWeight: 600, color: t.text }}>{m.name}</span>
                            </div>
                          </td>
                          <td style={{ padding: "8px 10px", color: t.textSecondary }}>{m.division_name || "—"}</td>
                          <td style={{ padding: "8px 10px", maxWidth: 230 }}>
                            <TInput
                              t={t}
                              value={phoneDrafts[m.id] ?? ""}
                              onChange={(e) => setPhoneDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))}
                              placeholder="0812xxxx / 62812xxxx"
                              style={{ height: 30, fontSize: 12 }}
                            />
                          </td>
                          <td style={{ padding: "8px 10px", textAlign: "center" }}>
                            <button
                              type="button"
                              onClick={() => simpanNomorMember(m, !m.wa_notif_enabled)}
                              style={toggleStyle(Boolean(m.wa_notif_enabled))}
                            >
                              <span style={knobStyle} />
                            </button>
                          </td>
                          <td style={{ padding: "8px 10px", textAlign: "right" }}>
                            <TButton
                              t={t}
                              size="sm"
                              variant="default"
                              disabled={savingMemberId === m.id}
                              onClick={() => simpanNomorMember(m)}
                            >
                              Simpan
                            </TButton>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </TCard>
            )}

            {/* TAB 4: LOG PENGIRIMAN (OUTBOX) */}
            {tab === "outbox" && (
              <TCard t={t} padding={16}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {[
                      { id: "", label: "Semua" },
                      { id: "sent", label: "Terkirim" },
                      { id: "pending", label: "Antrean" },
                      { id: "failed", label: "Gagal" },
                    ].map((f) => (
                      <button
                        key={f.id || "all"}
                        type="button"
                        onClick={() => setOutboxFilter(f.id)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 99,
                          border: `1px solid ${outboxFilter === f.id ? t.accent : t.border}`,
                          background: outboxFilter === f.id ? t.accentSoft : t.card,
                          color: outboxFilter === f.id ? t.accent : t.textSecondary,
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <TButton t={t} size="sm" variant="default" onClick={() => muatOutbox(outboxFilter)} icon={<RefreshCw size={13} />}>
                      Segarkan
                    </TButton>
                    <TButton t={t} size="sm" variant="primary" disabled={triggeringDeadline} onClick={picuPengingatTenggat} icon={<Play size={13} />}>
                      Jalankan Pengingat Tenggat
                    </TButton>
                  </div>
                </div>

                {loadingOutbox ? (
                  <div style={{ padding: 24, textAlign: "center", color: t.textMuted }}>Memuat log...</div>
                ) : outbox.length === 0 ? (
                  <div style={{ padding: 24, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
                    Belum ada riwayat pengiriman WhatsApp.
                  </div>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                          <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>WAKTU</th>
                          <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>PENERIMA</th>
                          <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>KATEGORI</th>
                          <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>PESAN</th>
                          <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>STATUS</th>
                          <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted, textAlign: "right" }}>AKSI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {outbox.map((row) => (
                          <tr key={row.id} style={{ borderBottom: `1px solid ${t.border}` }}>
                            <td style={{ padding: "8px 10px", whiteSpace: "nowrap", color: t.textMuted }}>
                              {fmtTime(row.sent_at || row.created_at)}
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              <div style={{ fontWeight: 600, color: t.text }}>{row.member_name || "—"}</div>
                              <div style={{ fontSize: 11, color: t.textMuted }}>{row.phone}</div>
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              <TTag t={t} tone="neutral">{row.category}</TTag>
                            </td>
                            <td style={{ padding: "8px 10px", maxWidth: 320 }}>
                              <div style={{ color: t.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={row.message}>
                                {row.message}
                              </div>
                              {row.error_message && (
                                <div style={{ fontSize: 11, color: "#DC2626", marginTop: 2 }}>{row.error_message}</div>
                              )}
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              {row.status === "sent" ? (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: row.delivery_status === "read" ? "#2563EB" : "#15803D", fontWeight: 700 }}>
                                  <CheckCircle2 size={13} />{" "}
                                  {row.delivery_status === "read"
                                    ? "Dibaca"
                                    : row.delivery_status === "delivered"
                                      ? "Diterima"
                                      : "Terkirim"}
                                </span>
                              ) : row.status === "failed" ? (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#DC2626", fontWeight: 700 }}>
                                  <AlertCircle size={13} /> Gagal
                                </span>
                              ) : (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#D97706", fontWeight: 700 }}>
                                  <Clock size={13} /> Antrean
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "8px 10px", textAlign: "right" }}>
                              {row.status === "failed" && (
                                <TButton t={t} size="sm" variant="default" onClick={() => ulangiKirim(row.id)}>
                                  Kirim Ulang
                                </TButton>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </TCard>
            )}

            {/* TAB 5: PESAN MASUK & WEBHOOK (2 ARAH) */}
            {tab === "inbox" && config && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16 }}>
                  {/* Pengaturan Webhook */}
                  <TCard t={t} padding={18}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>Pengaturan Webhook (2 Arah)</div>
                        <div style={{ fontSize: 12, color: t.textMuted }}>
                          Terima pesan masuk dari GOWA / WAHA untuk balas DM, RSVP agenda, dan bot perintah.
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Aktifkan Webhook"
                        onClick={() => setConfig((prev) => ({ ...prev, webhook_enabled: prev.webhook_enabled ? 0 : 1 }))}
                        style={toggleStyle(Boolean(config.webhook_enabled))}
                      >
                        <span style={knobStyle} />
                      </button>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          URL Endpoint Webhook (isi di GOWA / WAHA)
                        </label>
                        <div style={{ display: "flex", gap: 6 }}>
                          <TInput
                            t={t}
                            readOnly
                            value={`${window.location.origin}/api/whatsapp/webhook`}
                            style={{ fontFamily: "monospace", fontSize: 12 }}
                          />
                          <TButton
                            t={t}
                            size="sm"
                            variant="default"
                            onClick={() => {
                              navigator.clipboard?.writeText(`${window.location.origin}/api/whatsapp/webhook`);
                              showSuccess("URL webhook disalin");
                            }}
                          >
                            <Copy size={13} /> Salin
                          </TButton>
                        </div>
                        <div style={{ fontSize: 11, color: t.textMuted, marginTop: 4 }}>
                          Di Docker lokal (`docker-compose.local.yml`), GOWA sudah otomatis diarahkan ke{" "}
                          <code style={{ fontSize: 11 }}>http://api:5170/api/whatsapp/webhook</code>.
                        </div>
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          Webhook Secret (HMAC-SHA256)
                        </label>
                        <TInput
                          t={t}
                          type="password"
                          value={config.webhook_secret || ""}
                          onChange={(e) => setConfig((prev) => ({ ...prev, webhook_secret: e.target.value }))}
                          placeholder="nyala-webhook-secret-dev"
                        />
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 4 }}>
                        {[
                          {
                            key: "webhook_reply_announcement_question",
                            title: "Pertanyaan Pengumuman via WA",
                            desc: "Penerima yang memilih \"Ada Pertanyaan\" di Polling Pengumuman bisa membalas untuk meneruskan pertanyaan ke pembuat pengumuman",
                          },
                          {
                            key: "webhook_reply_rsvp",
                            title: "Konfirmasi RSVP Agenda via WA",
                            desc: "Tap Polling Hadir/Tidak atau balas undangan agenda dengan \"HADIR\" / \"TIDAK [alasan]\"",
                          },
                          {
                            key: "webhook_bot_commands",
                            title: "Perintah Bot Internal",
                            desc: "Karyawan aktif bisa kirim /tugas, /agenda, atau /bantuan",
                          },
                        ].map((item) => (
                          <div
                            key={item.key}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                              padding: "8px 10px",
                              borderRadius: t.radius.sm,
                              background: t.subtle,
                              border: `1px solid ${t.border}`,
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>{item.title}</div>
                              <div style={{ fontSize: 11, color: t.textMuted }}>{item.desc}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setConfig((prev) => ({ ...prev, [item.key]: prev[item.key] ? 0 : 1 }))}
                              style={toggleStyle(Boolean(config[item.key]))}
                            >
                              <span style={knobStyle} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 4 }}>
                        <TButton t={t} variant="primary" disabled={saving} onClick={simpanConfig}>
                          <Save size={14} /> {saving ? "Menyimpan..." : "Simpan Pengaturan Webhook"}
                        </TButton>
                      </div>
                    </div>
                  </TCard>

                  {/* Simulator Webhook Dev */}
                  <TCard t={t} padding={18}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <Bot size={16} color={t.accent} />
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>Uji Simulasi Pesan Masuk</div>
                    </div>
                    <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 12 }}>
                      Uji alur bot (`/tugas`, `/agenda`, `/bantuan`) atau RSVP (`HADIR`) memakai nomor karyawan yang terdaftar.
                    </div>
                    <form onSubmit={simulasikanWebhook} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          Nomor WA Pengirim (Karyawan Terdaftar)
                        </label>
                        <TInput
                          t={t}
                          value={simPhone}
                          onChange={(e) => setSimPhone(e.target.value)}
                          placeholder="0812xxxx atau 62812xxxx"
                        />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                          Pesan Simulasi
                        </label>
                        <TInput
                          t={t}
                          value={simMessage}
                          onChange={(e) => setSimMessage(e.target.value)}
                          placeholder="/tugas, /agenda, /bantuan, atau HADIR"
                        />
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                          {["/tugas", "/agenda", "/bantuan", "HADIR"].map((cmd) => (
                            <button
                              key={cmd}
                              type="button"
                              onClick={() => setSimMessage(cmd)}
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: "3px 8px",
                                borderRadius: 99,
                                border: `1px solid ${t.border}`,
                                background: t.subtle,
                                color: t.textSecondary,
                                cursor: "pointer",
                                fontFamily: t.font,
                              }}
                            >
                              {cmd}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <TButton t={t} type="submit" variant="primary" disabled={simulating}>
                          <Play size={13} /> {simulating ? "Memproses..." : "Jalankan Simulasi"}
                        </TButton>
                      </div>
                    </form>

                    {simResult && (
                      <div
                        style={{
                          marginTop: 12,
                          padding: 12,
                          borderRadius: t.radius.md,
                          background: isDark ? "#0F172A" : "#F8FAFC",
                          border: `1px solid ${t.border}`,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 700, color: t.text, marginBottom: 4 }}>
                          Hasil: {simResult.action_detail || simResult.action_taken}
                        </div>
                        {simResult.reply_sent && (
                          <pre
                            style={{
                              margin: "6px 0 0",
                              padding: 10,
                              borderRadius: 8,
                              background: isDark ? "#064E3B" : "#DCFCE7",
                              color: isDark ? "#ECFDF5" : "#14532D",
                              whiteSpace: "pre-wrap",
                              fontFamily: t.font,
                              fontSize: 12,
                            }}
                          >
                            {simResult.reply_sent}
                          </pre>
                        )}
                      </div>
                    )}
                  </TCard>
                </div>

                {/* Kotak Masuk (Inbox) */}
                <TCard t={t} padding={18}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text }}>Kotak Masuk Pesan WhatsApp</div>
                      <div style={{ fontSize: 12, color: t.textMuted }}>
                        Riwayat pesan masuk dari karyawan beserta aksi otomatis dan balasan manual.
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <TInput
                        t={t}
                        value={inboxSearch}
                        onChange={(e) => setInboxSearch(e.target.value)}
                        placeholder="Cari pengirim / pesan..."
                        style={{ width: 220 }}
                      />
                      <TButton t={t} size="sm" variant="default" onClick={() => muatInbox(inboxSearch)}>
                        <RefreshCw size={13} /> Muat Ulang
                      </TButton>
                    </div>
                  </div>

                  {loadingInbox ? (
                    <div style={{ padding: 24, textAlign: "center", color: t.textMuted }}>Memuat pesan masuk...</div>
                  ) : inbox.length === 0 ? (
                    <div style={{ padding: 24, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
                      Belum ada pesan WhatsApp masuk. Kirim pesan ke nomor bot WA atau jalankan simulasi di atas.
                    </div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                            <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>WAKTU</th>
                            <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>PENGIRIM</th>
                            <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>PESAN MASUK</th>
                            <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted }}>AKSI OTOMATIS</th>
                            <th style={{ padding: "8px 10px", fontSize: 11, color: t.textMuted, textAlign: "right" }}>BALAS</th>
                          </tr>
                        </thead>
                        <tbody>
                          {inbox.map((row) => (
                            <React.Fragment key={row.id}>
                              <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                                <td style={{ padding: "8px 10px", whiteSpace: "nowrap", color: t.textMuted }}>
                                  {fmtTime(row.created_at)}
                                </td>
                                <td style={{ padding: "8px 10px" }}>
                                  <div style={{ fontWeight: 600, color: t.text }}>
                                    {row.member_name || row.sender_name || "Tidak dikenal"}
                                  </div>
                                  <div style={{ fontSize: 11, color: t.textMuted }}>{row.sender_phone}</div>
                                </td>
                                <td style={{ padding: "8px 10px", maxWidth: 320 }}>
                                  <div style={{ color: t.text, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                                    {row.message_text}
                                  </div>
                                  {row.reply_sent && (
                                    <div style={{ fontSize: 11, color: "#15803D", marginTop: 4 }}>
                                      ↳ Balasan: {row.reply_sent.slice(0, 120)}
                                      {row.reply_sent.length > 120 ? "…" : ""}
                                    </div>
                                  )}
                                </td>
                                <td style={{ padding: "8px 10px" }}>
                                  <TTag
                                    t={t}
                                    tone={
                                      row.action_taken === "ignored_unregistered"
                                        ? "neutral"
                                        : row.action_taken?.startsWith("rsvp_") ||
                                            row.action_taken === "announcement_read" ||
                                            row.action_taken === "announcement_question"
                                          ? "success"
                                          : "info"
                                    }
                                  >
                                    {row.action_taken}
                                  </TTag>
                                  {row.action_detail && (
                                    <div style={{ fontSize: 11, color: t.textMuted, marginTop: 3 }}>{row.action_detail}</div>
                                  )}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "right" }}>
                                  <TButton
                                    t={t}
                                    size="sm"
                                    variant="default"
                                    onClick={() => {
                                      if (replyTargetId === row.id) {
                                        setReplyTargetId(null);
                                        setReplyDraft("");
                                      } else {
                                        setReplyTargetId(row.id);
                                        setReplyDraft("");
                                      }
                                    }}
                                  >
                                    <Reply size={12} /> Balas
                                  </TButton>
                                </td>
                              </tr>
                              {replyTargetId === row.id && (
                                <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}` }}>
                                  <td colSpan={5} style={{ padding: "10px 12px" }}>
                                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                      <TInput
                                        t={t}
                                        value={replyDraft}
                                        onChange={(e) => setReplyDraft(e.target.value)}
                                        placeholder={`Tulis balasan WhatsApp ke ${row.member_name || row.sender_phone}...`}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            kirimBalasanInbox(row.id);
                                          }
                                        }}
                                      />
                                      <TButton
                                        t={t}
                                        size="sm"
                                        variant="primary"
                                        disabled={sendingReply}
                                        onClick={() => kirimBalasanInbox(row.id)}
                                      >
                                        <Send size={12} /> {sendingReply ? "Mengirim..." : "Kirim"}
                                      </TButton>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </TCard>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
export default WhatsAppPage;
