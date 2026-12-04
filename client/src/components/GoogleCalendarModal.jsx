/**
 * GoogleCalendarModal — Pengaturan & Sinkronisasi Google Calendar 2 Arah (1 Akun Terpusat):
 * - Calendar ID (default nyalanesia@gmail.com)
 * - Tempel langsung JSON Service Account Google (otomatis ekstrak client_email & private_key)
 * - Uji Koneksi, Sinkronkan Sekarang (2 arah), dan panduan setup 3 langkah
 */
import React, { useEffect, useState } from "react";
import { X, CheckCircle2, AlertCircle, Copy, Save, Plug, Calendar, Download, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { TButton, TInput, TTextarea } from "../ui/kit.jsx";
import { showConfirm, showError, showSuccess } from "../utils/alert.js";

function fmtTime(ms) {
  if (!ms) return "Belum pernah";
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function GoogleCalendarModal({ t, onClose, onSynced }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [purging, setPurging] = useState(false);
  const [config, setConfig] = useState(null);
  const [stats, setStats] = useState({ synced_agendas: 0 });
  const [jsonPaste, setJsonPaste] = useState("");
  const [testInfo, setTestInfo] = useState(null);

  const isDark = t.mode === "dark";

  async function muat() {
    try {
      setLoading(true);
      const res = await api.getGoogleCalendarConfig();
      setConfig(res.config);
      setStats(res.stats || { synced_agendas: 0 });
    } catch (err) {
      showError("Gagal memuat pengaturan Google Calendar: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    muat();
  }, []);

  async function simpan(e) {
    e?.preventDefault();
    if (!config) return;
    try {
      setSaving(true);
      const payload = {
        enabled: Boolean(config.enabled),
        calendar_id: config.calendar_id,
        sync_interval_minutes: config.sync_interval_minutes,
        default_scope: config.default_scope,
      };
      if (jsonPaste.trim()) {
        payload.service_account_json = jsonPaste.trim();
      } else {
        payload.service_account_email = config.service_account_email;
        payload.private_key = config.private_key;
      }
      const res = await api.saveGoogleCalendarConfig(payload);
      setConfig(res.config);
      setJsonPaste("");
      showSuccess("Pengaturan Google Calendar disimpan");
    } catch (err) {
      showError(err.message || "Gagal menyimpan pengaturan");
    } finally {
      setSaving(false);
    }
  }

  async function ujiKoneksi() {
    try {
      setTesting(true);
      setTestInfo(null);
      const res = await api.testGoogleCalendar();
      setTestInfo(res);
      showSuccess(`Terhubung ke kalender "${res.summary || res.calendar_id}" (${res.time_zone})`);
    } catch (err) {
      showError(err.message || "Gagal terhubung ke Google Calendar");
    } finally {
      setTesting(false);
    }
  }

  async function sinkronSekarang({ direction = "both", full = false } = {}) {
    try {
      setSyncing(true);
      const res = await api.syncGoogleCalendar({ direction, full });
      if (direction === "pull") {
        showSuccess(
          `Tarik data selesai: +${res.created || 0} agenda baru dari Google, ${res.updated || 0} diperbarui, ${res.deleted || 0} dihapus.`
        );
      } else {
        showSuccess(
          `Sinkron 2 arah selesai: +${res.created || 0} dari Google, ${res.updated || 0} diperbarui, ${res.deleted || 0} dihapus, ${res.pushed || 0} dikirim ke Google.`
        );
      }
      await muat();
      onSynced?.();
    } catch (err) {
      showError(err.message || "Gagal menyinkronkan Google Calendar");
    } finally {
      setSyncing(false);
    }
  }

  async function hapusAgendaSyncGoogle() {
    const ok = await showConfirm(
      `Hapus semua (${stats.synced_agendas}) agenda yang berasal dari sinkronisasi Google Calendar? Agenda yang dibuat manual di Nyala Workspace tidak akan terhapus.`,
      "Hapus Agenda Hasil Sync Google"
    );
    if (!ok || ok.isConfirmed === false) return;
    try {
      setPurging(true);
      const res = await api.deleteGoogleCalendarSyncedAgendas();
      showSuccess(`Berhasil menghapus ${res?.deleted || 0} agenda hasil sync Google`);
      await muat();
      onSynced?.();
    } catch (e) {
      showError("Gagal menghapus agenda hasil sync: " + e.message);
    } finally {
      setPurging(false);
    }
  }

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
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9990,
        background: "rgba(15,23,42,0.48)",
        display: "grid",
        placeItems: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 560,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: t.radius.lg || 14,
          background: t.card,
          border: `1px solid ${t.border}`,
          boxShadow: "0 24px 60px rgba(15,23,42,0.28)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: `1px solid ${t.border}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: t.accentSoft,
                color: t.accent,
                display: "grid",
                placeItems: "center",
              }}
            >
              <Calendar size={17} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>Integrasi Google Calendar (1 Arah)</div>
              <div style={{ fontSize: 11.5, color: t.textMuted }}>
                Google → Workspace · masuk ke Helpdesk dulu (tidak langsung dibagikan ke semua orang)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: 0,
              background: t.subtle,
              color: t.textSecondary,
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
          {loading || !config ? (
            <div style={{ padding: 28, textAlign: "center", color: t.textMuted, fontSize: 13 }}>
              Memuat pengaturan Google Calendar…
            </div>
          ) : (
            <form onSubmit={simpan} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Status & Toggle */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "11px 13px",
                  borderRadius: t.radius.md,
                  background: t.subtle,
                  border: `1px solid ${t.border}`,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: t.text }}>
                    Aktifkan Sinkronisasi 1 Arah (Google → Workspace)
                  </div>
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>
                    Tersinkron: <strong>{stats.synced_agendas}</strong> agenda · Terakhir: {fmtTime(config.last_sync_at)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, enabled: prev.enabled ? 0 : 1 }))}
                  style={toggleStyle(Boolean(config.enabled))}
                >
                  <span style={knobStyle} />
                </button>
              </div>

              {config.last_sync_status === "error" && config.last_sync_error && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: "9px 12px",
                    borderRadius: t.radius.sm,
                    background: isDark ? "rgba(239,68,68,0.12)" : "#FEF2F2",
                    border: `1px solid ${isDark ? "rgba(239,68,68,0.35)" : "#FECACA"}`,
                    color: isDark ? "#FCA5A5" : "#B91C1C",
                    fontSize: 12,
                  }}
                >
                  <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>Error sinkronisasi terakhir: {config.last_sync_error}</span>
                </div>
              )}

              {/* Calendar ID */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 130px", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Calendar ID (Email Akun Google)
                  </label>
                  <TInput
                    t={t}
                    value={config.calendar_id || ""}
                    onChange={(e) => setConfig((prev) => ({ ...prev, calendar_id: e.target.value }))}
                    placeholder="nyalanesia@gmail.com"
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Interval (menit)
                  </label>
                  <TInput
                    t={t}
                    type="number"
                    min={1}
                    max={60}
                    value={config.sync_interval_minutes ?? 2}
                    onChange={(e) => setConfig((prev) => ({ ...prev, sync_interval_minutes: Number(e.target.value) || 2 }))}
                  />
                </div>
              </div>

              {/* Service Account Email tersimpan */}
              {config.service_account_email && (
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                    Email Service Account (Bagikan kalender ke email ini)
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <TInput
                      t={t}
                      readOnly
                      value={config.service_account_email}
                      style={{ fontFamily: "monospace", fontSize: 11.5 }}
                    />
                    <TButton
                      t={t}
                      type="button"
                      size="sm"
                      variant="default"
                      onClick={() => {
                        navigator.clipboard?.writeText(config.service_account_email);
                        showSuccess("Email Service Account disalin");
                      }}
                    >
                      <Copy size={13} /> Salin
                    </TButton>
                  </div>
                </div>
              )}

              {/* Tempel JSON Service Account */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                  {config.has_private_key
                    ? "Ganti Kunci JSON Service Account (opsional — biarkan kosong jika tidak berubah)"
                    : "Tempel Isi File JSON Service Account Google"}
                </label>
                <TTextarea
                  t={t}
                  rows={4}
                  value={jsonPaste}
                  onChange={(e) => setJsonPaste(e.target.value)}
                  placeholder='{"type": "service_account", "client_email": "...@....iam.gserviceaccount.com", "private_key": "-----BEGIN PRIVATE KEY-----\n..."}'
                  style={{ fontFamily: "monospace", fontSize: 11.5 }}
                />
                {config.has_private_key && !jsonPaste && (
                  <div style={{ fontSize: 11.5, color: "#15803D", marginTop: 4, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <CheckCircle2 size={12} /> Kunci privat Service Account sudah tersimpan aman di server.
                  </div>
                )}
              </div>

              {/* Panduan singkat 3 langkah */}
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: t.radius.sm,
                  background: t.subtle,
                  border: `1px solid ${t.border}`,
                  fontSize: 11.5,
                  color: t.textSecondary,
                  lineHeight: 1.55,
                }}
              >
                <div style={{ fontWeight: 700, color: t.text, marginBottom: 4 }}>Cara Setup (2 Menit):</div>
                1. Buka <strong>Google Cloud Console</strong> → aktifkan <strong>Google Calendar API</strong> → buat <strong>Service Account</strong> lalu unduh kunci <strong>JSON</strong>.<br />
                2. Tempel isi file JSON di atas lalu klik <strong>Simpan</strong>.<br />
                3. Buka <strong>Google Calendar ({config.calendar_id || "nyalanesia@gmail.com"})</strong> → <em>Settings &amp; sharing</em> → <em>Share with specific people</em> → tambahkan email Service Account dengan izin <strong>Make changes to events</strong>.
              </div>

              {testInfo && (
                <div
                  style={{
                    padding: "9px 12px",
                    borderRadius: t.radius.sm,
                    background: isDark ? "rgba(34,197,94,0.12)" : "#F0FDF4",
                    border: `1px solid ${isDark ? "rgba(34,197,94,0.35)" : "#BBF7D0"}`,
                    color: isDark ? "#86EFAC" : "#15803D",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  ✅ Terhubung ke kalender "{testInfo.summary}" ({testInfo.time_zone})
                </div>
              )}

              {/* Footer Actions */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, paddingTop: 6, borderTop: `1px solid ${t.border}` }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <TButton
                    t={t}
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={testing || !config.has_private_key}
                    onClick={ujiKoneksi}
                  >
                    <Plug size={13} /> {testing ? "Menguji…" : "Uji Koneksi"}
                  </TButton>
                  <TButton
                    t={t}
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={syncing || !config.has_private_key}
                    onClick={() => sinkronSekarang({ direction: "pull", full: true })}
                    title="Tarik acara dari Google Calendar ke daftar Helpdesk (1 arah, tidak otomatis dibagikan ke semua orang)"
                  >
                    <Download size={13} /> {syncing ? "Menarik…" : "Tarik dari Google"}
                  </TButton>
                  {stats.synced_agendas > 0 && (
                    <TButton
                      t={t}
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={purging}
                      onClick={hapusAgendaSyncGoogle}
                      title="Hapus semua agenda yang ditarik dari Google Calendar"
                    >
                      <Trash2 size={13} /> {purging ? "Menghapus…" : `Hapus Sync (${stats.synced_agendas})`}
                    </TButton>
                  )}
                </div>
                <TButton t={t} type="submit" size="sm" variant="primary" disabled={saving}>
                  <Save size={13} /> {saving ? "Menyimpan…" : "Simpan"}
                </TButton>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default GoogleCalendarModal;
