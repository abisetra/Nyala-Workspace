/**
 * OKR Monitoring dengan beberapa mode tampilan (mirip "view" di ClickUp):
 * Tabel, Board, Timeline, dan Kotak. Data KR sudah memuat leader & assignee
 * (leader_name/assignee_names) sehingga tidak perlu permintaan tambahan.
 */
import React, { useMemo, useState } from "react";
import {
  Table2, KanbanSquare, CalendarRange, LayoutGrid, Target, ChevronRight, ListChecks, Users,
} from "lucide-react";
import { TCard, TTag, TAvatar, TProgress, TEmpty } from "./kit.jsx";

const STATUS = [
  { id: "kosong", label: "Belum diisi", tone: "neutral", warna: (t) => t.gray400 },
  { id: "berisiko", label: "Berisiko", tone: "danger", warna: (t) => t.danger },
  { id: "perlu", label: "Perlu perhatian", tone: "warning", warna: (t) => t.coral },
  { id: "sehat", label: "Sehat", tone: "success", warna: (t) => t.primary400 },
  { id: "tercapai", label: "Tercapai", tone: "success", warna: (t) => t.success },
];

const krPct = (kr) => {
  const target = Number(kr.qty_target) || 0;
  const hasil = Number(kr.qty_result) || 0;
  if (!target) return 0;
  return Math.max(0, Math.min(100, Math.round((hasil / target) * 100)));
};

const statusKr = (kr) => {
  if (!Number(kr.qty_target)) return "kosong";
  const p = krPct(kr);
  if (p >= 100) return "tercapai";
  if (p >= 85) return "sehat";
  if (p >= 60) return "perlu";
  return "berisiko";
};

const pecah = (teks) => (teks ? String(teks).split(",").filter(Boolean) : []);

/** Daftar orang (assignee) sebagai avatar bertumpuk + nama pertama. */
function Orang({ t, nama, shorts, colors, size = 22 }) {
  const daftar = pecah(nama);
  if (!daftar.length) return <span style={{ fontSize: 11.5, color: t.textMuted }}>—</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <span style={{ display: "inline-flex" }}>
        {daftar.slice(0, 3).map((n, i) => (
          <span key={`${n}-${i}`} style={{ marginLeft: i ? -6 : 0, borderRadius: "50%", boxShadow: `0 0 0 2px ${t.card}` }}>
            <TAvatar t={t} name={n} size={size} color={pecah(colors)[i]} />
          </span>
        ))}
      </span>
      <span style={{ fontSize: 11.5, color: t.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {daftar.length > 1 ? `${daftar[0]} +${daftar.length - 1}` : daftar[0]}
      </span>
    </span>
  );
}

export function OkrViews({ t, objectives, krsByObjective, objectivePct, period }) {
  const [mode, setMode] = useState("tabel");

  const semua = useMemo(
    () =>
      objectives.flatMap((o) =>
        (krsByObjective[o.id] || []).map((kr) => ({ ...kr, _objective: o.name, _objectiveId: o.id }))
      ),
    [objectives, krsByObjective]
  );

  const modeItem = [
    { id: "tabel", label: "Tabel", icon: Table2 },
    { id: "board", label: "Board", icon: KanbanSquare },
    { id: "timeline", label: "Timeline", icon: CalendarRange },
    { id: "kotak", label: "Kotak", icon: LayoutGrid },
    { id: "beban", label: "Beban Kerja", icon: Users },
  ];

  const jumlahStatus = STATUS.reduce((acc, s) => {
    acc[s.id] = semua.filter((kr) => statusKr(kr) === s.id).length;
    return acc;
  }, {});

  return (
    <div style={{ padding: 20, overflowY: "auto" }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
        OKR Monitoring
      </h1>
      <p style={{ margin: "6px 0 14px", fontSize: 13, color: t.textSecondary }}>
        {`Periode ${period?.month || "-"} ${period?.year || ""}`} · {objectives.length} objective · {semua.length} key result
      </p>

      {/* pemilih mode tampilan */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
        <div style={{
          display: "inline-flex", gap: 2, padding: 3, borderRadius: t.radius.md,
          background: t.subtle, border: `1px solid ${t.border}`,
        }}>
          {modeItem.map((m) => {
            const Icon = m.icon;
            const aktif = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 11px",
                  borderRadius: t.radius.sm, border: 0, cursor: "pointer", fontFamily: t.font,
                  fontSize: 12, fontWeight: 600,
                  background: aktif ? t.card : "transparent",
                  color: aktif ? t.accent : t.textSecondary,
                  boxShadow: aktif ? t.shadow.card : "none",
                }}>
                <Icon size={14} /> {m.label}
              </button>
            );
          })}
        </div>

        <div style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
          {STATUS.map((s) => (
            <span key={s.id} style={{
              display: "inline-flex", alignItems: "center", gap: 5, height: 26, padding: "0 9px",
              borderRadius: 999, background: t.card, border: `1px solid ${t.border}`,
              fontSize: 11, color: t.textSecondary,
            }}>
              <span style={{ width: 7, height: 7, borderRadius: 2, background: s.warna(t) }} />
              {s.label} <b style={{ color: t.text }}>{jumlahStatus[s.id]}</b>
            </span>
          ))}
        </div>
      </div>

      {objectives.length === 0 && <TCard t={t} padding={26}><TEmpty t={t} title="Belum ada objective" /></TCard>}

      {objectives.length > 0 && mode === "tabel" && (
        <TabelView t={t} objectives={objectives} krsByObjective={krsByObjective} objectivePct={objectivePct} />
      )}
      {objectives.length > 0 && mode === "board" && <BoardView t={t} semua={semua} />}
      {objectives.length > 0 && mode === "timeline" && (
        <TimelineView t={t} objectives={objectives} krsByObjective={krsByObjective} period={period} />
      )}
      {objectives.length > 0 && mode === "kotak" && (
        <KotakView t={t} objectives={objectives} krsByObjective={krsByObjective} objectivePct={objectivePct} />
      )}
      {objectives.length > 0 && mode === "beban" && <BebanView t={t} semua={semua} />}
    </div>
  );
}

/* ------------------------------------------------------------------- tabel */
function TabelView({ t, objectives, krsByObjective, objectivePct }) {
  const kolom = [
    { id: "nama", label: "Key Result", lebar: "minmax(220px,1.6fr)" },
    { id: "assignee", label: "Assignee", lebar: "minmax(140px,1fr)" },
    { id: "leader", label: "Leader", lebar: "minmax(120px,.8fr)" },
    { id: "bobot", label: "Bobot", lebar: "70px" },
    { id: "target", label: "Qty Target", lebar: "88px" },
    { id: "hasil", label: "Qty Result", lebar: "88px" },
    { id: "persen", label: "% Result", lebar: "minmax(120px,.9fr)" },
  ];
  const grid = kolom.map((k) => k.lebar).join(" ");

  const kepala = (
    <div style={{
      display: "grid", gridTemplateColumns: grid, gap: 10, padding: "9px 16px",
      background: t.subtle, borderBottom: `1px solid ${t.border}`,
    }}>
      {kolom.map((k) => (
        <span key={k.id} style={{
          fontSize: 10, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase",
          color: t.textMuted, textAlign: ["bobot", "target", "hasil"].includes(k.id) ? "right" : "left",
        }}>
          {k.label}
        </span>
      ))}
    </div>
  );

  return (
    <TCard t={t}>
      {kepala}
      {objectives.map((o) => {
        const list = krsByObjective[o.id] || [];
        const pct = objectivePct(o.id);
        return (
          <div key={o.id}>
            {/* baris grup objective */}
            <div style={{
              display: "flex", alignItems: "center", gap: 8, padding: "9px 16px",
              background: t.accentSoft, borderBottom: `1px solid ${t.border}`,
            }}>
              <ChevronRight size={13} color={t.accent} style={{ transform: "rotate(90deg)" }} />
              <span style={{ fontSize: 12.5, fontWeight: 700, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {o.name}
              </span>
              <span style={{ fontSize: 11, color: t.textMuted }}>{list.length} KR</span>
              <span style={{ width: 110 }}><TProgress t={t} value={pct} width={110} height={6} /></span>
              <span style={{ fontSize: 12, fontWeight: 700, color: t.accent, width: 40, textAlign: "right" }}>{pct}%</span>
            </div>

            {list.length === 0 && (
              <div style={{ padding: "10px 16px", fontSize: 11.5, color: t.textMuted, borderBottom: `1px solid ${t.border}` }}>
                Belum ada key result
              </div>
            )}

            {list.map((kr) => {
              const p = krPct(kr);
              const st = STATUS.find((x) => x.id === statusKr(kr));
              return (
                <div
                  key={kr.id}
                  style={{
                    display: "grid", gridTemplateColumns: grid, gap: 10, padding: "10px 16px",
                    alignItems: "center", borderBottom: `1px solid ${t.border}`,
                  }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {kr.name}
                    </div>
                    <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 6 }}>
                      <TTag t={t} tone={st.tone}>{st.label}</TTag>
                      {kr.tipe_okr && <span style={{ fontSize: 10.5, color: t.textMuted }}>{kr.tipe_okr}</span>}
                      {kr.monitoring && <span style={{ fontSize: 10.5, color: t.textMuted }}>· {kr.monitoring}</span>}
                    </div>
                  </div>
                  <Orang t={t} nama={kr.assignee_names} colors={kr.assignee_colors} />
                  <Orang t={t} nama={kr.leader_name} colors={kr.leader_color} />
                  <span style={{ fontSize: 12, color: t.textSecondary, textAlign: "right" }}>{kr.bobot ?? "—"}</span>
                  <span style={{ fontSize: 12, color: t.textSecondary, textAlign: "right" }}>{kr.qty_target ?? "—"}</span>
                  <span style={{ fontSize: 12, color: t.textSecondary, textAlign: "right" }}>{kr.qty_result ?? "—"}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <TProgress t={t} value={p} width="100%" height={6} color={st.warna(t)} />
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: st.warna(t), width: 34, textAlign: "right" }}>{p}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </TCard>
  );
}

/* ------------------------------------------------------------------- board */
function BoardView({ t, semua }) {
  const kolom = STATUS.filter((s) => s.id !== "kosong" || semua.some((kr) => statusKr(kr) === "kosong"));

  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(kolom.length, 1)}, minmax(220px,1fr))`, gap: 12, alignItems: "start" }}>
      {kolom.map((s) => {
        const list = semua.filter((kr) => statusKr(kr) === s.id);
        return (
          <div key={s.id} style={{
            background: t.subtle, border: `1px solid ${t.border}`, borderRadius: t.radius.md,
            display: "flex", flexDirection: "column", minHeight: 140,
          }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 7, padding: "10px 12px",
              borderBottom: `1px solid ${t.border}`, position: "sticky", top: 0,
            }}>
              <span style={{ width: 8, height: 8, borderRadius: 3, background: s.warna(t) }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: t.text }}>{s.label}</span>
              <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{list.length}</span>
            </div>

            <div style={{ padding: 10, display: "grid", gap: 8 }}>
              {list.length === 0 && (
                <div style={{ fontSize: 11, color: t.textMuted, padding: "6px 2px" }}>Tidak ada item</div>
              )}
              {list.map((kr) => {
                const p = krPct(kr);
                return (
                  <div key={kr.id} style={{
                    background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.sm,
                    padding: 10, boxShadow: t.shadow.card,
                  }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: t.text, lineHeight: 1.45 }}>{kr.name}</div>
                    <div style={{ marginTop: 4, fontSize: 10.5, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {kr._objective}
                    </div>
                    <div style={{ marginTop: 8 }}><TProgress t={t} value={p} width="100%" height={5} color={s.warna(t)} /></div>
                    <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
                      <Orang t={t} nama={kr.assignee_names} colors={kr.assignee_colors} size={20} />
                      <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, color: s.warna(t) }}>{p}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- timeline */
function TimelineView({ t, objectives, krsByObjective, period }) {
  const awal = period?.start_date ? new Date(period.start_date) : null;
  const akhir = period?.due_date ? new Date(period.due_date) : null;
  const hariIni = new Date();

  const batasAwal = awal && !Number.isNaN(awal.getTime()) ? awal : new Date(hariIni.getFullYear(), hariIni.getMonth(), 1);
  const batasAkhir = akhir && !Number.isNaN(akhir.getTime()) ? akhir : new Date(hariIni.getFullYear(), hariIni.getMonth() + 1, 0);
  const totalHari = Math.max(1, Math.round((batasAkhir - batasAwal) / 86400000) + 1);

  const posisi = (d) => {
    if (!d) return null;
    const tgl = new Date(d);
    if (Number.isNaN(tgl.getTime())) return null;
    const selisih = Math.round((tgl - batasAwal) / 86400000);
    return Math.max(0, Math.min(totalHari, selisih)) / totalHari;
  };

  const posHariIni = posisi(hariIni.toISOString().slice(0, 10));

  // penanda minggu
  const penanda = [];
  for (let i = 0; i <= totalHari; i += 7) {
    const d = new Date(batasAwal.getTime() + i * 86400000);
    penanda.push({
      left: `${(i / totalHari) * 100}%`,
      label: d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
    });
  }

  return (
    <TCard t={t}>
      {/* kepala tanggal */}
      <div style={{ position: "relative", height: 34, borderBottom: `1px solid ${t.border}`, background: t.subtle }}>
        {penanda.map((p) => (
          <span key={p.label} style={{
            position: "absolute", left: p.left, top: 9, transform: "translateX(-50%)",
            fontSize: 10, color: t.textMuted, whiteSpace: "nowrap",
          }}>
            {p.label}
          </span>
        ))}
      </div>

      <div style={{ padding: "10px 16px" }}>
        {objectives.map((o) => {
          const list = krsByObjective[o.id] || [];
          if (!list.length) return null;
          return (
            <div key={o.id} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: t.text, margin: "4px 0 8px" }}>{o.name}</div>
              {list.map((kr) => {
                const mulai = posisi(kr.start_date) ?? 0;
                const selesai = posisi(kr.due_date) ?? 1;
                const kiri = Math.min(mulai, selesai);
                const lebar = Math.max(0.02, Math.abs(selesai - mulai));
                const p = krPct(kr);
                const st = STATUS.find((x) => x.id === statusKr(kr));
                const lewat = kr.due_date && new Date(kr.due_date) < hariIni && p < 100;
                return (
                  <div key={kr.id} style={{ display: "grid", gridTemplateColumns: "minmax(160px,240px) minmax(0,1fr)", gap: 12, alignItems: "center", marginBottom: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {kr.name}
                      </div>
                      <div style={{ fontSize: 10, color: lewat ? t.danger : t.textMuted }}>
                        {kr.start_date || "—"} → {kr.due_date || "—"}{lewat ? " · terlewat" : ""}
                      </div>
                    </div>
                    <div style={{ position: "relative", height: 26, background: t.subtle, borderRadius: 6, border: `1px solid ${t.border}` }}>
                      <div style={{
                        position: "absolute", left: `${kiri * 100}%`, width: `${lebar * 100}%`, top: 4, bottom: 4,
                        borderRadius: 4, background: `color-mix(in srgb, ${st.warna(t)} 22%, transparent)`,
                        border: `1px solid ${st.warna(t)}`, overflow: "hidden",
                      }}>
                        <div style={{ width: `${p}%`, height: "100%", background: st.warna(t), opacity: 0.85 }} />
                      </div>
                      {posHariIni !== null && (
                        <span style={{
                          position: "absolute", left: `${posHariIni * 100}%`, top: -3, bottom: -3,
                          width: 2, background: t.accent, borderRadius: 2,
                        }} />
                      )}
                      <span style={{
                        position: "absolute", right: 6, top: 4, fontSize: 10, fontWeight: 700, color: t.textSecondary,
                      }}>
                        {p}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </TCard>
  );
}

/* ------------------------------------------------------------------- kotak */
function KotakView({ t, objectives, krsByObjective, objectivePct }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px,1fr))", gap: 14 }}>
      {objectives.map((o) => {
        const list = krsByObjective[o.id] || [];
        const pct = objectivePct(o.id);
        const st = STATUS.find((x) => (pct >= 100 ? "tercapai" : pct >= 85 ? "sehat" : pct >= 60 ? "perlu" : "berisiko") === x.id);
        return (
          <TCard key={o.id} t={t}>
            <div style={{ padding: "12px 14px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", gap: 8 }}>
              <Target size={14} color={t.accent} />
              <span style={{ fontSize: 12.5, fontWeight: 700, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {o.name}
              </span>
              <TTag t={t} tone={st.tone}>{st.label}</TTag>
            </div>
            <div style={{ padding: "12px 14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <TProgress t={t} value={pct} width="100%" height={7} color={st.warna(t)} />
                <span style={{ fontSize: 12, fontWeight: 700, color: st.warna(t), width: 38, textAlign: "right" }}>{pct}%</span>
              </div>
              <div style={{ marginTop: 12, display: "grid", gap: 9 }}>
                {list.length === 0 && <span style={{ fontSize: 11, color: t.textMuted }}>Belum ada key result</span>}
                {list.map((kr) => {
                  const p = krPct(kr);
                  return (
                    <div key={kr.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <ListChecks size={12} color={t.textMuted} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: t.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {kr.name}
                      </span>
                      <Orang t={t} nama={kr.assignee_names} colors={kr.assignee_colors} size={18} />
                      <span style={{ fontSize: 11, fontWeight: 700, color: t.accent, width: 34, textAlign: "right" }}>{p}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </TCard>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------- beban kerja */
function BebanView({ t, semua }) {
  const perOrang = {};
  semua.forEach((kr) => {
    const nama = (kr.assignee_names || "").split(",").filter(Boolean);
    const warna = (kr.assignee_colors || "").split(",").filter(Boolean);
    if (!nama.length) {
      perOrang["_tanpa"] = perOrang["_tanpa"] || { nama: "Tanpa assignee", warna: null, kr: [], bobot: 0 };
      perOrang["_tanpa"].kr.push(kr);
      perOrang["_tanpa"].bobot += Number(kr.bobot) || 1;
      return;
    }
    nama.forEach((n, i) => {
      const kunci = n.trim();
      perOrang[kunci] = perOrang[kunci] || { nama: kunci, warna: warna[i] || null, kr: [], bobot: 0 };
      perOrang[kunci].kr.push(kr);
      perOrang[kunci].bobot += Number(kr.bobot) || 1;
    });
  });

  const baris = Object.values(perOrang).sort((a, b) => b.bobot - a.bobot);
  const maks = Math.max(1, ...baris.map((b) => b.bobot));

  return (
    <TCard t={t}>
      <div style={{
        padding: "12px 16px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", gap: 8,
      }}>
        <Users size={15} color={t.accent} />
        <span style={{ fontSize: 13, fontWeight: 700 }}>Beban kerja per anggota</span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{baris.length} orang</span>
      </div>
      <div style={{ padding: "6px 16px 14px" }}>
        {baris.map((b) => {
          const rata = b.kr.length
            ? Math.round(b.kr.reduce((s, kr) => s + krPct(kr), 0) / b.kr.length)
            : 0;
          const st = STATUS.find((x) => (rata >= 100 ? "tercapai" : rata >= 85 ? "sehat" : rata >= 60 ? "perlu" : "berisiko") === x.id);
          return (
            <div key={b.nama} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
              <TAvatar t={t} name={b.nama} size={28} color={b.warna} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {b.nama}
                </div>
                <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 2 }}>
                  {b.kr.length} KR · bobot {b.bobot}
                </div>
              </div>
              <div style={{ width: 160 }}>
                <TProgress t={t} value={(b.bobot / maks) * 100} width="100%" height={6} />
              </div>
              <span style={{ width: 44, textAlign: "right", fontSize: 12, fontWeight: 700, color: st.warna(t) }}>{rata}%</span>
              <TTag t={t} tone={st.tone}>{st.label}</TTag>
            </div>
          );
        })}
        {baris.length === 0 && <div style={{ fontSize: 11.5, color: t.textMuted, padding: "10px 0" }}>Belum ada data.</div>}
        <p style={{ margin: "10px 0 0", fontSize: 10.5, color: t.textMuted }}>
          Batang abu-abu menunjukkan bobot total KR yang dipegang, angka kanan menunjukkan rata-rata capaian.
        </p>
      </div>
    </TCard>
  );
}
