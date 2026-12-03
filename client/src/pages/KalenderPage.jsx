/**
 * Halaman "Kalender" (#kalender) — Kalender bulanan khusus Manajemen Agenda.
 * Agenda yang dibuat di sini otomatis muncul juga di halaman "Tugas Saya".
 * Mendukung:
 * - Klik tanggal mana saja atau tombol "+ Agenda baru" untuk membuat agenda
 * - Klik agenda untuk melihat detail, mengedit, atau menghapus
 * - Drag-and-drop agenda ke tanggal lain untuk memindah jadwal
 * - Filter "Semua agenda" vs "Agenda saya"
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Lock,
} from "lucide-react";
import { api } from "../api.js";
import { TButton, TCard } from "../ui/kit.jsx";
import { AgendaModal } from "../components/AgendaModal.jsx";
import { GoogleCalendarModal } from "../components/GoogleCalendarModal.jsx";
import { showError, showSuccess } from "../utils/alert.js";

const BULAN_PENUH = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const HARI_SINGKAT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function hariIniIso() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function selisihHari(isoA, isoB) {
  const a = new Date(`${isoA}T00:00:00Z`).getTime();
  const b = new Date(`${isoB}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

function geserTanggal(iso, deltaHari) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaHari);
  return d.toISOString().slice(0, 10);
}

function bangunGridBulan(year, month) {
  // Senin = 0, ..., Minggu = 6
  const first = new Date(Date.UTC(year, month - 1, 1));
  const startDow = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const cells = [];
  for (let i = startDow - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1, -i));
    cells.push({ iso: d.toISOString().slice(0, 10), day: d.getUTCDate(), inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push({ iso, day, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const idx = cells.length - (startDow + daysInMonth) + 1;
    const d = new Date(Date.UTC(year, month, idx));
    cells.push({ iso: d.toISOString().slice(0, 10), day: d.getUTCDate(), inMonth: false });
  }
  return cells;
}

export function KalenderPage({ t, currentUser }) {
  const today = useMemo(() => hariIniIso(), []);
  const [ym, setYm] = useState(() => {
    const [y, m] = today.split("-").map(Number);
    return { year: y, month: m };
  });
  const [scope, setScope] = useState("all"); // "all" | "mine"
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [dragHoverDate, setDragHoverDate] = useState(null);
  const [modalAgenda, setModalAgenda] = useState(null);
  const [showGcalModal, setShowGcalModal] = useState(false);
  const canManageGcal = Boolean(
    currentUser?.is_admin || String(currentUser?.role || "").toLowerCase() === "helpdesk" || Number(currentUser?.is_hr) === 1
  );

  const muat = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getKalender({ year: ym.year, month: ym.month, scope });
      setData(res);
    } catch (e) {
      showError("Gagal memuat kalender: " + e.message);
    } finally {
      setLoading(false);
    }
  }, [ym.year, ym.month, scope]);

  useEffect(() => {
    muat();
  }, [muat]);

  const cells = useMemo(() => bangunGridBulan(ym.year, ym.month), [ym.year, ym.month]);

  // Petakan agenda ke setiap tanggal di grid (termasuk agenda multi-hari)
  const agendasByDate = useMemo(() => {
    const map = {};
    const list = data?.agendas || [];
    const filtered =
      scope === "mine"
        ? list.filter(
            (ag) =>
              ag.created_by === currentUser?.id ||
              (Array.isArray(ag.participants) && ag.participants.some((p) => p.id === currentUser?.id))
          )
        : list;

    for (const ag of filtered) {
      const start = ag.start_date;
      const end = ag.end_date && ag.end_date >= start ? ag.end_date : start;
      for (const c of cells) {
        if (c.iso >= start && c.iso <= end) {
          (map[c.iso] = map[c.iso] || []).push(ag);
        }
      }
    }
    return map;
  }, [data?.agendas, cells, scope, currentUser?.id]);

  function pindahBulan(delta) {
    setYm((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      return { year: y, month: m };
    });
  }

  function keHariIni() {
    const [y, m] = today.split("-").map(Number);
    setYm({ year: y, month: m });
  }

  async function handleDrop(e, targetIso) {
    e.preventDefault();
    setDragHoverDate(null);
    const raw = e.dataTransfer.getData("application/json");
    if (!raw) return;
    try {
      const payload = JSON.parse(raw);
      if (payload.type === "agenda") {
        if (payload.start_date === targetIso) return;
        const delta = selisihHari(payload.start_date, targetIso);
        const newEnd = payload.end_date ? geserTanggal(payload.end_date, delta) : targetIso;
        await api.updateAgenda(payload.id, { start_date: targetIso, end_date: newEnd });
        showSuccess(`Agenda dipindah ke ${targetIso}`);
        muat();
      }
    } catch (err) {
      showError("Gagal memindah jadwal agenda: " + err.message);
    }
  }

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px 48px", width: "100%", boxSizing: "border-box" }}>
      {/* HEADER */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              onClick={() => pindahBulan(-1)}
              aria-label="Bulan sebelumnya"
              style={{
                width: 32,
                height: 32,
                borderRadius: t.radius.md,
                border: `1px solid ${t.border}`,
                background: t.card,
                color: t.text,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft size={16} />
            </button>
            <h1 style={{ margin: "0 8px", fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text, minWidth: 165, textAlign: "center" }}>
              {BULAN_PENUH[ym.month - 1]} {ym.year}
            </h1>
            <button
              type="button"
              onClick={() => pindahBulan(1)}
              aria-label="Bulan berikutnya"
              style={{
                width: 32,
                height: 32,
                borderRadius: t.radius.md,
                border: `1px solid ${t.border}`,
                background: t.card,
                color: t.text,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <TButton t={t} size="sm" variant="default" onClick={keHariIni}>
            Hari ini
          </TButton>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {canManageGcal && (
            <TButton
              t={t}
              size="sm"
              variant="default"
              onClick={() => setShowGcalModal(true)}
              title="Sinkronisasi 2 arah Google Calendar"
            >
              Google Calendar
            </TButton>
          )}
          <TButton
            t={t}
            size="sm"
            variant="primary"
            onClick={() => setModalAgenda({ agenda: null, defaultDate: today })}
            style={{ boxShadow: "none" }}
          >
            <CalendarIcon size={14} /> + Agenda baru
          </TButton>
        </div>
      </div>

      {/* FILTER BAR */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div
          style={{
            display: "inline-flex",
            padding: 2,
            gap: 2,
            borderRadius: t.radius.md,
            background: t.subtle,
            border: `1px solid ${t.border}`,
          }}
        >
          {[
            { id: "all", label: "Semua agenda" },
            { id: "mine", label: "Agenda saya" },
          ].map((o) => {
            const on = scope === o.id;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => setScope(o.id)}
                style={{
                  height: 28,
                  padding: "0 12px",
                  border: 0,
                  borderRadius: t.radius.sm,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  background: on ? t.card : "transparent",
                  color: on ? t.accent : t.textSecondary,
                  boxShadow: on ? t.shadow.card : "none",
                }}
              >
                {o.label}
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: 11.5, color: t.textMuted }}>
          Klik tanggal untuk membuat agenda · geser agenda ke tanggal lain untuk memindah jadwal
        </div>
      </div>

      {/* GRID KALENDER BULANAN */}
      <TCard t={t} style={{ overflow: "hidden" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            background: t.subtle,
            borderBottom: `1px solid ${t.border}`,
          }}
        >
          {HARI_SINGKAT.map((h) => (
            <div
              key={h}
              style={{
                padding: "8px 10px",
                fontSize: 11.5,
                fontWeight: 700,
                color: t.textMuted,
                textAlign: "center",
              }}
            >
              {h}
            </div>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            opacity: loading && !data ? 0.6 : 1,
          }}
        >
          {cells.map((cell, idx) => {
            const isToday = cell.iso === today;
            const list = agendasByDate[cell.iso] || [];
            const isHover = dragHoverDate === cell.iso;
            return (
              <div
                key={cell.iso}
                onClick={() => setModalAgenda({ agenda: null, defaultDate: cell.iso })}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragHoverDate !== cell.iso) setDragHoverDate(cell.iso);
                }}
                onDragLeave={() => dragHoverDate === cell.iso && setDragHoverDate(null)}
                onDrop={(e) => handleDrop(e, cell.iso)}
                style={{
                  minHeight: 88,
                  padding: 6,
                  borderRight: (idx + 1) % 7 === 0 ? "none" : `1px solid ${t.border}`,
                  borderBottom: `1px solid ${t.border}`,
                  background: isHover
                    ? t.accentSoft
                    : cell.inMonth
                    ? t.card
                    : t.subtle,
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  transition: "background 0.1s",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 99,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: isToday ? 800 : 600,
                      background: isToday ? t.accent : "transparent",
                      color: isToday ? "#fff" : cell.inMonth ? t.text : t.textMuted,
                    }}
                  >
                    {cell.day}
                  </span>
                </div>

                {list.map((ag) => (
                  <div
                    key={`ag-${ag.id}-${cell.iso}`}
                    draggable={Boolean(ag.can_edit)}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.setData(
                        "application/json",
                        JSON.stringify({
                          type: "agenda",
                          id: ag.id,
                          start_date: ag.start_date,
                          end_date: ag.end_date,
                        })
                      );
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setModalAgenda({ agenda: ag, defaultDate: ag.start_date });
                    }}
                    title={`${ag.title}${ag.start_time ? " (" + ag.start_time + ")" : ""}${ag.is_locked ? " · Terkunci (sudah terlewat)" : ""}`}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "3px 6px",
                      borderRadius: 5,
                      background: ag.is_locked ? t.subtle : `${ag.color || "#2F5BEA"}22`,
                      borderLeft: `3px solid ${ag.is_locked ? t.textMuted : ag.color || "#2F5BEA"}`,
                      color: ag.is_locked ? t.textMuted : t.text,
                      opacity: ag.is_locked ? 0.8 : 1,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      cursor: ag.can_edit ? "grab" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {ag.is_locked && <Lock size={10} style={{ flexShrink: 0 }} />}
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      {ag.start_time ? (
                        <span style={{ opacity: 0.75, marginRight: 4 }}>{ag.start_time}</span>
                      ) : null}
                      {ag.title}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </TCard>

      {/* MODAL AGENDA */}
      {modalAgenda && (
        <AgendaModal
          t={t}
          agenda={modalAgenda.agenda}
          defaultDate={modalAgenda.defaultDate}
          currentUser={currentUser}
          onClose={() => setModalAgenda(null)}
          onSaved={muat}
        />
      )}

      {showGcalModal && (
        <GoogleCalendarModal
          t={t}
          onClose={() => setShowGcalModal(false)}
          onSynced={muat}
        />
      )}
    </div>
    </div>
  );
}
