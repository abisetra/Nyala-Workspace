/**
 * Halaman /login — floating card di tengah layar, gaya design system TKA.
 */
import React, { useMemo, useState } from "react";
import { LogIn, Mail, Lock, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { api } from "../api.js";
import { tkaTheme } from "./tokens.js";
import { TButton } from "./kit.jsx";

export default function TkaLogin({ onLoggedIn }) {
  const t = useMemo(() => tkaTheme("light"), []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [lihat, setLihat] = useState(false);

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
      else window.location.href = "/";
    } catch (e2) {
      const m = String(e2.message || "");
      setErr(
        m.includes("429") || /terlalu banyak/i.test(m)
          ? "Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit."
          : "Email atau password salah."
      );
    } finally {
      setBusy(false);
    }
  }

  const field = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    height: 44,
    padding: "0 12px",
    borderRadius: t.radius.md,
    border: `1px solid ${t.border}`,
    background: t.subtle,
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        position: "relative",
        display: "grid",
        placeItems: "center",
        padding: "32px 20px",
        fontFamily: t.font,
        background: `radial-gradient(1000px 520px at 50% -12%, ${t.primary100} 0%, ${t.page} 58%)`,
        overflow: "hidden",
      }}>
      {/* dekorasi lingkaran halus */}
      <div style={{
        position: "absolute", width: 520, height: 520, borderRadius: "50%",
        border: `1px solid ${t.primary200}`, opacity: 0.55, top: -220, left: "50%",
        transform: "translateX(-50%)", pointerEvents: "none",
      }} />
      <div style={{
        position: "absolute", width: 760, height: 760, borderRadius: "50%",
        border: `1px solid ${t.border}`, opacity: 0.6, top: -320, left: "50%",
        transform: "translateX(-50%)", pointerEvents: "none",
      }} />

      <div style={{ position: "relative", width: "100%", maxWidth: 404 }}>
        {/* brand di atas kartu */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 18 }}>
          <span style={{
            width: 44, height: 44, borderRadius: 13, display: "grid", placeItems: "center",
            background: `linear-gradient(140deg, ${t.accent}, ${t.primary400})`, color: t.onAccent,
            fontWeight: 900, fontSize: 19, boxShadow: t.shadow.card,
          }}>
            N
          </span>
          <div style={{ marginTop: 10, fontSize: 15, fontWeight: 700, letterSpacing: "-.01em", color: t.text }}>
            Nyala Workspace
          </div>
          <div style={{ fontSize: 11, color: t.textMuted, letterSpacing: ".06em", textTransform: "uppercase" }}>
            Design system TKA
          </div>
        </div>

        {/* floating card */}
        <div style={{
          background: t.card,
          border: `1px solid ${t.border}`,
          borderRadius: t.radius.lg,
          boxShadow: t.shadow.pop,
          padding: 26,
        }}>
          <div style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>Masuk</div>
          <p style={{ margin: "6px 0 18px", fontSize: 12.5, color: t.textSecondary }}>
            Gunakan akun Nyalanesia Anda untuk melanjutkan.
          </p>

          <form onSubmit={masuk} style={{ display: "grid", gap: 13 }}>
            <label style={{ display: "block" }}>
              <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Email</span>
              <span style={field}>
                <Mail size={15} color={t.textMuted} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@nyalanesia.id"
                  autoComplete="username"
                  autoFocus
                  style={{ flex: 1, border: 0, outline: "none", background: "transparent", color: t.text, fontSize: 13.5, fontFamily: t.font }}
                />
              </span>
            </label>

            <label style={{ display: "block" }}>
              <span style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Password</span>
              <span style={field}>
                <Lock size={15} color={t.textMuted} />
                <input
                  type={lihat ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  style={{ flex: 1, border: 0, outline: "none", background: "transparent", color: t.text, fontSize: 13.5, fontFamily: t.font }}
                />
                <button
                  type="button"
                  onClick={() => setLihat((v) => !v)}
                  title={lihat ? "Sembunyikan" : "Lihat password"}
                  style={{ border: 0, background: "transparent", cursor: "pointer", color: t.textMuted, display: "flex" }}>
                  {lihat ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </span>
            </label>

            {err && (
              <div style={{
                padding: "9px 11px", borderRadius: t.radius.sm, background: t.dangerSoft,
                color: t.danger, fontSize: 12, fontWeight: 600,
              }}>
                {err}
              </div>
            )}

            <TButton
              t={t}
              variant="primary"
              type="submit"
              disabled={busy}
              icon={<LogIn size={15} />}
              style={{ width: "100%", justifyContent: "center", height: 42 }}>
              {busy ? "Memproses…" : "Masuk"}
            </TButton>
          </form>

          <div style={{
            marginTop: 16, paddingTop: 14, borderTop: `1px solid ${t.border}`,
            fontSize: 11.5, color: t.textMuted, textAlign: "center", lineHeight: 1.6,
          }}>
            Lupa password atau belum punya akses? Hubungi <b>Helpdesk</b>.
          </div>
        </div>

        <div style={{ marginTop: 14, textAlign: "center" }}>
          <a
            href="/"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12,
              color: t.textSecondary, textDecoration: "none", fontWeight: 600,
            }}>
            <ArrowLeft size={13} /> Kembali ke dashboard OKR
          </a>
        </div>
      </div>
    </div>
  );
}
