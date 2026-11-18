/**
 * Aplikasi versi "fresh TKA": seluruh menu utama memakai design system TKA
 * (bukan hanya halaman workspace). Aktif lewat URL `?design=fresh`.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutGrid, Target, Box, Settings as SettingsIcon, Bell, ChevronRight,
  CheckCircle2, Circle, AlertTriangle, TrendingUp, Wallet, Users, Palette,
  Moon, Sun, ExternalLink, FolderOpen,
} from "lucide-react";
import { api } from "../api.js";
import { getVariant, setVariant, getTheme, setTheme } from "../theme.js";
import { showError, showSuccess } from "../utils/alert.js";
import { tkaTheme } from "./tokens.js";
import {
  TButton, TCard, TStatCard, TTag, TTabs, TAvatar, TProgress, TInput, TEmpty,
} from "./kit.jsx";
import TkaShell from "./TkaShell.jsx";
import { TkaAreaChart, TkaDonut, TkaBars } from "./charts.jsx";
import ThemeDesignPanel from "./ThemeDesignPanel.jsx";
import DmFresh from "./DmFresh.jsx";
import { PMWorkspaceFreshPage } from "../pages/PMWorkspaceFreshPage.jsx";

const labelPeriode = (p) => {
  if (!p) return "Belum ada periode aktif";
  const nama = String(p.name || "");
  return nama.includes(String(p.year)) ? nama : `${nama} ${p.year || ""}`.trim();
};

const rupiahJuta = (n) => {
  const v = Number(n) || 0;
  if (!v) return "—";
  const jt = v / 1_000_000;
  if (jt >= 1000) return `Rp ${(jt / 1000).toFixed(jt / 1000 % 1 ? 1 : 0).replace(".", ",")} M`;
  return `Rp ${jt.toFixed(jt % 1 ? 1 : 0).replace(".", ",")} jt`;
};

const krPct = (kr) => {
  const target = Number(kr.qty_target) || 0;
  const hasil = Number(kr.qty_result) || 0;
  if (!target) return 0;
  return Math.max(0, Math.min(100, Math.round((hasil / target) * 100)));
};

const statusOkr = (pct) => {
  if (pct >= 85) return { label: "Sehat", tone: "success" };
  if (pct >= 60) return { label: "Perlu perhatian", tone: "warning" };
  return { label: "Berisiko", tone: "danger" };
};

export default function TkaApp({ currentUser, workspaces = [] }) {
  const [mode, setMode] = useState(() =>
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
  );
  const t = useMemo(() => tkaTheme(mode), [mode]);

  const HALAMAN = ["dashboard", "okr", "workspaces", "dm", "settings", "theme-design"];

  // Routing sederhana lewat hash agar refresh/deep-link tetap di halaman yang sama.
  const [page, setPage] = useState(() => {
    const h = String(window.location.hash || "").replace("#", "").split(":")[0];
    return HALAMAN.includes(h) ? h : "dashboard";
  });
  const [workspace, setWorkspace] = useState(null);

  useEffect(() => {
    const onHash = () => {
      const h = String(window.location.hash || "").replace("#", "").split(":")[0];
      if (HALAMAN.includes(h)) {
        setPage(h);
        if (h !== "workspaces") setWorkspace(null);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const target = workspace && page === "workspaces" ? `#workspaces:${workspace.id}` : `#${page}`;
    if (window.location.hash !== target) window.location.hash = target;
  }, [page, workspace]);

  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState(null);
  const [objectives, setObjectives] = useState([]);
  const [krs, setKrs] = useState([]);
  const [performance, setPerformance] = useState([]);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    const m = new MutationObserver(() =>
      setMode(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light")
    );
    m.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => m.disconnect();
  }, []);

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const p = await api.getActiveOKRPeriod().catch(() => null);
        if (batal) return;
        setPeriod(p);
        if (p?.id) {
          const [objs, kr, perf, hist] = await Promise.all([
            api.getObjectives({ period_id: p.id }).catch(() => []),
            api.getKeyResults({ period_id: p.id }).catch(() => []),
            api.getDashboardPerformance({ period_id: p.id }).catch(() => null),
            api.getHistory({ period_id: p.id }).catch(() => []),
          ]);
          if (batal) return;
          setObjectives(objs || []);
          setKrs(kr || []);
          // Endpoint performa mengembalikan { rankings: [...] }
          const rankings = Array.isArray(perf) ? perf : perf?.rankings || [];
          setPerformance(
            rankings.map((r) => ({
              ...r,
              persen: r.total_bobot ? Math.round((r.total_skor / r.total_bobot) * 100) : 0,
            }))
          );
          setHistory(Array.isArray(hist) ? hist : hist?.data || []);
        }
      } catch (e) {
        showError("Gagal memuat data OKR: " + e.message);
      } finally {
        if (!batal) setLoading(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  const krsByObjective = useMemo(() => {
    const map = {};
    krs.forEach((kr) => {
      (map[kr.objective_id] = map[kr.objective_id] || []).push(kr);
    });
    return map;
  }, [krs]);

  const objectivePct = (id) => {
    const list = krsByObjective[id] || [];
    if (!list.length) return 0;
    const bobot = list.reduce((s, kr) => s + (Number(kr.bobot) || 1), 0);
    const total = list.reduce((s, kr) => s + krPct(kr) * (Number(kr.bobot) || 1), 0);
    return bobot ? Math.round(total / bobot) : 0;
  };

  const rataRata = objectives.length
    ? Math.round(objectives.reduce((s, o) => s + objectivePct(o.id), 0) / objectives.length)
    : 0;
  const selesai = objectives.filter((o) => objectivePct(o.id) >= 100).length;

  /* ------------------------------------------------------------- halaman */
  const bolehTema = !!(currentUser?.is_admin || currentUser?.role === "helpdesk");

  const navigasi = (id) => {
    setPage(id);
    setWorkspace(null);
  };

  let isi = null;

  if (page === "workspaces" && workspace) {
    isi = (
      <PMWorkspaceFreshPage
        embedded
        currentUser={currentUser}
        workspaces={workspaces}
        workspace={workspace}
        onSelectWorkspace={setWorkspace}
        onBack={() => setWorkspace(null)}
      />
    );
  } else if (page === "dashboard") {
    // --- data untuk grafik ---
    const bulanUrut = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const tren = (Array.isArray(history) ? [...history] : [])
      .map((h) => ({
        label: String(h.month || "").slice(0, 3) + " " + String(h.year || "").slice(2),
        value: Number(h.average_percent) || 0,
        kunci: (Number(h.year) || 0) * 12 + Math.max(0, bulanUrut.indexOf(h.month)),
      }))
      .sort((a, b) => a.kunci - b.kunci);

    const kelompok = { tercapai: 0, sehat: 0, perlu: 0, berisiko: 0, kosong: 0 };
    krs.forEach((kr) => {
      if (!Number(kr.qty_target)) {
        kelompok.kosong += 1;
        return;
      }
      const pctKr = krPct(kr);
      if (pctKr >= 100) kelompok.tercapai += 1;
      else if (pctKr >= 85) kelompok.sehat += 1;
      else if (pctKr >= 60) kelompok.perlu += 1;
      else kelompok.berisiko += 1;
    });

    const donut = [
      { label: "Tercapai", value: kelompok.tercapai, color: t.success },
      { label: "Sehat (>=85%)", value: kelompok.sehat, color: t.primary400 },
      { label: "Perlu perhatian", value: kelompok.perlu, color: t.coral },
      { label: "Berisiko (<60%)", value: kelompok.berisiko, color: t.danger },
      { label: "Belum diisi", value: kelompok.kosong, color: t.gray300 },
    ].filter((x) => x.value > 0);

    const perDivisi = Object.values(
      performance.reduce((acc, perfItem) => {
        const key = perfItem.division_name || "Tanpa divisi";
        acc[key] = acc[key] || { label: key, total: 0, n: 0 };
        acc[key].total += perfItem.persen || 0;
        acc[key].n += 1;
        return acc;
      }, {})
    )
      .map((d) => ({ label: d.label, value: Math.round(d.total / d.n), jumlah: d.n }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    isi = (
      <div style={{ padding: 20, overflowY: "auto" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
          Dashboard OKR
        </h1>
        <p style={{ margin: "6px 0 16px", fontSize: 13, color: t.textSecondary }}>
          {`Periode aktif ${labelPeriode(period)}`}
          {period?.due_date ? ` · penutupan ${new Date(period.due_date).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}` : ""}
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 14, marginBottom: 16 }}>
          <TStatCard t={t} label="Objective" value={objectives.length} foot={`${selesai} tercapai`} icon={<Target size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Key Result" value={krs.length} foot="seluruh objective" icon={<TrendingUp size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Rata-rata progres" value={rataRata} suffix="%" foot={statusOkr(rataRata).label} icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Revenue periode" value={rupiahJuta(period?.revenue_target)} foot="pencapaian periode ini" icon={<Wallet size={30} strokeWidth={1.6} />} />
        </div>

        {/* baris grafik */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)", gap: 16, marginBottom: 16 }}>
          <TCard t={t}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
              <TrendingUp size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Tren rata-rata progres</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>3 periode terakhir</span>
            </div>
            <div style={{ padding: "8px 12px 12px" }}>
              <TkaAreaChart t={t} data={tren} />
            </div>
          </TCard>

          <TCard t={t}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
              <Target size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Sebaran status KR</span>
            </div>
            <div style={{ padding: 16 }}>
              <TkaDonut t={t} segments={donut} centerValue={krs.length} centerLabel="Key Result" />
            </div>
          </TCard>
        </div>

        {/* baris detail: kiri = objective + performa anggota, kanan = divisi */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)", gap: 16, alignItems: "start" }}>
          <div style={{ display: "grid", gap: 16 }}>
            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
                <Target size={15} color={t.accent} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Progres per objective</span>
              </div>
              <div style={{ padding: "6px 16px 14px" }}>
                {objectives.length === 0 ? (
                  <TEmpty t={t} title="Belum ada objective" hint="Objective periode ini belum diisi." />
                ) : (
                  objectives.map((o) => {
                    const pct = objectivePct(o.id);
                    const st = statusOkr(pct);
                    const jumlahKr = (krsByObjective[o.id] || []).length;
                    return (
                      <div key={o.id} style={{ padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {o.name}
                          </span>
                          <TTag t={t} tone={st.tone}>{st.label}</TTag>
                          <span style={{ fontSize: 12, fontWeight: 700, color: t.accent, width: 42, textAlign: "right" }}>{pct}%</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                          <TProgress t={t} value={pct} width="100%" height={6} />
                          <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>{jumlahKr} KR</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </TCard>

            <TCard t={t}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
                <Users size={15} color={t.accent} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Performa anggota</span>
                <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>
                  {performance.length} anggota
                </span>
              </div>
              <div style={{ padding: "8px 16px 14px" }}>
                {performance.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada data performa</div>
                ) : (
                  performance.slice(0, 6).map((perfItem, i) => (
                    <div
                      key={perfItem.user_id || i}
                      style={{
                        display: "flex", alignItems: "center", gap: 9, padding: "8px 0",
                        borderBottom: i < Math.min(5, performance.length - 1) ? `1px solid ${t.border}` : "none",
                      }}>
                      <TAvatar t={t} name={perfItem.user_name || "-"} size={26} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {perfItem.user_name || "-"}
                        </div>
                        <div style={{ fontSize: 10.5, color: t.textMuted }}>
                          {perfItem.division_name || "-"} · bobot {perfItem.total_bobot || 0}
                        </div>
                      </div>
                      <span style={{ width: 90 }}>
                        <TProgress t={t} value={perfItem.persen || 0} width={90} height={5} />
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: t.accent, width: 38, textAlign: "right" }}>
                        {perfItem.persen}%
                      </span>
                    </div>
                  ))
                )}
              </div>
            </TCard>
          </div>

          <TCard t={t}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
              <Users size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Rata-rata progres divisi</span>
            </div>
            <div style={{ padding: "14px 16px 16px" }}>
              <p style={{ margin: "0 0 12px", fontSize: 11, lineHeight: 1.5, color: t.textMuted }}>
                Rata-rata skor KR anggota per divisi (skor = progres KR berbobot bobot KR).
              </p>
              <TkaBars t={t} items={perDivisi} max={100} />
              <p style={{ margin: "12px 0 0", fontSize: 10.5, color: t.textMuted }}>
                {performance.length === 0
                  ? "Belum ada anggota dengan skor KR pada periode ini."
                  : "Sumber: skor KR tiap anggota (okr_kr_assignees) dikelompokkan menurut divisi anggota."}
              </p>
            </div>
          </TCard>
        </div>
      </div>
    );

  } else if (page === "workspaces") {
    isi = (
      <div style={{ padding: 20, overflowY: "auto" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
          Workspaces
        </h1>
        <p style={{ margin: "6px 0 16px", fontSize: 13, color: t.textSecondary }}>
          Kelola proyek, task, dan kolaborasi tim Anda
        </p>
        {workspaces.length === 0 ? (
          <TCard t={t} padding={26}>
            <TEmpty t={t} title="Belum ada workspace" hint="Buat workspace dari tampilan lama terlebih dahulu." />
          </TCard>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px,1fr))", gap: 14 }}>
            {workspaces.map((w) => (
              <button
                key={w.id}
                onClick={() => setWorkspace(w)}
                style={{
                  textAlign: "left", cursor: "pointer", background: t.card, border: `1px solid ${t.border}`,
                  borderRadius: t.radius.lg, boxShadow: t.shadow.card, padding: 16, fontFamily: t.font,
                }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{
                    width: 40, height: 40, borderRadius: t.radius.sm, display: "grid", placeItems: "center",
                    background: t.accentSoft, color: t.accent, border: `1px solid ${t.primary200}`, fontSize: 18,
                  }}>
                    {w.icon || <FolderOpen size={18} />}
                  </span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {w.name}
                    </span>
                    <span style={{ display: "block", fontSize: 11.5, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {w.description || "Workspace"}
                    </span>
                  </span>
                  <ChevronRight size={16} color={t.textMuted} />
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
                  <TTag t={t} tone={w.status === "archived" ? "neutral" : "success"}>
                    {w.status === "archived" ? "Archived" : "Aktif"}
                  </TTag>
                  <TTag t={t} tone="brand">{w.visibility === "private" ? "Private" : "Public"}</TTag>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  } else if (page === "dm") {
    isi = <DmFresh t={t} currentUser={currentUser} />;
  } else if (page === "theme-design") {
    isi = <ThemeDesignPanel currentUser={currentUser} />;
  } else if (page === "settings") {
    isi = (
      <PengaturanFresh t={t} currentUser={currentUser} bolehTema={bolehTema} mode={mode} onModeChange={() => {
        const next = getTheme() === "dark" ? "light" : "dark";
        setTheme(next);
        setMode(next);
      }} />
    );
  }

  return (
    <TkaShell
      t={t}
      user={currentUser}
      page={page}
      onNavigate={navigasi}
      workspaces={workspaces}
      activeId={workspace?.id}
      onSelect={(w) => {
        setPage("workspaces");
        setWorkspace(w);
      }}>
      {page === "okr" ? <OkrFresh t={t} objectives={objectives} krsByObjective={krsByObjective} objectivePct={objectivePct} period={period} /> : isi}
    </TkaShell>
  );
}

/* --------------------------------------------------------------- halaman OKR */
function OkrFresh({ t, objectives, krsByObjective, objectivePct, period }) {
  const [tab, setTab] = useState("semua");
  const [buka, setBuka] = useState({});

  const cocok = (pct) => {
    if (tab === "sehat") return pct >= 85;
    if (tab === "risiko") return pct < 60;
    if (tab === "selesai") return pct >= 100;
    return true;
  };

  return (
    <div style={{ padding: 20, overflowY: "auto" }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
        OKR Monitoring
      </h1>
      <p style={{ margin: "6px 0 14px", fontSize: 13, color: t.textSecondary }}>
        {`Periode ${labelPeriode(period)}`} · {objectives.length} objective
      </p>

      <div style={{ marginBottom: 14 }}>
        <TTabs
          t={t}
          value={tab}
          onChange={setTab}
          items={[
            { id: "semua", label: "Semua", count: objectives.length },
            { id: "sehat", label: "Sehat" },
            { id: "risiko", label: "Berisiko" },
            { id: "selesai", label: "Tercapai" },
          ]}
        />
      </div>

      {objectives.length === 0 && (
        <TCard t={t} padding={26}><TEmpty t={t} title="Belum ada objective" /></TCard>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {objectives.filter((o) => cocok(objectivePct(o.id))).map((o) => {
          const pct = objectivePct(o.id);
          const st = statusOkr(pct);
          const list = krsByObjective[o.id] || [];
          const terbuka = !!buka[o.id];
          return (
            <TCard key={o.id} t={t}>
              <button
                onClick={() => setBuka((p) => ({ ...p, [o.id]: !terbuka }))}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "12px 16px",
                  background: t.subtle, border: 0, borderBottom: terbuka ? `1px solid ${t.border}` : "none",
                  cursor: "pointer", fontFamily: t.font, textAlign: "left",
                }}>
                <ChevronRight
                  size={15}
                  color={t.textMuted}
                  style={{ transform: terbuka ? "rotate(90deg)" : "none", transition: "transform .15s" }}
                />
                <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {o.name}
                </span>
                <TTag t={t} tone={st.tone}>{st.label}</TTag>
                <span style={{ fontSize: 11.5, color: t.textMuted }}>{list.length} KR</span>
                <span style={{ width: 90 }}><TProgress t={t} value={pct} width={90} /></span>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: t.accent, width: 44, textAlign: "right" }}>{pct}%</span>
              </button>

              {terbuka && (
                <div>
                  {list.length === 0 ? (
                    <div style={{ padding: "12px 16px", fontSize: 11.5, color: t.textMuted }}>Belum ada key result</div>
                  ) : (
                    list.map((kr) => {
                      const p = krPct(kr);
                      return (
                        <div key={kr.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderTop: `1px solid ${t.border}` }}>
                          {p >= 100 ? <CheckCircle2 size={15} color={t.success} /> : <Circle size={15} color={t.gray400} />}
                          <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {kr.name}
                          </span>
                          <span style={{ fontSize: 11, color: t.textMuted, whiteSpace: "nowrap" }}>
                            {Number(kr.qty_result) || 0}/{Number(kr.qty_target) || 0} · bobot {kr.bobot || 1}
                          </span>
                          <span style={{ width: 80 }}><TProgress t={t} value={p} width={80} height={5} /></span>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: t.accent, width: 38, textAlign: "right" }}>{p}%</span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </TCard>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ halaman setelan */
function PengaturanFresh({ t, currentUser, mode, onModeChange, bolehTema }) {
  const [form, setForm] = useState({
    name: currentUser?.name || "",
    short: currentUser?.short || "",
    email: currentUser?.email || "",
  });
  const [busy, setBusy] = useState(false);
  const variant = getVariant();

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

  function pilihVarian(v) {
    if (v === variant) return;
    setVariant(v);
    window.location.reload();
  }

  return (
    <div style={{ padding: 20, overflowY: "auto" }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>Pengaturan</h1>
      <p style={{ margin: "6px 0 16px", fontSize: 13, color: t.textSecondary }}>
        Profil dan tampilan aplikasi
      </p>

      <div style={{ display: "grid", gap: 14, maxWidth: 720 }}>
        <TCard t={t}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
            <Users size={15} color={t.accent} />
            <span style={{ fontSize: 13, fontWeight: 700 }}>Profil</span>
          </div>
          <div style={{ padding: 16, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <TAvatar t={t} name={form.name} size={52} />
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>{form.name}</div>
                <div style={{ fontSize: 12, color: t.textMuted }}>@{form.short}</div>
              </div>
            </div>
            <TInput t={t} label="Nama lengkap" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TInput t={t} label="Nama singkat" value={form.short} onChange={(e) => setForm({ ...form, short: e.target.value })} />
            <TInput t={t} label="Email" value={form.email} disabled style={{ opacity: 0.7 }} />
            <div><TButton t={t} variant="primary" onClick={simpan} disabled={busy || !form.name.trim()}>Simpan</TButton></div>
          </div>
        </TCard>

        <TCard t={t}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${t.border}` }}>
            <Palette size={15} color={t.accent} />
            <span style={{ fontSize: 13, fontWeight: 700 }}>Tampilan</span>
          </div>
          <div style={{ padding: 16, display: "grid", gap: 12 }}>
            {bolehTema ? (
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 8 }}>Varian warna</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {[
                  { id: "tka", name: "TKA (Navy)", swatch: ["#11267d", "#3e5bd6"] },
                  { id: "nyala", name: "Nyala (Flame)", swatch: ["#E8590C", "#F59E0B"] },
                ].map((opt) => {
                  const aktif = variant === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => pilihVarian(opt.id)}
                      style={{
                        display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                        borderRadius: t.radius.md, cursor: "pointer", fontFamily: t.font,
                        border: `1px solid ${aktif ? t.accent : t.border}`,
                        background: aktif ? t.accentSoft : t.card,
                      }}>
                      <span style={{ display: "flex", overflow: "hidden", borderRadius: 999 }}>
                        {opt.swatch.map((w) => <span key={w} style={{ width: 12, height: 26, background: w }} />)}
                      </span>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: aktif ? t.accent : t.text }}>{opt.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            ) : (
              <div style={{
                padding: "10px 12px", borderRadius: t.radius.md,
                background: t.subtle, border: `1px solid ${t.border}`,
                fontSize: 11.5, lineHeight: 1.55, color: t.textSecondary,
              }}>
                Tema &amp; desain aplikasi diatur oleh <b>helpdesk</b>. Hubungi helpdesk bila ingin
                mengubah tampilan. Anda tetap bisa memilih mode terang/gelap.
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: t.text }}>Mode gelap</div>
                <div style={{ fontSize: 11.5, color: t.textMuted }}>Saat ini: {mode === "dark" ? "gelap" : "terang"}</div>
              </div>
              <TButton t={t} icon={mode === "dark" ? <Sun size={14} /> : <Moon size={14} />} onClick={onModeChange}>
                {mode === "dark" ? "Terang" : "Gelap"}
              </TButton>
            </div>

            <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 12 }}>
              <a
                href="#settings:profile"
                onClick={() => {
                  localStorage.setItem("nyala-variant", getVariant());
                  window.location.href = window.location.pathname + "#settings:profile";
                }}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: t.accent }}>
                <ExternalLink size={13} /> Buka pengaturan lengkap (tampilan lama)
              </a>
              <p style={{ margin: "6px 0 0", fontSize: 11, color: t.textMuted }}>
                Untuk periode OKR, konfigurasi sistem, master OKR, anggota &amp; tim, threshold, dan data &amp; privasi.
              </p>
            </div>
          </div>
        </TCard>
      </div>
    </div>
  );
}
