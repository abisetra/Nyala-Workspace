/**
 * Landing publik = dashboard OKR ringkas dari data agregat.
 * Susunan: kartu statistik → tren + sebaran status → capaian per objective →
 * strip info periode. Tanpa ajakan login di tengah konten (tombol Masuk ada di
 * header), tanpa duplikasi informasi.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Target, TrendingUp, CheckCircle2, Wallet, LogIn, Clock, CalendarRange,
} from "lucide-react";
import { api } from "../api.js";
import { themeTokens } from "./tokens.js";
import { TButton, TCard, TStatCard, TTag, TProgress } from "./kit.jsx";
import { AreaChart, DonutChart } from "./charts.jsx";

const wrap = { maxWidth: 1180, margin: "0 auto", padding: "0 24px" };

const tone = (t, pct) =>
  pct >= 100 ? t.success : pct >= 85 ? t.primary400 : pct >= 60 ? t.coral : t.danger;
const labelStatus = (pct) =>
  pct >= 100 ? "Tercapai" : pct >= 85 ? "Sehat" : pct >= 60 ? "Perlu perhatian" : "Berisiko";

export default function PublicDashboard() {
  const t = useMemo(() => themeTokens("light"), []);
  const [ringkas, setRingkas] = useState(null);
  const [gagal, setGagal] = useState(false);

  useEffect(() => {
    api
      .getPublicOkrSummary()
      .then(setRingkas)
      .catch(() => setGagal(true));
  }, []);

  const dist = ringkas?.distribution || { tercapai: 0, sehat: 0, perlu: 0, berisiko: 0, kosong: 0 };
  const donut = [
    { label: "Tercapai", value: dist.tercapai, color: t.success },
    { label: "Sehat (≥85%)", value: dist.sehat, color: t.primary400 },
    { label: "Perlu perhatian", value: dist.perlu, color: t.coral },
    { label: "Berisiko (<60%)", value: dist.berisiko, color: t.danger },
    { label: "Belum diisi", value: dist.kosong, color: t.gray300 },
  ].filter((x) => x.value > 0);

  const rincian = ringkas?.rincian || [];
  const trend = ringkas?.trend || [];
  const tenggat = ringkas?.deadline;
  const revenue = ringkas?.period?.revenue_target;

  const kartu = {
    background: t.card,
    border: `1px solid ${t.border}`,
    borderRadius: t.radius.lg,
    boxShadow: t.shadow.card,
    padding: 16,
  };

  return (
    <div style={{ height: "100vh", overflowY: "auto", display: "flex", flexDirection: "column", background: t.page, fontFamily: t.font, color: t.text }}>
      {/* bar atas */}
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
          <TTag t={t} tone="neutral">Pratinjau publik</TTag>
          <TButton t={t} variant="primary" icon={<LogIn size={14} />} onClick={() => { window.location.href = "/login"; }}>
            Masuk
          </TButton>
        </span>
      </header>

      <main style={{ ...wrap, paddingTop: 24, paddingBottom: 36, flex: 1, width: "100%" }}>
        {/* judul + periode */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: "-.02em" }}>Dashboard OKR</h1>
            <p style={{ margin: "5px 0 0", fontSize: 13, color: t.textSecondary }}>
              Ringkasan capaian objective &amp; key result perusahaan
              {ringkas?.period ? ` · periode ${ringkas.period.month} ${ringkas.period.year}` : ""}.
            </p>
          </div>
          {ringkas?.period && (
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 7, height: 32, padding: "0 12px",
              borderRadius: 999, background: t.accentSoft, color: t.accent, fontSize: 12, fontWeight: 700,
            }}>
              <CalendarRange size={14} /> {ringkas.period.month} {ringkas.period.year}
            </span>
          )}
        </div>

        {/* kartu statistik */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 14 }}>
          <TStatCard t={t} label="Objective" value={ringkas?.objectives ?? "—"} foot="periode aktif" icon={<Target size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Key Result" value={ringkas?.keyResults ?? "—"} foot="seluruh objective" icon={<TrendingUp size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Rata-rata progres" value={ringkas?.average ?? "—"} suffix="%" foot="berbobot" icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard
            t={t}
            label={revenue ? "Target revenue" : "KR tercapai"}
            value={revenue ? `Rp ${Math.round(revenue / 1_000_000)} jt` : (dist.tercapai ?? 0)}
            foot={revenue ? "periode aktif" : `dari ${ringkas?.keyResults ?? 0} key result`}
            icon={<Wallet size={30} strokeWidth={1.6} />}
          />
        </div>

        {/* tren + sebaran status */}
        <div style={{
          display: "grid", gridTemplateColumns: "minmax(0,1.7fr) minmax(0,1fr)",
          gap: 14, marginTop: 14, alignItems: "stretch",
        }}>
          <TCard t={t} padding={0} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 8, padding: "12px 16px",
              borderBottom: `1px solid ${t.border}`,
            }}>
              <TrendingUp size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Tren rata-rata progres</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>6 periode terakhir</span>
            </div>
            <div style={{ padding: "12px 14px 8px", flex: 1, display: "flex", alignItems: "center" }}>
              {trend.length
                ? <AreaChart t={t} data={trend} height={210} width={680} />
                : <div style={{ fontSize: 12, color: t.textMuted, padding: 10 }}>Data tren belum tersedia.</div>}
            </div>
          </TCard>

          <TCard t={t} padding={0} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "12px 16px", borderBottom: `1px solid ${t.border}`, fontSize: 13, fontWeight: 700 }}>
              Sebaran status key result
            </div>
            <div style={{ padding: 16, flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
              {donut.length
                ? <DonutChart t={t} segments={donut} centerValue={ringkas?.keyResults ?? 0} centerLabel="Key Result" />
                : <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada key result.</div>}
            </div>
          </TCard>
        </div>

        {/* capaian per objective */}
        <div style={{ marginTop: 14 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 8, marginBottom: 10,
          }}>
            <Target size={15} color={t.accent} />
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Capaian per objective</span>
            <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{rincian.length} objective</span>
          </div>

          {!ringkas && !gagal && (
            <TCard t={t} padding={22}><div style={{ fontSize: 12, color: t.textMuted }}>Memuat data…</div></TCard>
          )}
          {gagal && (
            <TCard t={t} padding={22}><div style={{ fontSize: 12, color: t.textMuted }}>Data belum tersedia.</div></TCard>
          )}
          {ringkas && rincian.length === 0 && (
            <TCard t={t} padding={22}><div style={{ fontSize: 12, color: t.textMuted }}>Belum ada objective pada periode ini.</div></TCard>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px,1fr))", gap: 14 }}>
            {rincian.map((o) => {
              const warna = tone(t, o.percent);
              return (
                <div key={o.id} style={kartu}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {o.name}
                    </span>
                    <TTag t={t} tone={o.percent >= 85 ? "success" : o.percent >= 60 ? "warning" : "danger"}>
                      {labelStatus(o.percent)}
                    </TTag>
                    <span style={{ fontSize: 13, fontWeight: 700, color: warna, minWidth: 40, textAlign: "right" }}>
                      {o.percent}%
                    </span>
                  </div>

                  <div style={{ marginTop: 8 }}>
                    <TProgress t={t} value={o.percent} width="100%" height={8} color={warna} />
                  </div>

                  {o.keyResults?.length > 0 && (
                    <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                      {o.keyResults.map((kr, idx) => {
                        const w2 = tone(t, kr.percent);
                        return (
                          <div key={idx}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
                              <span style={{ color: t.textSecondary, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {kr.name}
                              </span>
                              <span style={{ color: t.textMuted, whiteSpace: "nowrap" }}>
                                {kr.hasil}/{kr.target || "—"}
                              </span>
                              <b style={{ color: w2, minWidth: 34, textAlign: "right" }}>{kr.percent}%</b>
                            </div>
                            <div style={{ marginTop: 4 }}>
                              <TProgress t={t} value={kr.percent} width="100%" height={5} color={w2} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* strip info periode */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 14, marginTop: 14 }}>
          <div style={{ ...kartu, display: "flex", alignItems: "center", gap: 11 }}>
            <span style={{
              width: 38, height: 38, borderRadius: 11, display: "grid", placeItems: "center",
              background: t.accentSoft, color: t.accent, flex: "none",
            }}>
              <Clock size={17} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: t.textMuted }}>
                Tenggat periode
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text, marginTop: 2 }}>
                {tenggat?.due_date
                  ? new Date(tenggat.due_date).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })
                  : "Belum ditetapkan"}
              </div>
              <div style={{ fontSize: 10.5, color: t.textMuted }}>
                {tenggat
                  ? tenggat.days_left >= 0
                    ? `${tenggat.days_left} hari lagi`
                    : `berakhir ${Math.abs(tenggat.days_left)} hari lalu`
                  : "—"}
              </div>
            </div>
          </div>

          <div style={{ ...kartu, display: "flex", alignItems: "center", gap: 11 }}>
            <span style={{
              width: 38, height: 38, borderRadius: 11, display: "grid", placeItems: "center",
              background: t.accentSoft, color: t.accent, flex: "none",
            }}>
              <CalendarRange size={17} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: t.textMuted }}>
                Rentang periode
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text, marginTop: 2 }}>
                {ringkas?.period?.start_date
                  ? new Date(ringkas.period.start_date).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })
                  : "—"}
                {" – "}
                {ringkas?.period?.due_date
                  ? new Date(ringkas.period.due_date).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })
                  : "—"}
              </div>
              <div style={{ fontSize: 10.5, color: t.textMuted }}>periode aktif</div>
            </div>
          </div>

          <div style={{ ...kartu, display: "flex", alignItems: "center", gap: 11 }}>
            <span style={{
              width: 38, height: 38, borderRadius: 11, display: "grid", placeItems: "center",
              background: t.accentSoft, color: t.accent, flex: "none",
            }}>
              <Target size={17} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".04em", color: t.textMuted }}>
                Objective tercapai
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: t.text, marginTop: 2 }}>
                {rincian.filter((o) => o.percent >= 100).length} / {rincian.length}
              </div>
              <div style={{ fontSize: 10.5, color: t.textMuted }}>objective dengan progres 100%</div>
            </div>
          </div>
        </div>

      </main>

      <footer style={{ borderTop: `1px solid ${t.border}`, background: t.card, marginTop: "auto", flex: "none" }}>
        <div style={{
          ...wrap, padding: "18px 24px", display: "flex", alignItems: "center",
          justifyContent: "space-between", flexWrap: "wrap", gap: 12,
        }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <span style={{
              width: 26, height: 26, borderRadius: 8, display: "grid", placeItems: "center",
              background: `linear-gradient(140deg, ${t.accent}, ${t.primary400})`,
              color: t.onAccent, fontSize: 12, fontWeight: 900,
            }}>
              N
            </span>
            <span style={{ lineHeight: 1.15 }}>
              <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: t.text }}>Nyala Workspace</span>
              <span style={{ display: "block", fontSize: 10.5, color: t.textMuted }}>OKR &amp; Project Management</span>
            </span>
          </span>

          <span style={{ display: "inline-flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <a
              href="/login"
              style={{ fontSize: 11.5, fontWeight: 600, color: t.accent, textDecoration: "none" }}>
              Masuk
            </a>
            <span style={{ width: 1, height: 14, background: t.border }} />
            <span style={{ fontSize: 11.5, color: t.textMuted }}>
              © {new Date().getFullYear()} Nyalanesia. Seluruh hak cipta dilindungi.
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
