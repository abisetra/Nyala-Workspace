import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Pencil, Check, X, Undo2, Ban, History, Plane, Printer, Download, Play, CheckCheck, Wallet, CalendarDays, Trash2, ClipboardEdit } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, StatusBadge, Modal, Input, EmptyState } from "../components/UI.jsx";
import { api } from "../api.js";
import {
  LABEL_STATUS,
  NADA_STATUS,
  LABEL_KEUANGAN,
  LABEL_KEPUTUSAN,
  rupiah,
  tanggal,
  rentangTanggal,
  pernahDikembalikan,
} from "../lib/perdin.js";
import { showError, showSuccess, showConfirm, showWarning } from "../utils/alert.js";

export function PerdinDetailPage({ id, currentUser, onKembali, onEdit }) {
  const [data, setData] = useState(null);
  const [events, setEvents] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [modal, setModal] = useState(null); // { jenis: "keputusan"|"cancel"|"revise", decision }
  const [komentar, setKomentar] = useState("");
  const [proses, setProses] = useState(false);
  const [verifikasi, setVerifikasi] = useState({}); // { costId: { nominal, alasan } }
  const [realisasi, setRealisasi] = useState({}); // { costId: nominal }
  const [modalBayar, setModalBayar] = useState(null); // baris biaya yang dibayar
  const [formBayar, setFormBayar] = useState({ paid_at: "", reference: "" });
  const [jenisLampiran, setJenisLampiran] = useState("receipt");
  const [bukaKategori, setBukaKategori] = useState({});
  const [meta, setMeta] = useState({ meal_rates: {}, holidays: [] });
  const [jamMakan, setJamMakan] = useState({}); // { costId: jumlah makan }
  const [modalBooking, setModalBooking] = useState(null); // baris biaya yang diubah pemesanannya
  const [formBooking, setFormBooking] = useState({ description: "", service_date: "", hcga_note: "" });

  async function muat() {
    setMemuat(true);
    try {
      const [d, m] = await Promise.all([api.perdinGet(id), api.perdinMeta()]);
      setMeta(m || { meal_rates: {}, holidays: [] });
      setData(d);
      setVerifikasi(
        Object.fromEntries(
          (d.biaya || []).map((b) => [
            b.id,
            { nominal: b.amount_verified ?? "", alasan: b.correction_reason || "" },
          ])
        )
      );
      setRealisasi(
        Object.fromEntries((d.biaya || []).map((b) => [b.id, b.amount_actual ?? ""]))
      );
      if (d.izin?.bolehLihatUangSaku || d.izin?.bolehVerifikasi) {
        setEvents(await api.perdinEvents(id));
      } else {
        setEvents([]);
      }
    } catch (e) {
      showError("Gagal memuat pengajuan: " + e.message);
    } finally {
      setMemuat(false);
    }
  }

  useEffect(() => {
    muat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Kelompok biaya untuk tampilan ringkas (approver/Dirut): Transportasi
  // menggabungkan Tiket pergi, Tiket pulang, dan Transportasi.
  const KELOMPOK = useMemo(
    () => [
      { label: "Transportasi", kategori: ["Tiket pergi", "Tiket pulang", "Transportasi"] },
      { label: "Akomodasi", kategori: ["Akomodasi"] },
      { label: "Konsumsi", kategori: ["Konsumsi"] },
      { label: "Uang saku", kategori: ["Uang saku"] },
      { label: "Biaya lainnya", kategori: ["Biaya lainnya"] },
    ],
    []
  );

  const perKategori = useMemo(() => {
    const nilai = data?.biaya || [];
    const dipakai = new Set();
    const hasil = [];
    for (const g of KELOMPOK) {
      const baris = nilai.filter((b) => g.kategori.includes(b.category));
      if (!baris.length) continue;
      baris.forEach((b) => dipakai.add(b.id));
      hasil.push([g.label, baris]);
    }
    // Kategori lain di luar daftar tetap tampil apa adanya.
    for (const b of nilai) {
      if (dipakai.has(b.id)) continue;
      const ada = hasil.find(([label]) => label === b.category);
      if (ada) ada[1].push(b);
      else hasil.push([b.category, [b]]);
    }
    return hasil;
  }, [data, KELOMPOK]);

  /** Tarif makan untuk satu peserta: area pengajuan × level peserta. */
  function tarifMakan(peserta) {
    const area = meta?.meal_rates?.[data?.region] || meta?.meal_rates?.["Luar Jawa–Bali"] || {};
    return Number(area[peserta?.level] ?? area.Staff ?? 0);
  }

  /** Saran nominal konsumsi = jumlah makan × tarif tiap peserta yang terlibat. */
  function saranKonsumsi(b) {
    const jumlah = Number(jamMakan[b.id]) || 0;
    const pesertaBaris = (b.participant_ids || []).length
      ? data.peserta.filter((p) => (b.participant_ids || []).includes(p.member_id))
      : data.peserta;
    const perOrang = pesertaBaris.reduce((n, p) => n + tarifMakan(p), 0);
    return { total: perOrang * jumlah, jumlah, perOrang };
  }

  /** Tanggal perjalanan peserta yang jatuh pada hari libur (peringatan, bukan blokir). */
  const liburTerkait = useMemo(() => {
    const libur = new Set(meta?.holidays || []);
    if (!libur.size) return [];
    const hasil = [];
    for (const p of data?.peserta || []) {
      const mulai = p.departure_date;
      const selesai = p.return_date;
      if (!mulai || !selesai) continue;
      const cursor = new Date(mulai);
      const akhir = new Date(selesai);
      while (cursor <= akhir) {
        const iso = cursor.toISOString().slice(0, 10);
        if (libur.has(iso)) hasil.push(`${p.name} · ${iso}`);
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    return [...new Set(hasil)];
  }, [data, meta]);

  const bolehUnggahLampiran = !!(
    data &&
    (data.relasi?.pic || data.relasi?.pembuat || data.relasi?.hcga || data.relasi?.finance || data.relasi?.admin)
  );
  const hanyaPesertaSendiri = !!(data && !data.totals && (data.biaya || []).every((b) => b.masked));
  const penugasanSaya = data?.peserta?.find((p) => p.member_id === currentUser?.id) || data?.peserta?.[0];

  async function unggahLampiran(e) {
    const berkas = e.target.files?.[0];
    if (!berkas) return;
    setProses(true);
    try {
      await api.perdinUpload(id, berkas, jenisLampiran);
      showSuccess("Lampiran terunggah");
      e.target.value = "";
      muat();
    } catch (err) {
      showError("Gagal mengunggah: " + err.message);
    } finally {
      setProses(false);
    }
  }

  async function kirimKeputusan(decision) {
    setProses(true);
    try {
      await api.perdinDecision(id, { stage: data.status, decision, comment: komentar });
      showSuccess(`Keputusan "${LABEL_KEPUTUSAN[decision]}" tersimpan`);
      setModal(null);
      setKomentar("");
      muat();
    } catch (e) {
      showError("Gagal menyimpan keputusan: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function verifikasiBiaya(costId) {
    const v = verifikasi[costId] || {};
    setProses(true);
    try {
      await api.perdinVerifyCost(id, costId, {
        amount_verified: Number(v.nominal) || 0,
        correction_reason: v.alasan || "",
      });
      showSuccess("Biaya terverifikasi");
      muat();
    } catch (e) {
      showError("Gagal verifikasi: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function batalPengajuan() {
    setProses(true);
    try {
      await api.perdinCancel(id, komentar);
      showSuccess("Pengajuan dibatalkan");
      setModal(null);
      setKomentar("");
      muat();
    } catch (e) {
      showError("Gagal membatalkan: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function revisiPengajuan() {
    setProses(true);
    try {
      await api.perdinRevise(id, komentar);
      showSuccess("Pengajuan dikembalikan ke draf (versi baru)");
      setModal(null);
      setKomentar("");
      muat();
    } catch (e) {
      showError("Gagal revisi: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function verifikasiSemua() {
    setProses(true);
    try {
      await api.perdinVerifyAll(id);
      showSuccess("Semua baris diverifikasi sesuai pengajuan");
      muat();
    } catch (e) {
      showError("Gagal verifikasi: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function ubahAllowance(pid, nilai) {
    setProses(true);
    try {
      await api.perdinAllowance(id, pid, nilai);
      showSuccess("Status uang saku diperbarui");
      muat();
    } catch (e) {
      showError("Gagal mengubah status uang saku: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function simpanRealisasi(costId) {
    setProses(true);
    try {
      await api.perdinActual(id, costId, Number(realisasi[costId]) || 0);
      showSuccess("Realisasi tersimpan");
      muat();
    } catch (e) {
      showError("Gagal menyimpan realisasi: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function hapusDraf() {
    const ok = await showConfirm("Hapus draf ini? Draf yang dihapus tidak tampil lagi di daftar.");
    if (!ok?.isConfirmed) return;
    setProses(true);
    try {
      await api.perdinDelete(id);
      showSuccess("Draf dihapus");
      onKembali();
    } catch (e) {
      showError("Gagal menghapus draf: " + e.message);
    } finally {
      setProses(false);
    }
  }

  function bukaBooking(b) {
    setFormBooking({
      description: b.description || "",
      service_date: b.service_date || "",
      hcga_note: b.hcga_note || "",
    });
    setModalBooking(b);
  }

  async function simpanBooking() {
    setProses(true);
    try {
      await api.perdinBooking(id, modalBooking.id, formBooking);
      showSuccess("Rincian pemesanan diperbarui");
      setModalBooking(null);
      muat();
    } catch (e) {
      showError("Gagal memperbarui pemesanan: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function jalankan(aksi, pesan) {
    setProses(true);
    try {
      await aksi();
      showSuccess(pesan);
      muat();
    } catch (e) {
      showError(e.message);
    } finally {
      setProses(false);
    }
  }

  async function catatPembayaran() {
    const baris = modalBayar;
    setProses(true);
    try {
      await api.perdinPay(id, {
        cost_id: baris.id,
        amount: baris.amount_verified,
        paid_at: formBayar.paid_at,
        reference: formBayar.reference,
      });
      showSuccess("Pembayaran dicatat");
      setModalBayar(null);
      setFormBayar({ paid_at: "", reference: "" });
      muat();
    } catch (e) {
      showError("Gagal mencatat pembayaran: " + e.message);
    } finally {
      setProses(false);
    }
  }

  if (memuat) {
    return (
      <Card>
        <div className="text-sm" style={{ color: C.mute }}>
          Memuat pengajuan…
        </div>
      </Card>
    );
  }

  if (!data) {
    return (
      <Card>
        <EmptyState icon={<Plane size={18} />} title="Pengajuan tidak ditemukan" description="Mungkin sudah dihapus atau Anda tidak punya akses." />
      </Card>
    );
  }

  const izin = data.izin || {};
  const dikembalikan = pernahDikembalikan(data);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Button variant="secondary" onClick={onKembali}>
            <ArrowLeft size={14} />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span style={{ fontFamily: FONT_B, color: C.mute, fontSize: 12 }}>{data.code}</span>
              <StatusBadge tone={NADA_STATUS[data.status] || "neutral"}>{LABEL_STATUS[data.status]}</StatusBadge>
              {data.finance_status !== "not_applicable" && (
                <StatusBadge tone={data.finance_status === "paid" ? "success" : "warn"}>
                  {LABEL_KEUANGAN[data.finance_status]}
                </StatusBadge>
              )}
              {dikembalikan && <StatusBadge tone="danger">Dikembalikan · v{data.version}</StatusBadge>}
            </div>
            <h1 className="mt-1 text-lg font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
              {data.title}
            </h1>
            <div className="text-xs" style={{ color: C.mute }}>
              {data.location || "—"} · {rentangTanggal(data.start_date, data.end_date)} · PIC {data.pic_name || "—"} ·
              dibuat oleh {data.creator_name || "—"}
            </div>
            {liburTerkait.length > 0 && (
              <div
                className="mt-1 inline-flex flex-wrap items-center gap-1 rounded px-2 py-1 text-[11px]"
                style={{ background: "#FEF3C7", color: "#92400E" }}>
                <CalendarDays size={12} /> Tanggal perjalanan bertepatan hari libur: {liburTerkait.join(", ")}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {izin.bolehEdit && (
            <Button variant="secondary" onClick={() => onEdit(data.id)}>
              <Pencil size={14} className="mr-1" /> Edit
            </Button>
          )}
          {izin.bolehRevisi && (
            <Button variant="secondary" onClick={() => setModal({ jenis: "revise" })}>
              <Undo2 size={14} className="mr-1" /> Revisi
            </Button>
          )}
          {izin.bolehBatal && (
            <Button variant="secondary" onClick={() => setModal({ jenis: "cancel" })}>
              <Ban size={14} className="mr-1" /> Batalkan
            </Button>
          )}
          {data.relasi?.hcga && data.status === "hcga_review" && (
            <Button variant="secondary" disabled={proses} onClick={verifikasiSemua}>
              <CheckCheck size={14} className="mr-1" /> Verifikasi semua
            </Button>
          )}
          {data.relasi?.hcga && data.status === "approved" && (
            <Button variant="secondary" disabled={proses} onClick={() => jalankan(() => api.perdinStart(id), "Pengajuan mulai diproses")}>
              <Play size={14} className="mr-1" /> Mulai proses
            </Button>
          )}
          {izin.bolehSelesai && (
            <Button
              variant="secondary"
              disabled={proses}
              onClick={async () => {
                if (!(await showConfirm("Tandai pengajuan ini selesai?"))?.isConfirmed) return;
                jalankan(() => api.perdinComplete(id), "Pengajuan selesai");
              }}>
              <CheckCheck size={14} className="mr-1" /> Selesaikan
            </Button>
          )}
          {izin.bolehHapus && (
            <Button variant="secondary" disabled={proses} onClick={hapusDraf}>
              <Trash2 size={14} className="mr-1" /> Hapus draf
            </Button>
          )}
          {izin.bolehEkspor && (
            <a href={api.perdinCsvUrl(id)} className="rounded-lg px-3 py-2 text-sm" style={{ border: `1px solid ${C.line}`, color: C.text }}>
              <Download size={14} className="mr-1 inline" /> CSV
            </a>
          )}
          <a
            href={api.perdinPrintUrl(id)}
            className="rounded-lg px-3 py-2 text-sm"
            style={{ border: `1px solid ${C.line}`, color: C.text }}>
            <Printer size={14} className="mr-1 inline" /> PDF
          </a>
        </div>
      </div>

      {data.komentar_pengembalian && (
        <div className="rounded-lg px-3 py-2 text-sm" style={{ background: "#FEF3C7", color: "#92400E" }}>
          <strong>Dikembalikan</strong> oleh {data.komentar_pengembalian.oleh}: “{data.komentar_pengembalian.komentar}”
        </div>
      )}

      {/* Tampilan peserta: penugasan saya */}
      {hanyaPesertaSendiri && (
        <Card>
          <div className="mb-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            Penugasan Saya
          </div>
          <div className="grid gap-2 sm:grid-cols-4 text-sm">
            {[
              ["Tujuan", data.location || "—"],
              ["Berangkat", tanggal(penugasanSaya?.departure_date)],
              ["Kembali", tanggal(penugasanSaya?.return_date)],
              ["Status", LABEL_STATUS[data.status] || data.status],
            ].map(([label, nilai]) => (
              <div key={label}>
                <div className="text-xs" style={{ color: C.mute }}>
                  {label}
                </div>
                <div style={{ color: C.text }}>{nilai}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 text-xs" style={{ color: C.mute }}>
            Fasilitas: tiket, akomodasi, konsumsi, dan transportasi diatur kantor. Uang saku:{" "}
            <strong style={{ color: C.text }}>
              {penugasanSaya?.allowance_status === "eligible"
                ? "berhak"
                : penugasanSaya?.allowance_status === "not_eligible"
                ? "tidak berhak"
                : "menunggu verifikasi HCGA"}
            </strong>
            .
          </div>
        </Card>
      )}

      {/* Ringkasan angka */}
      {data.totals && (
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ["Diajukan", data.totals.diajukan],
            ["Terverifikasi", data.totals.terverifikasi],
            ["Kantor", data.totals.kantor],
            ["Transfer", data.totals.transfer],
          ].map(([label, nilai]) => (
            <Card key={label}>
              <div className="text-xs" style={{ color: C.mute }}>
                {label}
              </div>
              <div className="text-lg font-semibold" style={{ color: C.text, fontFamily: FONT_B }}>
                {rupiah(nilai)}
              </div>
            </Card>
          ))}
        </div>
      )}
      {data.approved_total !== null && data.approved_total !== undefined && (
        <div className="text-xs" style={{ color: C.mute }}>
          Total disetujui saat approval: <strong style={{ color: C.text }}>{rupiah(data.approved_total)}</strong>
        </div>
      )}

      {/* Peserta */}
      <Card padded={false}>
        <div className="border-b px-4 py-3 text-sm font-semibold" style={{ borderColor: C.line, fontFamily: FONT_B, color: C.text }}>
          Peserta ({data.peserta.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ color: C.mute }}>
                {["Nama", "Divisi", "Level", "Berangkat", "Kembali", "Uang saku", "Catatan"].map((h) => (
                  <th key={h} className="px-4 py-2 text-left text-xs font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.peserta.map((p) => (
                <tr key={p.id} className="border-t" style={{ borderColor: C.line }}>
                  <td className="px-4 py-2" style={{ color: C.text }}>
                    {p.name}
                  </td>
                  <td className="px-4 py-2" style={{ color: C.mute }}>
                    {p.division_name || "—"}
                  </td>
                  <td className="px-4 py-2" style={{ color: C.mute }}>
                    {p.level || "—"}
                  </td>
                  <td className="px-4 py-2" style={{ color: C.text }}>
                    {tanggal(p.departure_date)}
                  </td>
                  <td className="px-4 py-2" style={{ color: C.text }}>
                    {tanggal(p.return_date)}
                  </td>
                  <td className="px-4 py-2" style={{ color: C.mute }}>
                    {izin.bolehVerifikasi || data.relasi?.hcga ? (
                      <select
                        className="ui-input"
                        style={{ width: 130 }}
                        value={p.allowance_status}
                        disabled={proses}
                        onChange={(e) => ubahAllowance(p.id, e.target.value)}>
                        <option value="pending">Menunggu</option>
                        <option value="eligible">Berhak</option>
                        <option value="not_eligible">Tidak berhak</option>
                      </select>
                    ) : p.allowance_status === "eligible" ? (
                      "Berhak"
                    ) : p.allowance_status === "not_eligible" ? (
                      "Tidak berhak"
                    ) : (
                      "Menunggu"
                    )}
                  </td>
                  <td className="px-4 py-2" style={{ color: C.mute }}>
                    {p.note || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Rincian biaya per kategori */}
      <Card padded={false}>
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: C.line }}>
          <div className="text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            Rincian biaya
          </div>
          {izin.bolehVerifikasi && (
            <div className="text-xs" style={{ color: C.mute }}>
              Isi nominal verifikasi. Koreksi wajib disertai alasan.
            </div>
          )}
        </div>

        {data.biaya.length === 0 ? (
          <div className="p-4 text-sm" style={{ color: C.mute }}>
            Tidak ada baris biaya yang bisa ditampilkan.
          </div>
        ) : (
          <div>
            {perKategori.map(([kategori, baris]) => {
              const terbuka = bukaKategori[kategori] !== false;
              const totalKategori = baris.reduce((n, b) => n + (b.amount_verified ?? b.amount_requested ?? 0), 0);
              const tersensor = baris.every((b) => b.masked);
              return (
                <div key={kategori} className="border-t" style={{ borderColor: C.line }}>
                  <button
                    className="flex w-full items-center justify-between px-4 py-2 text-sm"
                    onClick={() => setBukaKategori((s) => ({ ...s, [kategori]: !terbuka }))}
                    style={{ color: C.text, fontFamily: FONT_B }}>
                    <span>
                      {kategori} <span style={{ color: C.mute, fontWeight: 400 }}>({baris.length} baris)</span>
                    </span>
                    <span>
                      {tersensor ? "disembunyikan" : rupiah(totalKategori)}
                      <span className="ml-2" style={{ color: C.mute }}>
                        {terbuka ? "▾" : "▸"}
                      </span>
                    </span>
                  </button>
                  {terbuka && (
                    <div className="overflow-x-auto pb-3">
                      <table className="w-full text-sm">
                        <thead>
                          <tr style={{ color: C.mute }}>
                            {["Tanggal", "Rincian", "Peserta", "Metode", "Pengajuan", "Verifikasi", "Realisasi", "Catatan"].map((h) => (
                              <th key={h} className="px-4 py-1 text-left text-xs font-semibold">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {baris.map((b) => (
                            <tr key={b.id} className="border-t" style={{ borderColor: C.line }}>
                              <td className="px-4 py-2" style={{ color: C.mute }}>
                                {tanggal(b.service_date)}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.text }}>
                                {b.description || "—"}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.mute }}>
                                {(b.participant_ids || []).map((x) => data.peserta.find((p) => p.member_id === x)?.short || x).join(", ") || "—"}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.mute }}>
                                {b.payment_method === "transfer" ? "Transfer" : "Kantor"}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.text }}>
                                {b.masked ? "••" : rupiah(b.amount_requested)}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.text }}>
                                {b.masked ? "••" : rupiah(b.amount_verified)}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.mute }}>
                                {b.masked ? "••" : data.relasi?.hcga && data.status === "processing" ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      className="ui-input"
                                      style={{ width: 110 }}
                                      value={realisasi[b.id] ?? ""}
                                      onChange={(e) => setRealisasi((r) => ({ ...r, [b.id]: e.target.value }))}
                                    />
                                    <Button variant="secondary" disabled={proses} onClick={() => simpanRealisasi(b.id)}>
                                      <Check size={13} />
                                    </Button>
                                  </div>
                                ) : (
                                  rupiah(b.amount_actual)
                                )}
                              </td>
                              <td className="px-4 py-2" style={{ color: C.mute, minWidth: 200 }}>
                                {b.hcga_note || b.correction_reason || "—"}
                                {izin.bolehBooking && !b.masked && (
                                  <div className="mt-1">
                                    <Button variant="secondary" disabled={proses} onClick={() => bukaBooking(b)}>
                                      <ClipboardEdit size={13} className="mr-1" /> Ubah pemesanan
                                    </Button>
                                  </div>
                                )}
                                {izin.bolehVerifikasi && !b.masked && b.category === "Konsumsi" && (
                                  <div className="mt-1 flex flex-wrap items-center gap-1 rounded px-2 py-1"
                                    style={{ background: C.paper, border: `1px dashed ${C.line}` }}>
                                    <span style={{ color: C.mute }}>Bantuan:</span>
                                    <input
                                      type="number"
                                      className="ui-input"
                                      style={{ width: 70 }}
                                      placeholder="makan"
                                      value={jamMakan[b.id] ?? ""}
                                      onChange={(e) => setJamMakan((v) => ({ ...v, [b.id]: e.target.value }))}
                                    />
                                    <span style={{ color: C.mute }}>× tarif</span>
                                    <strong style={{ color: C.text }}>{rupiah(saranKonsumsi(b).total)}</strong>
                                    <Button
                                      variant="secondary"
                                      disabled={!saranKonsumsi(b).total}
                                      onClick={() =>
                                        setVerifikasi((v) => ({
                                          ...v,
                                          [b.id]: { ...v[b.id], nominal: String(saranKonsumsi(b).total) },
                                        }))
                                      }>
                                      Pakai
                                    </Button>
                                  </div>
                                )}
                                {izin.bolehVerifikasi && !b.masked && (
                                  <div className="mt-1 flex flex-wrap items-end gap-1">
                                    <input
                                      type="number"
                                      className="ui-input"
                                      style={{ width: 120 }}
                                      placeholder="Verifikasi"
                                      value={verifikasi[b.id]?.nominal ?? ""}
                                      onChange={(e) =>
                                        setVerifikasi((v) => ({ ...v, [b.id]: { ...v[b.id], nominal: e.target.value } }))
                                      }
                                    />
                                    <input
                                      className="ui-input"
                                      style={{ width: 160 }}
                                      placeholder="Alasan koreksi"
                                      value={verifikasi[b.id]?.alasan ?? ""}
                                      onChange={(e) =>
                                        setVerifikasi((v) => ({ ...v, [b.id]: { ...v[b.id], alasan: e.target.value } }))
                                      }
                                    />
                                    <Button variant="secondary" disabled={proses} onClick={() => verifikasiBiaya(b.id)}>
                                      <Check size={14} />
                                    </Button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Lampiran */}
      {(data.lampiran?.length > 0 || bolehUnggahLampiran) && (
        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
              Lampiran
            </div>
            {bolehUnggahLampiran && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="ui-input"
                  style={{ width: 170 }}
                  value={jenisLampiran}
                  onChange={(e) => setJenisLampiran(e.target.value)}>
                  <option value="receipt">Struk / bukti biaya</option>
                  <option value="approval_evidence">Bukti persetujuan</option>
                  <option value="other">Lainnya</option>
                </select>
                <input
                  type="file"
                  className="ui-input"
                  style={{ width: 220 }}
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"
                  onChange={unggahLampiran}
                  disabled={proses}
                />
              </div>
            )}
          </div>
          {data.lampiran?.length ? (
            <ul className="space-y-1 text-sm">
              {data.lampiran.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/perdin/${data.id}/attachments/${l.id}`}
                    className="underline"
                    style={{ color: C.text }}>
                    {l.original_name}
                  </a>
                  <span className="text-xs" style={{ color: C.mute }}>
                    {l.kind === "approval_evidence" ? "bukti persetujuan" : l.kind === "receipt" ? "struk" : "lainnya"} ·{" "}
                    {Math.round((l.size || 0) / 1024)} KB
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-xs" style={{ color: C.mute }}>
              Belum ada lampiran.
            </div>
          )}
        </Card>
      )}

      {/* Panel keputusan */}
      {(izin.keputusan || []).length > 0 && (
        <Card>
          <div className="mb-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            Keputusan Anda
          </div>
          <div className="flex flex-wrap gap-2">
            {izin.keputusan.map((k) => (
              <Button
                key={k}
                variant={k === "reject" ? "danger" : k === "return" ? "secondary" : "primary"}
                onClick={() => {
                  setKomentar("");
                  setModal({ jenis: "keputusan", decision: k });
                }}>
                {k === "approve" || k === "confirm" || k === "forward" ? <Check size={14} className="mr-1" /> : k === "reject" ? <X size={14} className="mr-1" /> : <Undo2 size={14} className="mr-1" />}
                {LABEL_KEPUTUSAN[k]}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {/* Pembayaran transfer (Finance) */}
      {data.biaya.some((b) => b.payment_method === "transfer") && (
        <Card padded={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: C.line }}>
            <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
              <Wallet size={15} /> Pembayaran transfer
            </div>
            <div className="text-xs" style={{ color: C.mute }}>
              {data.relasi?.finance
                ? "Catat pembayaran setelah transfer dilakukan. Nominal harus sama dengan verifikasi HCGA."
                : "Hanya Finance yang dapat mencatat pembayaran."}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ color: C.mute }}>
                  {["Penerima", "Keterangan", "Terverifikasi", "Status", "Tanggal transfer", "Referensi", ""].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.biaya
                  .filter((b) => b.payment_method === "transfer")
                  .map((b) => {
                    const bayar = (data.pembayaran || []).find((x) => x.cost_id === b.id && x.status === "paid");
                    const penerima = data.peserta.find((p) => p.member_id === b.recipient_member_id);
                    return (
                      <tr key={b.id} className="border-t" style={{ borderColor: C.line }}>
                        <td className="px-4 py-2" style={{ color: C.text }}>
                          {penerima?.name || b.recipient_member_id || "—"}
                        </td>
                        <td className="px-4 py-2" style={{ color: C.mute }}>
                          {b.category} · {b.description || "—"}
                        </td>
                        <td className="px-4 py-2" style={{ color: C.text }}>
                          {b.masked ? "••" : rupiah(b.amount_verified)}
                        </td>
                        <td className="px-4 py-2">
                          <StatusBadge tone={bayar ? "success" : b.masked ? "neutral" : "warn"}>
                            {bayar ? "Dibayar" : b.masked ? "—" : "Belum dibayar"}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2" style={{ color: C.mute }}>
                          {bayar ? tanggal(bayar.paid_at) : "—"}
                        </td>
                        <td className="px-4 py-2" style={{ color: C.mute }}>
                          {bayar?.reference || "—"}
                        </td>
                        <td className="px-4 py-2 text-right">
                          {data.relasi?.finance && !b.masked && (
                            bayar ? (
                              <Button
                                variant="secondary"
                                disabled={proses}
                                onClick={async () => {
                                  const alasan = window.prompt("Alasan pembatalan pembayaran (min. 5 karakter):", "");
                                  if (!alasan) return;
                                  jalankan(() => api.perdinVoidPay(id, bayar.id, alasan), "Pembayaran dibatalkan");
                                }}>
                                Batalkan
                              </Button>
                            ) : (
                              <Button
                                variant="secondary"
                                disabled={proses}
                                onClick={() => {
                                  setFormBayar({ paid_at: new Date().toISOString().slice(0, 10), reference: "" });
                                  setModalBayar(b);
                                }}>
                                Catat bayar
                              </Button>
                            )
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {data.relasi?.finance || data.relasi?.hcga ? (
            <div className="border-t px-4 py-3 text-xs" style={{ borderColor: C.line, color: C.mute }}>
              Total transfer terverifikasi:{" "}
              <strong style={{ color: C.text }}>{rupiah(data.totals?.transfer ?? 0)}</strong>
              {" · "}Sudah dibayar:{" "}
              <strong style={{ color: C.text }}>
                {rupiah((data.pembayaran || []).filter((x) => x.status === "paid").reduce((n, x) => n + x.amount, 0))}
              </strong>
            </div>
          ) : null}
        </Card>
      )}

      {/* Timeline */}
      {events.length > 0 && (
        <Card>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            <History size={14} /> Riwayat
          </div>
          <ol className="space-y-3">
            {events.map((e) => (
              <li key={e.id} className="flex gap-3">
                <div className="mt-1 h-2 w-2 flex-none rounded-full" style={{ background: C.line }} />
                <div>
                  <div className="text-sm" style={{ color: C.text }}>
                    <strong>{e.actor_name}</strong> · {e.action}
                    {e.after?.status ? ` → ${LABEL_STATUS[e.after.status] || e.after.status}` : ""}
                  </div>
                  {e.reason && (
                    <div className="text-xs" style={{ color: C.mute }}>
                      “{e.reason}”
                    </div>
                  )}
                  <div className="text-xs" style={{ color: C.mute }}>
                    {new Date(e.created_at).toLocaleString("id-ID")}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {modalBooking && (
        <Modal title={`Ubah pemesanan — ${modalBooking.category}`} onClose={() => setModalBooking(null)}>
          <div className="space-y-3">
            <div className="text-xs" style={{ color: C.mute }}>
              Hanya rincian non-material (deskripsi, tanggal layanan, catatan). Perubahan nominal, peserta, atau
              tanggal perjalanan tetap lewat revisi oleh PIC.
            </div>
            <Input
              label="Rincian / deskripsi"
              value={formBooking.description}
              onChange={(v) => setFormBooking((f) => ({ ...f, description: v }))}
              placeholder="cth. Garuda GA-123, kursi 12A"
            />
            <Input
              label="Tanggal layanan"
              type="date"
              value={formBooking.service_date}
              onChange={(v) => setFormBooking((f) => ({ ...f, service_date: v }))}
            />
            <Input
              label="Catatan HCGA"
              value={formBooking.hcga_note}
              onChange={(v) => setFormBooking((f) => ({ ...f, hcga_note: v }))}
              placeholder="cth. kode booking ABC123"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalBooking(null)}>
                Batal
              </Button>
              <Button disabled={proses} onClick={simpanBooking}>
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal keputusan / batal / revisi */}
      {modalBayar && (
        <Modal title={`Catat pembayaran — ${modalBayar.category}`} onClose={() => setModalBayar(null)}>
          <div className="space-y-3">
            <div className="text-sm" style={{ color: C.mute }}>
              Nominal terverifikasi: <strong style={{ color: C.text }}>{rupiah(modalBayar.amount_verified)}</strong>
            </div>
            <Input
              label="Tanggal transfer"
              type="date"
              value={formBayar.paid_at}
              onChange={(v) => setFormBayar((f) => ({ ...f, paid_at: v }))}
            />
            <Input
              label="Referensi transfer"
              value={formBayar.reference}
              onChange={(v) => setFormBayar((f) => ({ ...f, reference: v }))}
              placeholder="cth. TRF-2026-1123-001"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalBayar(null)}>
                Batal
              </Button>
              <Button disabled={proses} onClick={catatPembayaran}>
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {modal && (
        <Modal
          title={
            modal.jenis === "cancel"
              ? "Batalkan pengajuan"
              : modal.jenis === "revise"
              ? "Ajukan revisi"
              : `Keputusan: ${LABEL_KEPUTUSAN[modal.decision]}`
          }
          onClose={() => setModal(null)}>
          <div className="space-y-3">
            <p className="text-sm" style={{ color: C.mute }}>
              {modal.jenis === "cancel"
                ? "Pengajuan akan dibatalkan dan tidak bisa dilanjutkan."
                : modal.jenis === "revise"
                ? "Pengajuan kembali ke draf dengan nomor versi baru dan harus disetujui ulang."
                : modal.decision === "return"
                ? "Pengajuan kembali ke draf agar PIC memperbaiki."
                : "Keputusan tercatat permanen di riwayat."}
            </p>
            <Input
              label={
                modal.jenis === "keputusan" && !["reject", "return"].includes(modal.decision)
                  ? "Catatan (opsional)"
                  : "Alasan (wajib, minimal 5 karakter)"
              }
              value={komentar}
              onChange={setKomentar}
              placeholder="Tulis alasan…"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModal(null)}>
                Batal
              </Button>
              <Button
                disabled={proses}
                onClick={async () => {
                  if (modal.jenis === "cancel") return batalPengajuan();
                  if (modal.jenis === "revise") return revisiPengajuan();
                  if (["reject", "return"].includes(modal.decision) && komentar.trim().length < 5) {
                    return showWarning("Alasan wajib diisi minimal 5 karakter");
                  }
                  if (!(await showConfirm("Simpan keputusan ini?"))?.isConfirmed) return;
                  return kirimKeputusan(modal.decision);
                }}>
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
