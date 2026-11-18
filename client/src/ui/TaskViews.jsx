/**
 * Mode tampilan untuk daftar task di sebuah workspace: Board, Timeline, dan
 * Kotak (selain mode daftar bawaan). Semua memakai data & aksi yang sama
 * dengan daftar task, jadi tidak ada logika baru yang menduplikasi penyimpanan.
 */
import React, { useState } from "react";
import {
  LayoutGrid, KanbanSquare, CalendarRange, List, Circle, CheckCircle2, Calendar, Trash2,
} from "lucide-react";
import { TCard, TTag, TAvatarStack, TEmpty, TIconButton } from "./kit.jsx";

export const MODE_TAMPILAN = [
  { id: "list", label: "List", icon: List },
  { id: "board", label: "Board", icon: KanbanSquare },
  { id: "timeline", label: "Timeline", icon: CalendarRange },
  { id: "box", label: "Kotak", icon: LayoutGrid },
];

/** Pemilih mode tampilan (segmented control). */
export function ViewSwitcher({ t, value, onChange }) {
  return (
    <div style={{
      display: "inline-flex", gap: 2, padding: 3, borderRadius: t.radius.md,
      background: t.subtle, border: `1px solid ${t.border}`,
    }}>
      {MODE_TAMPILAN.map((m) => {
        const Icon = m.icon;
        const aktif = value === m.id;
        return (
          <button
            key={m.id}
            onClick={() => onChange(m.id)}
            title={m.label}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px",
              borderRadius: t.radius.sm, border: 0, cursor: "pointer", fontFamily: t.font,
              fontSize: 11.5, fontWeight: 600,
              background: aktif ? t.card : "transparent",
              color: aktif ? t.accent : t.textSecondary,
              boxShadow: aktif ? t.shadow.card : "none",
            }}>
            <Icon size={13} /> {m.label}
          </button>
        );
      })}
    </div>
  );
}

/** Satu kartu task yang dipakai di Board dan Kotak. */
function KartuTask({ t, task, STATUS, fmtDate, isLate, onOpen, onToggle, kategori }) {
  const st = STATUS[task.status] || STATUS.todo;
  const names = task.assignee_names ? task.assignee_names.split(",").filter(Boolean) : [];
  const late = isLate(task);
  return (
    <div style={{
      background: t.card, border: `1px solid ${t.border}`, borderRadius: t.radius.sm,
      padding: 10, boxShadow: t.shadow.card,
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 7 }}>
        <button
          onClick={() => onToggle(task)}
          title={task.status === "done" ? "Tandai belum selesai" : "Tandai selesai"}
          style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "flex", marginTop: 1 }}>
          {task.status === "done"
            ? <CheckCircle2 size={15} color={t.success} />
            : <Circle size={15} color={t.gray400} />}
        </button>
        <button
          onClick={() => onOpen(task)}
          style={{
            flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: 0,
            padding: 0, cursor: "pointer", fontFamily: t.font,
          }}>
          <div style={{
            fontSize: 12, fontWeight: 600, lineHeight: 1.45,
            color: task.status === "done" ? t.textMuted : t.text,
            textDecoration: task.status === "done" ? "line-through" : "none",
          }}>
            {task.name}
          </div>
        </button>
      </div>

      {kategori && (
        <div style={{ marginTop: 5, marginLeft: 22, fontSize: 10, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {kategori}
        </div>
      )}

      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
        <TTag t={t} tone={st.tone}>{st.label}</TTag>
        {late && <TTag t={t} tone="danger">Terlambat</TTag>}
        <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6 }}>
          {task.due_date && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10.5, color: late ? t.danger : t.textMuted }}>
              <Calendar size={10} />{fmtDate(task.due_date)}
            </span>
          )}
          {names.length > 0 && <TAvatarStack t={t} names={names} size={18} />}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- board */
export function TaskBoard({ t, tasks, STATUS, fmtDate, isLate, onOpen, onToggle, onStatusChange, namaKategori }) {
  const kolom = Object.keys(STATUS).map((id) => ({ id, ...STATUS[id] }));
  const [seret, setSeret] = React.useState(null); // { task, x, y }
  const [hover, setHover] = React.useState(null); // status kolom tujuan

  /** Cari kolom di bawah kursor. */
  const kolomDi = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const kolomEl = el && el.closest("[data-kolom-status]");
    return kolomEl ? kolomEl.getAttribute("data-kolom-status") : null;
  };

  React.useEffect(() => {
    if (!seret) return undefined;

    const gerak = (e) => {
      e.preventDefault();
      setSeret((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : p));
      setHover(kolomDi(e.clientX, e.clientY));
    };

    const lepas = (e) => {
      const tujuan = kolomDi(e.clientX, e.clientY) || hover;
      const task = seret.task;
      setSeret(null);
      setHover(null);
      if (tujuan && task && task.status !== tujuan && onStatusChange) {
        onStatusChange(task, tujuan);
      }
    };

    const batal = () => { setSeret(null); setHover(null); };

    window.addEventListener("mousemove", gerak);
    window.addEventListener("mouseup", lepas);
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") batal(); });
    return () => {
      window.removeEventListener("mousemove", gerak);
      window.removeEventListener("mouseup", lepas);
    };
  }, [seret, hover, onStatusChange]);

  const mulaiSeret = (e, task) => {
    if (e.button !== 0) return;
    setSeret({ task, x: e.clientX, y: e.clientY });
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, fontSize: 10.5, color: t.textMuted }}>
        <KanbanSquare size={12} /> Geser kartu ke kolom lain untuk mengubah status.
      </div>

      <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(210px, 1fr)", gap: 12, alignItems: "start", overflowX: "auto", paddingBottom: 6 }}>
        {kolom.map((k) => {
          const list = tasks.filter((x) => (x.status || "todo") === k.id);
          const aktif = hover === k.id;
          return (
            <div
              key={k.id}
              data-kolom-status={k.id}
              style={{
                background: aktif ? t.accentSoft : t.subtle,
                border: `1px ${aktif ? "dashed" : "solid"} ${aktif ? t.accent : t.border}`,
                borderRadius: t.radius.md, display: "flex", flexDirection: "column", minHeight: 120,
                transition: "background .12s, border-color .12s",
              }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 7, padding: "9px 12px",
                borderBottom: `1px solid ${t.border}`,
              }}>
                <TTag t={t} tone={k.tone}>{k.label}</TTag>
                <span style={{ marginLeft: "auto", fontSize: 11, color: t.textMuted }}>{list.length}</span>
              </div>
              <div style={{ padding: 9, display: "grid", gap: 8, minHeight: 60 }}>
                {list.length === 0 && (
                  <div style={{ fontSize: 10.5, color: aktif ? t.accent : t.textMuted, padding: "4px 2px" }}>
                    {aktif ? "Lepas di sini" : "Tidak ada task"}
                  </div>
                )}
                {list.map((task) => (
                  <div
                    key={task.id}
                    onMouseDown={(e) => mulaiSeret(e, task)}
                    style={{
                      cursor: "grab",
                      opacity: seret?.task?.id === task.id ? 0.4 : 1,
                      userSelect: "none",
                      borderRadius: t.radius.sm,
                    }}>
                    <KartuTask
                      t={t}
                      task={task}
                      STATUS={STATUS}
                      fmtDate={fmtDate}
                      isLate={isLate}
                      onOpen={onOpen}
                      onToggle={onToggle}
                      kategori={namaKategori(task)}
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* kartu mengikuti kursor */}
      {seret && (
        <div style={{
          position: "fixed", left: seret.x + 12, top: seret.y + 8, zIndex: 999,
          pointerEvents: "none", width: 220, transform: "rotate(-1.5deg)",
          boxShadow: t.shadow.pop, borderRadius: t.radius.sm,
        }}>
          <KartuTask
            t={t}
            task={seret.task}
            STATUS={STATUS}
            fmtDate={fmtDate}
            isLate={isLate}
            onOpen={() => {}}
            onToggle={() => {}}
            kategori={namaKategori(seret.task)}
          />
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- timeline */
export function TaskTimeline({ t, tasks, STATUS, fmtDate, isLate, onOpen, namaKategori }) {
  const berTenggat = tasks.filter((x) => x.due_date);
  const tanpaTenggat = tasks.filter((x) => !x.due_date);

  if (berTenggat.length === 0) {
    return <TCard t={t} padding={26}><TEmpty t={t} title="Belum ada task bertenggat" hint="Isi due date pada task untuk melihat timeline." /></TCard>;
  }

  // Jendela tetap 30 hari. Default: 1 minggu ke belakang + 3 minggu ke depan.
  // Bila mayoritas tenggat berada di luar jendela itu, jendela digeser agar
  // task tetap terlihat (tetap 30 hari, jadi tampilan konsisten).
  const HARI = 30;
  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);

  const semuaTenggat = berTenggat
    .map((x) => new Date(x.due_date))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b);
  const median = semuaTenggat.length
    ? semuaTenggat[Math.floor(semuaTenggat.length / 2)]
    : hariIni;

  const defaultMulai = new Date(hariIni);
  defaultMulai.setDate(defaultMulai.getDate() - 7);
  const defaultAkhir = new Date(defaultMulai);
  defaultAkhir.setDate(defaultAkhir.getDate() + HARI - 1);

  const mulai = new Date(median < defaultMulai || median > defaultAkhir ? median : defaultMulai);
  if (mulai.getTime() !== defaultMulai.getTime()) {
    mulai.setDate(mulai.getDate() - 15); // pusatkan median di tengah jendela
    mulai.setHours(0, 0, 0, 0);
  }
  const akhir = new Date(mulai);
  akhir.setDate(akhir.getDate() + HARI - 1);

  const totalHari = HARI;

  const posisi = (nilai) => {
    const d = new Date(nilai);
    if (Number.isNaN(d.getTime())) return null;
    const selisih = Math.round((d - mulai) / 86400000);
    return Math.max(0, Math.min(totalHari, selisih)) / totalHari;
  };

  // Di luar rentang 30 hari: tetap ditampilkan tapi menempel di tepi.
  const diLuar = berTenggat.filter((x) => {
    const d = new Date(x.due_date);
    return d < mulai || d > akhir;
  });

  const penanda = [];
  for (let i = 0; i < totalHari; i += 5) {
    const d = new Date(mulai.getTime() + i * 86400000);
    penanda.push({
      left: `${(i / totalHari) * 100}%`,
      label: d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
    });
  }
  penanda.push({
    left: "100%",
    label: akhir.toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
  });

  const posHariIni = posisi(hariIni.toISOString().slice(0, 10));

  return (
    <TCard t={t}>
      <div style={{
        display: "flex", alignItems: "center", gap: 8, padding: "9px 14px",
        borderBottom: `1px solid ${t.border}`,
      }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: t.text }}>Rentang 30 hari</span>
        <span style={{ fontSize: 11, color: t.textMuted }}>
          {mulai.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} – {akhir.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
        </span>
        {diLuar.length > 0 && (
          <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>
            {diLuar.length} task di luar rentang (menempel di tepi)
          </span>
        )}
      </div>
      <div style={{ position: "relative", height: 32, borderBottom: `1px solid ${t.border}`, background: t.subtle }}>
        {penanda.map((p) => (
          <span key={p.label} style={{ position: "absolute", left: p.left, top: 8, transform: "translateX(-50%)", fontSize: 10, color: t.textMuted, whiteSpace: "nowrap" }}>
            {p.label}
          </span>
        ))}
      </div>

      <div style={{ padding: "10px 16px" }}>
        {berTenggat.map((task) => {
          const kiri = posisi(task.created_at || Date.now()) ?? 0;
          const kanan = posisi(task.due_date) ?? 1;
          const awal = Math.min(kiri, kanan);
          const lebar = Math.max(0.015, Math.abs(kanan - kiri));
          const st = STATUS[task.status] || STATUS.todo;
          const late = isLate(task);
          const selesai = task.status === "done";
          const warna = selesai ? t.success : late ? t.danger : t.accent;
          return (
            <div key={task.id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(160px,240px)_minmax(0,1fr)] sm:gap-3" style={{ marginBottom: 8 }}>
              <div style={{ minWidth: 0 }}>
                <button
                  onClick={() => onOpen(task)}
                  style={{
                    display: "block", width: "100%", textAlign: "left", background: "transparent", border: 0,
                    padding: 0, cursor: "pointer", fontFamily: t.font, fontSize: 11.5, fontWeight: 600,
                    color: selesai ? t.textMuted : t.text,
                    textDecoration: selesai ? "line-through" : "none",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                  {task.name}
                </button>
                <div style={{ fontSize: 10, color: late ? t.danger : t.textMuted }}>
                  {fmtDate(task.due_date)} · {st.label}{namaKategori(task) ? ` · ${namaKategori(task)}` : ""}
                </div>
              </div>
              <div style={{ position: "relative", height: 24, background: t.subtle, borderRadius: 6, border: `1px solid ${t.border}` }}>
                <div style={{
                  position: "absolute", left: `${awal * 100}%`, width: `${lebar * 100}%`, top: 4, bottom: 4,
                  borderRadius: 4, background: `color-mix(in srgb, ${warna} 22%, transparent)`,
                  border: `1px solid ${warna}`,
                }} />
                {posHariIni !== null && (
                  <span style={{ position: "absolute", left: `${posHariIni * 100}%`, top: -3, bottom: -3, width: 2, background: t.accent, borderRadius: 2 }} />
                )}
              </div>
            </div>
          );
        })}

        {tanpaTenggat.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 10.5, color: t.textMuted }}>
            {tanpaTenggat.length} task tanpa due date tidak ditampilkan di timeline.
          </div>
        )}
      </div>
    </TCard>
  );
}

/* ------------------------------------------------------------------- kotak */
export function TaskKotak({ t, tasks, STATUS, fmtDate, isLate, onOpen, onToggle, namaKategori, kategoriList = [], onHapus }) {
  const grup = {};
  tasks.forEach((task) => {
    const nama = namaKategori(task) || "Tanpa category";
    grup[nama] = grup[nama] || [];
    grup[nama].push(task);
  });

  const urutan = [
    ...kategoriList.map((k) => k.name).filter((n) => grup[n]),
    ...Object.keys(grup).filter((n) => !kategoriList.some((k) => k.name === n)),
  ];

  if (urutan.length === 0) {
    return <TCard t={t} padding={26}><TEmpty t={t} title="Belum ada task" /></TCard>;
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px,1fr))", gap: 14 }}>
      {urutan.map((nama) => {
        const list = grup[nama];
        const selesai = list.filter((x) => x.status === "done").length;
        return (
          <TCard key={nama} t={t}>
            <div style={{ padding: "11px 14px", borderBottom: `1px solid ${t.border}`, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: t.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {nama}
              </span>
              <span style={{ fontSize: 10.5, color: t.textMuted }}>{selesai}/{list.length} selesai</span>
            </div>
            <div style={{ padding: 10, display: "grid", gap: 8 }}>
              {list.map((task) => (
                <div key={task.id} style={{ position: "relative" }}>
                  <KartuTask
                    t={t}
                    task={task}
                    STATUS={STATUS}
                    fmtDate={fmtDate}
                    isLate={isLate}
                    onOpen={onOpen}
                    onToggle={onToggle}
                  />
                  {onHapus && (
                    <span style={{ position: "absolute", top: 8, right: 8 }}>
                      <TIconButton t={t} title="Hapus task" onClick={() => onHapus(task)} style={{ width: 22, height: 22, color: t.danger }}>
                        <Trash2 size={11} />
                      </TIconButton>
                    </span>
                  )}
                </div>
              ))}
            </div>
          </TCard>
        );
      })}
    </div>
  );
}
