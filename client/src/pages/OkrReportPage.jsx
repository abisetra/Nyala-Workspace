import { boleh, bolehHalaman } from "../lib/izin.js";
import React, { useEffect, useMemo, useState } from "react";
import { Download, Printer, FileText, Send, CheckCircle2, XCircle } from "lucide-react";
import { C } from "../constants.js";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { api } from "../api.js";
import { showError, showSuccess, showConfirm, showWarning } from "../utils/alert.js";

/**
 * Raport OKR per karyawan.
 * Identitas memakai data anggota (nama, jabatan, job level, departemen),
 * isi raport memakai perhitungan performa yang sama dengan dashboard
 * (buildPerformanceRankings) supaya angkanya konsisten.
 */
export function OkrReportPage({ currentUser }) {
  // Mendukung pratinjau/cetak otomatis dari server:
  // ?period=<id>&member=<id>&cetak=1 → langsung tampilkan raport orang itu
  // tanpa panel kontrol, sehingga hasil cetak hanya berisi kartu raport.
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const paramPeriode = params.get("period") || "";
  const paramAnggota = params.get("member") || "";
  const modeCetak = params.get("cetak") === "1";

  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState(paramPeriode);
  const [members, setMembers] = useState([]);
  const [memberId, setMemberId] = useState(paramAnggota || currentUser?.id || "");
  const [krs, setKrs] = useState([]);
  const [perf, setPerf] = useState(null);
  const [memuat, setMemuat] = useState(true);
  const [mengirim, setMengirim] = useState(false);
  const [menyiapkanUnduhan, setMenyiapkanUnduhan] = useState(false);
  const [progresUnduhan, setProgresUnduhan] = useState("");
  const [mengirimSatu, setMengirimSatu] = useState(false);
  const [hasilKirim, setHasilKirim] = useState(null);
  const [progres, setProgres] = useState(null);

  // Lihat: izin raport_okr.view; kirim: raport_okr.send. HR/admin/helpdesk
  // selalu boleh (sama dengan penjaga server). Pemegang izin kirim juga harus
  // bisa membuka halaman ini karena PDF dicetak memakai sesinya.
  const bolehKirim = !!(
    currentUser?.is_admin ||
    currentUser?.role === "helpdesk" ||
    Number(currentUser?.is_hr) === 1 ||
    boleh(currentUser, "raport_okr.send")
  );
  const bolehRaport = bolehHalaman(currentUser, "raport-okr") || bolehKirim;

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const [p, m] = await Promise.all([api.getPeriods(), api.members().catch(() => [])]);
        if (batal) return;
        const daftarPeriode = Array.isArray(p) ? p : p?.data || [];
        setPeriods(daftarPeriode);
        setMembers((Array.isArray(m) ? m : m?.members || []).filter((x) => !x.is_bot && !Number(x.is_external)));
        const aktif = daftarPeriode.find((x) => x.status === "active") || daftarPeriode[0];
        if (aktif) setPeriodId((id) => id || aktif.id);
      } catch (e) {
        showError("Gagal memuat data raport: " + e.message);
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  useEffect(() => {
    if (!periodId || !memberId) return;
    let batal = false;
    setMemuat(true);
    (async () => {
      try {
        const [k, p] = await Promise.all([
          api.getKeyResults({ period_id: periodId }),
          api.getDashboardPerformance({ period_id: periodId, user_id: memberId }),
        ]);
        if (batal) return;
        setKrs(Array.isArray(k) ? k : k?.data || []);
        setPerf(p);
      } catch (e) {
        showError("Gagal memuat raport: " + e.message);
      } finally {
        if (!batal) setMemuat(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, [periodId, memberId]);

  const orang = members.find((m) => m.id === memberId) || {};
  const periode = periods.find((p) => p.id === periodId);
  const ranking = (perf?.rankings || []).find((r) => r.user_id === memberId);

  const namaObjective = useMemo(() => {
    const peta = {};
    krs.forEach((k) => {
      if (k.objective_id && !peta[k.objective_id]) peta[k.objective_id] = k.objective_name || "Objective";
    });
    return peta;
  }, [krs]);

  const kelompok = useMemo(() => {
    const hasil = new Map();
    // Masukkan Objective yang diampu (leader/assignee) sebagai baris pertama dalam grup Objective-nya
    (ranking?.objectives || []).forEach((o) => {
      const nama = o.name || namaObjective[o.id] || "Objective";
      if (!hasil.has(nama)) hasil.set(nama, []);
      hasil.get(nama).push({
        id: `obj-${o.id}`,
        objective_id: o.id,
        name: o.name,
        qty_target: o.qty_target ?? 0,
        qty_result: o.qty_result ?? 0,
        percent_result: o.percent_result ?? o.percent ?? 0,
        percent_final: o.percent_result ?? o.percent ?? 0,
        bobot: o.bobot ?? 1,
        total_skor: o.skor ?? 0,
        monitoring: o.monitoring || "on track",
        is_objective: true,
        tidak_berlaku: !!o.tidak_berlaku,
      });
    });
    (ranking?.key_results || []).forEach((kr) => {
      const nama = namaObjective[kr.objective_id] || "Objective";
      if (!hasil.has(nama)) hasil.set(nama, []);
      hasil.get(nama).push(kr);
    });
    return [...hasil.entries()];
  }, [ranking, namaObjective]);

  const capaian = Number(ranking?.performance_percent) || 0;
  const totalBobot = Number(ranking?.total_bobot) || 0;
  const totalSkor = Number(ranking?.total_skor) || 0;

  const angka = (v, digit = 2) =>
    Number(v || 0).toLocaleString("id-ID", { minimumFractionDigits: digit >= 2 ? digit : 0, maximumFractionDigits: digit });

  if (!bolehRaport) {
    return (
      <div className="grid h-full place-items-center" style={{ background: C.paper }}>
        <div className="max-w-sm px-6 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full" style={{ background: C.surface3, color: C.mute }}>
            <FileText size={20} />
          </div>
          <div className="mt-3 text-[14px] font-bold" style={{ color: C.text }}>Raport OKR khusus HR &amp; Helpdesk</div>
          <div className="mt-1 text-[12px]" style={{ color: C.mute }}>
            Hubungi HR atau helpdesk bila Anda memerlukan raport performa.
          </div>
        </div>
      </div>
    );
  }

  async function kirimSatuAnggota() {
    if (!periodId || !memberId || mengirimSatu) return;
    const nama = members.find((m) => m.id === memberId)?.name || "anggota ini";
    const konfirmasi = await showConfirm(
      `Kirim raport OKR ${periode?.name || ""} ke ${nama} lewat Direct Message?

Berkas yang sudah pernah dibuat akan dipakai ulang.`
    );
    if (!konfirmasi?.isConfirmed) return;
    setMengirimSatu(true);
    setHasilKirim(null);
    try {
      const hasil = await api.kirimRaportOkr(periodId, memberId);
      setHasilKirim(hasil);
      showSuccess(`Raport terkirim ke ${nama}.`);
    } catch (e) {
      showError("Gagal mengirim raport: " + e.message);
    } finally {
      setMengirimSatu(false);
    }
  }

  async function kirimKeAnggota() {
    if (!periodId || mengirim) return;
    const konfirmasi = await showConfirm(
      "Kirim raport OKR periode ini ke seluruh anggota yang terdaftar pada OKR? Setiap anggota akan menerima lampiran PDF lewat Direct Message."
    );
    if (!konfirmasi?.isConfirmed) return;

    setMengirim(true);
    setHasilKirim(null);
    setProgres({ total: 0, selesai: 0 });
    try {
      // Daftar anggota diambil dulu supaya pengiriman bisa dipecah per orang:
      // satu permintaan panjang berisiko kena time-out proxy, dan progresnya
      // jadi tidak terlihat.
      const semua = await api.getDashboardPerformance({ period_id: periodId });
      const daftar = (semua?.rankings || []).filter(
        (r) => (r.key_results || []).length > 0 && String(r.user_id) !== String(currentUser?.id)
      );

      if (!daftar.length) {
        showWarning("Tidak ada anggota terdaftar OKR pada periode ini.");
        setProgres(null);
        return;
      }

      const terkirim = [];
      const dilewati = [];
      let kursor = 0;
      let selesai = 0;
      setProgres({ total: daftar.length, selesai: 0 });

      const pekerja = async () => {
        while (kursor < daftar.length) {
          const orang = daftar[kursor];
          kursor += 1;
          try {
            const hasil = await api.kirimRaportOkr(periodId, orang.user_id);
            (hasil?.terkirim || []).forEach((t) => terkirim.push(t));
            (hasil?.dilewati || []).forEach((n) => dilewati.push(n));
          } catch (e) {
            dilewati.push(`${orang.user_name || orang.user_id} (${e.message})`);
          }
          selesai += 1;
          setProgres({ total: daftar.length, selesai });
        }
      };

      // Dua pengiriman berjalan bersamaan: cukup cepat tanpa membebani VPS.
      await Promise.all(Array.from({ length: Math.min(2, daftar.length) }, () => pekerja()));

      setHasilKirim({
        total: terkirim.length,
        terkirim,
        dilewati,
        periode: { nama: periode?.name || "" },
      });
      showSuccess(`Raport terkirim ke ${terkirim.length} anggota.`);
    } catch (e) {
      showError("Gagal mengirim raport: " + e.message);
    } finally {
      setMengirim(false);
      setProgres(null);
    }
  }


  /** Unduh semua raport lewat antrean server (Chromium mencetak satu per satu). */
  async function unduhSemua() {
    if (!periodId) return showError("Pilih periode dulu");
    setMenyiapkanUnduhan(true);
    setProgresUnduhan("antrean…");
    try {
      const { job_id: jobId } = await api.mulaiUnduhSemuaRaport(periodId);
      // Pantau progres; hentikan setelah 10 menit agar tidak menggantung.
      const batas = Date.now() + 10 * 60 * 1000;
      let status = null;
      while (Date.now() < batas) {
        status = await api.statusUnduhSemuaRaport(jobId);
        if (status.status === "berjalan" || status.status === "selesai") {
          setProgresUnduhan(`${status.selesai}/${status.total || "?"}`);
        } else {
          setProgresUnduhan(`antrean #${status.posisi || 1}`);
        }
        if (status.status === "selesai") break;
        if (status.status === "gagal") throw new Error(status.error || "Gagal menyusun raport");
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (status?.status !== "selesai") throw new Error("Waktu tunggu habis — coba lagi");
      window.location.href = api.unduhSemuaRaportUrl(jobId);
      showSuccess(`Raport siap diunduh (${status.total} berkas).`);
    } catch (e) {
      showError("Gagal mengunduh semua raport: " + e.message);
    } finally {
      setMenyiapkanUnduhan(false);
      setProgresUnduhan("");
    }
  }

  return (
    <div className="h-full overflow-y-auto" style={{ background: C.paper }}>
      <style>{`
        @media print {
          aside, header, .cetak-sembunyi { display: none !important; }
          .raport-cetak {
            position: static !important; height: auto !important; overflow: visible !important;
            max-width: 100% !important; width: 100% !important;
            padding-left: 0 !important; padding-right: 0 !important; margin: 0 !important;
          }
          .raport-kertas { box-shadow: none !important; border: 0 !important; border-radius: 0 !important; }
          .raport-kertas img { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          /* A4 dengan margin 10mm hanya selebar ~718px: paksa tabel mengikuti
             lebar kertas supaya kolom tidak bertumpuk. */
          .raport-kertas table { table-layout: fixed !important; width: 100% !important; }
          .raport-kertas th, .raport-kertas td {
            font-size: 9px !important; padding: 3px 4px !important;
            word-break: break-word; white-space: normal !important;
          }
          .raport-kertas .px-6 { padding-left: 12px !important; padding-right: 12px !important; }
          body { background: #fff !important; }
        }
      `}</style>

      <div className="raport-cetak mx-auto max-w-[900px] px-6 py-6">
        {/* Judul + filter */}
        <div className="cetak-sembunyi mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: C.text }}>
              Raport OKR
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: C.mute }}>
              Identitas karyawan beserta capaian OKR pada periode terpilih.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div style={{ width: 185 }}>
              <FormDropdown
                label="Periode"
                value={periodId}
                onChange={setPeriodId}
                options={periods.map((p) => ({ value: p.id, label: p.name }))}
                placeholder="Pilih periode"
              />
            </div>
            <div style={{ width: 240 }}>
              <FormDropdown
                label="Karyawan"
                searchable
                value={memberId}
                onChange={setMemberId}
                options={members.map((m) => ({
                  value: m.id,
                  label: m.name,
                  sub: [m.level, m.division_name, Number(m.is_active ?? 1) === 0 ? "NONAKTIF" : null]
                    .filter(Boolean)
                    .join(" · "),
                  user: m,
                }))}
                placeholder="Cari & pilih karyawan"
              />
            </div>
            <button onClick={() => window.print()} className="ui-btn ui-btn-secondary" style={{ padding: "9px 14px" }}>
              <Printer size={15} /> Cetak / PDF
            </button>
            {bolehKirim && (<>
            <button
              onClick={kirimSatuAnggota}
              disabled={mengirimSatu || !memberId}
              className="ui-btn ui-btn-secondary"
              style={{ padding: "9px 14px" }}
              title="Kirim hanya ke anggota yang sedang dipilih">
              <Send size={15} /> {mengirimSatu ? "Mengirim…" : "Kirim"}
            </button>
            <button
              onClick={unduhSemua}
              disabled={menyiapkanUnduhan}
              className="ui-btn"
              style={{ padding: "9px 14px" }}
              title="Unduh raport semua anggota sebagai satu berkas ZIP (diproses lewat antrean)">
              <Download size={15} />{" "}
              {menyiapkanUnduhan ? `Menyiapkan ${progresUnduhan}` : "Unduh semua raport"}
            </button>
            <button
              onClick={kirimKeAnggota}
              disabled={mengirim}
              className="ui-btn ui-btn-primary"
              style={{ padding: "9px 14px" }}>
              <Send size={15} />{" "}
              {mengirim
                ? progres?.total
                  ? `Mengirim ${progres.selesai}/${progres.total}…`
                  : "Mengirim…"
                : "Kirim Ke Semua Anggota"}
            </button>
            </>)}
          </div>
        </div>

        {!modeCetak && hasilKirim && (
          <div className="mb-4 rounded-card border px-4 py-3" style={{ background: C.card, borderColor: C.line }}>
            <div className="flex items-center gap-2 text-[12.5px] font-bold" style={{ color: C.text }}>
              <CheckCircle2 size={15} style={{ color: C.green }} />
              Terkirim ke {hasilKirim.total} anggota pada {hasilKirim.periode?.nama}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {hasilKirim.terkirim.map((t) => (
                <span key={t.id} className="rounded-full px-2 py-[3px] text-[10.5px] font-semibold"
                  style={{ background: C.green + "14", color: C.green }}
                  title={t.dipakai_ulang ? "Memakai berkas yang sudah ada" : "PDF baru dibuat"}>
                  {t.nama}{t.dipakai_ulang ? " · berkas lama" : ""}
                </span>
              ))}
            </div>
            {(hasilKirim.dilewati?.length > 0 || hasilKirim.tidak_terdaftar?.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px]" style={{ color: C.mute }}>
                <XCircle size={13} /> Tidak dikirim:
                {[...(hasilKirim.dilewati || []), ...(hasilKirim.tidak_terdaftar || [])].map((n) => (
                  <span key={n} className="rounded-full px-2 py-[3px]"
                    style={{ background: C.surface3, color: C.mute }}>{n}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Kertas raport */}
        <div
          className="raport-kertas rounded-card border"
          style={{ background: C.card, borderColor: C.line, boxShadow: "0 1px 2px rgba(16,24,40,.04)" }}>
          {/* Kop */}
          <div className="flex items-center justify-between gap-4 border-b px-6 py-4" style={{ borderColor: C.line }}>
            <div className="flex items-center gap-3">
              <img
                src="/apple-touch-icon.png"
                alt="Nyalanesia"
                width={44}
                height={44}
                style={{ width: 44, height: 44, objectFit: "contain", flex: "none" }}
              />
              <div>
                <div className="text-[9.5px] font-extrabold uppercase tracking-[0.18em]" style={{ color: C.mute }}>
                  Nyalanesia
                </div>
                <div className="text-[16px] font-extrabold leading-tight tracking-tight" style={{ color: C.text }}>Raport OKR</div>
                <div className="text-[11.5px]" style={{ color: C.mute }}>
                  {periode?.name || "—"} · dicetak {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: C.mute }}>Capaian</div>
              <div className="text-[22px] font-extrabold leading-none" style={{ color: ranking?.status_color || C.text }}>
                {angka(capaian, 2)}%
              </div>
              <div className="mt-0.5 text-[11px] font-semibold" style={{ color: ranking?.status_color || C.mute }}>
                {ranking?.status_label || "Belum ada data"}
              </div>
            </div>
          </div>

          {/* Identitas */}
          <div className="px-6 pt-5">
            <div className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: C.mute }}>Identitas</div>
            <div className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {[
                { label: "Nama Karyawan", value: orang.name || "—" },
                { label: "Jabatan", value: orang.jabatan || "—" },
                { label: "Job Level", value: orang.level || "—" },
                { label: "Departemen", value: orang.division_name || "—" },
              ].map((baris) => (
                <div key={baris.label} className="flex items-baseline gap-2 text-[12.5px]">
                  <span className="w-[112px] shrink-0" style={{ color: C.mute }}>{baris.label}</span>
                  <span className="font-semibold" style={{ color: C.text }}>: {baris.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ringkasan angka */}
          <div className="mt-5 grid grid-cols-2 gap-3 px-6 sm:grid-cols-4">
            {[
              { label: "Total Bobot", value: angka(totalBobot, 1) },
              { label: "Total Nilai", value: angka(totalSkor, 2) },
              { label: "Capaian", value: `${angka(capaian, 2)}%` },
              { label: "Predikat", value: ranking?.status_label || "—" },
            ].map((k) => (
              <div key={k.label} className="rounded-lg border px-3 py-2.5" style={{ borderColor: C.line, background: C.surface2 }}>
                <div className="text-[9.5px] font-bold uppercase tracking-wider" style={{ color: C.mute }}>{k.label}</div>
                <div className="mt-0.5 text-[15px] font-extrabold" style={{ color: C.text }}>{k.value}</div>
              </div>
            ))}
          </div>

          {/* Isi */}
          <div className="px-6 py-5">
            {memuat && <div className="py-8 text-center text-[12.5px]" style={{ color: C.mute }}>Memuat raport…</div>}

            {!memuat && kelompok.length === 0 && (
              <div className="py-10 text-center">
                <div className="mx-auto grid h-11 w-11 place-items-center rounded-full" style={{ background: C.surface3, color: C.mute }}>
                  <FileText size={18} />
                </div>
                <div className="mt-3 text-[13px] font-semibold" style={{ color: C.text }}>Belum ada Key Result untuk orang ini</div>
                <div className="mt-1 text-[11.5px]" style={{ color: C.mute }}>
                  Pastikan ia tercatat sebagai assignee pada periode {periode?.name || "ini"}.
                </div>
              </div>
            )}

            {!memuat && kelompok.map(([namaObj, daftar]) => {
              // KR/objective N/A (target 0) tidak ikut bobot & persen objective.
              const daftarBerlaku = daftar.filter((k) => !k.tidak_berlaku);
              const bobotObj = daftarBerlaku.reduce((n, k) => n + (Number(k.bobot) || 1), 0);
              const skorObj = daftarBerlaku.reduce((n, k) => n + (Number(k.total_skor) || 0), 0);
              const persenObj = bobotObj ? (skorObj / bobotObj) * 100 : 0;
              const objNa = daftar.length > 0 && daftarBerlaku.length === 0;
              return (
                <div key={namaObj} className="mb-5">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <div className="text-[12.5px] font-extrabold" style={{ color: C.text }}>{namaObj}</div>
                    <div className="text-[11px] font-semibold" style={{ color: C.mute }}>
                      {objNa ? "N/A · tidak dihitung" : `bobot ${angka(bobotObj, 1)} · ${angka(persenObj, 2)}%`}
                    </div>
                  </div>
                  <table className="w-full" style={{ borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: C.surface2 }}>
                        {["Key Result", "Target", "Capaian", "%", "Bobot", "Nilai", "Status"].map((h, i) => (
                          <th
                            key={h}
                            className="px-2 py-1.5 font-bold"
                            style={{
                              color: C.mute, textAlign: i === 0 ? "left" : "right",
                              borderBottom: `1px solid ${C.line}`, fontSize: 9.5, textTransform: "uppercase", letterSpacing: ".05em",
                              whiteSpace: "nowrap",
                            }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {daftar.map((kr) => (
                        <tr key={kr.id} style={{ borderBottom: `1px solid ${C.line}` }} title={kr.tidak_berlaku ? "Target 0: tidak berlaku periode ini, tidak dihitung" : undefined}>
                          <td className="px-2 py-1.5" style={{ color: C.text }}>{kr.name}</td>
                          <td className="px-2 py-1.5 text-right" style={{ color: C.mute }}>{angka(kr.qty_target, 2)}</td>
                          <td className="px-2 py-1.5 text-right" style={{ color: C.text }}>{angka(kr.qty_result, 2)}</td>
                          <td className="px-2 py-1.5 text-right font-semibold" style={{ color: kr.tidak_berlaku ? C.mute : C.text }}>{kr.tidak_berlaku ? "—" : `${angka(kr.percent_final, 2)}%`}</td>
                          <td className="px-2 py-1.5 text-right" style={{ color: C.mute }}>{angka(kr.bobot, 1)}</td>
                          <td className="px-2 py-1.5 text-right" style={{ color: kr.tidak_berlaku ? C.mute : C.text }}>{kr.tidak_berlaku ? "—" : angka(kr.total_skor, 2)}</td>
                          <td className="px-2 py-1.5 text-right capitalize" style={{ color: C.mute }}>{kr.tidak_berlaku ? "N/A" : kr.monitoring || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>

          {/* Tanda tangan / catatan */}
          <div className="flex items-end justify-between gap-6 border-t px-6 py-4" style={{ borderColor: C.line }}>
            <div className="text-[10.5px] leading-relaxed" style={{ color: C.mute }}>
              Nilai = %capaian × bobot. Capaian = total nilai ÷ total bobot.
              <br />
              Predikat mengikuti ambang performa yang berlaku di OKR Monitoring.
            </div>
            <div className="text-center" style={{ minWidth: 160 }}>
              <div className="text-[10.5px]" style={{ color: C.mute }}>Diperiksa oleh</div>
              <div className="mt-10 border-t pt-1 text-[11px] font-semibold" style={{ borderColor: C.line, color: C.text }}>
                {currentUser?.name || "—"}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default OkrReportPage;
