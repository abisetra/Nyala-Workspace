/**
 * Halaman /login — satu kartu melayang di tengah layar, terbagi dua panel
 * (kiri navy: brand + ringkasan fitur, kanan putih: form) mengikuti gaya baru.
 */
import React, { useMemo, useState } from "react";
import { LogIn, Mail, Lock, Eye, EyeOff, Check } from "lucide-react";
import { api } from "../api.js";
import { themeTokens } from "./tokens.js";
import { TButton } from "./kit.jsx";

export default function LoginPage({ onLoggedIn }) {
  const t = useMemo(() => themeTokens("light"), []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [lihat, setLihat] = useState(false);

  async function masuk(e) {
    e.preventDefault();
    setErr("");
    setInfo("");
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
    height: 46,
    padding: "0 13px",
    borderRadius: t.radius.md,
    border: `1px solid ${t.border}`,
    background: "#fff",
  };

  const fitur = [
    "Objective & key result tersimpan rapi dan terukur",
    "Dashboard untuk staff, manager, hingga helpdesk",
    "Workspace, task, lampiran, dan pesan tim",
  ];

  return (
    <div style={{
      minHeight: "100vh",
      display: "grid",
      placeItems: "center",
      padding: "32px 20px",
      fontFamily: t.font,
      background: "#f3f5f9",
    }}>
      <style>{`
        @media (max-width: 820px) {
          .login-card { grid-template-columns: 1fr !important; max-width: 440px !important; }
          .login-brand { display: none !important; }
        }
      `}</style>
      <div
        className="login-card"
        style={{
          width: "100%",
          maxWidth: 960,
          display: "grid",
          gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)",
          background: t.card,
          borderRadius: 22,
          overflow: "hidden",
          boxShadow: "0 24px 60px rgba(17,38,125,.16), 0 2px 8px rgba(17,38,125,.06)",
          border: "1px solid rgba(17,38,125,.06)",
        }}>
        {/* panel kiri */}
        <div className="login-brand" style={{
          position: "relative",
          padding: "36px 34px",
          background: "linear-gradient(150deg, #11267d 0%, #1d3aa0 55%, #3e5bd6 100%)",
          color: "#fff",
          display: "flex",
          flexDirection: "column",
          gap: 22,
          minHeight: 480,
          overflow: "hidden",
        }}>
          <div style={{
            position: "absolute", width: 340, height: 340, borderRadius: "50%",
            background: "rgba(255,255,255,.07)", right: -120, top: -110,
          }} />
          <div style={{
            position: "absolute", width: 220, height: 220, borderRadius: "50%",
            border: "1px solid rgba(255,255,255,.18)", right: 30, bottom: -70,
          }} />

          <div style={{ display: "flex", alignItems: "center", gap: 10, position: "relative" }}>
            <span style={{
              width: 38, height: 38, borderRadius: 11, display: "grid", placeItems: "center",
              background: "#fff",
            }}>
              <img
                src="/favicon-48.png"
                alt="Nyala Workspace"
                width={30}
                height={30}
                style={{ width: 30, height: 30, objectFit: "contain", display: "block" }}
              />
            </span>
            <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-.01em" }}>Nyala Workspace</span>
          </div>

          <h1 style={{
            position: "relative", margin: 0, fontSize: 25, lineHeight: 1.35,
            fontWeight: 700, letterSpacing: "-.02em", maxWidth: 360,
          }}>
            Satu platform untuk OKR dan pekerjaan tim yang rapi, terukur, dan bermakna.
          </h1>

          <div style={{ display: "grid", gap: 10, position: "relative" }}>
            {fitur.map((f) => (
              <div key={f} style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 12.5, lineHeight: 1.5, color: "rgba(255,255,255,.9)" }}>
                <span style={{
                  width: 17, height: 17, borderRadius: "50%", flex: "none", marginTop: 1,
                  background: "rgba(255,255,255,.18)", display: "grid", placeItems: "center",
                }}>
                  <Check size={11} />
                </span>
                {f}
              </div>
            ))}
          </div>

          <div style={{ marginTop: "auto", fontSize: 11.5, color: "rgba(255,255,255,.65)", position: "relative" }}>
            Nyalanesia · {new Date().getFullYear()}
          </div>
        </div>

        {/* panel kanan: form */}
        <div style={{ padding: "40px 38px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontSize: 12, color: t.textMuted }}>Selamat datang kembali</div>
          <div style={{ marginTop: 4, fontSize: 27, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
            Masuk
          </div>
          <p style={{ margin: "8px 0 20px", fontSize: 12.5, lineHeight: 1.6, color: t.textSecondary }}>
            Masuk dengan akun yang diberikan Nyalanesia.
          </p>

          <form onSubmit={masuk} style={{ display: "grid", gap: 14 }}>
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

            <div style={{ textAlign: "right", marginTop: -4 }}>
              <button
                type="button"
                onClick={() => { setErr(""); setInfo("Untuk reset password, hubungi Helpdesk Nyalanesia."); }}
                style={{
                  border: 0, background: "transparent", padding: 0, cursor: "pointer",
                  fontSize: 11.5, fontWeight: 600, color: t.accent, fontFamily: t.font,
                }}>
                Lupa password?
              </button>
            </div>

            {err && (
              <div style={{
                padding: "9px 11px", borderRadius: t.radius.sm, background: t.dangerSoft,
                color: t.danger, fontSize: 12, fontWeight: 600,
              }}>
                {err}
              </div>
            )}
            {info && (
              <div style={{
                padding: "9px 11px", borderRadius: t.radius.sm, background: t.accentSoft,
                color: t.accent, fontSize: 12, fontWeight: 600,
              }}>
                {info}
              </div>
            )}

            <TButton
              t={t}
              variant="primary"
              type="submit"
              disabled={busy}
              icon={<LogIn size={15} />}
              style={{ width: "100%", justifyContent: "center", height: 46, marginTop: 2 }}>
              {busy ? "Memproses…" : "Masuk"}
            </TButton>
          </form>

          <a
            href="/"
            style={{
              marginTop: 18, fontSize: 11.5, color: t.textMuted, textDecoration: "none",
              textAlign: "center", fontWeight: 600,
            }}>
            Lihat dashboard OKR publik
          </a>
        </div>
      </div>
    </div>
  );
}
