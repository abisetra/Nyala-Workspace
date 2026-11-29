import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plane, Plus, Search, ChevronLeft, ChevronRight, RefreshCw, Download } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, Input, StatusBadge, EmptyState, Skeleton } from "../components/UI.jsx";
import { DatePicker } from "../components/DatePicker.jsx";
import { api } from "../api.js";
import { boleh } from "../lib/izin.js";
import { LABEL_STATUS, NADA_STATUS, LABEL_KEUANGAN, rupiah, rentangTanggal } from "../lib/perdin.js";
import { showError } from "../utils/alert.js";

const PER_HALAMAN = 25;

export function PerdinListPage({ currentUser, onBuat, onBuka }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [memuat, setMemuat] = useState(true);
  const [tab, setTab] = useState("inbox");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [financeStatus, setFinanceStatus] = useState("");
  const [pic, setPic] = useState("");
  const [divisi, setDivisi] = useState("");
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [halaman, setHalaman] = useState(0);
  const [anggota, setAnggota] = useState([]);
  const [daftarDivisi, setDaftarDivisi] = useState([]);

  // Hanya respons dari permintaan TERAKHIR yang boleh mengisi daftar. Dulu
  // respons yang datang terlambat (mis. tab "Perlu tindakan saya") bisa
  // menimpa tab/filter yang sudah dipilih pengguna (BUG-05).
  const nomorPermintaan = useRef(0);

  async function muat() {
    const nomor = ++nomorPermintaan.current;
    setMemuat(true);
    try {
      const hasil = await api.perdinList({
        ...(tab === "inbox" ? { inbox: 1 } : {}),
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(status ? { status } : {}),
        ...(financeStatus ? { finance_status: financeStatus } : {}),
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
    } catch (e) {
      if (nomor !== nomorPermintaan.current) return;
      showError("Gagal memuat pengajuan: " + e.message);
    } finally {
      if (nomor === nomorPermintaan.current) setMemuat(false);
    }
  }
  // Timer pencarian harus memanggil muat() versi terbaru (filter terkini).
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

  // Debounce pencarian. Dilewati saat mount: pemuatan awal sudah dilakukan
  // efek di atas.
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

  const metrik = useMemo(() => {
    const dalamProses = items.filter((i) => !["completed", "rejected", "cancelled", "draft"].includes(i.status)).length;
    const selesai = items.filter((i) => i.status === "completed").length;
    return { total: items.length, dalamProses, selesai };
  }, [items]);

  const bolehBuat =
    !!currentUser &&
    (boleh(currentUser, "perdin.create") || !!currentUser.is_admin || currentUser.role === "helpdesk");
  // Sama dengan penjaga GET /api/perdin/export.csv (rekap lintas pengajuan).
  const bolehRekap = Number(currentUser?.is_finance) === 1 || Number(currentUser?.is_hr) === 1;
  // Rekap mengikuti filter yang sedang aktif (tanpa paginasi, maks. 200 baris).
  const urlRekap = api.perdinRekapCsvUrl({
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(status ? { status } : {}),
    ...(financeStatus ? { finance_status: financeStatus } : {}),
    ...(pic ? { pic } : {}),
    ...(divisi ? { division: divisi } : {}),
    ...(dari ? { from: dari } : {}),
    ...(sampai ? { to: sampai } : {}),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2" style={{ fontFamily: FONT_B, color: C.text }}>
            <Plane size={18} />
            <h1 className="text-lg font-semibold">Perjalanan Dinas</h1>
          </div>
          <p className="text-xs" style={{ color: C.mute }}>
            Pengajuan, verifikasi HCGA, dan persetujuan berjenjang.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={muat}>
            <RefreshCw size={14} className="mr-1" /> Segarkan
          </Button>
          {bolehRekap && (
            <a
              href={urlRekap}
              className="inline-flex items-center rounded-lg px-3 py-2 text-sm"
              style={{ border: `1px solid ${C.line}`, color: C.text }}
              title="Unduh rekap CSV sesuai filter yang aktif">
              <Download size={14} className="mr-1" /> Rekap CSV
            </a>
          )}
          {bolehBuat && (
            <Button onClick={onBuat}>
              <Plus size={14} className="mr-1" /> Buat Pengajuan
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Pengajuan terlihat", metrik.total],
          ["Dalam proses", metrik.dalamProses],
          ["Selesai", metrik.selesai],
        ].map(([label, nilai]) => (
          <Card key={label}>
            <div className="text-xs" style={{ color: C.mute }}>
              {label}
            </div>
            <div className="mt-1 text-2xl font-semibold" style={{ color: C.text, fontFamily: FONT_B }}>
              {nilai}
            </div>
          </Card>
        ))}
      </div>

      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b p-3" style={{ borderColor: C.line }}>
          {[
            ["inbox", "Perlu tindakan saya"],
            ["semua", "Semua yang saya lihat"],
          ].map(([kunci, label]) => (
            <button
              key={kunci}
              onClick={() => {
                setTab(kunci);
                setHalaman(0);
              }}
              className="rounded-lg px-3 py-1.5 text-sm"
              style={{
                background: tab === kunci ? C.text : "transparent",
                color: tab === kunci ? "#fff" : C.mute,
                fontFamily: FONT_B,
              }}>
              {label}
            </button>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: C.mute }} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari kode, kegiatan, PIC, peserta"
                className="ui-input pl-8"
                style={{ minWidth: 240 }}
              />
            </div>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setHalaman(0);
              }}
              className="ui-input"
              style={{ width: 180 }}>
              <option value="">Semua status</option>
              {Object.entries(LABEL_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={financeStatus}
              onChange={(e) => {
                setFinanceStatus(e.target.value);
                setHalaman(0);
              }}
              className="ui-input"
              style={{ width: 160 }}>
              <option value="">Semua pembayaran</option>
              {Object.entries(LABEL_KEUANGAN).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={pic}
              onChange={(e) => {
                setPic(e.target.value);
                setHalaman(0);
              }}
              className="ui-input"
              style={{ width: 170 }}>
              <option value="">Semua PIC</option>
              {anggota.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              value={divisi}
              onChange={(e) => {
                setDivisi(e.target.value);
                setHalaman(0);
              }}
              className="ui-input"
              style={{ width: 150 }}>
              <option value="">Semua divisi</option>
              {daftarDivisi.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <DatePicker
              style={{ width: 148 }}
              value={dari}
              placeholder="Dari (dd/mm/yyyy)"
              title="Periode mulai"
              onChange={(v) => {
                setDari(v);
                setHalaman(0);
              }}
            />
            <DatePicker
              style={{ width: 148 }}
              value={sampai}
              placeholder="Sampai (dd/mm/yyyy)"
              title="Periode selesai"
              onChange={(v) => {
                setSampai(v);
                setHalaman(0);
              }}
            />
          </div>
        </div>

        {memuat ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h={16} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Plane size={18} />}
            title="Belum ada pengajuan"
            description={
              tab === "inbox"
                ? "Tidak ada pengajuan yang menunggu tindakan Anda."
                : "Pilih “Buat Pengajuan” untuk mulai."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ color: C.mute }}>
                  {["Kode", "Kegiatan / Lokasi", "PIC", "Peserta", "Total terverifikasi", "Status", ""].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} className="border-t" style={{ borderColor: C.line }}>
                    <td className="px-3 py-2" style={{ fontFamily: FONT_B }}>
                      {r.code}
                      <div className="text-xs" style={{ color: C.mute }}>
                        {rentangTanggal(r.start_date, r.end_date)}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div style={{ color: C.text }}>{r.title}</div>
                      <div className="text-xs" style={{ color: C.mute }}>
                        {r.location || "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2" style={{ color: C.text }}>
                      {r.pic_name || "—"}
                    </td>
                    <td className="px-3 py-2" style={{ color: C.text }}>
                      {r.peserta_count}
                    </td>
                    <td className="px-3 py-2" style={{ color: C.text }}>
                      {r.total_terverifikasi === null ? "—" : rupiah(r.total_terverifikasi)}
                      {r.finance_status !== "not_applicable" && (
                        <div className="text-xs" style={{ color: C.mute }}>
                          {LABEL_KEUANGAN[r.finance_status]}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge tone={NADA_STATUS[r.status] || "neutral"}>{LABEL_STATUS[r.status] || r.status}</StatusBadge>
                    </td>
                    <td className="px-3 py-2 text-right">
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
          <div className="flex items-center justify-between border-t p-3 text-xs" style={{ borderColor: C.line, color: C.mute }}>
            <span>
              {halaman * PER_HALAMAN + 1}–{Math.min((halaman + 1) * PER_HALAMAN, total)} dari {total}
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
