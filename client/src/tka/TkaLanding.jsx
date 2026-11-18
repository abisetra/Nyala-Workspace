/**
 * Landing page (design system TKA) — menampilkan pratinjau dashboard OKR dari
 * data publik (agregat, tanpa data pribadi), lalu meminta login.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Target, TrendingUp, Wallet, CheckCircle2, LogIn, Lock, Mail, ShieldCheck, ArrowRight,
} from "lucide-react";
import { api } from "../api.js";
import { tkaTheme } from "./tokens.js";
import { TButton, TCard, TStatCard, TTag, TProgress, TInput } from "./kit.jsx";
import { TkaAreaChart, TkaDonut } from "./charts.jsx";

const hero = {
  maxWidth: 1180,
  margin: "0 auto",
  padding: "0 20px",
};

export default function TkaLanding({ onLoggedIn }) {
  const t = useMemo(() => tkaTheme("light"), []);
  const [ringkas, setRingkas] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getPublicOkrSummary()
      .catch(() => null)
      .then((d) => setRingkas(d));
  }, []);

  async function masuk(e) {
    e.preventDefault();
    setErr("");
    if (!email.trim() || !password) {
      setErr("Email dan password wajib diisi.");
      return;
    }
    try {
      setBusy(true);
      await api.login(email.trim(), password);
      if (onLoggedIn) onLoggedIn();
      else window.location.reload();
    } catch (e2) {
      const m = String(e2.message || "");
      setErr(
        m.includes("429") || /terlalu banyak/i.test(m)
          ? "Terlalu banyak percobaan. Coba lagi dalam beberapa menit."
          : "Email atau password salah."
      );
    } finally {
      setBusy(false);
    }
  }

  const dist = ringkas?.distribution || { tercapai: 0, sehat: 0, perlu: 0, berisiko: 0, kosong: 0 };
  const donut = [
    { label: "Tercapai", value: dist.tercapai, color: t.success },
    { label: "Sehat (≥85%)", value: dist.sehat, color: t.primary400 },
    { label: "Perlu perhatian", value: dist.perlu, color: t.coral },
    { label: "Berisiko (<60%)", value: dist.berisiko, color: t.danger },
    { label: "Belum diisi", value: dist.kosong, color: t.gray300 },
  ].filter((x) => x.value > 0);

  const tren = (ringkas?.topObjectives || []).map((o) => ({
    label: o.name.length > 14 ? o.name.slice(0, 14) + "…" : o.name,
    value: o.percent,
  }));

  return (
    <div style={{ minHeight: "100vh", background: t.page, fontFamily: t.font, color: t.text }}>
      {/* topbar */}
      <header style={{
        height: 64, display: "flex", alignItems: "center", gap: 12, padding: "0 24px",
        background: t.card, borderBottom: `1px solid ${t.border}`, position: "sticky", top: 0, zIndex: 20,
      }}>
        <span style={{
          width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center",
          background: `linear-gradient(140deg, ${t.accent}, ${t.primary400})`, color: t.onAccent,
          fontWeight: 900, fontSize: 15,
        }}>
          N
        </span>
        <span style={{ lineHeight: 1.1 }}>
          <span style={{ display: "block", fontSize: 16, fontWeight: 700, letterSpacing: "-.01em" }}>Nyala</span>
          <span style={{ display: "block", fontSize: 10.5, fontWeight: 500, color: t.textMuted, letterSpacing: ".02em", textTransform: "uppercase" }}>
            Workspace
          </span>
        </span>
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <TTag t={t} tone="brand">Design system TKA</TTag>
          <TButton
            t={t}
            variant="primary"
            icon={<LogIn size={14} />}
            onClick={() => document.getElementById("form-masuk")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
            Masuk
          </TButton>
        </span>
      </header>

      {/* hero + login */}
      <section style={{ ...hero, display: "grid", gridTemplateColumns: "minmax(0,1.15fr) minmax(340px,.85fr)", gap: 28, paddingTop: 48, paddingBottom: 20 }}>
        <div>
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999,
            background: t.accentSoft, color: t.accent, fontSize: 11.5, fontWeight: 700,
          }}>
            <ShieldCheck size={12} /> OKR &amp; Project Management
          </span>
          <h1 style={{ margin: "14px 0 0", fontSize: 40, lineHeight: 1.1, letterSpacing: "-.03em", fontWeight: 700 }}>
            Satu tempat untuk <span style={{ color: t.accent }}>OKR</span> dan
            <br /> pekerjaan tim Anda
          </h1>
          <p style={{ margin: "14px 0 0", fontSize: 15, lineHeight: 1.65, color: t.textSecondary, maxWidth: 520 }}>
            Pantau pencapaian objective &amp; key result, kelola workspace, task, dan komunikasi tim —
            dengan tampilan seragam mengikuti design system TKA.
          </p>

          <div style={{ display: "flex", gap: 10, marginTop: 22, flexWrap: "wrap" }}>
            <TButton
              t={t}
              variant="primary"
              icon={<LogIn size={15} />}
              onClick={() => document.getElementById("form-masuk")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
              Masuk ke workspace
            </TButton>
            <TButton
              t={t}
              icon={<ArrowRight size={15} />}
              onClick={() => document.getElementById("pratinjau")?.scrollIntoView({ behavior: "smooth" })}>
              Lihat pratinjau dashboard
            </TButton>
          </div>

          <div style={{ display: "flex", gap: 18, marginTop: 26, flexWrap: "wrap" }}>
            {[
              { icon: Target, label: "Objective & Key Result" },
              { icon: TrendingUp, label: "Monitoring progres" },
              { icon: Wallet, label: "Pencapaian revenue" },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <span key={f.label} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: t.textSecondary }}>
                  <Icon size={15} color={t.accent} /> {f.label}
                </span>
              );
            })}
          </div>
        </div>

        {/* kartu login */}
        <TCard t={t} style={{ alignSelf: "start" }}>
          <div style={{ padding: "18px 20px 0" }}>
            <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-.01em" }}>Masuk</div>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: t.textSecondary }}>
              Gunakan akun Nyalanesia Anda.
            </p>
          </div>

          <form id="form-masuk" onSubmit={masuk} style={{ padding: "16px 20px 20px", display: "grid", gap: 12 }}>
            <div>
              <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Email</span>
              <div style={{
                display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 12px",
                borderRadius: t.radius.md, border: `1px solid ${t.border}`, background: t.subtle,
              }}>
                <Mail size={15} color={t.textMuted} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@nyalanesia.id"
                  autoComplete="username"
                  style={{ flex: 1, border: 0, outline: "none", background: "transparent", color: t.text, fontSize: 13.5, fontFamily: t.font }}
                />
              </div>
            </div>

            <div>
              <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Password</span>
              <div style={{
                display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 12px",
                borderRadius: t.radius.md, border: `1px solid ${t.border}`, background: t.subtle,
              }}>
                <Lock size={15} color={t.textMuted} />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  style={{ flex: 1, border: 0, outline: "none", background: "transparent", color: t.text, fontSize: 13.5, fontFamily: t.font }}
                />
              </div>
            </div>

            {err && (
              <div style={{
                padding: "8px 10px", borderRadius: t.radius.sm, background: t.dangerSoft,
                color: t.danger, fontSize: 12, fontWeight: 600,
              }}>
                {err}
              </div>
            )}

            <TButton t={t} variant="primary" type="submit" disabled={busy} icon={<LogIn size={14} />} style={{ width: "100%", justifyContent: "center" }}>
              {busy ? "Memproses…" : "Masuk"}
            </TButton>

            <div style={{ fontSize: 11, color: t.textMuted, textAlign: "center" }}>
              Lupa password? Hubungi Helpdesk.
            </div>
          </form>
        </TCard>
      </section>

      {/* pratinjau dashboard */}
      <section id="pratinjau" style={{ ...hero, paddingBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: "-.01em" }}>
            Pratinjau Dashboard OKR
          </h2>
          <TTag t={t} tone="neutral">data agregat</TTag>
          <span style={{ marginLeft: "auto", fontSize: 12, color: t.textMuted }}>
            {ringkas?.period ? `Periode ${ringkas.period.name} ${ringkas.period.year}` : "Memuat…"}
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 14, marginBottom: 16 }}>
          <TStatCard t={t} label="Objective" value={ringkas?.objectives ?? "—"} foot="periode aktif" icon={<Target size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Key Result" value={ringkas?.keyResults ?? "—"} foot="seluruh objective" icon={<TrendingUp size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Rata-rata progres" value={ringkas?.average ?? "—"} suffix="%" foot="berbobot" icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Revenue periode" value={ringkas?.period?.revenue_target ? `Rp ${Math.round(ringkas.period.revenue_target / 1_000_000)} jt` : "—"} foot="pencapaian" icon={<Wallet size={30} strokeWidth={1.6} />} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.5fr) minmax(0,1fr)", gap: 16 }}>
          <TCard t={t}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${t.border}`, fontSize: 13, fontWeight: 700 }}>
              Progres objective tertinggi
            </div>
            <div style={{ padding: 16, display: "grid", gap: 14 }}>
              {tren.length === 0 && <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada data.</div>}
              {tren.map((o) => (
                <div key={o.label}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 5 }}>
                    <span style={{ color: t.text }}>{o.label}</span>
                    <b style={{ color: t.accent }}>{o.value}%</b>
                  </div>
                  <TProgress t={t} value={o.value} width="100%" height={7} />
                </div>
              ))}
            </div>
          </TCard>

          <TCard t={t}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${t.border}`, fontSize: 13, fontWeight: 700 }}>
              Sebaran status KR
            </div>
            <div style={{ padding: 16 }}>
              {donut.length ? (
                <TkaDonut t={t} segments={donut} centerValue={ringkas?.keyResults ?? 0} centerLabel="Key Result" />
              ) : (
                <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada key result.</div>
              )}
            </div>
          </TCard>
        </div>

        <p style={{ margin: "16px 0 0", fontSize: 11.5, color: t.textMuted }}>
          Pratinjau memakai ringkasan agregat (jumlah objective, key result, rata-rata progres, sebaran status).
          Data detail memerlukan login.
        </p>
      </section>

      <footer style={{ borderTop: `1px solid ${t.border}`, background: t.card }}>
        <div style={{ ...hero, padding: "16px 20px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 11.5, color: t.textMuted }}>
          <span>© {new Date().getFullYear()} Nyalanesia — Nyala Workspace</span>
          <span>Design system TKA · navy #11267d</span>
        </div>
      </footer>
    </div>
  );
}
