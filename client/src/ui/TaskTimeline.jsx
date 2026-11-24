/**
 * Timeline (Gantt) task workspace — interaktif ala ClickUp.
 *
 *  - Satu wadah gulir: kolom task (kiri) menempel saat digulir ke samping,
 *    header tanggal menempel saat digulir ke bawah, sehingga baris kiri dan bar
 *    kanan selalu sejajar.
 *  - Skala Hari / Minggu / Bulan, tombol "Hari ini", pengelompokan per
 *    Category atau Status (bisa dilipat).
 *  - Seret bar untuk menggeser jadwal, seret tepi kiri/kanan untuk mengubah
 *    tanggal mulai/selesai, klik baris task yang belum terjadwal untuk
 *    menjadwalkannya, klik bar untuk membuka detail.
 *
 * Tanggal dihitung sebagai nomor hari UTC dari string "YYYY-MM-DD" supaya tidak
 * bergeser karena zona waktu.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarRange, ChevronDown, ChevronRight, Crosshair } from "lucide-react";
import { TCard, TAvatarStack, TEmpty } from "./kit.jsx";

const HARI_MS = 86400000;
const LEBAR_KIRI = 300;
const TINGGI_BARIS = 38;
const TINGGI_GRUP = 34;

const SKALA = {
  hari: { label: "Hari", px: 44 },
  minggu: { label: "Minggu", px: 22 },
  bulan: { label: "Bulan", px: 7 },
};

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI_SINGKAT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

/* ------------------------------------------------------------ utilitas tanggal */
function keNomor(nilai) {
  if (nilai === null || nilai === undefined || nilai === "") return null;
  let y, m, d;
  if (typeof nilai === "number") {
    const t = new Date(nilai);
    [y, m, d] = [t.getFullYear(), t.getMonth() + 1, t.getDate()];
  } else {
    const cocok = String(nilai).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!cocok) {
      const t = new Date(nilai);
      if (Number.isNaN(t.getTime())) return null;
      [y, m, d] = [t.getFullYear(), t.getMonth() + 1, t.getDate()];
    } else {
      [y, m, d] = [Number(cocok[1]), Number(cocok[2]), Number(cocok[3])];
    }
  }
  return Math.round(Date.UTC(y, m - 1, d) / HARI_MS);
}
const keTanggal = (n) => new Date(n * HARI_MS); // dibaca dengan getUTC*
const keISO = (n) => keTanggal(n).toISOString().slice(0, 10);
const hariIniNomor = () => {
  const s = new Date();
  return Math.round(Date.UTC(s.getFullYear(), s.getMonth(), s.getDate()) / HARI_MS);
};
const fmt = (n, tahun = false) => {
  const d = keTanggal(n);
  return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]}${tahun ? " " + d.getUTCFullYear() : ""}`;
};

/** Jadwal task dalam nomor hari; null bila belum terjadwal. */
function jadwal(task) {
  const s = keNomor(task.start_date);
  const e = keNomor(task.due_date);
  if (s === null && e === null) return null;
  const a = s ?? e;
  const b = e ?? s;
  return { mulai: Math.min(a, b), selesai: Math.max(a, b) };
}

function warnaStatus(t, status) {
  return {
    todo: t.gray500,
    in_progress: t.accent,
    blocked: t.danger,
    on_hold: t.warning,
    done: t.success,
  }[status] || t.gray500;
}

/* --------------------------------------------------------------- komponen */
export function TaskTimeline({
  t,
  tasks,
  STATUS,
  isLate,
  onOpen,
  onUbahTanggal,
  namaKategori,
  kategoriList = [],
}) {
  const bolehUbah = typeof onUbahTanggal === "function";
  const [skala, setSkala] = useState("hari");
  const [grup, setGrup] = useState("kategori");
  const [terlipat, setTerlipat] = useState({});
  const [seret, setSeret] = useState(null); // { id, mode, x0, mulai, selesai, geser }
  const [hoverBuat, setHoverBuat] = useState(null); // { id, hari }
  const gulirRef = useRef(null);
  const px = SKALA[skala].px;
  const hariIni = hariIniNomor();

  /* -------------------------------------------------------- rentang tanggal */
  const { awal, jumlahHari } = useMemo(() => {
    const semua = tasks.map(jadwal).filter(Boolean);
    let min = Math.min(hariIni, ...semua.map((j) => j.mulai));
    let max = Math.max(hariIni, ...semua.map((j) => j.selesai));
    const minimal = { hari: 42, minggu: 84, bulan: 240 }[skala];
    min -= skala === "bulan" ? 30 : 7;
    max += skala === "bulan" ? 60 : 21;
    if (max - min + 1 < minimal) max = min + minimal - 1;
    // Mulai dari hari Senin agar garis minggu rapi.
    const hariMinggu = keTanggal(min).getUTCDay(); // 0 = Minggu
    min -= (hariMinggu + 6) % 7;
    return { awal: min, jumlahHari: max - min + 1 };
  }, [tasks, skala, hariIni]);

  const lebarGrid = jumlahHari * px;
  const xHari = (n) => (n - awal) * px;

  /* ------------------------------------------------------------- grup baris */
  const kelompok = useMemo(() => {
    if (grup === "tanpa") return [{ id: "semua", label: "Semua task", warna: t.accent, tasks }];
    if (grup === "status") {
      return Object.keys(STATUS)
        .map((id) => ({ id, label: STATUS[id].label, warna: warnaStatus(t, id), tasks: tasks.filter((x) => (x.status || "todo") === id) }))
        .filter((g) => g.tasks.length);
    }
    const peta = new Map();
    tasks.forEach((task) => {
      const nama = namaKategori(task) || "Tanpa category";
      if (!peta.has(nama)) peta.set(nama, []);
      peta.get(nama).push(task);
    });
    const urut = [
      ...kategoriList.map((k) => k.name).filter((n) => peta.has(n)),
      ...[...peta.keys()].filter((n) => !kategoriList.some((k) => k.name === n)),
    ];
    return urut.map((nama) => ({
      id: nama,
      label: nama,
      warna: kategoriList.find((k) => k.name === nama)?.color || t.accent,
      tasks: peta.get(nama),
    }));
  }, [grup, tasks, STATUS, t, namaKategori, kategoriList]);

  // Urutkan task dalam grup: terjadwal (mulai paling awal) dulu.
  const urutkan = (list) =>
    [...list].sort((a, b) => {
      const ja = jadwal(a);
      const jb = jadwal(b);
      if (!ja && !jb) return 0;
      if (!ja) return 1;
      if (!jb) return -1;
      return ja.mulai - jb.mulai || ja.selesai - jb.selesai;
    });

  /* ------------------------------------------------- gulir ke "hari ini" */
  const keHariIni = (halus = true) => {
    const el = gulirRef.current;
    if (!el) return;
    const tujuan = xHari(hariIni) - (el.clientWidth - LEBAR_KIRI) / 3;
    el.scrollTo({ left: Math.max(0, tujuan), behavior: halus ? "smooth" : "auto" });
  };
  useLayoutEffect(() => {
    keHariIni(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skala, awal]);

  /* --------------------------------------------------------------- seret */
  useEffect(() => {
    if (!seret) return undefined;
    const gerak = (e) => {
      const geser = Math.round((e.clientX - seret.x0) / px);
      setSeret((p) => (p && p.geser !== geser ? { ...p, geser, bergerak: true } : p));
    };
    const lepas = () => {
      const s = seret;
      setSeret(null);
      const hasil = hitungSeret(s);
      if (!s.bergerak || (hasil.mulai === s.mulai && hasil.selesai === s.selesai)) {
        if (s.mode === "geser") {
          const task = tasks.find((x) => x.id === s.id);
          if (task) onOpen(task);
        }
        return;
      }
      const task = tasks.find((x) => x.id === s.id);
      if (task) onUbahTanggal(task, { start_date: keISO(hasil.mulai), due_date: keISO(hasil.selesai) });
    };
    const batal = (e) => {
      if (e.key === "Escape") setSeret(null);
    };
    window.addEventListener("pointermove", gerak);
    window.addEventListener("pointerup", lepas);
    window.addEventListener("keydown", batal);
    return () => {
      window.removeEventListener("pointermove", gerak);
      window.removeEventListener("pointerup", lepas);
      window.removeEventListener("keydown", batal);
    };
  }, [seret, px, tasks, onOpen, onUbahTanggal]);

  function hitungSeret(s) {
    if (!s) return null;
    const g = s.geser || 0;
    if (s.mode === "kiri") return { mulai: Math.min(s.mulai + g, s.selesai), selesai: s.selesai };
    if (s.mode === "kanan") return { mulai: s.mulai, selesai: Math.max(s.selesai + g, s.mulai) };
    return { mulai: s.mulai + g, selesai: s.selesai + g };
  }

  const mulaiSeret = (e, task, mode, j) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!bolehUbah && mode !== "geser") return;
    setSeret({ id: task.id, mode: bolehUbah ? mode : "geser", x0: e.clientX, mulai: j.mulai, selesai: j.selesai, geser: 0, bergerak: false });
  };

  /** Nomor hari di bawah kursor pada area grid sebuah baris. */
  const hariDiKursor = (e) => {
    const kotak = e.currentTarget.getBoundingClientRect();
    return awal + Math.floor((e.clientX - kotak.left) / px);
  };

  /* -------------------------------------------------------- header tanggal */
  const header = useMemo(() => {
    const bulan = [];
    const bawah = [];
    for (let i = 0; i < jumlahHari; i++) {
      const n = awal + i;
      const d = keTanggal(n);
      if (i === 0 || d.getUTCDate() === 1) {
        if (bulan.length) bulan[bulan.length - 1].hari = n - bulan[bulan.length - 1].n;
        bulan.push({ n, label: `${BULAN_PANJANG[d.getUTCMonth()]} ${d.getUTCFullYear()}`, hari: jumlahHari - i });
      }
      const senin = d.getUTCDay() === 1;
      if (skala === "hari") bawah.push({ n, atas: HARI_SINGKAT[d.getUTCDay()], label: d.getUTCDate(), lebar: px });
      else if (senin) bawah.push({ n, label: skala === "minggu" ? `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]}` : d.getUTCDate(), lebar: px * 7 });
    }
    return { bulan, bawah };
  }, [awal, jumlahHari, skala, px]);

  const akhirPekan = useMemo(() => {
    if (skala === "bulan") return [];
    const hasil = [];
    for (let i = 0; i < jumlahHari; i++) {
      const hari = keTanggal(awal + i).getUTCDay();
      if (hari === 0 || hari === 6) hasil.push(awal + i);
    }
    return hasil;
  }, [awal, jumlahHari, skala]);

  const garis = skala === "hari"
    ? `repeating-linear-gradient(to right, transparent 0 ${px - 1}px, ${t.border} ${px - 1}px ${px}px)`
    : `repeating-linear-gradient(to right, transparent 0 ${px * 7 - 1}px, ${t.border} ${px * 7 - 1}px ${px * 7}px)`;

  /* ------------------------------------------------------------- tampilan */
  if (tasks.length === 0) {
    return <TCard t={t} padding={26}><TEmpty t={t} title="Belum ada task" hint="Tambahkan task untuk melihatnya di timeline." /></TCard>;
  }

  const terjadwal = tasks.filter((x) => jadwal(x)).length;
  const tombolSegmen = (aktif) => ({
    height: 26, padding: "0 10px", border: 0, borderRadius: 6, cursor: "pointer",
    fontFamily: t.font, fontSize: 11.5, fontWeight: 600,
    background: aktif ? t.card : "transparent", color: aktif ? t.accent : t.textSecondary,
    boxShadow: aktif ? t.shadow.card : "none",
  });
  const segmen = { display: "inline-flex", gap: 2, padding: 2, borderRadius: 8, background: t.subtle, border: `1px solid ${t.border}` };
  const sel = { position: "sticky", left: 0, zIndex: 3, background: t.card, borderRight: `1px solid ${t.border}` };

  return (
    <TCard t={t} style={{ overflow: "hidden" }}>
      {/* toolbar */}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "9px 12px", borderBottom: `1px solid ${t.border}` }}>
        <CalendarRange size={14} color={t.accent} />
        <span style={{ fontSize: 12, fontWeight: 700, color: t.text }}>Timeline</span>
        <span style={{ fontSize: 11, color: t.textMuted }}>
          {terjadwal}/{tasks.length} task terjadwal
        </span>
        <span style={{ marginLeft: "auto", display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <span role="group" aria-label="Kelompokkan" style={segmen}>
            {[["kategori", "Category"], ["status", "Status"], ["tanpa", "Tanpa grup"]].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={grup === id} onClick={() => setGrup(id)} style={tombolSegmen(grup === id)}>
                {label}
              </button>
            ))}
          </span>
          <span role="group" aria-label="Skala" style={segmen}>
            {Object.entries(SKALA).map(([id, s]) => (
              <button key={id} type="button" aria-pressed={skala === id} onClick={() => setSkala(id)} style={tombolSegmen(skala === id)}>
                {s.label}
              </button>
            ))}
          </span>
          <button
            type="button"
            onClick={() => keHariIni(true)}
            style={{ ...tombolSegmen(false), display: "inline-flex", alignItems: "center", gap: 5, border: `1px solid ${t.border}`, background: t.card }}>
            <Crosshair size={12} /> Hari ini
          </button>
        </span>
      </div>

      {/* wadah gulir tunggal */}
      <div
        ref={gulirRef}
        data-timeline
        style={{
          position: "relative", overflow: "auto", maxHeight: "68vh",
          userSelect: seret ? "none" : "auto", cursor: seret ? (seret.mode === "geser" ? "grabbing" : "ew-resize") : "auto",
        }}>
        <div style={{ width: LEBAR_KIRI + lebarGrid, position: "relative" }}>
          {/* header */}
          <div style={{ position: "sticky", top: 0, zIndex: 5, display: "flex", background: t.card, borderBottom: `1px solid ${t.border}` }}>
            <div style={{ ...sel, zIndex: 6, width: LEBAR_KIRI, flex: "none", display: "flex", alignItems: "flex-end", padding: "0 12px 8px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: t.textMuted }}>
              Task
            </div>
            <div style={{ position: "relative", width: lebarGrid, height: skala === "hari" ? 52 : 44, flex: "none" }}>
              {header.bulan.map((b) => (
                <span key={b.n} style={{
                  position: "absolute", left: xHari(b.n), width: b.hari * px, top: 0, height: 22,
                  borderLeft: b.n === awal ? "none" : `1px solid ${t.border}`,
                }}>
                  {/* Nama bulan menempel di tepi kiri selama bulannya masih terlihat. */}
                  <span style={{
                    position: "sticky", left: LEBAR_KIRI + 8, display: "inline-flex", alignItems: "center", height: 22, padding: "0 8px",
                    fontSize: 11, fontWeight: 700, color: t.text, whiteSpace: "nowrap",
                  }}>
                    {b.label}
                  </span>
                </span>
              ))}
              {header.bawah.map((h) => {
                const hariIniSel = skala === "hari" && h.n === hariIni;
                return (
                  <span key={h.n} style={{
                    position: "absolute", left: xHari(h.n), top: 22, width: h.lebar, bottom: 0,
                    display: "flex", flexDirection: "column", alignItems: skala === "hari" ? "center" : "flex-start",
                    justifyContent: "center", paddingLeft: skala === "hari" ? 0 : 5,
                    fontSize: 10.5, color: t.textMuted, fontWeight: hariIniSel ? 700 : 500,
                    whiteSpace: "nowrap",
                  }}>
                    {h.atas && <span style={{ fontSize: 9, opacity: 0.85, color: hariIniSel ? t.accent : undefined }}>{h.atas}</span>}
                    <span style={hariIniSel ? { background: t.accent, color: t.onAccent, borderRadius: 999, padding: "0 6px" } : undefined}>{h.label}</span>
                  </span>
                );
              })}
            </div>
          </div>

          {/* badan: latar (garis, akhir pekan, hari ini) */}
          <div style={{ position: "relative" }}>
            <div aria-hidden style={{ position: "absolute", left: LEBAR_KIRI, top: 0, bottom: 0, width: lebarGrid, backgroundImage: garis, pointerEvents: "none" }}>
              {akhirPekan.map((n) => (
                <span key={n} style={{ position: "absolute", left: xHari(n), width: px, top: 0, bottom: 0, background: t.subtle, opacity: 0.8 }} />
              ))}
              <span data-garis-hari-ini style={{ position: "absolute", left: xHari(hariIni) + px / 2 - 1, width: 2, top: 0, bottom: 0, background: t.accent, opacity: 0.75, zIndex: 2 }} />
            </div>

            {kelompok.map((g) => {
              const lipat = !!terlipat[g.id];
              return (
                <div key={g.id}>
                  {/* baris grup */}
                  <div style={{ display: "flex", height: TINGGI_GRUP, borderBottom: `1px solid ${t.border}`, background: t.subtle }}>
                    <button
                      type="button"
                      onClick={() => setTerlipat((p) => ({ ...p, [g.id]: !lipat }))}
                      style={{ ...sel, background: t.subtle, width: LEBAR_KIRI, flex: "none", display: "flex", alignItems: "center", gap: 7, padding: "0 10px", border: 0, borderRight: `1px solid ${t.border}`, cursor: "pointer", fontFamily: t.font, textAlign: "left" }}>
                      {lipat ? <ChevronRight size={14} color={t.textMuted} /> : <ChevronDown size={14} color={t.textMuted} />}
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: g.warna, flex: "none" }} />
                      <span style={{ fontSize: 12, fontWeight: 700, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.label}</span>
                      <span style={{ marginLeft: "auto", fontSize: 10.5, color: t.textMuted }}>{g.tasks.length}</span>
                    </button>
                    <div style={{ width: lebarGrid, flex: "none" }} />
                  </div>

                  {!lipat && urutkan(g.tasks).map((task) => {
                    const asli = jadwal(task);
                    const sedangSeret = seret?.id === task.id;
                    const j = sedangSeret ? hitungSeret(seret) : asli;
                    const st = STATUS[task.status] || STATUS.todo;
                    const warna = warnaStatus(t, task.status || "todo");
                    const terlambat = isLate(task);
                    const selesai = task.status === "done";
                    const nama = task.assignee_names ? task.assignee_names.split(",").filter(Boolean) : [];
                    const lebarBar = j ? (j.selesai - j.mulai + 1) * px : 0;
                    const labelDiDalam = lebarBar >= 110;
                    return (
                      <div key={task.id} data-baris-task={task.id} style={{ display: "flex", height: TINGGI_BARIS, borderBottom: `1px solid ${t.border}` }}>
                        {/* kolom kiri */}
                        <div style={{ ...sel, width: LEBAR_KIRI, flex: "none", display: "flex", alignItems: "center", gap: 8, padding: "0 10px 0 28px" }}>
                          <span title={st.label} style={{ width: 8, height: 8, borderRadius: 999, background: warna, flex: "none" }} />
                          <button
                            type="button"
                            onClick={() => onOpen(task)}
                            title={task.name}
                            style={{
                              flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: 0, padding: 0, cursor: "pointer",
                              fontFamily: t.font, fontSize: 12, fontWeight: 600, color: selesai ? t.textMuted : t.text,
                              textDecoration: selesai ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                            }}>
                            {task.name}
                          </button>
                          {nama.length > 0 && <TAvatarStack t={t} names={nama} size={20} max={2} />}
                        </div>

                        {/* area grid */}
                        <div
                          onPointerMove={(e) => {
                            if (asli || !bolehUbah || seret) return;
                            const hari = hariDiKursor(e);
                            setHoverBuat((p) => (p?.id === task.id && p.hari === hari ? p : { id: task.id, hari }));
                          }}
                          onPointerLeave={() => setHoverBuat((p) => (p?.id === task.id ? null : p))}
                          onClick={(e) => {
                            if (asli || !bolehUbah) return;
                            const hari = hariDiKursor(e);
                            setHoverBuat(null);
                            onUbahTanggal(task, { start_date: keISO(hari), due_date: keISO(hari) });
                          }}
                          style={{ position: "relative", width: lebarGrid, flex: "none", cursor: !asli && bolehUbah ? "copy" : "default" }}>
                          {j ? (
                            <>
                              <div
                                data-bar-task={task.id}
                                data-tgl-mulai={keISO(j.mulai)}
                                data-tgl-selesai={keISO(j.selesai)}
                                role="button"
                                tabIndex={0}
                                aria-label={`${task.name}: ${fmt(j.mulai, true)} – ${fmt(j.selesai, true)}`}
                                title={`${task.name}\n${fmt(j.mulai, true)} – ${fmt(j.selesai, true)} · ${j.selesai - j.mulai + 1} hari${bolehUbah ? "\nSeret untuk menggeser, tarik tepi untuk mengubah tanggal" : ""}`}
                                onKeyDown={(e) => { if (e.key === "Enter") onOpen(task); }}
                                onPointerDown={(e) => mulaiSeret(e, task, "geser", asli)}
                                className="bar-timeline"
                                style={{
                                  position: "absolute", top: 7, height: TINGGI_BARIS - 14, left: xHari(j.mulai) + 1, width: Math.max(lebarBar - 2, 8),
                                  borderRadius: 6, background: selesai ? `color-mix(in srgb, ${warna} 55%, ${t.card})` : warna,
                                  outline: terlambat ? `2px solid ${t.danger}` : "none", outlineOffset: 1,
                                  boxShadow: sedangSeret ? t.shadow.pop : "0 1px 2px rgba(10,17,48,.18)",
                                  cursor: bolehUbah ? (sedangSeret ? "grabbing" : "grab") : "pointer",
                                  display: "flex", alignItems: "center", zIndex: sedangSeret ? 4 : 1,
                                  touchAction: "none",
                                }}>
                                {bolehUbah && (
                                  <span data-handle="kiri" onPointerDown={(e) => mulaiSeret(e, task, "kiri", asli)}
                                    style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 8, cursor: "ew-resize", borderRadius: "6px 0 0 6px" }} className="pegangan-bar" />
                                )}
                                {labelDiDalam && (
                                  <span style={{ padding: "0 10px", fontSize: 11, fontWeight: 600, color: (task.status || "todo") === "in_progress" ? t.onAccent : "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", pointerEvents: "none" }}>
                                    {task.name}
                                  </span>
                                )}
                                {bolehUbah && (
                                  <span data-handle="kanan" onPointerDown={(e) => mulaiSeret(e, task, "kanan", asli)}
                                    style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 8, cursor: "ew-resize", borderRadius: "0 6px 6px 0" }} className="pegangan-bar" />
                                )}
                              </div>
                              {!labelDiDalam && (
                                <span style={{
                                  position: "absolute", left: xHari(j.selesai + 1) + 6, top: 0, bottom: 0, display: "flex", alignItems: "center",
                                  fontSize: 11, fontWeight: 600, color: t.textSecondary, whiteSpace: "nowrap", pointerEvents: "none",
                                }}>
                                  {task.name}
                                </span>
                              )}
                              {sedangSeret && seret.bergerak && (
                                <span data-tooltip-seret style={{
                                  position: "absolute", left: xHari(j.mulai), top: -22, zIndex: 6, padding: "2px 7px", borderRadius: 6,
                                  background: t.text, color: t.card, fontSize: 10.5, fontWeight: 600, whiteSpace: "nowrap", pointerEvents: "none",
                                }}>
                                  {fmt(j.mulai)} – {fmt(j.selesai)} · {j.selesai - j.mulai + 1} hari
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              {hoverBuat?.id === task.id && (
                                <span aria-hidden style={{
                                  position: "absolute", top: 7, height: TINGGI_BARIS - 14, left: xHari(hoverBuat.hari) + 1, width: Math.max(px - 2, 8),
                                  borderRadius: 6, border: `1.5px dashed ${t.accent}`, background: t.accentSoft, pointerEvents: "none",
                                }} />
                              )}
                              <span style={{
                                position: "sticky", left: LEBAR_KIRI + 12, display: "inline-flex", alignItems: "center", height: "100%",
                                fontSize: 10.5, color: t.textMuted, pointerEvents: "none", whiteSpace: "nowrap",
                              }}>
                                {bolehUbah ? "Belum terjadwal — klik tanggal untuk menjadwalkan" : "Belum terjadwal"}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <style>{`
        .bar-timeline .pegangan-bar { opacity: 0; transition: opacity .12s; background: rgba(255,255,255,.35); }
        .bar-timeline:hover .pegangan-bar { opacity: 1; }
        .bar-timeline:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
      `}</style>
    </TCard>
  );
}
