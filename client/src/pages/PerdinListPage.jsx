import React, { useEffect, useRef, useState } from "react";
import {
  Plane,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Download,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, StatusBadge, EmptyState, Skeleton } from "../components/UI.jsx";
import { DatePicker, formatDdMmYyyy } from "../components/DatePicker.jsx";
import { api } from "../api.js";
import { boleh } from "../lib/izin.js";
import { LABEL_STATUS, NADA_STATUS, LABEL_KEUANGAN, rupiah } from "../lib/perdin.js";
import { showError } from "../utils/alert.js";

const PER_HALAMAN = 25;

function rentangDdMmYyyy(mulai, selesai) {
  if (!mulai && !selesai) return "—";
  const a = formatDdMmYyyy(mulai);
  const b = formatDdMmYyyy(selesai);
  if (!b || a === b) return a || b || "—";
  return `${a} – ${b}`;
}

export function PerdinListPage({ currentUser, onBuat, onBuka }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [ringkasan, setRingkasan] = useState({ total: 0, dalamProses: 0, selesai: 0, menungguTransfer: 0 });
  const [memuat, setMemuat] = useState(true);
  // Default langsung ke "Daftar Pengajuan" (sesuai rancangan HR v11)
  const [tab, setTab] = useState("semua");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [financeStatus, setFinanceStatus] = useState("");
  const [pic, setPic] = useState("");
  const [divisi, setDivisi] = useState("");
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [bukaFilterLanjutan, setBukaFilterLanjutan] = useState(false);
  const [halaman, setHalaman] = useState(0);
  const [anggota, setAnggota] = useState([]);
  const [daftarDivisi, setDaftarDivisi] = useState([]);

  const nomorPermintaan = useRef(0);

  async function muat() {
    const nomor = ++nomorPermintaan.current;
    setMemuat(true);
    try {
      const statusEfektif = tab === "verifikasi" ? "hcga_review" : status;
      const hasil = await api.perdinList({
        ...(tab === "inbox" ? { inbox: 1 } : {}),
        ...(tab === "transfer" ? { awaiting_transfer: 1 } : {}),
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(statusEfektif ? { status: statusEfektif } : {}),
        ...(tab !== "transfer" && financeStatus ? { finance_status: financeStatus } : {}),
        ...(pic ? { pic } : {}),
        ...(divisi ? { division: divisi } : {}),
        ...(dari ? { from: dari } : {}),
        ...(sampai ? { to: sampai } : {}),
        limit: PER_HALAMAN,
        offset: halaman * PER_HALAMAN,
      });
      if (nomor !== nomorPermintaan.current) return;
      setItems(hasil.items || []);
      setTotal(hasil.total || 0);
      if (hasil.ringkasan) {
        setRingkasan(hasil.ringkasan);
      } else {
        const daftar = hasil.items || [];
        setRingkasan({
          total: hasil.total || daftar.length,
          dalamProses: daftar.filter((i) => !["completed", "rejected", "cancelled", "draft"].includes(i.status)).length,
          selesai: daftar.filter((i) => i.status === "completed").length,
          menungguTransfer: daftar.filter(
            (i) => ["approved", "processing"].includes(i.status) && ["unpaid", "partial"].includes(i.finance_status)
          ).length,
        });
      }
    } catch (e) {
      if (nomor !== nomorPermintaan.current) return;
      showError("Gagal memuat pengajuan: " + e.message);
    } finally {
      if (nomor === nomorPermintaan.current) setMemuat(false);
    }
  }

  const muatTerbaru = useRef(muat);
  muatTerbaru.current = muat;

  useEffect(() => {
    api
      .members()
      .then((rows) => {
        const bersih = (rows || []).filter((m) => !m.is_bot && !Number(m.is_external));
        setAnggota(bersih);
        setDaftarDivisi([...new Set(bersih.map((m) => m.division_name).filter(Boolean))].sort());
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    muat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, financeStatus, pic, divisi, dari, sampai, halaman]);

  const qAwal = useRef(true);
  useEffect(() => {
    if (qAwal.current) {
      qAwal.current = false;
      return undefined;
    }
    const t = setTimeout(() => {
      setHalaman(0);
      muatTerbaru.current();
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const bolehBuat =
    !!currentUser &&
    (boleh(currentUser, "perdin.create") || !!currentUser.is_admin || currentUser.role === "helpdesk");
  const adalahHcga = Number(currentUser?.is_hr) === 1 || !!currentUser?.is_admin || currentUser?.role === "helpdesk";
  const adalahFinance =
    Number(currentUser?.is_finance) === 1 || !!currentUser?.is_admin || currentUser?.role === "helpdesk";
  const bolehRekap = Number(currentUser?.is_finance) === 1 || Number(currentUser?.is_hr) === 1;

  const filterAktif = {
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(tab === "verifikasi" ? { status: "hcga_review" } : status ? { status } : {}),
    ...(tab === "transfer" ? { awaiting_transfer: 1 } : financeStatus ? { finance_status: financeStatus } : {}),
    ...(pic ? { pic } : {}),
    ...(divisi ? { division: divisi } : {}),
    ...(dari ? { from: dari } : {}),
    ...(sampai ? { to: sampai } : {}),
  };
  const urlRekap = api.perdinRekapCsvUrl(filterAktif);
  const urlRekapTransfer = api.perdinRekapCsvUrl({ ...filterAktif, mode: "rekap" });

  const jumlahFilterLanjutan = [financeStatus, pic, divisi, dari, sampai].filter(Boolean).length;
  const adaFilter = !!(q.trim() || status || jumlahFilterLanjutan > 0);

  function resetFilter() {
    setQ("");
    setStatus("");
    setFinanceStatus("");
    setPic("");
    setDivisi("");
    setDari("");
    setSampai("");
    setHalaman(0);
  }

  const tabs = [
    { key: "semua", label: "Daftar Pengajuan" },
    { key: "inbox", label: "Perlu Tindakan Saya" },
    ...(adalahHcga ? [{ key: "verifikasi", label: "Perlu Verifikasi" }] : []),
    ...(adalahFinance ? [{ key: "transfer", label: "Menunggu Transfer" }] : []),
  ];

  const linkBtnStyle = {
    border: `1px solid ${C.line}`,
    color: C.text,
    background: C.card,
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: C.flame }}>
            Modul Operasional
          </div>
          <div className="mt-0.5 flex items-center gap-2" style={{ fontFamily: FONT_B, color: C.text }}>
            <Plane size={20} />
            <h1 className="text-xl font-bold tracking-tight">Perjalanan Dinas</h1>
          </div>
          <p className="mt-0.5 text-xs" style={{ color: C.mute }}>
            Pengajuan · Verifikasi HCGA · Persetujuan · Pembayaran Transfer
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={muat}>
            <RefreshCw size={14} className="mr-1.5" /> Segarkan
          </Button>
          {bolehRekap && (
            <>
              <a
                href={urlRekap}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={linkBtnStyle}
                title="Unduh CSV rincian semua komponen biaya sesuai filter aktif">
                <Download size={14} /> CSV Detail
              </a>
              <a
                href={urlRekapTransfer}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={linkBtnStyle}
                title="Unduh CSV rekap transfer per karyawan (1 baris per penerima)">
                <Download size={14} /> CSV Rekap Transfer
              </a>
            </>
          )}
          {bolehBuat && (
            <Button onClick={onBuat}>
              <Plus size={14} className="mr-1.5" /> Buat Pengajuan
            </Button>
          )}
        </div>
      </div>

      {/* Navigasi Tab (gaya underline sesuai rancangan HR) */}
      <div className="flex gap-1 overflow-x-auto border-b" style={{ borderColor: C.line }}>
        {tabs.map((t) => {
          const aktif = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setHalaman(0);
              }}
              className="whitespace-nowrap px-4 py-2.5 text-sm font-semibold transition-colors"
              style={{
                color: aktif ? C.text : C.mute,
                borderBottom: aktif ? `2.5px solid ${C.flame}` : "2.5px solid transparent",
                marginBottom: -1,
                fontFamily: FONT_B,
              }}>
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Kartu Metrik */}
      <div className={`grid gap-3 sm:grid-cols-2 ${adalahFinance ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {[
          { label: "Total pengajuan", nilai: ringkasan.total },
          { label: "Dalam proses", nilai: ringkasan.dalamProses },
          ...(adalahFinance ? [{ label: "Menunggu transfer", nilai: ringkasan.menungguTransfer }] : []),
          { label: "Selesai", nilai: ringkasan.selesai },
        ].map((m) => (
          <Card key={m.label}>
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
              {m.label}
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums" style={{ color: C.text, fontFamily: FONT_B }}>
              {m.nilai}
            </div>
          </Card>
        ))}
      </div>

      {/* Panel Daftar Pengajuan */}
      <Card padded={false}>
        {/* Baris Pencarian & Filter Utama (rapi seperti rancangan HR) */}
        <div className="space-y-3 border-b p-4" style={{ borderColor: C.line }}>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1">
              <Search
                size={14}
                style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: C.mute }}
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari kode, program, kegiatan, PIC, atau peserta…"
                className="ui-input w-full pl-9 pr-8"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: C.mute }}>
                  <X size={14} />
                </button>
              )}
            </div>

            {tab !== "verifikasi" && (
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setHalaman(0);
                }}
                className="ui-input"
                style={{ width: 195 }}>
                <option value="">Semua status</option>
                {Object.entries(LABEL_STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setBukaFilterLanjutan((v) => !v)}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors"
              style={{
                borderColor: bukaFilterLanjutan || jumlahFilterLanjutan > 0 ? C.flame : C.line,
                background: bukaFilterLanjutan || jumlahFilterLanjutan > 0 ? C.paper : C.card,
                color: C.text,
              }}>
              <SlidersHorizontal size={13} />
              <span>Filter lanjutan</span>
              {jumlahFilterLanjutan > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
                  style={{ background: C.flame }}>
                  {jumlahFilterLanjutan}
                </span>
              )}
            </button>

            {adaFilter && (
              <button
                type="button"
                onClick={resetFilter}
                className="text-xs font-medium hover:underline"
                style={{ color: C.mute }}>
                Reset
              </button>
            )}
          </div>

          {/* Panel Filter Lanjutan (expand/collapse) */}
          {bukaFilterLanjutan && (
            <div
              className="grid gap-2.5 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-5"
              style={{ borderColor: C.line, background: C.paper }}>
              {tab !== "transfer" && (
                <div>
                  <label className="ui-label">Pembayaran</label>
                  <select
                    value={financeStatus}
                    onChange={(e) => {
                      setFinanceStatus(e.target.value);
                      setHalaman(0);
                    }}
                    className="ui-input">
                    <option value="">Semua pembayaran</option>
                    {Object.entries(LABEL_KEUANGAN).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="ui-label">PIC</label>
                <select
                  value={pic}
                  onChange={(e) => {
                    setPic(e.target.value);
                    setHalaman(0);
                  }}
                  className="ui-input">
                  <option value="">Semua PIC</option>
                  {anggota.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="ui-label">Divisi</label>
                <select
                  value={divisi}
                  onChange={(e) => {
                    setDivisi(e.target.value);
                    setHalaman(0);
                  }}
                  className="ui-input">
                  <option value="">Semua divisi</option>
                  {daftarDivisi.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="ui-label">Periode dari</label>
                <DatePicker
                  value={dari}
                  placeholder="dd/mm/yyyy"
                  title="Periode mulai"
                  onChange={(v) => {
                    setDari(v);
                    setHalaman(0);
                  }}
                />
              </div>

              <div>
                <label className="ui-label">Periode sampai</label>
                <DatePicker
                  value={sampai}
                  min={dari || undefined}
                  placeholder="dd/mm/yyyy"
                  title="Periode selesai"
                  onChange={(v) => {
                    setSampai(v);
                    setHalaman(0);
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Tabel Pengajuan */}
        {memuat ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h={16} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Plane size={18} />}
              title={adaFilter ? "Tidak ada pengajuan sesuai filter" : "Belum ada pengajuan"}
              description={
                tab === "inbox"
                  ? "Tidak ada pengajuan yang menunggu tindakan Anda saat ini."
                  : tab === "verifikasi"
                  ? "Tidak ada pengajuan yang menunggu verifikasi HCGA."
                  : tab === "transfer"
                  ? "Semua transfer perjalanan dinas sudah terbayar."
                  : "Pilih “Buat Pengajuan” untuk memulai."
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: C.paper, color: C.mute }}>
                  <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">
                    Kode / Jadwal
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">
                    Program / Kegiatan
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">PIC</th>
                  <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider">Peserta</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">
                    Anggaran Terverifikasi
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">Status</th>
                  <th className="px-5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onBuka(r.id)}
                    className="cursor-pointer border-t transition-colors hover:opacity-95"
                    style={{ borderColor: C.line }}>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
                        {r.code}
                      </div>
                      <div className="mt-0.5 text-xs tabular-nums" style={{ color: C.mute }}>
                        {rentangDdMmYyyy(r.start_date, r.end_date)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium" style={{ color: C.text }}>
                        {r.title}
                      </div>
                      <div className="mt-0.5 text-xs" style={{ color: C.mute }}>
                        {[r.program, r.location].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium" style={{ color: C.text }}>
                      {r.pic_name || "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className="inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums"
                        style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
                        {r.peserta_count}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      <div className="font-semibold" style={{ color: C.text, fontFamily: FONT_B }}>
                        {r.total_terverifikasi === null ? "—" : rupiah(r.total_terverifikasi)}
                      </div>
                      {r.finance_status !== "not_applicable" && (
                        <div className="mt-0.5 text-[11px]" style={{ color: C.mute }}>
                          {LABEL_KEUANGAN[r.finance_status]}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge tone={NADA_STATUS[r.status] || "neutral"}>
                        {LABEL_STATUS[r.status] || r.status}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button variant="secondary" onClick={() => onBuka(r.id)}>
                        Detail
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > PER_HALAMAN && (
          <div
            className="flex items-center justify-between border-t px-5 py-3 text-xs"
            style={{ borderColor: C.line, color: C.mute }}>
            <span>
              Menampilkan {halaman * PER_HALAMAN + 1}–{Math.min((halaman + 1) * PER_HALAMAN, total)} dari {total} pengajuan
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={halaman === 0} onClick={() => setHalaman((h) => Math.max(0, h - 1))}>
                <ChevronLeft size={14} />
              </Button>
              <Button
                variant="secondary"
                disabled={(halaman + 1) * PER_HALAMAN >= total}
                onClick={() => setHalaman((h) => h + 1)}>
                <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
