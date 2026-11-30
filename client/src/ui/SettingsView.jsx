/**
 * Pengaturan lengkap versi design system internal.
 *
 * Tab ringan (Profil, Tampilan, Notifikasi, Threshold) dibuat ulang dengan
 * komponen kit. Tab berat (Periode OKR, Konfigurasi Sistem, Master OKR, Tim)
 * memakai komponen yang sudah ada agar seluruh fungsi tetap tersedia di dalam
 * shell baru — komponen itu memakai token tema, jadi warnanya ikut palet global.
 */
import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { User, Bell, Calendar, Sliders, Target, Users, Gauge, Database, Shield, ShieldCheck, Save } from "lucide-react";
import { api } from "../api.js";
import { boleh } from "../lib/izin.js";

import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { TButton, TCard, TInput, TTag, TEmpty, TAvatar } from "./kit.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";

const OkrPeriodSettings = lazy(() =>
  import("../components/OkrPeriodSettings.jsx").then((m) => ({ default: m.OkrPeriodSettings }))
);
const SystemConfigEditor = lazy(() =>
  import("../components/SystemConfigEditor.jsx").then((m) => ({ default: m.SystemConfigEditor }))
);
const MasterOKRYearlyPage = lazy(() =>
  import("../pages/MasterOKRYearlyPage.jsx").then((m) => ({ default: m.MasterOKRYearlyPage }))
);
const MasterOKRPage = lazy(() =>
  import("../pages/MasterOKRPage.jsx").then((m) => ({ default: m.MasterOKRPage }))
);
const TeamPage = lazy(() =>
  import("../pages/TeamPage.jsx").then((m) => ({ default: m.TeamPage }))
);

const JENIS = [
  { id: "profil", label: "Profil", icon: User },
  { id: "notifikasi", label: "Notifikasi", icon: Bell },
  // Tab admin mengikuti izin di Level & Hak Akses (sama dengan penjaga API-nya).
  // hr: true = anggota bertanda HR selalu boleh.
  { id: "periode", label: "Periode OKR", icon: Calendar, izin: ["okr_monthly.edit"], hr: true },
  { id: "konfigurasi", label: "Konfigurasi Sistem", icon: Sliders, izin: ["settings.edit"] },
  { id: "tahunan", label: "Master OKR Tahunan", icon: Target, izin: ["okr_yearly.edit"], hr: true },
  { id: "bulanan", label: "Master OKR Bulanan", icon: Target, izin: ["okr_monthly.edit", "master_okr.edit"], hr: true },
  { id: "tim", label: "Anggota & Tim", icon: Users, izin: ["team.edit"], hr: true },
  { id: "threshold", label: "Threshold Performa", icon: Gauge, izin: ["settings.edit"] },
  { id: "data", label: "Data & Privasi", icon: Database, izin: ["data_privacy.view"] },
  { id: "keamanan", label: "Keamanan", icon: Shield },
];


// Alias tab lama (dipakai tautan pada tampilan klasik) -> id tab baru.
const ALIAS_TAB = {
  okr_period: "periode",
  periode_okr: "periode",
  okr_yearly: "tahunan",
  master_tahunan: "tahunan",
  okr_monthly: "bulanan",
  master_bulanan: "bulanan",
  system_config: "konfigurasi",
  konfigurasi_sistem: "konfigurasi",
  members: "tim",
  anggota: "tim",
  thresholds: "threshold",
  threshold_performa: "threshold",
  privacy: "data",
  privasi: "data",
  notif: "notifikasi",
  profile: "profil",
  security: "keamanan",
  keamanan_akun: "keamanan",
};

/* --------------------------------------------------------------------- data */
function DataTab({ t, currentUser }) {
  const [busy, setBusy] = useState("");
  const [anggota, setAnggota] = useState([]);
  const [pilihUser, setPilihUser] = useState("");

  useEffect(() => {
    api
      .members()
      .then((d) => setAnggota(Array.isArray(d) ? d : d?.members || []))
      .catch(() => setAnggota([]));
  }, []);

  /** Unduh blob dari endpoint (butuh cookie sesi). */
  async function unduh(url, namaBerkas) {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) throw new Error("Permintaan gagal (" + res.status + ")");
    const blob = await res.blob();
    const tautan = document.createElement("a");
    tautan.href = window.URL.createObjectURL(blob);
    tautan.download = namaBerkas;
    document.body.appendChild(tautan);
    tautan.click();
    tautan.remove();
    window.URL.revokeObjectURL(tautan.href);
  }

  async function backup() {
    const ok = await showConfirm("Unduh backup database SQLite lengkap sekarang?");
    if (!ok.isConfirmed) return;
    try {
      setBusy("backup");
      const tanggal = new Date().toISOString().slice(0, 10);
      await unduh("/api/admin/backup-database", "nyalaos-backup-" + tanggal + ".sqlite");
      showSuccess("Backup database diunduh");
    } catch (e) {
      showError("Gagal backup: " + e.message);
    } finally {
      setBusy("");
    }
  }

  async function impor(e) {
    const berkas = e.target.files?.[0];
    if (!berkas) return;
    const ok = await showConfirm(
      "Import akan MENGGANTI seluruh data yang ada. Backup otomatis dibuat sebelum import dan server dimulai ulang. Lanjutkan?"
    );
    if (!ok.isConfirmed) {
      e.target.value = "";
      return;
    }
    try {
      setBusy("impor");
      const data = new FormData();
      data.append("database", berkas);
      const res = await fetch("/api/admin/restore-database", {
        method: "POST",
        credentials: "include",
        body: data,
      });
      const hasil = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(hasil.error || "Server menolak berkas (" + res.status + ")");
      showSuccess("Database tervalidasi. Server dimulai ulang; halaman dimuat ulang otomatis.");
      setTimeout(() => window.location.reload(), 6000);
    } catch (err) {
      showError("Gagal import: " + err.message);
    } finally {
      setBusy("");
      e.target.value = "";
    }
  }

  async function ekspor(userId) {
    const pesan = userId ? "Export data untuk anggota terpilih?" : "Export SEMUA data sistem (JSON)?";
    const ok = await showConfirm(pesan);
    if (!ok.isConfirmed) return;
    try {
      setBusy(userId ? "user" : "semua");
      const url = userId ? "/api/admin/export-data?user_id=" + encodeURIComponent(userId) : "/api/admin/export-data";
      const tanggal = new Date().toISOString().slice(0, 10);
      await unduh(url, (userId ? "nyala-data-" : "nyala-semua-data-") + tanggal + ".json");
      showSuccess("Export selesai diunduh");
    } catch (e) {
      showError("Gagal export: " + e.message);
    } finally {
      setBusy("");
    }
  }

  const kartu = {
    padding: 16, display: "grid", gap: 10,
  };

  return (
    <div style={{ padding: 18, display: "grid", gap: 14, maxWidth: 760 }}>
      <TCard t={t}>
        <div style={{ ...kartu }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Backup database</div>
            <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
              Unduh file SQLite lengkap sebagai cadangan.
            </div>
          </div>
          <div>
            <TButton t={t} icon={<Database size={14} />} onClick={backup} disabled={!!busy}>
              {busy === "backup" ? "Memproses…" : "Backup database"}
            </TButton>
          </div>
        </div>
      </TCard>

      <TCard t={t}>
        <div style={{ ...kartu }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Import database</div>
            <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
              Memulihkan dari berkas .sqlite. Seluruh data saat ini akan diganti; backup otomatis
              dibuat lebih dahulu dan server dimulai ulang.
            </div>
          </div>
          <input
            type="file"
            accept=".sqlite,.db"
            onChange={impor}
            disabled={!!busy}
            style={{ fontSize: 12, color: t.text }}
          />
        </div>
      </TCard>

      <TCard t={t}>
        <div style={{ ...kartu }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Export data (JSON)</div>
            <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>
              Seluruh data sistem atau hanya data satu anggota.
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <TButton t={t} onClick={() => ekspor(null)} disabled={!!busy}>
              {busy === "semua" ? "Memproses…" : "Export semua data"}
            </TButton>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <FormDropdown
              value={pilihUser}
              onChange={setPilihUser}
              searchable
              placeholder="Pilih anggota…"
              style={{ width: 240, height: 38 }}
              options={[
                { value: "", label: "Pilih anggota…" },
                ...anggota.map((m) => ({ value: m.id, label: m.name, user: m })),
              ]}
            />
            <TButton t={t} onClick={() => ekspor(pilihUser)} disabled={!!busy || !pilihUser}>
              {busy === "user" ? "Memproses…" : "Export anggota"}
            </TButton>
          </div>

          <div style={{
            padding: "9px 11px", borderRadius: t.radius.sm, background: t.subtle,
            border: `1px solid ${t.border}`, fontSize: 11.5, color: t.textSecondary, lineHeight: 1.6,
          }}>
            Data pribadi hanya diunduh atas permintaan pemilik data atau helpdesk. Simpan berkas
            hasil export di tempat yang aman.
          </div>
        </div>
      </TCard>
    </div>
  );
}

/* ------------------------------------------------------------------ keamanan */
function KeamananTab({ t, currentUser }) {
  const [form, setForm] = useState({ lama: "", baru: "", konfirmasi: "" });
  const [busy, setBusy] = useState(false);
  const [lihat, setLihat] = useState(false);

  async function simpan() {
    if (!form.lama || !form.baru || !form.konfirmasi) {
      showError("Semua kolom password harus diisi");
      return;
    }
    if (form.baru !== form.konfirmasi) {
      showError("Password baru dan konfirmasi tidak cocok");
      return;
    }
    if (form.baru.length < 6) {
      showError("Password baru minimal 6 karakter");
      return;
    }
    try {
      setBusy(true);
      await api.changePassword({ old_password: form.lama, new_password: form.baru });
      showSuccess("Password berhasil diubah");
      setForm({ lama: "", baru: "", konfirmasi: "" });
    } catch (e) {
      showError("Gagal mengubah password: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  const peramban = (() => {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    if (ua.includes("Edg/")) return "Microsoft Edge";
    if (ua.includes("Chrome/")) return "Chrome";
    if (ua.includes("Safari/")) return "Safari";
    if (ua.includes("Firefox/")) return "Firefox";
    return "Peramban";
  })();

  return (
    <div style={{ padding: 18, display: "grid", gap: 14, maxWidth: 720 }}>
      <TCard t={t}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
          <Shield size={15} color={t.accent} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Keamanan akun</span>
        </div>

        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <TInput
            t={t}
            label="Password lama"
            type={lihat ? "text" : "password"}
            value={form.lama}
            onChange={(e) => setForm((p) => ({ ...p, lama: e.target.value }))}
          />
          <TInput
            t={t}
            label="Password baru"
            type={lihat ? "text" : "password"}
            value={form.baru}
            onChange={(e) => setForm((p) => ({ ...p, baru: e.target.value }))}
          />
          <TInput
            t={t}
            label="Konfirmasi password baru"
            type={lihat ? "text" : "password"}
            value={form.konfirmasi}
            onChange={(e) => setForm((p) => ({ ...p, konfirmasi: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter") simpan();
            }}
          />

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: t.textSecondary, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={lihat}
              onChange={(e) => setLihat(e.target.checked)}
              style={{ width: 15, height: 15, accentColor: t.accent }}
            />
            Tampilkan password
          </label>

          <div>
            <TButton t={t} variant="primary" icon={<ShieldCheck size={14} />} onClick={simpan} disabled={busy}>
              {busy ? "Menyimpan…" : "Ubah password"}
            </TButton>
          </div>
        </div>
      </TCard>

      <TCard t={t}>
        <div style={{ padding: 16, display: "grid", gap: 8 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Sesi saat ini</div>
          <div style={{
            display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
            borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}`,
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: t.text }}>
                {currentUser?.name || "Akun ini"} · {peramban}
              </div>
              <div style={{ fontSize: 11.5, color: t.textMuted }}>
                Perangkat ini sedang masuk ke Nyala Workspace
              </div>
            </div>
            <TTag t={t} tone="success">Aktif</TTag>
          </div>
          <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.6, color: t.textSecondary }}>
            Selalu keluar dari akun setelah memakai perangkat bersama. Bila mencurigai aktivitas
            tidak dikenal, ubah password lalu hubungi helpdesk.
          </p>
        </div>
      </TCard>
    </div>
  );
}

export default function SettingsView({ t, currentUser }) {
  const admin = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");
  // HR: boleh mengelola periode OKR, master OKR tahunan, dan bulanan.
  const hr = admin || Number(currentUser?.is_hr) === 1;

  const terlihat = useMemo(
    () =>
      JENIS.filter((j) => {
        if (!j.izin) return true; // profil, notifikasi, keamanan: milik semua orang
        if (admin) return true;
        if (j.hr && hr) return true;
        return j.izin.some((i) => boleh(currentUser, i)); // plotting Level & Hak Akses
      }),
    [admin, hr, currentUser]
  );

  const [tab, setTab] = useState(() => {
    const mentah = String(window.location.hash || "").replace("#", "").split(":")[1];
    const h = ALIAS_TAB[mentah] || mentah;
    return terlihat.some((j) => j.id === h) ? h : "profil";
  });

  useEffect(() => {
    const target = `#settings:${tab}`;
    if (window.location.hash !== target) window.location.hash = target;
  }, [tab]);

  // Ikuti perubahan hash dari luar (mis. tombol "Kelola Periode" di Master OKR
  // atau tautan lama seperti #settings:okr_period).
  useEffect(() => {
    const onHash = () => {
      const mentah = String(window.location.hash || "").replace("#", "").split(":")[1];
      const h = ALIAS_TAB[mentah] || mentah;
      if (h && terlihat.some((j) => j.id === h)) setTab(h);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [terlihat]);

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)]">
      {/* sub-navigasi: rail vertikal di desktop, strip geser horizontal di HP */}
      <div
        className="flex gap-2 overflow-x-auto border-b self-start lg:block lg:gap-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:self-stretch"
        style={{
          borderColor: t.border, background: t.card, padding: 12,
          WebkitOverflowScrolling: "touch",
        }}>
        <div className="hidden lg:block" style={{ padding: "6px 10px 10px", fontSize: 15, fontWeight: 700, color: t.text }}>Pengaturan</div>
        {terlihat.map((j) => {
          const on = tab === j.id;
          const Icon = j.icon;
          return (
            <button
              key={j.id}
              onClick={() => setTab(j.id)}
              className="shrink-0 whitespace-nowrap lg:w-full"
              style={{
                display: "flex", alignItems: "center", gap: 9, height: 38,
                padding: "0 12px", margin: "2px 0", borderRadius: t.radius.sm, border: 0,
                cursor: "pointer", textAlign: "left", fontFamily: t.font, fontSize: 13,
                background: on ? t.accentSoft : "transparent",
                color: on ? t.accent : t.textSecondary,
                fontWeight: on ? 700 : 500,
              }}>
              <Icon size={16} style={{ color: on ? t.accent : t.gray500 }} />
              {j.label}
            </button>
          );
        })}
      </div>

      {/* isi */}
      <div style={{ overflowY: "auto", minWidth: 0 }}>
        {tab === "profil" && <ProfilTab t={t} currentUser={currentUser} />}
        {tab === "notifikasi" && <NotifikasiTab t={t} currentUser={currentUser} />}
        {tab === "threshold" && <ThresholdTab t={t} />}

        {["periode", "konfigurasi", "tahunan", "bulanan", "tim"].includes(tab) && (
          <div style={{ padding: "16px 18px" }}>
            <Suspense fallback={<div style={{ fontSize: 12.5, color: t.textMuted }}>Memuat…</div>}>
              {tab === "periode" && <OkrPeriodSettings currentUser={currentUser} />}
              {tab === "konfigurasi" && <SystemConfigEditor />}
              {tab === "tahunan" && <MasterOKRYearlyPage currentUser={currentUser} />}
              {tab === "bulanan" && <MasterOKRPage currentUser={currentUser} />}
              {tab === "tim" && <TeamPage currentUser={currentUser} />}
            </Suspense>
          </div>
        )}

        {tab === "keamanan" && <KeamananTab t={t} currentUser={currentUser} />}

        {tab === "data" && <DataTab t={t} currentUser={currentUser} />}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- profil */
function ProfilTab({ t, currentUser }) {
  const [form, setForm] = useState({
    name: currentUser?.name || "",
    short: currentUser?.short || "",
    email: currentUser?.email || "",
  });
  const [busy, setBusy] = useState(false);

  async function simpan() {
    try {
      setBusy(true);
      await api.updateProfile({ name: form.name, short: form.short });
      showSuccess("Profil disimpan");
    } catch (e) {
      showError("Gagal menyimpan profil: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: 18, display: "grid", gap: 14, maxWidth: 720 }}>
      <TCard t={t}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
          <User size={15} color={t.accent} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Profil</span>
        </div>
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <TAvatar t={t} name={form.name || "?"} size={44} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: t.text }}>{form.name || "-"}</div>
              <div style={{ fontSize: 11.5, color: t.textMuted }}>
                @{form.short || "-"} · {currentUser?.level || currentUser?.role || "Staff"}
              </div>
            </div>
          </div>
          <TInput t={t} label="Nama lengkap" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TInput t={t} label="Nama singkat" value={form.short} onChange={(e) => setForm({ ...form, short: e.target.value })} />
          <TInput t={t} label="Email" value={form.email} disabled style={{ opacity: 0.7 }} />
          <div>
            <TButton t={t} variant="primary" icon={<Save size={14} />} onClick={simpan} disabled={busy || !form.name.trim()}>
              Simpan
            </TButton>
          </div>
        </div>
      </TCard>
    </div>
  );
}

/* ---------------------------------------------------------------- notifikasi */
function NotifikasiTab({ t, currentUser }) {
  // Server menyimpan preferensi sebagai daftar hari (comma separated).
  const awal = (() => {
    const mentah = currentUser?.notif_deadline_days;
    if (typeof mentah === "string" && mentah.trim()) {
      return mentah
        .split(",")
        .map((x) => parseInt(x, 10))
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
    }
    return [1, 3, 7];
  })();

  const PILIHAN = [1, 2, 3, 5, 7, 14];
  const [hari, setHari] = useState(awal);
  const [busy, setBusy] = useState(false);

  const alih = (d) =>
    setHari((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort((a, b) => a - b)));

  async function simpan() {
    try {
      setBusy(true);
      await api.updateNotificationSettings({ deadline_days: hari });
      showSuccess("Preferensi notifikasi disimpan");
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: 18, display: "grid", gap: 14, maxWidth: 720 }}>
      <TCard t={t}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
          <Bell size={15} color={t.accent} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Notifikasi</span>
        </div>

        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: t.text }}>Pengingat tenggat task</div>
            <div style={{ marginTop: 3, fontSize: 11.5, color: t.textMuted, lineHeight: 1.5 }}>
              Kirim notifikasi sekian hari sebelum tenggat. Pilih lebih dari satu bila perlu.
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {PILIHAN.map((d) => {
              const on = hari.includes(d);
              return (
                <button
                  key={d}
                  onClick={() => alih(d)}
                  style={{
                    height: 32, padding: "0 12px", borderRadius: 999, cursor: "pointer",
                    fontFamily: t.font, fontSize: 12, fontWeight: 600,
                    border: `1px solid ${on ? t.accent : t.border}`,
                    background: on ? t.accentSoft : t.card,
                    color: on ? t.accent : t.textSecondary,
                  }}>
                  H-{d}
                </button>
              );
            })}
          </div>

          <div style={{
            padding: "9px 11px", borderRadius: t.radius.sm, background: t.subtle,
            border: `1px solid ${t.border}`, fontSize: 11.5, color: t.textSecondary,
          }}>
            {hari.length
              ? `Pengingat dikirim pada ${hari.map((d) => `H-${d}`).join(", ")} sebelum tenggat.`
              : "Tidak ada pengingat yang dipilih — notifikasi tenggat tidak akan dikirim."}
          </div>

          <div>
            <TButton t={t} variant="primary" icon={<Save size={14} />} onClick={simpan} disabled={busy}>
              {busy ? "Menyimpan…" : "Simpan"}
            </TButton>
          </div>
        </div>
      </TCard>

      <TCard t={t}>
        <div style={{ padding: 16, display: "grid", gap: 8 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text }}>Notifikasi otomatis</div>
          <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.6, color: t.textSecondary }}>
            Notifikasi task yang di-assign ke Anda, penugasan Key Result, pesan langsung, dan
            pengingat periode OKR dikirim otomatis oleh sistem — tidak perlu diatur di sini.
            Riwayatnya bisa dilihat pada ikon lonceng di header.
          </p>
        </div>
      </TCard>
    </div>
  );
}

/* ----------------------------------------------------------------- threshold */
function ThresholdTab({ t }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.getThresholds();
        setRows(Array.isArray(data) ? data : []);
      } catch (e) {
        showError("Gagal memuat threshold: " + e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function simpan(row) {
    try {
      setBusy(row.id);
      await api.updateThreshold(row.id, {
        label: row.label,
        min_percent: Number(row.min_percent),
        max_percent: Number(row.max_percent),
        color: row.color,
        consequence: row.consequence || "",
      });
      showSuccess("Threshold disimpan");
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <div style={{ padding: 18, fontSize: 12.5, color: t.textMuted }}>Memuat…</div>;

  return (
    <div style={{ padding: 18, display: "grid", gap: 12, maxWidth: 980 }}>
      <TCard t={t}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
          <Gauge size={15} color={t.accent} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Threshold Performa</span>
          <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{rows.length} tingkat</span>
        </div>
        <div style={{ padding: 16, display: "grid", gap: 10 }}>
          {rows.length > 0 && (
            <div style={{
              display: "grid", gridTemplateColumns: "160px 76px 76px 1fr 48px 92px", gap: 8,
              fontSize: 11, fontWeight: 700, color: t.textMuted, paddingBottom: 4,
            }}>
              <span>Label</span>
              <span>Min %</span>
              <span>Max %</span>
              <span>Konsekuensi / Tindak Lanjut</span>
              <span>Warna</span>
              <span></span>
            </div>
          )}
          {rows.length === 0 && <TEmpty t={t} title="Belum ada threshold" />}
          {rows.map((row, i) => (
            <div key={row.id} style={{
              display: "grid", gridTemplateColumns: "160px 76px 76px 1fr 48px 92px", gap: 8, alignItems: "center",
              paddingBottom: 10, borderBottom: i < rows.length - 1 ? `1px solid ${t.border}` : "none",
            }}>
              <input
                value={row.label}
                onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, label: e.target.value } : r)))}
                style={{
                  height: 34, padding: "0 10px", borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                  background: t.subtle, color: t.text, fontSize: 12.5, fontFamily: t.font, outline: "none",
                }}
              />
              <input
                type="number"
                value={row.min_percent}
                onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, min_percent: e.target.value } : r)))}
                style={{
                  height: 34, padding: "0 8px", borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                  background: t.subtle, color: t.text, fontSize: 12.5, fontFamily: t.font, outline: "none",
                }}
              />
              <input
                type="number"
                value={row.max_percent}
                onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, max_percent: e.target.value } : r)))}
                style={{
                  height: 34, padding: "0 8px", borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                  background: t.subtle, color: t.text, fontSize: 12.5, fontFamily: t.font, outline: "none",
                }}
              />
              <input
                value={row.consequence || ""}
                placeholder="Mis. SP1 + TP Tidak Cair, Merchandise…"
                onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, consequence: e.target.value } : r)))}
                style={{
                  height: 34, padding: "0 10px", borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                  background: t.subtle, color: t.text, fontSize: 12.5, fontFamily: t.font, outline: "none",
                }}
              />
              <input
                type="color"
                value={row.color || "#11267d"}
                onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, color: e.target.value } : r)))}
                style={{ width: 40, height: 34, border: `1px solid ${t.border}`, borderRadius: t.radius.sm, background: t.card }}
              />
              <TButton t={t} size="sm" onClick={() => simpan(row)} disabled={busy === row.id}>Simpan</TButton>
            </div>
          ))}
          <p style={{ margin: 0, fontSize: 11, color: t.textMuted }}>
            Rentang dipakai untuk menentukan status performa, dan <strong>Konsekuensi / Tindak Lanjut</strong> otomatis tampil di Tugas Saya serta Profil Karyawan.
          </p>
        </div>
      </TCard>
    </div>
  );
}
