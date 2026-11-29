import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Save,
  Send,
  Copy,
  Search,
  X,
  CalendarDays,
  Lock,
  ChevronDown,
  Check,
  Users,
} from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, Input, Select, EmptyState, Avatar } from "../components/UI.jsx";
import { api } from "../api.js";
import { boleh } from "../lib/izin.js";
import {
  rupiah,
  parseNominal,
  formatRibuan,
  tarifMakanPeserta,
  deteksiHariLiburDanAkhirPekan,
} from "../lib/perdin.js";
import { showError, showSuccess, showWarning, showConfirm } from "../utils/alert.js";

/** Dropdown custom yang rapi & mendukung pencarian (untuk Klasifikasi Area, PIC, VP Project). */
function FormDropdown({
  label,
  value,
  onChange,
  options = [],
  placeholder = "Pilih…",
  searchable = false,
  disabled = false,
  helper,
}) {
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState("");
  const ref = useRef(null);
  const inputCariRef = useRef(null);

  useEffect(() => {
    if (!buka) return undefined;
    const onKlikLuar = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setBuka(false);
        setCari("");
      }
    };
    const onEsc = (e) => {
      if (e.key === "Escape") {
        setBuka(false);
        setCari("");
      }
    };
    document.addEventListener("mousedown", onKlikLuar);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onKlikLuar);
      document.removeEventListener("keydown", onEsc);
    };
  }, [buka]);

  useEffect(() => {
    if (buka && searchable) {
      setTimeout(() => inputCariRef.current?.focus(), 0);
    }
  }, [buka, searchable]);

  const terpilih = options.find((o) => o.value === value) || null;
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        (o.label || "").toLowerCase().includes(q) ||
        (o.sub || "").toLowerCase().includes(q)
    );
  }, [options, cari]);

  return (
    <div ref={ref} className="relative">
      {label && <label className="ui-label">{label}</label>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setBuka((v) => !v)}
        className="ui-input flex w-full items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
        style={{
          minHeight: 38,
          background: buka ? C.card : undefined,
        }}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {terpilih?.user && <Avatar user={terpilih.user} size={22} />}
          <span
            className="truncate"
            style={{ color: terpilih ? C.text : C.mute, fontWeight: terpilih ? 500 : 400 }}>
            {terpilih ? terpilih.label : placeholder}
          </span>
        </div>
        <ChevronDown
          size={15}
          className="flex-none transition-transform"
          style={{ color: C.mute, transform: buka ? "rotate(180deg)" : "none" }}
        />
      </button>

      {buka && (
        <div
          className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border shadow-lg"
          style={{ background: C.card, borderColor: C.line }}>
          {searchable && (
            <div className="border-b p-2" style={{ borderColor: C.line, background: C.paper }}>
              <div className="relative">
                <Search
                  size={13}
                  style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: C.mute }}
                />
                <input
                  ref={inputCariRef}
                  type="text"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Ketik untuk mencari…"
                  className="ui-input w-full pl-7 pr-7 text-xs"
                  style={{ paddingTop: 6, paddingBottom: 6 }}
                />
                {cari && (
                  <button
                    type="button"
                    onClick={() => setCari("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2"
                    style={{ color: C.mute }}>
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto py-1">
            {tampil.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs" style={{ color: C.mute }}>
                Tidak ditemukan hasil untuk “{cari}”.
              </div>
            ) : (
              tampil.map((opt) => {
                const aktif = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setBuka(false);
                      setCari("");
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors"
                    style={{
                      background: aktif ? C.paper : "transparent",
                      color: C.text,
                    }}>
                    <div className="flex min-w-0 items-center gap-2.5">
                      {opt.user && <Avatar user={opt.user} size={26} />}
                      <div className="min-w-0">
                        <div className="truncate font-medium" style={{ color: C.text }}>
                          {opt.label}
                        </div>
                        {opt.sub && (
                          <div className="truncate text-[11px]" style={{ color: C.mute }}>
                            {opt.sub}
                          </div>
                        )}
                      </div>
                    </div>
                    {aktif && <Check size={14} className="flex-none" style={{ color: C.flame }} />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {helper && (
        <div className="mt-1 text-[11px]" style={{ color: C.mute }}>
          {helper}
        </div>
      )}
    </div>
  );
}

/** Input nominal rupiah: terima pemisah ribuan (3.576.600) & hapus nol depan (0350000 -> 350.000). */
function NominalInput({ label, value, onChange, disabled = false, placeholder = "0", helper }) {
  const tampilan = formatRibuan(value);
  return (
    <div>
      {label && (
        <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
          {label}
        </label>
      )}
      <div className="relative">
        <span
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium"
          style={{ color: C.mute }}>
          Rp
        </span>
        <input
          type="text"
          inputMode="numeric"
          disabled={disabled}
          value={tampilan}
          placeholder={placeholder}
          onChange={(e) => onChange(parseNominal(e.target.value))}
          className="ui-input w-full pl-8 text-right font-mono"
        />
      </div>
      {helper && (
        <div className="mt-1 text-[11px]" style={{ color: C.mute }}>
          {helper}
        </div>
      )}
    </div>
  );
}

/** Hitung total nominal konsumsi dari peta { member_id: jumlah_makan }. */
function hitungTotalKonsumsi(mealCounts, participants, membersById, region, mealRates) {
  let total = 0;
  const aktifIds = [];
  for (const p of participants) {
    const frek = Math.max(0, Math.round(Number(mealCounts?.[p.member_id] || 0)));
    if (frek > 0) {
      const m = membersById.get(p.member_id);
      const tarif = tarifMakanPeserta(region, m?.level, mealRates);
      total += frek * tarif;
      aktifIds.push(p.member_id);
    }
  }
  return { total, aktifIds };
}

/** Form pengajuan: A. identitas, B. peserta, C. rincian biaya, D. ringkasan. */
export function PerdinFormPage({ id, currentUser, onSelesai, onBatal }) {
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [meta, setMeta] = useState({ kategori: [], region: [], meal_rates: {}, holidays: [] });
  const [allMembers, setAllMembers] = useState([]);
  const [cariPeserta, setCariPeserta] = useState("");
  const [errors, setErrors] = useState([]);
  const [rowRev, setRowRev] = useState(null);

  const bolehAtasNama = useMemo(
    () =>
      !!currentUser &&
      (boleh(currentUser, "perdin.create_on_behalf") ||
        !!currentUser.is_admin ||
        currentUser.role === "helpdesk"),
    [currentUser]
  );
  const adalahHcga = Number(currentUser?.is_hr) === 1;

  const [form, setForm] = useState({
    program: "",
    title: "",
    location: "",
    region: "Luar Jawa–Bali",
    start_date: "",
    end_date: "",
    purpose: "",
    pic_id: currentUser?.id || "",
    vp_project_id: "",
    participants: [],
    costs: [],
  });

  useEffect(() => {
    (async () => {
      try {
        const [m, daftar] = await Promise.all([api.perdinMeta(), api.members()]);
        setMeta(m || { kategori: [], region: [], meal_rates: {}, holidays: [] });
        // Akun eksternal (mitra/vendor) bukan peserta perjalanan dinas karyawan.
        const internal = (daftar || []).filter((x) => !x.is_bot && !Number(x.is_external));
        setAllMembers(internal);
        if (id) {
          const d = await api.perdinGet(id);
          setRowRev(d.row_rev);
          setForm({
            program: d.program || "",
            title: d.title || "",
            location: d.location || "",
            region: d.region || "Luar Jawa–Bali",
            start_date: d.start_date || "",
            end_date: d.end_date || "",
            purpose: d.purpose || "",
            pic_id: d.pic_id || "",
            vp_project_id: d.vp_project_id || "",
            participants: (d.peserta || []).map((p) => ({
              member_id: p.member_id,
              departure_date: p.departure_date || "",
              return_date: p.return_date || "",
              note: p.note || "",
            })),
            costs: (d.biaya || []).map((b) => ({
              id: b.id,
              category: b.category,
              service_date: b.service_date || "",
              description: b.description || "",
              amount_requested: b.amount_requested ?? 0,
              calc_mode: b.calc_mode || (b.category === "Konsumsi" && b.meal_counts ? "meal" : "per_transaction"),
              unit_amount: b.unit_amount ?? 0,
              meal_counts: b.meal_counts || {},
              payment_method: b.payment_method || "office",
              recipient_member_id: b.recipient_member_id || "",
              participant_ids: b.participant_ids || [],
            })),
          });
        }
      } catch (e) {
        showError("Gagal memuat data: " + e.message);
      } finally {
        setMemuat(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Hanya karyawan aktif yang bisa dipilih untuk pengajuan baru; karyawan nonaktif
  // tetap dikenali di membersById bila sedang menyunting draf lama.
  const activeMembers = useMemo(
    () => allMembers.filter((m) => Number(m.is_active ?? 1) !== 0),
    [allMembers]
  );

  const membersById = useMemo(
    () => new Map(allMembers.map((m) => [m.id, m])),
    [allMembers]
  );

  const opsiRegion = useMemo(
    () =>
      (meta.region || []).map((r) => {
        const tarifStaff = meta?.meal_rates?.[r]?.Staff;
        const tarifVp = meta?.meal_rates?.[r]?.["Vice President"];
        const sub =
          tarifStaff && tarifVp
            ? `Tarif makan standar: ${rupiah(tarifStaff)} – ${rupiah(tarifVp)} / makan`
            : undefined;
        return { value: r, label: r, sub };
      }),
    [meta]
  );

  const opsiAnggota = useMemo(
    () =>
      activeMembers.map((m) => ({
        value: m.id,
        label: m.name,
        sub: [m.level, m.division_name].filter(Boolean).join(" · "),
        user: m,
      })),
    [activeMembers]
  );

  const opsiVp = useMemo(
    () =>
      activeMembers
        .filter((m) => m.role === "vp")
        .map((m) => ({
          value: m.id,
          label: m.name,
          sub: [m.level, m.division_name].filter(Boolean).join(" · "),
          user: m,
        })),
    [activeMembers]
  );

  // Filter pencarian peserta (tidak menghapus peserta yang sudah dipilih).
  const pesertaTampil = useMemo(() => {
    const q = cariPeserta.trim().toLowerCase();
    if (!q) return activeMembers;
    return activeMembers.filter(
      (m) =>
        (m.name || "").toLowerCase().includes(q) ||
        (m.short || "").toLowerCase().includes(q) ||
        (m.division_name || "").toLowerCase().includes(q) ||
        (m.level || "").toLowerCase().includes(q)
    );
  }, [activeMembers, cariPeserta]);

  const total = useMemo(() => {
    let diajukan = 0;
    let kantor = 0;
    let transfer = 0;
    for (const b of form.costs) {
      const n = b.category === "Uang saku" && !adalahHcga ? 0 : Number(b.amount_requested) || 0;
      diajukan += n;
      if (b.payment_method === "transfer") transfer += n;
      else kantor += n;
    }
    return { diajukan, kantor, transfer };
  }, [form.costs, adalahHcga]);

  const namaPeserta = (idAnggota) => membersById.get(idAnggota)?.name || idAnggota;

  // Deteksi hari Sabtu, Minggu, dan hari libur nasional pada jadwal peserta.
  const akhirPekanDanLibur = useMemo(
    () => deteksiHariLiburDanAkhirPekan(form.participants, meta?.holidays || [], namaPeserta),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.participants, meta?.holidays, membersById]
  );

  /** Saat tanggal kegiatan berubah, otomatis ikuti untuk peserta yang belum diubah manual. */
  function ubahTanggalKegiatan(kunci, nilaiBaru) {
    setForm((f) => {
      const lama = f[kunci];
      const fieldPeserta = kunci === "start_date" ? "departure_date" : "return_date";
      let endDate = f.end_date;
      if (kunci === "start_date" && nilaiBaru && endDate && endDate < nilaiBaru) {
        endDate = nilaiBaru;
      }
      return {
        ...f,
        [kunci]: nilaiBaru,
        ...(kunci === "start_date" ? { end_date: endDate } : {}),
        participants: f.participants.map((p) => {
          let next = { ...p };
          if (!next[fieldPeserta] || next[fieldPeserta] === lama) {
            next[fieldPeserta] = nilaiBaru;
          }
          if (next.departure_date && next.return_date && next.return_date < next.departure_date) {
            next.return_date = next.departure_date;
          }
          return next;
        }),
      };
    });
  }

  /** Saat klasifikasi area berubah, hitung ulang otomatis seluruh baris Konsumsi. */
  function ubahRegion(regionBaru) {
    setForm((f) => ({
      ...f,
      region: regionBaru,
      costs: f.costs.map((c) => {
        if (c.category === "Konsumsi" && c.calc_mode === "meal") {
          const { total: totalMakan, aktifIds } = hitungTotalKonsumsi(
            c.meal_counts,
            f.participants,
            membersById,
            regionBaru,
            meta?.meal_rates
          );
          return { ...c, amount_requested: totalMakan, participant_ids: aktifIds };
        }
        return c;
      }),
    }));
  }

  function ubahPeserta(memberId, centang) {
    setForm((f) => {
      if (centang) {
        if (f.participants.some((p) => p.member_id === memberId)) return f;
        return {
          ...f,
          participants: [
            ...f.participants,
            {
              member_id: memberId,
              departure_date: f.start_date || "",
              return_date: f.end_date || "",
              note: "",
            },
          ],
        };
      }
      const pesertaBaru = f.participants.filter((p) => p.member_id !== memberId);
      return {
        ...f,
        participants: pesertaBaru,
        costs: f.costs.map((c) => {
          const idsBaru = (c.participant_ids || []).filter((x) => x !== memberId);
          const penerimaBaru = c.recipient_member_id === memberId ? "" : c.recipient_member_id;
          if (c.category === "Konsumsi" && c.calc_mode === "meal") {
            const mealBaru = { ...(c.meal_counts || {}) };
            delete mealBaru[memberId];
            const { total: totalMakan, aktifIds } = hitungTotalKonsumsi(
              mealBaru,
              pesertaBaru,
              membersById,
              f.region,
              meta?.meal_rates
            );
            return {
              ...c,
              meal_counts: mealBaru,
              participant_ids: aktifIds,
              amount_requested: totalMakan,
              recipient_member_id: penerimaBaru,
            };
          }
          if (c.calc_mode === "per_person") {
            return {
              ...c,
              participant_ids: idsBaru,
              amount_requested: (Number(c.unit_amount) || 0) * idsBaru.length,
              recipient_member_id: penerimaBaru,
            };
          }
          return {
            ...c,
            participant_ids: idsBaru,
            recipient_member_id: penerimaBaru,
          };
        }),
      };
    });
  }

  function tambahBiaya() {
    const kategoriAwal = meta.kategori[0] || "Tiket pergi";
    setForm((f) => ({
      ...f,
      costs: [
        ...f.costs,
        {
          id: null,
          category: kategoriAwal,
          service_date: f.start_date || "",
          description: "",
          amount_requested: 0,
          calc_mode: kategoriAwal === "Konsumsi" ? "meal" : "per_transaction",
          unit_amount: 0,
          meal_counts: {},
          payment_method: kategoriAwal === "Uang saku" ? "transfer" : "office",
          recipient_member_id: "",
          participant_ids: f.participants.map((p) => p.member_id),
        },
      ],
    }));
  }

  function salinBiaya(indeks) {
    setForm((f) => {
      const sumber = f.costs[indeks];
      if (!sumber) return f;
      const salinan = {
        ...sumber,
        id: null,
        participant_ids: [...(sumber.participant_ids || [])],
        meal_counts: { ...(sumber.meal_counts || {}) },
      };
      const baru = [...f.costs];
      baru.splice(indeks + 1, 0, salinan);
      return { ...f, costs: baru };
    });
  }

  function ubahBiaya(indeks, patch) {
    setForm((f) => ({
      ...f,
      costs: f.costs.map((c, i) => {
        if (i !== indeks) return c;
        let next = { ...c, ...patch };

        // Penyesuaian otomatis saat kategori berubah
        if (patch.category !== undefined && patch.category !== c.category) {
          if (patch.category === "Konsumsi") {
            next.calc_mode = "meal";
            next.meal_counts = next.meal_counts || {};
            const { total: totalMakan, aktifIds } = hitungTotalKonsumsi(
              next.meal_counts,
              f.participants,
              membersById,
              f.region,
              meta?.meal_rates
            );
            next.amount_requested = totalMakan;
            next.participant_ids = aktifIds;
          } else if (patch.category === "Uang saku") {
            next.calc_mode = "per_transaction";
            next.payment_method = "transfer";
            if (!adalahHcga) next.amount_requested = 0;
          } else if (c.category === "Konsumsi") {
            next.calc_mode = "per_transaction";
            next.meal_counts = {};
          }
        }

        // Hitung ulang bila mode Per Orang
        if (next.category !== "Konsumsi" && next.category !== "Uang saku") {
          if (next.calc_mode === "per_person") {
            const satuan = Number(next.unit_amount) || 0;
            next.amount_requested = satuan * (next.participant_ids || []).length;
          }
        }

        // Hitung ulang bila Konsumsi diubah frekuensi makannya
        if (next.category === "Konsumsi" && next.calc_mode === "meal" && patch.meal_counts !== undefined) {
          const { total: totalMakan, aktifIds } = hitungTotalKonsumsi(
            next.meal_counts,
            f.participants,
            membersById,
            f.region,
            meta?.meal_rates
          );
          next.amount_requested = totalMakan;
          next.participant_ids = aktifIds;
        }

        return next;
      }),
    }));
  }

  function hapusBiaya(indeks) {
    setForm((f) => ({ ...f, costs: f.costs.filter((_, i) => i !== indeks) }));
  }

  async function simpan(ajukan) {
    setErrors([]);
    if (!form.title.trim()) return showWarning("Nama kegiatan wajib diisi");
    if (!form.pic_id) return showWarning("PIC wajib dipilih");
    if (ajukan && form.participants.length === 0) return showWarning("Tambahkan minimal satu peserta");

    setMenyimpan(true);
    try {
      const payload = { ...form, row_rev: rowRev ?? undefined };
      const hasil = id ? await api.perdinUpdate(id, payload) : await api.perdinCreate(payload);
      if (ajukan) {
        const dikirim = await api.perdinSubmit(hasil.id, hasil.row_rev);
        showSuccess("Pengajuan terkirim");
        onSelesai?.(dikirim.id);
        return;
      }
      showSuccess("Draf tersimpan");
      onSelesai?.(hasil.id);
    } catch (e) {
      if (Array.isArray(e.errors) && e.errors.length) setErrors(e.errors);
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setMenyimpan(false);
    }
  }

  if (memuat) {
    return (
      <Card>
        <div className="text-sm" style={{ color: C.mute }}>
          Memuat formulir…
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={onBatal}>
            <ArrowLeft size={14} className="mr-1" /> Kembali
          </Button>
          <h1 className="text-lg font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            {id ? "Ubah Pengajuan" : "Buat Pengajuan"}
          </h1>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={menyimpan} onClick={() => simpan(false)}>
            <Save size={14} className="mr-1" /> Simpan draf
          </Button>
          <Button
            disabled={menyimpan}
            onClick={async () => {
              if (!(await showConfirm("Ajukan pengajuan ini sekarang?"))?.isConfirmed) return;
              simpan(true);
            }}>
            <Send size={14} className="mr-1" /> Ajukan
          </Button>
        </div>
      </div>

      {errors.length > 0 && (
        <Card style={{ borderColor: "#f0b4b4", background: "#fdf2f2" }}>
          <div className="text-sm font-semibold" style={{ color: "#a82121" }}>
            Pengajuan belum lengkap
          </div>
          <ul className="mt-1 list-disc pl-5 text-sm" style={{ color: "#a82121" }}>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Card>
      )}

      {/* A. Identitas & penugasan */}
      <Card>
        <div className="mb-3 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
          A. Identitas &amp; Penugasan
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Program"
            value={form.program}
            onChange={(v) => setForm({ ...form, program: v })}
            placeholder="cth. FL Kutai Timur"
          />
          <Input
            label="Nama kegiatan"
            value={form.title}
            onChange={(v) => setForm({ ...form, title: v })}
            placeholder="Puncak Acara Kutai Timur #2"
          />
          <Input
            label="Lokasi"
            value={form.location}
            onChange={(v) => setForm({ ...form, location: v })}
            placeholder="Kutai Timur"
          />
          <FormDropdown
            label="Klasifikasi area"
            value={form.region}
            onChange={ubahRegion}
            options={opsiRegion}
            placeholder="Pilih klasifikasi area"
          />
          <Input
            label="Tanggal mulai"
            type="date"
            value={form.start_date}
            onChange={(v) => ubahTanggalKegiatan("start_date", v)}
          />
          <Input
            label="Tanggal selesai"
            type="date"
            min={form.start_date || undefined}
            value={form.end_date}
            onChange={(v) => ubahTanggalKegiatan("end_date", v)}
          />
          <FormDropdown
            label="PIC"
            value={form.pic_id}
            disabled={!bolehAtasNama}
            searchable
            onChange={(v) => setForm({ ...form, pic_id: v })}
            options={opsiAnggota}
            placeholder="Pilih PIC — Penanggung Jawab Utama Perdin"
            helper={
              <>
                Penanggung Jawab Utama Perdin.
                {!bolehAtasNama && " (Level Anda hanya dapat mengajukan untuk diri sendiri.)"}
                {bolehAtasNama && form.pic_id && form.pic_id !== currentUser?.id && (
                  <span style={{ color: "#92400E" }}>
                    {" "}
                    Anda mengajukan atas nama PIC lain — perlu konfirmasi PIC sebelum diteruskan ke HCGA.
                  </span>
                )}
              </>
            }
          />
          <FormDropdown
            label="VP project"
            value={form.vp_project_id}
            searchable
            onChange={(v) => setForm({ ...form, vp_project_id: v })}
            options={opsiVp}
            placeholder="Pilih VP project"
          />
        </div>
        <div className="mt-3">
          <Input
            label="Tujuan"
            value={form.purpose}
            onChange={(v) => setForm({ ...form, purpose: v })}
            placeholder="Ringkasan tujuan perjalanan"
          />
        </div>
      </Card>

      {/* B. Peserta */}
      <Card>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            <Users size={15} style={{ color: C.mute }} />
            <span>B. Peserta</span>
          </div>
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
            style={{ background: C.paper, border: `1px solid ${C.line}`, color: C.text }}>
            Dipilih: {form.participants.length} peserta
          </span>
        </div>
        <p className="mb-3 text-xs" style={{ color: C.mute }}>
          Cari dan pilih karyawan yang mengikuti perjalanan dinas. Pilihan tetap tersimpan saat kata kunci pencarian
          berubah.
        </p>

        {/* Pencarian peserta */}
        <div className="relative mb-2.5">
          <Search
            size={14}
            style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: C.mute }}
          />
          <input
            type="text"
            value={cariPeserta}
            onChange={(e) => setCariPeserta(e.target.value)}
            placeholder="Cari nama karyawan, divisi, atau level…"
            className="ui-input w-full pl-9 pr-8"
          />
          {cariPeserta && (
            <button
              type="button"
              onClick={() => setCariPeserta("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2"
              style={{ color: C.mute }}
              title="Bersihkan pencarian">
              <X size={14} />
            </button>
          )}
        </div>

        {/* Grid pemilih karyawan 3 kolom yang ringkas */}
        <div
          className="mb-4 max-h-56 overflow-y-auto rounded-xl border p-2.5"
          style={{ borderColor: C.line, background: C.paper }}>
          {pesertaTampil.length === 0 ? (
            <div className="py-5 text-center text-xs" style={{ color: C.mute }}>
              Tidak ada karyawan yang cocok dengan “{cariPeserta}”.
            </div>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {pesertaTampil.map((m) => {
                const dipilih = form.participants.some((p) => p.member_id === m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => ubahPeserta(m.id, !dipilih)}
                    className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-all"
                    style={{
                      background: dipilih ? C.card : "transparent",
                      borderColor: dipilih ? C.flame : C.line,
                      boxShadow: dipilih ? `0 0 0 1px ${C.flame}33` : "none",
                    }}>
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar user={m} size={28} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold" style={{ color: C.text }}>
                          {m.name}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: C.mute }}>
                          {m.level}
                          {m.division_name ? ` · ${m.division_name}` : ""}
                        </div>
                      </div>
                    </div>
                    <span
                      className="flex h-4 w-4 flex-none items-center justify-center rounded border"
                      style={{
                        borderColor: dipilih ? C.flame : C.line,
                        background: dipilih ? C.flame : C.card,
                        color: "#fff",
                      }}>
                      {dipilih && <Check size={11} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Daftar peserta terpilih + jadwal individual */}
        {form.participants.length === 0 ? (
          <div
            className="rounded-lg border border-dashed py-4 text-center text-xs"
            style={{ borderColor: C.line, color: C.mute }}>
            Belum ada peserta yang dipilih. Klik nama karyawan di atas untuk menambahkan.
          </div>
        ) : (
          <div>
            <div
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: C.mute }}>
              Jadwal &amp; Catatan Peserta Terpilih ({form.participants.length})
            </div>
            <div className="space-y-2.5">
              {form.participants.map((p, i) => {
                const m = membersById.get(p.member_id);
                const hariKhusus = akhirPekanDanLibur.perPeserta[p.member_id] || [];
                return (
                  <div
                    key={p.member_id}
                    className="rounded-xl border p-3.5"
                    style={{ borderColor: C.line, background: C.paper }}>
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {m && <Avatar user={m} size={28} />}
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold" style={{ color: C.text }}>
                            {namaPeserta(p.member_id)}
                          </div>
                          {m && (
                            <div className="text-[11px]" style={{ color: C.mute }}>
                              {m.level}
                              {m.division_name ? ` · ${m.division_name}` : ""}
                              {Number(m.is_active ?? 1) === 0 ? " · NONAKTIF" : ""}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:underline"
                        style={{ color: "#a82121" }}
                        onClick={() => ubahPeserta(p.member_id, false)}>
                        <X size={13} /> Hapus
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <Input
                        label="Tanggal Keberangkatan"
                        type="date"
                        value={p.departure_date}
                        onChange={(v) =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.map((x, j) =>
                              j === i
                                ? {
                                    ...x,
                                    departure_date: v,
                                    return_date: x.return_date && v && x.return_date < v ? v : x.return_date,
                                  }
                                : x
                            ),
                          }))
                        }
                      />
                      <Input
                        label="Tanggal Kepulangan"
                        type="date"
                        min={p.departure_date || undefined}
                        value={p.return_date}
                        onChange={(v) =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.map((x, j) => (j === i ? { ...x, return_date: v } : x)),
                          }))
                        }
                      />
                      <Input
                        label="Catatan"
                        placeholder="Catatan perjalanan (opsional)"
                        value={p.note}
                        onChange={(v) =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.map((x, j) => (j === i ? { ...x, note: v } : x)),
                          }))
                        }
                      />
                    </div>
                    {hariKhusus.length > 0 && (
                      <div
                        className="mt-2.5 inline-flex flex-wrap items-center gap-1 rounded-md px-2 py-1 text-[11px]"
                        style={{ background: "#FEF3C7", color: "#92400E" }}>
                        <CalendarDays size={12} /> Termasuk hari libur/akhir pekan:{" "}
                        {hariKhusus.map((h) => h.label).join(", ")} (berpotensi Uang Saku — diverifikasi HCGA)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* C. Rincian biaya */}
      <Card>
        <div className="mb-1 flex items-center justify-between">
          <div className="text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
            C. Rincian Biaya
          </div>
          <Button variant="secondary" onClick={tambahBiaya}>
            <Plus size={14} className="mr-1" /> Tambah baris
          </Button>
        </div>
        <p className="mb-3 text-xs" style={{ color: C.mute }}>
          Pilih <strong>Per Orang</strong> (harga satuan × jumlah peserta) atau <strong>Per Transaksi</strong>. Untuk{" "}
          <strong>Konsumsi</strong>, cukup isi frekuensi makan per peserta. Untuk <strong>Uang saku</strong>, nominal
          ditentukan &amp; diverifikasi oleh HCGA.
        </p>

        {akhirPekanDanLibur.ringkas.length > 0 && (
          <div
            className="mb-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs"
            style={{ background: "#FEF3C7", color: "#92400E" }}>
            <CalendarDays size={15} className="mt-0.5 flex-none" />
            <div>
              <strong>Deteksi Akhir Pekan / Hari Libur:</strong> Jadwal perjalanan mencakup hari Sabtu, Minggu, atau
              hari libur ({akhirPekanDanLibur.ringkas.map((r) => `${r.name}: ${r.items.length} hari`).join("; ")}).
              Anda dapat menambahkan baris <em>Uang saku</em> — nominalnya akan dihitung &amp; diverifikasi oleh HCGA.
            </div>
          </div>
        )}

        {form.costs.length === 0 ? (
          <EmptyState
            icon={<Plus size={18} />}
            title="Belum ada baris biaya"
            description="Tambahkan minimal satu baris biaya."
          />
        ) : (
          <div className="space-y-3">
            {form.costs.map((c, i) => {
              const adalahKonsumsi = c.category === "Konsumsi";
              const adalahUangSaku = c.category === "Uang saku";
              const jumlahPesertaBaris = (c.participant_ids || []).length;

              return (
                <div key={i} className="rounded-lg border p-3" style={{ borderColor: C.line }}>
                  <div className="mb-2 flex items-center justify-between text-xs" style={{ color: C.mute }}>
                    <span className="font-semibold" style={{ color: C.text }}>
                      Baris #{i + 1} · {c.category}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        className="flex items-center gap-1 hover:underline"
                        style={{ color: C.text }}
                        onClick={() => salinBiaya(i)}>
                        <Copy size={13} /> Salin baris
                      </button>
                      <button
                        type="button"
                        className="flex items-center gap-1 hover:underline"
                        style={{ color: "#a82121" }}
                        onClick={() => hapusBiaya(i)}>
                        <Trash2 size={13} /> Hapus baris
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-4">
                    <FormDropdown
                      label="Kategori"
                      value={c.category}
                      onChange={(v) => ubahBiaya(i, { category: v })}
                      options={(meta.kategori || []).map((k) => ({ value: k, label: k }))}
                      placeholder="Pilih kategori"
                    />
                    <Input
                      label="Tanggal kebutuhan"
                      type="date"
                      value={c.service_date}
                      onChange={(v) => ubahBiaya(i, { service_date: v })}
                    />
                    <FormDropdown
                      label="Metode"
                      value={c.payment_method}
                      onChange={(v) => ubahBiaya(i, { payment_method: v })}
                      options={[
                        { value: "office", label: "Kantor membayar langsung" },
                        { value: "transfer", label: "Transfer ke karyawan" },
                      ]}
                      placeholder="Pilih metode"
                    />

                    {/* Kolom nominal / basis perhitungan sesuai kategori */}
                    {adalahUangSaku && !adalahHcga ? (
                      <div>
                        <label className="ui-label">Nominal Uang Saku</label>
                        <div
                          className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs"
                          style={{ background: C.paper, border: `1px dashed ${C.line}`, color: C.mute, minHeight: 38 }}>
                          <Lock size={13} className="flex-none" />
                          <span>Ditentukan &amp; diverifikasi HCGA</span>
                        </div>
                      </div>
                    ) : adalahKonsumsi ? (
                      <div>
                        <label className="ui-label">Total Konsumsi (otomatis)</label>
                        <div
                          className="flex items-center justify-end rounded-lg px-3 py-2 text-sm font-semibold tabular-nums"
                          style={{
                            background: C.paper,
                            border: `1px solid ${C.line}`,
                            color: C.text,
                            fontFamily: FONT_B,
                            minHeight: 38,
                          }}>
                          {rupiah(c.amount_requested)}
                        </div>
                      </div>
                    ) : (
                      <FormDropdown
                        label="Basis perhitungan"
                        value={c.calc_mode === "per_person" ? "per_person" : "per_transaction"}
                        onChange={(v) => {
                          if (v === "per_person") {
                            const satuanAwal = c.unit_amount || c.amount_requested || 0;
                            ubahBiaya(i, { calc_mode: "per_person", unit_amount: satuanAwal });
                          } else {
                            ubahBiaya(i, { calc_mode: "per_transaction", unit_amount: 0 });
                          }
                        }}
                        options={[
                          { value: "per_transaction", label: "Per Transaksi" },
                          { value: "per_person", label: "Per Orang" },
                        ]}
                        placeholder="Pilih basis"
                      />
                    )}
                  </div>

                  {/* Input nominal untuk kategori non-Konsumsi & non-Uang-saku (atau HCGA) */}
                  {!adalahKonsumsi && (!adalahUangSaku || adalahHcga) && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {c.calc_mode === "per_person" ? (
                        <>
                          <NominalInput
                            label="Harga satuan per orang (Rp)"
                            value={c.unit_amount}
                            onChange={(v) => ubahBiaya(i, { unit_amount: v })}
                            helper={`Otomatis × ${jumlahPesertaBaris} peserta terpilih`}
                          />
                          <div>
                            <label className="mb-1 block text-xs font-semibold" style={{ color: C.mute }}>
                              Total otomatis
                            </label>
                            <div
                              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm"
                              style={{ background: C.paper, border: `1px solid ${C.line}` }}>
                              <span className="text-xs" style={{ color: C.mute }}>
                                {rupiah(c.unit_amount || 0)} × {jumlahPesertaBaris} peserta
                              </span>
                              <strong style={{ color: C.text, fontFamily: FONT_B }}>
                                {rupiah(c.amount_requested)}
                              </strong>
                            </div>
                          </div>
                        </>
                      ) : (
                        <NominalInput
                          label={adalahUangSaku ? "Nominal Uang Saku (HCGA)" : "Nominal (Rp)"}
                          value={c.amount_requested}
                          onChange={(v) => ubahBiaya(i, { amount_requested: v })}
                          helper="Bisa ketik dengan titik ribuan (mis. 3.576.600)"
                        />
                      )}
                    </div>
                  )}

                  {/* Kalkulator Konsumsi per peserta */}
                  {adalahKonsumsi && (
                    <div
                      className="mt-3 rounded-lg border p-2.5"
                      style={{ borderColor: C.line, background: C.paper }}>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold" style={{ color: C.text }}>
                          Frekuensi Makan per Peserta (Area: {form.region})
                        </div>
                        {form.participants.length > 0 && (
                          <div className="flex items-center gap-1.5 text-xs" style={{ color: C.mute }}>
                            <span>Set semua:</span>
                            {[1, 2, 3].map((jml) => (
                              <button
                                key={jml}
                                type="button"
                                className="rounded px-2 py-0.5 text-xs font-medium"
                                style={{ border: `1px solid ${C.line}`, background: C.card, color: C.text }}
                                onClick={() => {
                                  const semua = {};
                                  for (const p of form.participants) semua[p.member_id] = jml;
                                  ubahBiaya(i, { calc_mode: "meal", meal_counts: semua });
                                }}>
                                {jml}×
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {form.participants.length === 0 ? (
                        <div className="text-xs" style={{ color: C.mute }}>
                          Pilih peserta di bagian B terlebih dahulu agar tarif konsumsi dapat dihitung.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr style={{ color: C.mute }}>
                                <th className="py-1 text-left font-semibold">Peserta</th>
                                <th className="py-1 text-left font-semibold">Level</th>
                                <th className="py-1 text-right font-semibold">Tarif / makan</th>
                                <th className="py-1 text-center font-semibold">Jumlah makan</th>
                                <th className="py-1 text-right font-semibold">Subtotal</th>
                              </tr>
                            </thead>
                            <tbody>
                              {form.participants.map((p) => {
                                const m = membersById.get(p.member_id);
                                const tarif = tarifMakanPeserta(form.region, m?.level, meta?.meal_rates);
                                const frek = Number(c.meal_counts?.[p.member_id] || 0);
                                return (
                                  <tr key={p.member_id} className="border-t" style={{ borderColor: C.line }}>
                                    <td className="py-1.5 font-medium" style={{ color: C.text }}>
                                      {namaPeserta(p.member_id)}
                                    </td>
                                    <td className="py-1.5" style={{ color: C.mute }}>
                                      {m?.level || "Staff"}
                                    </td>
                                    <td className="py-1.5 text-right" style={{ color: C.mute }}>
                                      {rupiah(tarif)}
                                    </td>
                                    <td className="py-1.5 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        className="ui-input text-center"
                                        style={{ width: 68, padding: "2px 6px" }}
                                        value={frek === 0 ? "" : frek}
                                        placeholder="0"
                                        onChange={(e) => {
                                          const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                                          ubahBiaya(i, {
                                            calc_mode: "meal",
                                            meal_counts: { ...(c.meal_counts || {}), [p.member_id]: n },
                                          });
                                        }}
                                      />
                                    </td>
                                    <td className="py-1.5 text-right font-semibold" style={{ color: C.text }}>
                                      {rupiah(frek * tarif)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <Input
                      label="Rincian"
                      value={c.description}
                      onChange={(v) => ubahBiaya(i, { description: v })}
                      placeholder={
                        adalahKonsumsi
                          ? "cth. Konsumsi kegiatan hari 1–2"
                          : adalahUangSaku
                          ? "cth. Uang saku perjalanan akhir pekan"
                          : "cth. Super Air Jet SUB–AAP 08:50–11:30"
                      }
                    />
                    {c.payment_method === "transfer" && (
                      <FormDropdown
                        label="Penerima transfer"
                        searchable
                        value={c.recipient_member_id}
                        onChange={(v) => ubahBiaya(i, { recipient_member_id: v })}
                        options={form.participants.map((p) => {
                          const m = membersById.get(p.member_id);
                          return {
                            value: p.member_id,
                            label: namaPeserta(p.member_id),
                            sub: m ? [m.level, m.division_name].filter(Boolean).join(" · ") : undefined,
                            user: m,
                          };
                        })}
                        placeholder="Pilih peserta penerima"
                      />
                    )}
                  </div>

                  {/* Pilihan peserta pengguna (untuk non-Konsumsi; Konsumsi otomatis ikut frekuensi > 0) */}
                  {!adalahKonsumsi && (
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs" style={{ color: C.mute }}>
                      <span>Peserta pengguna:</span>
                      {form.participants.map((p) => (
                        <label key={p.member_id} className="flex cursor-pointer items-center gap-1">
                          <input
                            type="checkbox"
                            checked={(c.participant_ids || []).includes(p.member_id)}
                            onChange={(e) => {
                              const set = new Set(c.participant_ids || []);
                              if (e.target.checked) set.add(p.member_id);
                              else set.delete(p.member_id);
                              ubahBiaya(i, { participant_ids: [...set] });
                            }}
                          />
                          {namaPeserta(p.member_id)}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Tombol Tambah Baris di bagian bawah agar tidak perlu scroll ke atas */}
            <div className="pt-1">
              <Button variant="secondary" className="w-full justify-center" onClick={tambahBiaya}>
                <Plus size={14} className="mr-1" /> Tambah baris biaya
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* D. Ringkasan */}
      <Card>
        <div className="mb-3 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
          D. Ringkasan
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ["Total diajukan", total.diajukan],
            ["Kantor", total.kantor],
            ["Transfer", total.transfer],
          ].map(([label, nilai]) => (
            <div key={label} className="rounded-lg p-3" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
              <div className="text-xs" style={{ color: C.mute }}>
                {label}
              </div>
              <div className="text-lg font-semibold" style={{ color: C.text, fontFamily: FONT_B }}>
                {rupiah(nilai)}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
