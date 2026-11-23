/**
 * Akar aplikasi: memeriksa sesi lalu memilih satu dari empat tampilan.
 *
 *   /login                       → LoginPage
 *   ?cetak=1#raport-okr          → kartu raport OKR saja (dicetak Chromium di
 *                                  server; lihat server/services/okr-raport.js)
 *   belum login                  → PublicDashboard
 *   sudah login                  → AppShell (satu-satunya shell sejak 2.4.0)
 *
 * Shell "klasik" lama (sidebar, topbar, polling notifikasi sendiri) dihapus di
 * 2.4.0; seluruh navigasi, notifikasi, dan DM kini milik AppShell/Shell.
 */
import React, { Suspense, lazy, useEffect, useState } from "react";
import { api } from "./api.js";
import { getVariant, setVariant } from "./theme.js";
import { ErrorBoundary } from "./ui/kit.jsx";

const lazyPage = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

const AppShell = lazyPage(() => import("./ui/AppShell.jsx"), "default");
const PublicDashboard = lazyPage(() => import("./ui/PublicDashboard.jsx"), "default");
const LoginPage = lazyPage(() => import("./ui/LoginPage.jsx"), "default");
const OkrReportPage = lazyPage(() => import("./pages/OkrReportPage.jsx"), "OkrReportPage");

const PARAM = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
const MODE_CETAK_RAPORT =
  PARAM.get("cetak") === "1" && String(window.location.hash).replace("#", "").split(":")[0] === "raport-okr";

/** Hash shell klasik lama → hash AppShell, supaya tautan & bookmark lama tetap jalan. */
const HASH_LAMA = {
  "okr-monitoring": "okr",
  "pm-workspaces": "workspaces",
  "pm-workspace-detail": "workspaces",
  "direct-messages": "dm",
  page: "halaman",
};
function terjemahkanHashLama() {
  const mentah = String(window.location.hash || "").replace("#", "");
  const [induk, ...sisa] = mentah.split(":");
  const baru = HASH_LAMA[induk];
  if (baru) {
    const ekor = sisa.join(":");
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${baru}${ekor ? ":" + ekor : ""}`);
  }
}

/** Latar netral (CSS variable) saat modul sedang diunduh — tidak berkedip putih di mode gelap. */
const Memuat = () => <div style={{ height: "100vh", background: "var(--c-paper, #f3f5f9)" }} />;

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);

  useEffect(() => {
    terjemahkanHashLama();
    api
      .getSession()
      .then(setCurrentUser)
      .catch(() => setCurrentUser(null)) // 401 = belum login, normal
      .finally(() => setAuthChecked(true));
  }, []);

  // Daftar workspace untuk AppShell + sinkron varian warna global (sekali).
  useEffect(() => {
    if (!currentUser || MODE_CETAK_RAPORT) return;
    let batal = false;
    api
      .getPMWorkspaces()
      .then((d) => !batal && setWorkspaces(Array.isArray(d) ? d : []))
      .catch(() => !batal && setWorkspaces([]));
    api
      .getUIDesign()
      .then((cfg) => {
        if (batal || !cfg?.variant || cfg.variant === getVariant()) return;
        const kunci = `nyala-variant-sync-${cfg.variant}`;
        setVariant(cfg.variant);
        if (!sessionStorage.getItem(kunci)) {
          sessionStorage.setItem(kunci, "1");
          window.location.reload();
        }
      })
      .catch(() => {});
    return () => {
      batal = true;
    };
  }, [currentUser]);

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-mute">
          <img
            src="/favicon-48.png"
            alt=""
            width={22}
            height={22}
            className="animate-pulse"
            style={{ width: 22, height: 22, objectFit: "contain", display: "block" }}
          />
          <span className="text-[13px] font-medium">Memuat Nyala Workspace…</span>
        </div>
      </div>
    );
  }

  const jalur = String(window.location.pathname);
  if (jalur === "/login" || jalur === "/login/") {
    if (currentUser) {
      window.location.replace("/");
      return null;
    }
    return (
      <Suspense fallback={<Memuat />}>
        <LoginPage onLoggedIn={() => window.location.replace("/")} />
      </Suspense>
    );
  }

  if (MODE_CETAK_RAPORT && currentUser) {
    return (
      <Suspense fallback={<Memuat />}>
        <OkrReportPage currentUser={currentUser} />
      </Suspense>
    );
  }

  if (!currentUser) {
    return (
      <Suspense fallback={<Memuat />}>
        <PublicDashboard />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<Memuat />}>
      <ErrorBoundary>
        <AppShell currentUser={currentUser} workspaces={workspaces} />
      </ErrorBoundary>
    </Suspense>
  );
}
