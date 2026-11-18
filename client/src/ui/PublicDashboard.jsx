/**
 * Landing publik = Dashboard OKR sedetail versi dalam aplikasi, tetapi hanya
 * memakai data agregat (tanpa nama anggota / nilai individual).
 * Login dipisah ke halaman /login.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Target, TrendingUp, CheckCircle2, Wallet, LogIn, ChevronDown, Calendar,
  Clock, ArrowUpRight, ListChecks,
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

  return (
    <div style={{ minHeight: "100vh", background: t.page, fontFamily: t.font, color: t.text }}>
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

      <main style={{ ...wrap, paddingTop: 22, paddingBottom: 40 }}>
        {/* judul halaman */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-.02em" }}>Dashboard OKR</div>
            <div style={{ marginTop: 3, fontSize: 12.5, color: t.textSecondary }}>
              Ringkasan capaian objective &amp; key result perusahaan
              {ringkas?.period ? ` — periode ${ringkas.period.month} ${ringkas.period.year}` : ""}.
            </div>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 7, height: 34, padding: "0 12px",
              borderRadius: t.radius.md, border: `1px solid ${t.border}`, background: t.card,
              fontSize: 12.5, fontWeight: 600, color: t.textSecondary,
            }}>
              <Calendar size={14} color={t.textMuted} />
              {ringkas?.period ? `${ringkas.period.month} ${ringkas.period.year}` : "—"}
              <ChevronDown size={14} color={t.textMuted} />
            </span>
          </div>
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
            icon={revenue ? <Wallet size={30} strokeWidth={1.6} /> : <CheckCircle2 size={30} strokeWidth={1.6} />}
          />
        </div>

        {/* tren + donut */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)", gap: 16, marginTop: 16 }}>
          <TCard t={t}>
            <div style={{ padding: "13px 16px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Tren rata-rata progres</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>6 periode terakhir</span>
            </div>
            <div style={{ padding: 14 }}>
              {trend.length ? (
                <AreaChart t={t} data={trend} height={200} width={640} />
              ) : (
                <div style={{ fontSize: 12, color: t.textMuted, padding: 10 }}>Data tren belum tersedia.</div>
              )}
            </div>
          </TCard>

          <TCard t={t}>
            <div style={{ padding: "13px 16px", borderBottom: `1px solid ${t.border}`, fontSize: 13, fontWeight: 700 }}>
              Sebaran status key result
            </div>
            <div style={{ padding: 16 }}>
              {donut.length ? (
                <DonutChart t={t} segments={donut} centerValue={ringkas?.keyResults ?? 0} centerLabel="Key Result" />
              ) : (
                <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada key result.</div>
              )}
            </div>
          </TCard>
        </div>

        {/* capaian per objective + rail kanan */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)", gap: 16, marginTop: 16 }}>
          <TCard t={t}>
            <div style={{ padding: "13px 16px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", gap: 8 }}>
              <ListChecks size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Capaian per objective</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{rincian.length} objective</span>
            </div>

            <div style={{ padding: 16, display: "grid", gap: 18 }}>
              {!ringkas && !gagal && <div style={{ fontSize: 12, color: t.textMuted }}>Memuat data…</div>}
              {gagal && <div style={{ fontSize: 12, color: t.textMuted }}>Data belum tersedia.</div>}
              {ringkas && rincian.length === 0 && (
                <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada objective pada periode ini.</div>
              )}

              {rincian.map((o) => {
                const warna = tone(t, o.percent);
                return (
                  <div key={o.id} style={{ border: `1px solid ${t.border}`, borderRadius: t.radius.md, padding: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text, flex: 1 }}>{o.name}</span>
                      <span style={{
                        fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999,
                        background: `color-mix(in srgb, ${warna} 14%, transparent)`, color: warna,
                      }}>
                        {labelStatus(o.percent)}
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: t.accent, minWidth: 40, textAlign: "right" }}>
                        {o.percent}%
                      </span>
                    </div>
                    <TProgress t={t} value={o.percent} width="100%" height={8} color={warna} />

                    {o.keyResults?.length > 0 && (
                      <div style={{ marginTop: 12, display: "grid", gap: 9 }}>
                        {o.keyResults.map((kr, idx) => {
                          const w2 = tone(t, kr.percent);
                          return (
                            <div key={idx}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                                <span style={{ color: t.textSecondary, flex: 1 }}>{kr.name}</span>
                                {kr.tipe && <span style={{ fontSize: 10, color: t.textMuted }}>{kr.tipe}</span>}
                                <span style={{ color: t.textMuted }}>
                                  {kr.hasil}/{kr.target || "—"}
                                </span>
                                <b style={{ color: w2, minWidth: 34, textAlign: "right" }}>{kr.percent}%</b>
                              </div>
                              <TProgress t={t} value={kr.percent} width="100%" height={5} color={w2} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </TCard>

          <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <TCard t={t}>
              <div style={{ padding: "13px 16px", borderBottom: `1px solid ${t.border}`, fontSize: 13, fontWeight: 700 }}>
                Tenggat periode
              </div>
              <div style={{ padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{
                  width: 42, height: 42, borderRadius: 12, display: "grid", placeItems: "center",
                  background: t.accentSoft, color: t.accent,
                }}>
                  <Clock size={19} />
                </span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {tenggat?.due_date
                      ? new Date(tenggat.due_date).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })
                      : "Belum ditetapkan"}
                  </div>
                  <div style={{ fontSize: 11.5, color: t.textMuted }}>
                    {tenggat
                      ? tenggat.days_left >= 0
                        ? `${tenggat.days_left} hari lagi`
                        : `periode telah berakhir ${Math.abs(tenggat.days_left)} hari lalu`
                      : "—"}
                  </div>
                </div>
              </div>
            </TCard>

            <TCard t={t}>
              <div style={{ padding: "13px 16px", borderBottom: `1px solid ${t.border}`, fontSize: 13, fontWeight: 700 }}>
                Sebaran status
              </div>
              <div style={{ padding: 16, display: "grid", gap: 9 }}>
                {[
                  { k: "tercapai", label: "Tercapai", color: t.success },
                  { k: "sehat", label: "Sehat (≥85%)", color: t.primary400 },
                  { k: "perlu", label: "Perlu perhatian", color: t.coral },
                  { k: "berisiko", label: "Berisiko (<60%)", color: t.danger },
                ].map((s) => (
                  <div key={s.k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 3, background: s.color }} />
                    <span style={{ color: t.textSecondary, flex: 1 }}>{s.label}</span>
                    <b style={{ color: t.text }}>{dist[s.k]}</b>
                  </div>
                ))}
              </div>
            </TCard>

            <TCard t={t} style={{ background: t.accentSoft, border: `1px solid ${t.primary200}` }}>
              <div style={{ padding: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: t.accent }}>Butuh detail lengkap?</div>
                <p style={{ margin: "6px 0 12px", fontSize: 12, lineHeight: 1.6, color: t.textSecondary }}>
                  Masuk untuk melihat penanggung jawab, monitoring, lampiran, workspace, dan pesan tim.
                </p>
                <TButton t={t} variant="primary" icon={<LogIn size={14} />} onClick={() => { window.location.href = "/login"; }}>
                  Masuk ke workspace
                </TButton>
              </div>
            </TCard>
          </div>
        </div>

        <p style={{ margin: "16px 0 0", fontSize: 11.5, color: t.textMuted, display: "flex", alignItems: "center", gap: 6 }}>
          <ArrowUpRight size={12} />
          Halaman publik hanya menampilkan agregat: jumlah objective &amp; key result, progres, sebaran status,
          dan target — tanpa nama anggota atau nilai individual.
        </p>
      </main>

      <footer style={{ borderTop: `1px solid ${t.border}`, background: t.card }}>
        <div style={{ ...wrap, padding: "14px 24px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 11.5, color: t.textMuted }}>
          <span>© {new Date().getFullYear()} Nyalanesia — Nyala Workspace</span>
          <span>Design system internal</span>
        </div>
      </footer>
    </div>
  );
}
