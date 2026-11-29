import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Pencil,
  Check,
  X,
  Undo2,
  Ban,
  History,
  Plane,
  Printer,
  Download,
  Play,
  CheckCheck,
  Wallet,
  CalendarDays,
  Trash2,
  ClipboardEdit,
  ChevronDown,
  ChevronRight,
  Paperclip,
  MapPin,
  Users,
  Receipt,
  Upload,
  Copy,
} from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, StatusBadge, Modal, Input, EmptyState } from "../components/UI.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { api } from "../api.js";
import { boleh } from "../lib/izin.js";
import {
  LABEL_STATUS,
  NADA_STATUS,
  LABEL_KEUANGAN,
  LABEL_KEPUTUSAN,
  LABEL_AKSI,
  rupiah,
  tanggal,
  rentangTanggal,
  pernahDikembalikan,
  parseNominal,
  formatRibuan,
  deteksiHariLiburDanAkhirPekan,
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
  const [modalBayar, setModalBayar] = useState(null); // { tipe: "baris"|"grup", baris?, grup? }
  const [formBayar, setFormBayar] = useState({ paid_at: "", reference: "" });
  const [buktiTransferFile, setBuktiTransferFile] = useState(null);
  const [bukaTransfer, setBukaTransfer] = useState({}); // { recipient_member_id: boolean }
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
    for (const b of nilai) {
      if (dipakai.has(b.id)) continue;
      const ada = hasil.find(([label]) => label === b.category);
      if (ada) ada[1].push(b);
      else hasil.push([b.category, [b]]);
    }
    return hasil;
  }, [data, KELOMPOK]);

  function tarifMakan(peserta) {
    const area = meta?.meal_rates?.[data?.region] || meta?.meal_rates?.["Luar Jawa–Bali"] || {};
    return Number(area[peserta?.level] ?? area.Staff ?? 0);
  }

  function saranKonsumsi(b) {
    const jumlah = Number(jamMakan[b.id]) || 0;
    const pesertaBaris = (b.participant_ids || []).length
      ? data.peserta.filter((p) => (b.participant_ids || []).includes(p.member_id))
      : data.peserta;
    const perOrang = pesertaBaris.reduce((n, p) => n + tarifMakan(p), 0);
    return { total: perOrang * jumlah, jumlah, perOrang };
  }

  const akhirPekanDanLibur = useMemo(
    () => deteksiHariLiburDanAkhirPekan(data?.peserta || [], meta?.holidays || []),
    [data, meta]
  );

  const grupTransfer = useMemo(() => {
    const barisTransfer = (data?.biaya || []).filter((b) => b.payment_method === "transfer");
    const peta = new Map();
    for (const b of barisTransfer) {
      const key = b.recipient_member_id || "__tanpa_penerima__";
      if (!peta.has(key)) {
        const penerima = (data?.peserta || []).find((p) => p.member_id === b.recipient_member_id);
        peta.set(key, {
          recipient_member_id: b.recipient_member_id,
          name: penerima?.name || b.recipient_member_id || "—",
          items: [],
        });
      }
      const bayarAktif = (data?.pembayaran || []).find((x) => x.cost_id === b.id && x.status === "paid") || null;
      peta.get(key).items.push({ ...b, bayarAktif });
    }
    return [...peta.values()].map((g) => {
      const adaMasked = g.items.some((x) => x.masked);
      const totalTerverifikasi = adaMasked
        ? null
        : g.items.reduce((s, x) => s + Number(x.amount_verified ?? x.amount_requested ?? 0), 0);
      const sudahBayar = g.items.filter((x) => !!x.bayarAktif);
      const belumBayar = g.items.filter((x) => !x.bayarAktif);
      const siapBayar = belumBayar.filter(
        (x) => !x.masked && x.amount_verified !== null && x.amount_verified !== undefined && Number(x.amount_verified) > 0
      );
      const totalSiapBayar = siapBayar.reduce((s, x) => s + Number(x.amount_verified || 0), 0);
      const statusGrup =
        sudahBayar.length === 0
          ? "unpaid"
          : sudahBayar.length >= g.items.length
          ? "paid"
          : "partial";
      const tanggalUnik = [...new Set(sudahBayar.map((x) => x.bayarAktif?.paid_at).filter(Boolean))];
      const refUnik = [...new Set(sudahBayar.map((x) => x.bayarAktif?.reference).filter(Boolean))];
      return {
        ...g,
        adaMasked,
        totalTerverifikasi,
        sudahBayar,
        belumBayar,
        siapBayar,
        totalSiapBayar,
        statusGrup,
        tanggalTransfer: tanggalUnik.length ? tanggalUnik.map(tanggal).join(", ") : "—",
        referensi: refUnik.length ? refUnik.join(", ") : "—",
      };
    });
  }, [data]);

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
        amount_verified: parseNominal(v.nominal),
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
      await api.perdinActual(id, costId, parseNominal(realisasi[costId]));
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

  async function salinPengajuan() {
    const ok = await showConfirm("Buat draf baru dari salinan pengajuan ini?");
    if (!ok?.isConfirmed) return;
    setProses(true);
    try {
      const baru = await api.perdinDuplicate(id);
      showSuccess(`Draf salinan ${baru.code} dibuat`);
      onEdit?.(baru.id);
    } catch (e) {
      showError("Gagal menyalin pengajuan: " + e.message);
    } finally {
      setProses(false);
    }
  }

  async function catatPembayaran() {
    if (!modalBayar) return;
    setProses(true);
    try {
      if (modalBayar.tipe === "grup") {
        const g = modalBayar.grup;
        await api.perdinPayBatch(id, {
          recipient_member_id: g.recipient_member_id,
          cost_ids: g.siapBayar.map((x) => x.id),
          paid_at: formBayar.paid_at,
          reference: formBayar.reference,
        });
      } else {
        const baris = modalBayar.baris;
        await api.perdinPay(id, {
          cost_id: baris.id,
          amount: baris.amount_verified,
          paid_at: formBayar.paid_at,
          reference: formBayar.reference,
        });
      }
      if (buktiTransferFile) {
        try {
          await api.perdinUpload(id, buktiTransferFile, "receipt");
        } catch (errUpload) {
          showWarning("Pembayaran tersimpan, namun bukti transfer gagal diunggah: " + errUpload.message);
        }
      }
      showSuccess("Pembayaran dicatat");
      setModalBayar(null);
      setFormBayar({ paid_at: "", reference: "" });
      setBuktiTransferFile(null);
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
        <div className="py-6 text-center text-sm" style={{ color: C.mute }}>
          Memuat detail perjalanan dinas…
        </div>
      </Card>
    );
  }

  if (!data) {
    return (
      <Card>
        <EmptyState
          icon={<Plane size={18} />}
          title="Pengajuan tidak ditemukan"
          description="Mungkin sudah dihapus atau Anda tidak punya akses."
        />
      </Card>
    );
  }

  const izin = data.izin || {};
  const dikembalikan = pernahDikembalikan(data);
  const sudahDibayarTotal = (data.pembayaran || [])
    .filter((x) => x.status === "paid")
    .reduce((n, x) => n + Number(x.amount || 0), 0);
  const sisaTransfer = Math.max(0, Number(data.totals?.transfer || 0) - sudahDibayarTotal);
  const linkBtnStyle = {
    border: `1px solid ${C.line}`,
    color: C.text,
    background: C.card,
  };

  return (
    <div className="space-y-5">
      {/* Header & Aksi Utama */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button variant="secondary" onClick={onKembali} title="Kembali ke daftar">
            <ArrowLeft size={15} />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-md px-2 py-0.5 text-xs font-semibold"
                style={{ fontFamily: FONT_B, background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
                {data.code}
              </span>
              <StatusBadge tone={NADA_STATUS[data.status] || "neutral"}>{LABEL_STATUS[data.status]}</StatusBadge>
              {data.finance_status !== "not_applicable" && (
                <StatusBadge tone={data.finance_status === "paid" ? "success" : "warn"}>
                  {LABEL_KEUANGAN[data.finance_status]}
                </StatusBadge>
              )}
              {dikembalikan && <StatusBadge tone="danger">Dikembalikan · v{data.version}</StatusBadge>}
              {Number(data.version) > 1 && !dikembalikan && (
                <span className="text-xs" style={{ color: C.mute }}>
                  v{data.version}
                </span>
              )}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight" style={{ fontFamily: FONT_B, color: C.text }}>
              {data.title}
            </h1>
            {data.program && (
              <div className="mt-0.5 text-xs font-medium" style={{ color: C.mute }}>
                Program: <span style={{ color: C.text }}>{data.program}</span>
              </div>
            )}
          </div>
        </div>

        {/* Grup Tombol Aksi */}
        <div className="flex flex-wrap items-center gap-2">
          {izin.bolehEdit && (
            <Button variant="secondary" onClick={() => onEdit(data.id)}>
              <Pencil size={14} className="mr-1.5" /> Edit
            </Button>
          )}
          {izin.bolehRevisi && (
            <Button variant="secondary" onClick={() => setModal({ jenis: "revise" })}>
              <Undo2 size={14} className="mr-1.5" /> Revisi
            </Button>
          )}
          {izin.bolehBatal && (
            <Button variant="secondary" onClick={() => setModal({ jenis: "cancel" })}>
              <Ban size={14} className="mr-1.5" /> Batalkan
            </Button>
          )}
          {data.relasi?.hcga && data.status === "hcga_review" && (
            <Button variant="secondary" disabled={proses} onClick={verifikasiSemua}>
              <CheckCheck size={14} className="mr-1.5" /> Verifikasi semua
            </Button>
          )}
          {data.relasi?.hcga && data.status === "approved" && (
            <Button
              variant="primary"
              disabled={proses}
              onClick={() => jalankan(() => api.perdinStart(id), "Pengajuan mulai diproses")}>
              <Play size={14} className="mr-1.5" /> Mulai proses
            </Button>
          )}
          {izin.bolehSelesai && (
            <Button
              variant="primary"
              disabled={proses}
              onClick={async () => {
                if (!(await showConfirm("Tandai pengajuan ini selesai?"))?.isConfirmed) return;
                jalankan(() => api.perdinComplete(id), "Pengajuan selesai");
              }}>
              <CheckCheck size={14} className="mr-1.5" /> Selesaikan
            </Button>
          )}
          {izin.bolehHapus && (
            <Button variant="secondary" disabled={proses} onClick={hapusDraf}>
              <Trash2 size={14} className="mr-1.5" /> Hapus draf
            </Button>
          )}
          {(boleh(currentUser, "perdin.create") || currentUser?.is_admin || currentUser?.role === "helpdesk") && (
            <Button variant="secondary" disabled={proses} onClick={salinPengajuan} title="Duplikasi pengajuan ini menjadi draf baru">
              <Copy size={14} className="mr-1.5" /> Salin
            </Button>
          )}
          {izin.bolehEkspor && (
            <>
              <a
                href={api.perdinCsvUrl(id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={linkBtnStyle}
                title="Unduh CSV rincian per komponen biaya">
                <Download size={14} /> CSV
              </a>
              <a
                href={api.perdinCsvUrl(id, "rekap")}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={linkBtnStyle}
                title="Unduh CSV rekap transfer per karyawan (1 baris per penerima)">
                <Download size={14} /> CSV Rekap
              </a>
            </>
          )}
          <a
            href={api.perdinPrintUrl(id)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-80"
            style={linkBtnStyle}>
            <Printer size={14} /> PDF
          </a>
        </div>
      </div>

      {/* Panel Keputusan (ditampilkan di atas agar approver langsung melihatnya) */}
      {(izin.keputusan || []).length > 0 && (
        <Card
          style={{
            borderColor: C.accent || C.line,
            background: C.paper,
          }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
                Menunggu Keputusan Anda
              </div>
              <div className="text-xs" style={{ color: C.mute }}>
                Tahap saat ini: <strong>{LABEL_STATUS[data.status]}</strong>. Pastikan rincian peserta dan biaya sudah sesuai.
              </div>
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
                  {k === "approve" || k === "confirm" || k === "forward" ? (
                    <Check size={14} className="mr-1.5" />
                  ) : k === "reject" ? (
                    <X size={14} className="mr-1.5" />
                  ) : (
                    <Undo2 size={14} className="mr-1.5" />
                  )}
                  {LABEL_KEPUTUSAN[k]}
                </Button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Notifikasi Pengembalian / Akhir Pekan & Libur */}
      {data.komentar_pengembalian && (
        <div
          className="flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm"
          style={{ background: "#FEF3C7", borderColor: "#F59E0B55", color: "#92400E" }}>
          <Undo2 size={16} className="mt-0.5 flex-none" />
          <div>
            <strong>Dikembalikan</strong> oleh {data.komentar_pengembalian.oleh}: “{data.komentar_pengembalian.komentar}”
          </div>
        </div>
      )}

      {akhirPekanDanLibur.ringkas.length > 0 && (
        <div
          className="flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs"
          style={{ background: "#FEF3C7", borderColor: "#F59E0B55", color: "#92400E" }}>
          <CalendarDays size={15} className="mt-0.5 flex-none" />
          <div>
            <strong>Deteksi Akhir Pekan / Hari Libur (potensi Uang Saku):</strong>{" "}
            {akhirPekanDanLibur.ringkas
              .map((r) => `${r.name} (${r.items.map((x) => x.label).join(", ")})`)
              .join(" · ")}
          </div>
        </div>
      )}

      {/* Informasi Umum Perjalanan */}
      <Card>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: "Lokasi & Area",
              value: (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} style={{ color: C.mute }} />
                  {data.location || "—"}
                  {data.region ? <span style={{ color: C.mute }}> · {data.region}</span> : null}
                </span>
              ),
            },
            {
              label: "Jadwal Kegiatan",
              value: rentangTanggal(data.start_date, data.end_date),
            },
            {
              label: "PIC (Penanggung Jawab)",
              value: data.pic_name || "—",
            },
            {
              label: "Diajukan oleh",
              value: (
                <span>
                  {data.creator_name || "—"}
                  {data.on_behalf ? (
                    <span
                      className="ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
                      Atas nama
                    </span>
                  ) : null}
                </span>
              ),
            },
          ].map((item) => (
            <div key={item.label}>
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
                {item.label}
              </div>
              <div className="mt-0.5 text-sm font-medium" style={{ color: C.text }}>
                {item.value}
              </div>
            </div>
          ))}
        </div>
        {data.purpose && (
          <div className="mt-3 border-t pt-3" style={{ borderColor: C.line }}>
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
              Tujuan Perjalanan
            </div>
            <p className="mt-0.5 text-sm" style={{ color: C.text }}>
              {data.purpose}
            </p>
          </div>
        )}
      </Card>

      {/* Tampilan khusus peserta biasa */}
      {hanyaPesertaSendiri && (
        <Card>
          <div className="mb-3 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            Penugasan Saya
          </div>
          <div className="grid gap-3 text-sm sm:grid-cols-4">
            {[
              ["Tujuan", data.location || "—"],
              ["Berangkat", tanggal(penugasanSaya?.departure_date)],
              ["Kembali", tanggal(penugasanSaya?.return_date)],
              ["Status", LABEL_STATUS[data.status] || data.status],
            ].map(([label, nilai]) => (
              <div key={label} className="rounded-lg p-2.5" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
                  {label}
                </div>
                <div className="mt-0.5 font-semibold" style={{ color: C.text }}>
                  {nilai}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 text-xs" style={{ color: C.mute }}>
            Fasilitas: tiket, akomodasi, konsumsi, dan transportasi diatur kantor. Uang saku:{" "}
            <strong style={{ color: C.text }}>
              {penugasanSaya?.allowance_status === "eligible"
                ? "Berhak"
                : penugasanSaya?.allowance_status === "not_eligible"
                ? "Tidak berhak"
                : "Menunggu verifikasi HCGA"}
            </strong>
            .
          </div>
        </Card>
      )}

      {/* Ringkasan Anggaran */}
      {data.totals && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Total Diajukan", nilai: data.totals.diajukan, sub: null },
            {
              label: "Total Terverifikasi",
              nilai: data.totals.terverifikasi,
              sub:
                data.approved_total !== null && data.approved_total !== undefined
                  ? `Disetujui: ${rupiah(data.approved_total)}`
                  : null,
              highlight: true,
            },
            { label: "Dibayar Kantor", nilai: data.totals.kantor, sub: null },
            {
              label: "Transfer Karyawan",
              nilai: data.totals.transfer,
              sub: data.totals.transfer > 0 ? `Terbayar: ${rupiah(sudahDibayarTotal)}` : null,
            },
          ].map((k) => (
            <Card key={k.label} style={k.highlight ? { background: C.paper } : undefined}>
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: C.mute }}>
                {k.label}
              </div>
              <div
                className="mt-1 text-xl font-bold tabular-nums"
                style={{ color: C.text, fontFamily: FONT_B }}>
                {rupiah(k.nilai)}
              </div>
              {k.sub && (
                <div className="mt-0.5 text-[11px]" style={{ color: C.mute }}>
                  {k.sub}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Peserta */}
      <Card padded={false}>
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: C.line }}>
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            <Users size={15} style={{ color: C.mute }} />
            <span>Peserta</span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
              {data.peserta.length}
            </span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: C.paper, color: C.mute }}>
                {["Nama", "Divisi & Level", "Keberangkatan", "Kepulangan", "Uang Saku", "Catatan"].map((h) => (
                  <th
                    key={h}
                    className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.peserta.map((p) => {
                const hariLiburPeserta = akhirPekanDanLibur.perPeserta[p.member_id] || [];
                return (
                  <tr key={p.id} className="border-t" style={{ borderColor: C.line }}>
                    <td className="px-5 py-3 font-medium" style={{ color: C.text }}>
                      {p.name}
                    </td>
                    <td className="px-5 py-3 text-xs" style={{ color: C.mute }}>
                      <div style={{ color: C.text }}>{p.division_name || "—"}</div>
                      <div>{p.level || "—"}</div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-medium" style={{ color: C.text }}>
                      {tanggal(p.departure_date)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-medium" style={{ color: C.text }}>
                      {tanggal(p.return_date)}
                    </td>
                    <td className="px-5 py-3">
                      {izin.bolehVerifikasi || data.relasi?.hcga ? (
                        <FormDropdown
                          className="text-xs"
                          style={{ width: 148, height: 32, padding: "4px 10px" }}
                          value={p.allowance_status}
                          disabled={proses}
                          onChange={(v) => ubahAllowance(p.id, v)}
                          options={[
                            { value: "pending", label: "Menunggu" },
                            { value: "eligible", label: "Berhak" },
                            { value: "not_eligible", label: "Tidak berhak" },
                          ]}
                        />
                      ) : (
                        <StatusBadge
                          tone={
                            p.allowance_status === "eligible"
                              ? "success"
                              : p.allowance_status === "not_eligible"
                              ? "neutral"
                              : "warn"
                          }>
                          {p.allowance_status === "eligible"
                            ? "Berhak"
                            : p.allowance_status === "not_eligible"
                            ? "Tidak berhak"
                            : "Menunggu"}
                        </StatusBadge>
                      )}
                      {hariLiburPeserta.length > 0 && (
                        <div
                          className="mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                          style={{ background: "#FEF3C7", color: "#92400E" }}
                          title={hariLiburPeserta.map((x) => x.label).join(", ")}>
                          <CalendarDays size={11} /> {hariLiburPeserta.length} hari akhir pekan/libur
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs" style={{ color: C.mute }}>
                      {p.note || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Rincian Biaya */}
      <Card padded={false}>
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5"
          style={{ borderColor: C.line }}>
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            <Receipt size={15} style={{ color: C.mute }} />
            <span>Rincian Biaya</span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
              {data.biaya.length} baris
            </span>
          </div>
          {izin.bolehVerifikasi && (
            <div className="text-xs" style={{ color: C.mute }}>
              Isi nominal verifikasi pada tiap baris. Koreksi wajib disertai alasan.
            </div>
          )}
        </div>

        {data.biaya.length === 0 ? (
          <div className="p-5 text-sm" style={{ color: C.mute }}>
            Tidak ada baris biaya yang bisa ditampilkan.
          </div>
        ) : (
          <div>
            {perKategori.map(([kategori, baris]) => {
              const terbuka = bukaKategori[kategori] !== false;
              const totalKategori = baris.reduce((n, b) => n + (b.amount_verified ?? b.amount_requested ?? 0), 0);
              const tersensor = baris.every((b) => b.masked);
              return (
                <div key={kategori} className="border-t first:border-t-0" style={{ borderColor: C.line }}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between px-5 py-3 text-sm transition-colors"
                    onClick={() => setBukaKategori((s) => ({ ...s, [kategori]: !terbuka }))}
                    style={{ background: C.paper, color: C.text, fontFamily: FONT_B }}>
                    <span className="flex items-center gap-2 font-semibold">
                      {terbuka ? (
                        <ChevronDown size={15} style={{ color: C.mute }} />
                      ) : (
                        <ChevronRight size={15} style={{ color: C.mute }} />
                      )}
                      <span>{kategori}</span>
                      <span className="text-xs font-normal" style={{ color: C.mute }}>
                        ({baris.length} baris)
                      </span>
                    </span>
                    <span className="font-bold tabular-nums">
                      {tersensor ? (
                        <span className="text-xs font-normal" style={{ color: C.mute }}>
                          Disembunyikan
                        </span>
                      ) : (
                        rupiah(totalKategori)
                      )}
                    </span>
                  </button>

                  {terbuka && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-t" style={{ borderColor: C.line, color: C.mute }}>
                            <th className="px-5 py-2 text-left text-[11px] font-semibold uppercase tracking-wider">Tanggal</th>
                            <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider">Rincian</th>
                            <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider">Peserta</th>
                            <th className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider">Metode</th>
                            <th className="px-4 py-2 text-right text-[11px] font-semibold uppercase tracking-wider">Pengajuan</th>
                            <th className="px-4 py-2 text-right text-[11px] font-semibold uppercase tracking-wider">Verifikasi</th>
                            <th className="px-4 py-2 text-right text-[11px] font-semibold uppercase tracking-wider">Realisasi</th>
                            <th className="px-5 py-2 text-left text-[11px] font-semibold uppercase tracking-wider">Catatan / Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {baris.map((b) => (
                            <tr key={b.id} className="border-t align-top" style={{ borderColor: C.line }}>
                              <td className="whitespace-nowrap px-5 py-3 text-xs" style={{ color: C.mute }}>
                                {tanggal(b.service_date)}
                              </td>
                              <td className="px-4 py-3" style={{ color: C.text, minWidth: 180 }}>
                                <div className="font-medium">{b.description || "—"}</div>
                                {!b.masked && b.calc_mode === "per_person" && b.unit_amount > 0 && (
                                  <div className="mt-0.5 text-[11px]" style={{ color: C.mute }}>
                                    Per orang: {rupiah(b.unit_amount)} × {(b.participant_ids || []).length} peserta
                                  </div>
                                )}
                                {!b.masked && b.calc_mode === "meal" && b.meal_counts && (
                                  <div className="mt-0.5 text-[11px]" style={{ color: C.mute }}>
                                    Konsumsi:{" "}
                                    {Object.entries(b.meal_counts)
                                      .filter(([, n]) => Number(n) > 0)
                                      .map(
                                        ([mid, n]) =>
                                          `${data.peserta.find((p) => p.member_id === mid)?.short || mid} ${n}×`
                                      )
                                      .join(", ")}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs" style={{ color: C.mute, maxWidth: 180 }}>
                                {(b.participant_ids || [])
                                  .map((x) => data.peserta.find((p) => p.member_id === x)?.short || x)
                                  .join(", ") || "—"}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <span
                                  className="inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                  style={{
                                    background: b.payment_method === "transfer" ? "#E0F2FE" : C.paper,
                                    color: b.payment_method === "transfer" ? "#075985" : C.mute,
                                    border: `1px solid ${b.payment_method === "transfer" ? "#BAE6FD" : C.line}`,
                                  }}>
                                  {b.payment_method === "transfer" ? "Transfer" : "Kantor"}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums" style={{ color: C.text }}>
                                {b.masked ? "••" : rupiah(b.amount_requested)}
                              </td>
                              <td
                                className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums"
                                style={{ color: C.text }}>
                                {b.masked ? "••" : rupiah(b.amount_verified)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums" style={{ color: C.mute }}>
                                {b.masked ? (
                                  "••"
                                ) : data.relasi?.hcga && data.status === "processing" ? (
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      className="ui-input text-right font-mono text-xs"
                                      style={{ width: 112, padding: "4px 8px" }}
                                      placeholder="0"
                                      value={formatRibuan(realisasi[b.id])}
                                      onChange={(e) =>
                                        setRealisasi((r) => ({ ...r, [b.id]: parseNominal(e.target.value) }))
                                      }
                                    />
                                    <Button variant="secondary" disabled={proses} onClick={() => simpanRealisasi(b.id)}>
                                      <Check size={13} />
                                    </Button>
                                  </div>
                                ) : (
                                  rupiah(b.amount_actual)
                                )}
                              </td>
                              <td className="px-5 py-3 text-xs" style={{ color: C.mute, minWidth: 210 }}>
                                {(b.hcga_note || b.correction_reason) && (
                                  <div className="mb-1.5" style={{ color: C.text }}>
                                    {b.hcga_note || b.correction_reason}
                                  </div>
                                )}
                                {!b.hcga_note && !b.correction_reason && !izin.bolehVerifikasi && !izin.bolehBooking && "—"}

                                {izin.bolehBooking && !b.masked && (
                                  <div className="mt-1">
                                    <Button variant="secondary" disabled={proses} onClick={() => bukaBooking(b)}>
                                      <ClipboardEdit size={12} className="mr-1" /> Ubah pemesanan
                                    </Button>
                                  </div>
                                )}

                                {izin.bolehVerifikasi && !b.masked && b.category === "Konsumsi" && (
                                  <div
                                    className="mb-2 flex flex-wrap items-center gap-1.5 rounded-lg px-2.5 py-1.5"
                                    style={{ background: C.paper, border: `1px dashed ${C.line}` }}>
                                    <span>Hitung:</span>
                                    <input
                                      type="number"
                                      className="ui-input text-center text-xs"
                                      style={{ width: 56, padding: "2px 4px" }}
                                      placeholder="kali"
                                      value={jamMakan[b.id] ?? ""}
                                      onChange={(e) => setJamMakan((v) => ({ ...v, [b.id]: e.target.value }))}
                                    />
                                    <span>× tarif =</span>
                                    <strong style={{ color: C.text }}>{rupiah(saranKonsumsi(b).total)}</strong>
                                    <button
                                      type="button"
                                      disabled={!saranKonsumsi(b).total}
                                      className="rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-40"
                                      style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}
                                      onClick={() =>
                                        setVerifikasi((v) => ({
                                          ...v,
                                          [b.id]: { ...v[b.id], nominal: saranKonsumsi(b).total },
                                        }))
                                      }>
                                      Pakai
                                    </button>
                                  </div>
                                )}

                                {izin.bolehVerifikasi && !b.masked && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      className="ui-input text-right font-mono text-xs"
                                      style={{ width: 118, padding: "4px 8px" }}
                                      placeholder="Nominal"
                                      value={formatRibuan(verifikasi[b.id]?.nominal)}
                                      onChange={(e) =>
                                        setVerifikasi((v) => ({
                                          ...v,
                                          [b.id]: { ...v[b.id], nominal: parseNominal(e.target.value) },
                                        }))
                                      }
                                    />
                                    <input
                                      className="ui-input text-xs"
                                      style={{ width: 140, padding: "4px 8px" }}
                                      placeholder="Alasan koreksi"
                                      value={verifikasi[b.id]?.alasan ?? ""}
                                      onChange={(e) =>
                                        setVerifikasi((v) => ({
                                          ...v,
                                          [b.id]: { ...v[b.id], alasan: e.target.value },
                                        }))
                                      }
                                    />
                                    <Button variant="secondary" disabled={proses} onClick={() => verifikasiBiaya(b.id)}>
                                      <Check size={13} />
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

      {/* Pembayaran Transfer per Karyawan (Finance) */}
      {grupTransfer.length > 0 && (
        <Card padded={false}>
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5"
            style={{ borderColor: C.line }}>
            <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
              <Wallet size={15} style={{ color: C.mute }} />
              <span>Pembayaran Transfer per Karyawan</span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
                {grupTransfer.length} penerima
              </span>
            </div>
            <div className="text-xs" style={{ color: C.mute }}>
              {data.relasi?.finance
                ? "Klik nama penerima untuk membuka rincian komponen biaya."
                : "Hanya Finance yang dapat mencatat pembayaran."}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: C.paper, color: C.mute }}>
                  <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">Penerima</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">Total Transfer</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">Status</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">Tanggal Transfer</th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider">Referensi</th>
                  <th className="px-5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {grupTransfer.map((g) => {
                  const key = g.recipient_member_id || "__tanpa_penerima__";
                  const terbuka = !!bukaTransfer[key];
                  return (
                    <React.Fragment key={key}>
                      <tr
                        className="border-t transition-colors"
                        style={{ borderColor: C.line, background: terbuka ? C.paper : "transparent" }}>
                        <td className="px-5 py-3" style={{ color: C.text }}>
                          <button
                            type="button"
                            onClick={() => setBukaTransfer((s) => ({ ...s, [key]: !terbuka }))}
                            className="flex items-center gap-2 text-left font-semibold hover:underline"
                            style={{ color: C.text }}>
                            {terbuka ? (
                              <ChevronDown size={14} style={{ color: C.mute }} />
                            ) : (
                              <ChevronRight size={14} style={{ color: C.mute }} />
                            )}
                            <span>{g.name}</span>
                            <span
                              className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                              style={{ background: C.card, border: `1px solid ${C.line}`, color: C.mute }}>
                              {g.items.length} komponen
                            </span>
                          </button>
                        </td>
                        <td
                          className="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums"
                          style={{ color: C.text, fontFamily: FONT_B }}>
                          {g.adaMasked ? "••" : rupiah(g.totalTerverifikasi)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={
                              g.adaMasked
                                ? "neutral"
                                : g.statusGrup === "paid"
                                ? "success"
                                : g.statusGrup === "partial"
                                ? "info"
                                : "warn"
                            }>
                            {g.adaMasked
                              ? "—"
                              : g.statusGrup === "paid"
                              ? "Lunas"
                              : g.statusGrup === "partial"
                              ? `Sebagian (${g.sudahBayar.length}/${g.items.length})`
                              : "Belum dibayar"}
                          </StatusBadge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs" style={{ color: C.mute }}>
                          {g.tanggalTransfer}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: C.mute }}>
                          {g.referensi}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {data.relasi?.finance && !g.adaMasked && (
                            <div className="flex justify-end gap-1.5">
                              {g.siapBayar.length > 0 && (
                                <Button
                                  variant="primary"
                                  disabled={proses || !izin.bolehBayar}
                                  onClick={() => {
                                    setFormBayar({ paid_at: new Date().toISOString().slice(0, 10), reference: "" });
                                    setModalBayar({ tipe: "grup", grup: g });
                                  }}>
                                  Catat bayar{g.siapBayar.length > 1 ? ` (${g.siapBayar.length})` : ""}
                                </Button>
                              )}
                              {g.sudahBayar.length > 0 && g.belumBayar.length === 0 && (
                                <Button
                                  variant="secondary"
                                  disabled={proses}
                                  onClick={async () => {
                                    const alasan = window.prompt(
                                      `Alasan pembatalan transfer untuk ${g.name} (min. 5 karakter):`,
                                      ""
                                    );
                                    if (!alasan) return;
                                    jalankan(
                                      () =>
                                        api.perdinVoidPayBatch(id, {
                                          recipient_member_id: g.recipient_member_id,
                                          payment_ids: g.sudahBayar.map((x) => x.bayarAktif.id),
                                          reason: alasan,
                                        }),
                                      "Pembayaran dibatalkan"
                                    );
                                  }}>
                                  Batalkan
                                </Button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>

                      {terbuka && (
                        <tr className="border-t" style={{ borderColor: C.line, background: C.paper }}>
                          <td colSpan={6} className="px-6 py-3">
                            <div
                              className="overflow-hidden rounded-lg border"
                              style={{ borderColor: C.line, background: C.card }}>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr style={{ background: C.paper, color: C.mute }}>
                                    <th className="px-3 py-2 text-left font-semibold">Komponen &amp; Keterangan</th>
                                    <th className="px-3 py-2 text-left font-semibold">Tanggal</th>
                                    <th className="px-3 py-2 text-right font-semibold">Terverifikasi</th>
                                    <th className="px-3 py-2 text-left font-semibold">Status</th>
                                    <th className="px-3 py-2 text-left font-semibold">Tgl Transfer / Ref</th>
                                    <th className="px-3 py-2 text-right font-semibold"></th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {g.items.map((b) => {
                                    const bayar = b.bayarAktif;
                                    return (
                                      <tr key={b.id} className="border-t" style={{ borderColor: C.line }}>
                                        <td className="px-3 py-2" style={{ color: C.text }}>
                                          <strong>{b.category}</strong>
                                          {b.description ? ` · ${b.description}` : ""}
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-2" style={{ color: C.mute }}>
                                          {tanggal(b.service_date)}
                                        </td>
                                        <td
                                          className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums"
                                          style={{ color: C.text }}>
                                          {b.masked ? "••" : rupiah(b.amount_verified)}
                                        </td>
                                        <td className="px-3 py-2">
                                          <StatusBadge tone={bayar ? "success" : b.masked ? "neutral" : "warn"}>
                                            {bayar ? "Dibayar" : b.masked ? "—" : "Belum dibayar"}
                                          </StatusBadge>
                                        </td>
                                        <td className="px-3 py-2" style={{ color: C.mute }}>
                                          {bayar
                                            ? `${tanggal(bayar.paid_at)}${bayar.reference ? ` · ${bayar.reference}` : ""}`
                                            : "—"}
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                          {data.relasi?.finance && !b.masked && (
                                            bayar ? (
                                              <button
                                                type="button"
                                                className="text-xs underline"
                                                style={{ color: "#a82121" }}
                                                disabled={proses}
                                                onClick={async () => {
                                                  const alasan = window.prompt(
                                                    "Alasan pembatalan pembayaran komponen ini (min. 5 karakter):",
                                                    ""
                                                  );
                                                  if (!alasan) return;
                                                  jalankan(
                                                    () => api.perdinVoidPay(id, bayar.id, alasan),
                                                    "Pembayaran komponen dibatalkan"
                                                  );
                                                }}>
                                                Batalkan item
                                              </button>
                                            ) : izin.bolehBayar && b.amount_verified > 0 ? (
                                              <button
                                                type="button"
                                                className="text-xs underline"
                                                style={{ color: C.text }}
                                                disabled={proses}
                                                onClick={() => {
                                                  setFormBayar({
                                                    paid_at: new Date().toISOString().slice(0, 10),
                                                    reference: "",
                                                  });
                                                  setModalBayar({ tipe: "baris", baris: b });
                                                }}>
                                                Bayar item ini
                                              </button>
                                            ) : null
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(data.relasi?.finance || data.relasi?.hcga) && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-xs"
              style={{ borderColor: C.line, background: C.paper, color: C.mute }}>
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Total transfer:{" "}
                  <strong className="tabular-nums" style={{ color: C.text }}>
                    {rupiah(data.totals?.transfer ?? 0)}
                  </strong>
                </span>
                <span>
                  Sudah dibayar:{" "}
                  <strong className="tabular-nums" style={{ color: "#15803D" }}>
                    {rupiah(sudahDibayarTotal)}
                  </strong>
                </span>
                <span>
                  Sisa:{" "}
                  <strong className="tabular-nums" style={{ color: sisaTransfer > 0 ? "#B45309" : C.text }}>
                    {rupiah(sisaTransfer)}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Lampiran & Riwayat */}
      <div className={`grid gap-4 ${events.length > 0 && (data.lampiran?.length > 0 || bolehUnggahLampiran) ? "lg:grid-cols-2" : ""}`}>
        {(data.lampiran?.length > 0 || bolehUnggahLampiran) && (
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
                <Paperclip size={15} style={{ color: C.mute }} />
                <span>Lampiran</span>
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.mute }}>
                  {data.lampiran?.length || 0}
                </span>
              </div>
            </div>

            {bolehUnggahLampiran && (
              <div
                className="mb-3 flex flex-wrap items-center gap-2 rounded-lg p-2.5"
                style={{ background: C.paper, border: `1px dashed ${C.line}` }}>
                <FormDropdown
                  className="text-xs"
                  style={{ width: 185, height: 32, padding: "4px 10px" }}
                  value={jenisLampiran}
                  onChange={setJenisLampiran}
                  options={[
                    { value: "receipt", label: "Struk / bukti biaya" },
                    { value: "approval_evidence", label: "Bukti persetujuan" },
                    { value: "other", label: "Lainnya" },
                  ]}
                />
                <label
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{ background: C.card, border: `1px solid ${C.line}`, color: C.text }}>
                  <Upload size={13} />
                  <span>Unggah berkas</span>
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"
                    onChange={unggahLampiran}
                    disabled={proses}
                  />
                </label>
              </div>
            )}

            {data.lampiran?.length ? (
              <ul className="divide-y text-sm" style={{ borderColor: C.line }}>
                {data.lampiran.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                    <a
                      href={`/api/perdin/${data.id}/attachments/${l.id}`}
                      className="truncate font-medium hover:underline"
                      style={{ color: C.text }}>
                      {l.original_name}
                    </a>
                    <span className="flex-none text-xs" style={{ color: C.mute }}>
                      {l.kind === "approval_evidence" ? "Persetujuan" : l.kind === "receipt" ? "Struk" : "Lainnya"} ·{" "}
                      {Math.max(1, Math.round((l.size || 0) / 1024))} KB
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="py-3 text-center text-xs" style={{ color: C.mute }}>
                Belum ada lampiran.
              </div>
            )}
          </Card>
        )}

        {events.length > 0 && (
          <Card>
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
              <History size={15} style={{ color: C.mute }} />
              <span>Riwayat Aktivitas</span>
            </div>
            <ol className="relative ml-2 space-y-3 border-l pl-4" style={{ borderColor: C.line }}>
              {events.map((e) => (
                <li key={e.id} className="relative">
                  <span
                    className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2"
                    style={{ background: C.card, borderColor: C.mute }}
                  />
                  <div className="text-xs" style={{ color: C.text }}>
                    <strong>{e.actor_name}</strong>{" "}
                    <span style={{ color: C.mute }}>{LABEL_AKSI[e.action] || e.action}</span>
                    {e.after?.status && (
                      <span className="ml-1 font-semibold">
                        → {LABEL_STATUS[e.after.status] || e.after.status}
                      </span>
                    )}
                  </div>
                  {e.reason && (
                    <div
                      className="mt-1 rounded px-2 py-1 text-xs italic"
                      style={{ background: C.paper, color: C.mute }}>
                      “{e.reason}”
                    </div>
                  )}
                  <div className="mt-0.5 text-[11px]" style={{ color: C.mute }}>
                    {new Date(e.created_at).toLocaleString("id-ID")}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>

      {/* Modal Ubah Pemesanan */}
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

      {/* Modal Catat Pembayaran (Grup per Karyawan / Per Baris) */}
      {modalBayar && (
        <Modal
          title={
            modalBayar.tipe === "grup"
              ? `Catat transfer — ${modalBayar.grup.name}`
              : `Catat pembayaran — ${modalBayar.baris.category}`
          }
          onClose={() => setModalBayar(null)}>
          <div className="space-y-3">
            {modalBayar.tipe === "grup" ? (
              <div className="space-y-2">
                <div className="text-sm" style={{ color: C.mute }}>
                  Total transfer ({modalBayar.grup.siapBayar.length} komponen):{" "}
                  <strong className="tabular-nums" style={{ color: C.text }}>
                    {rupiah(modalBayar.grup.totalSiapBayar)}
                  </strong>
                </div>
                <ul
                  className="max-h-36 space-y-1 overflow-y-auto rounded-lg p-2.5 text-xs"
                  style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
                  {modalBayar.grup.siapBayar.map((x) => (
                    <li key={x.id} className="flex justify-between gap-2">
                      <span>
                        <strong>{x.category}</strong>
                        {x.description ? ` · ${x.description}` : ""}
                      </span>
                      <span className="font-semibold tabular-nums">{rupiah(x.amount_verified)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="text-sm" style={{ color: C.mute }}>
                Nominal terverifikasi:{" "}
                <strong className="tabular-nums" style={{ color: C.text }}>
                  {rupiah(modalBayar.baris.amount_verified)}
                </strong>
              </div>
            )}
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
            <div>
              <label className="ui-label">Bukti transfer (opsional)</label>
              <label
                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-xs"
                style={{ borderColor: C.line, background: C.paper, color: C.text }}>
                <span className="flex items-center gap-2 truncate">
                  <Upload size={13} style={{ color: C.mute }} />
                  <span className="truncate">
                    {buktiTransferFile ? buktiTransferFile.name : "Pilih berkas PDF / gambar (maks. 10 MB)"}
                  </span>
                </span>
                {buktiTransferFile && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setBuktiTransferFile(null);
                    }}
                    style={{ color: "#a82121" }}>
                    <X size={13} />
                  </button>
                )}
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"
                  onChange={(e) => setBuktiTransferFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setModalBayar(null);
                  setBuktiTransferFile(null);
                }}>
                Batal
              </Button>
              <Button disabled={proses} onClick={catatPembayaran}>
                Simpan
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Keputusan / Batal / Revisi */}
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
