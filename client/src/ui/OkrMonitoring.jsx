/**
 * Halaman OKR Monitoring: daftar objective yang bisa dibuka untuk melihat
 * key result beserta assignee, leader, bobot, target, dan hasilnya.
 */
import React, { useState } from "react";
import { ChevronRight, Circle, CheckCircle2 } from "lucide-react";
import { TCard, TTag, TTabs, TProgress, TEmpty, TAvatar } from "./kit.jsx";

const labelPeriode = (p) => {
  if (!p) return "Belum ada periode aktif";
  const nama = String(p.name || "");
  return nama.includes(String(p.year)) ? nama : `${nama} ${p.year || ""}`.trim();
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

/* --------------------------------------------------------------- halaman OKR */
export function OkrMonitoring({ t, objectives, krsByObjective, objectivePct, period }) {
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
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: t.textMuted, whiteSpace: "nowrap" }}>
                            {(kr.assignee_names || "").split(",").filter(Boolean).slice(0, 1).map((n) => (
                              <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <TAvatar t={t} name={n} size={16} />
                                <span style={{ color: t.textSecondary }}>{n}</span>
                              </span>
                            ))}
                            <span>· Leader: <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.leader_name || "—"}</b></span>
                            <span>· Bobot <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.bobot || 1}</b></span>
                            <span>· {Number(kr.qty_result) || 0}/{Number(kr.qty_target) || 0}</span>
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
