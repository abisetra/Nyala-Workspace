/**
 * Landing publik = dashboard OKR ringkas dari data agregat.
 * Susunan: kartu statistik → tren + rangking performa → capaian per objective →
 * strip info periode. Tanpa ajakan login di tengah konten (tombol Masuk ada di
 * header), tanpa duplikasi informasi.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Target, TrendingUp, CheckCircle2, Wallet, LogIn, Clock, CalendarRange, ChevronDown, Trophy } from "lucide-react";
import { api } from "../api.js";
import { themeTokens } from "./tokens.js";
import { TButton, TCard, TStatCard, TTag, TProgress } from "./kit.jsx";
import { AreaChart } from "./charts.jsx";

const wrap = { maxWidth: 1180, margin: "0 auto", padding: "0 24px" };

export default function PublicDashboard() {
  const t = useMemo(() => themeTokens("light"), []);
  const warnaProgres = (pct) =>
    pct >= 100 ? t.success : pct >= 85 ? t.primary400 : pct >= 60 ? t.coral : t.danger;
  const [ringkas, setRingkas] = useState(null);
  const [gagal, setGagal] = useState(false);
  const [ranking, setRanking] = useState(null);
  const [gagalRanking, setGagalRanking] = useState(false);
  // Objective mana yang detailnya sedang dibuka (accordion per objective).
  const [terbuka, setTerbuka] = useState({});

  useEffect(() => {
    api
      .getPublicOkrSummary()
      .then(setRingkas)
      .catch(() => setGagal(true));
    api
      .getPublicOkrPerformance()
      .then(setRanking)
      .catch(() => setGagalRanking(true));
  }, []);

  const rincian = ringkas?.rincian || [];
  const rankings = ranking?.rankings || [];
  const trend = ringkas?.trend || [];
  const tenggat = ringkas?.deadline;
  const revenue = ringkas?.revenue?.month || Number(ringkas?.period?.revenue_target) || 0;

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
        <img
          src="/favicon-48.png"
          alt="Nyala Workspace"
          width={34}
          height={34}
          style={{ width: 34, height: 34, borderRadius: 9, objectFit: "contain", display: "block" }}
        />
        <span style={{ lineHeight: 1.1 }}>
          <span style={{ display: "block", fontSize: 16, fontWeight: 700, letterSpacing: "-.01em" }}>Nyala</span>
          <span style={{ display: "block", fontSize: 10.5, fontWeight: 500, color: t.textMuted, letterSpacing: ".02em", textTransform: "uppercase" }}>
            Workspace
          </span>
        </span>
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <span className="hidden sm:inline-flex"><TTag t={t} tone="neutral">Pratinjau publik</TTag></span>
          <TButton t={t} variant="primary" icon={<LogIn size={14} />} onClick={() => { window.location.href = "/login"; }}>
            Masuk
          </TButton>
        </span>
      </header>

      <main style={{ ...wrap, paddingTop: 24, paddingBottom: 36, flex: 1, width: "100%" }}>
        {/* judul + periode */}
        <div className="mb-4 flex flex-wrap items-end gap-3">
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
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <TStatCard t={t} label="Objective" value={ringkas?.objectives ?? "—"} foot="periode aktif" icon={<Target size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Key Result" value={ringkas?.keyResults ?? "—"} foot="seluruh objective" icon={<TrendingUp size={30} strokeWidth={1.6} />} />
          <TStatCard t={t} label="Rata-rata progres" value={ringkas?.average ?? "—"} suffix="%" foot="berbobot" icon={<CheckCircle2 size={30} strokeWidth={1.6} />} />
          <TStatCard
            t={t}
            label="Target revenue"
            value={revenue ? `Rp ${Math.round(revenue / 1_000_000)} jt` : "Belum diisi"}
            foot={revenue ? "revenue periode" : "belum diisi"}
            icon={<Wallet size={30} strokeWidth={1.6} />}
          />
        </div>

        {/* strip info periode */}
        <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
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

        {/* tren + ranking performa */}
        <div className="mt-3.5 grid grid-cols-1 items-stretch gap-3.5 xl:grid-cols-[1.7fr_1fr]">
          <TCard t={t} padding={0} style={{ height: 300, display: "flex", flexDirection: "column" }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 8, padding: "12px 16px",
              borderBottom: `1px solid ${t.border}`, flexShrink: 0,
            }}>
              <TrendingUp size={15} color={t.accent} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Tren rata-rata progres</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>6 periode terakhir</span>
            </div>
            <div style={{ padding: "12px 14px 8px", flex: 1, display: "flex", alignItems: "center", minHeight: 0 }}>
              {trend.length
                ? <AreaChart t={t} data={trend} height={210} width={680} />
                : <div style={{ fontSize: 12, color: t.textMuted, padding: 10 }}>Data tren belum tersedia.</div>}
            </div>
          </TCard>

          <TCard t={t} padding={0} style={{ height: 300, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 8, padding: "12px 16px",
              borderBottom: `1px solid ${t.border}`, flexShrink: 0,
            }}>
              <Trophy size={15} color={t.accent} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>Rangking Performa</div>
                <div style={{ fontSize: 9.5, color: t.textMuted }}>
                  OKR Bulanan {ranking?.period?.name || ""}
                </div>
              </div>
              <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>
                {rankings.length} anggota
              </span>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
              {gagalRanking ? (
                <div style={{ padding: 16, fontSize: 11.5, color: t.textMuted }}>
                  Data performa belum tersedia.
                </div>
              ) : rankings.length === 0 ? (
                <div style={{ padding: 16, fontSize: 11.5, color: t.textMuted }}>
                  Belum ada data performa.
                </div>
              ) : (
                rankings.map((r, idx) => {
                  const pct = Number(r.performance_percent || 0);
                  const color = r.status_color || t.textMuted;
                  const nomor = idx + 1;
                  return (
                    <div
                      key={`${r.user_name}-${idx}`}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "24px minmax(0,1fr) 46px 62px",
                        gap: 8,
                        alignItems: "center",
                        padding: "5px 14px",
                        minHeight: 26,
                        borderBottom: `1px solid ${t.border}`,
                      }}>
                      <span
                        style={{
                          display: "grid",
                          placeItems: "center",
                          width: 18,
                          height: 18,
                          borderRadius: 5,
                          fontSize: 9,
                          fontWeight: 800,
                          background:
                            nomor === 1
                              ? "linear-gradient(135deg,#FDE68A,#F59E0B)"
                              : nomor === 2
                              ? "linear-gradient(135deg,#E5E7EB,#9CA3AF)"
                              : nomor === 3
                              ? "linear-gradient(135deg,#FED7AA,#EA580C)"
                              : t.subtle,
                          color: nomor <= 3 ? "#431407" : t.textMuted,
                        }}>
                        {nomor}
                      </span>
                      <div style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: t.text }}>
                        {r.user_name}
                        <span style={{ color: t.textMuted, fontWeight: 400 }}>
                          {r.division_name ? ` · ${r.division_name}` : ""}
                        </span>
                      </div>
                      <span style={{ fontSize: 10.5, fontWeight: 700, textAlign: "right", whiteSpace: "nowrap", color: pct > 0 ? t.text : t.textMuted }}>
                        {pct.toFixed(1)}%
                      </span>
                      <span
                        style={{
                          justifySelf: "end",
                          maxWidth: 62,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontSize: 8.5,
                          fontWeight: 700,
                          padding: "1px 5px",
                          borderRadius: 999,
                          color,
                          background: `${color}18`,
                          border: `1px solid ${color}40`,
                        }}>
                        {String(r.status_label || "-").replace(/\s*Performer$/i, "")}
                      </span>
                    </div>
                  );
                })
              )}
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
            {rincian.length > 0 && (
              <button
                onClick={() => {
                  const semuaTerbuka = rincian.every((o) => terbuka[o.id]);
                  setTerbuka(semuaTerbuka ? {} : Object.fromEntries(rincian.map((o) => [o.id, true])));
                }}
                style={{
                  border: 0,
                  background: "transparent",
                  color: t.accent,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: t.font,
                  padding: 0,
                }}>
                {rincian.every((o) => terbuka[o.id]) ? "Tutup semua" : "Buka semua"}
              </button>
            )}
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

          <div style={{ display: "grid", gap: 10 }}>
            {rincian.map((o) => {
              const open = !!terbuka[o.id];
              return (
                <div key={o.id} style={kartu}>
                  <button
                    onClick={() => setTerbuka((v) => ({ ...v, [o.id]: !v[o.id] }))}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: 0,
                      border: 0,
                      background: "transparent",
                      cursor: "pointer",
                      textAlign: "left",
                      fontFamily: t.font,
                    }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {o.name}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: t.accent, minWidth: 40, textAlign: "right" }}>
                      {o.percent}%
                    </span>
                    <ChevronDown
                      size={16}
                      style={{
                        color: t.textMuted,
                        flexShrink: 0,
                        transform: open ? "rotate(180deg)" : "none",
                        transition: "transform .15s",
                      }}
                    />
                  </button>

                  <div style={{ marginTop: 8 }}>
                    <TProgress t={t} value={o.percent} width="100%" height={8} color={warnaProgres(o.percent)} />
                  </div>

                  <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 10.5, color: t.textMuted }}>
                      {o.keyResults?.length || 0} key result
                    </span>
                    <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>
                      {open ? "Sembunyikan detail" : "Lihat detail"}
                    </span>
                  </div>

                  {open && o.keyResults?.length > 0 && (
                    <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                      {o.keyResults.map((kr, idx) => {
                        const w2 = warnaProgres(kr.percent);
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
              background: "#fff",
            }}>
              <img
                src="/favicon-48.png"
                alt="Nyala Workspace"
                width={26}
                height={26}
                style={{ width: 26, height: 26, objectFit: "contain", display: "block" }}
              />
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
