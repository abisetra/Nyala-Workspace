import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Plus, Trash2, Save, Send } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Button, Input, Select, EmptyState } from "../components/UI.jsx";
import { api } from "../api.js";
import { rupiah } from "../lib/perdin.js";
import { showError, showSuccess, showWarning, showConfirm } from "../utils/alert.js";

/** Form pengajuan: A. identitas, B. peserta, C. rincian biaya, D. ringkasan. */
export function PerdinFormPage({ id, currentUser, onSelesai, onBatal }) {
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [meta, setMeta] = useState({ kategori: [], region: [] });
  const [members, setMembers] = useState([]);
  const [errors, setErrors] = useState([]);
  const [rowRev, setRowRev] = useState(null);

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
        setMeta(m);
        // Akun eksternal (mitra/vendor) bukan peserta perjalanan dinas karyawan.
        setMembers((daftar || []).filter((x) => !x.is_bot && !Number(x.is_external)));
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

  const opsiAnggota = useMemo(
    () => members.map((m) => ({ value: m.id, label: `${m.name}${m.division_name ? ` — ${m.division_name}` : ""}` })),
    [members]
  );
  const opsiVp = useMemo(
    () => members.filter((m) => m.role === "vp").map((m) => ({ value: m.id, label: m.name })),
    [members]
  );

  const total = useMemo(() => {
    let diajukan = 0;
    let kantor = 0;
    let transfer = 0;
    for (const b of form.costs) {
      const n = Number(b.amount_requested) || 0;
      diajukan += n;
      if (b.payment_method === "transfer") transfer += n;
      else kantor += n;
    }
    return { diajukan, kantor, transfer };
  }, [form.costs]);

  const namaPeserta = (idAnggota) => members.find((m) => m.id === idAnggota)?.name || idAnggota;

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
      return {
        ...f,
        participants: f.participants.filter((p) => p.member_id !== memberId),
        costs: f.costs.map((c) => ({
          ...c,
          participant_ids: (c.participant_ids || []).filter((x) => x !== memberId),
          recipient_member_id: c.recipient_member_id === memberId ? "" : c.recipient_member_id,
        })),
      };
    });
  }

  function tambahBiaya() {
    setForm((f) => ({
      ...f,
      costs: [
        ...f.costs,
        {
          id: null,
          category: meta.kategori[0] || "Tiket pergi",
          service_date: f.start_date || "",
          description: "",
          amount_requested: 0,
          payment_method: "office",
          recipient_member_id: "",
          participant_ids: f.participants.map((p) => p.member_id),
        },
      ],
    }));
  }

  function ubahBiaya(indeks, patch) {
    setForm((f) => ({
      ...f,
      costs: f.costs.map((c, i) => (i === indeks ? { ...c, ...patch } : c)),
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
          <Input label="Program" value={form.program} onChange={(v) => setForm({ ...form, program: v })} placeholder="cth. FL Kutai Timur" />
          <Input label="Nama kegiatan" value={form.title} onChange={(v) => setForm({ ...form, title: v })} placeholder="Puncak Acara Kutai Timur #2" />
          <Input label="Lokasi" value={form.location} onChange={(v) => setForm({ ...form, location: v })} placeholder="Kutai Timur" />
          <Select
            label="Klasifikasi area"
            value={form.region}
            onChange={(v) => setForm({ ...form, region: v })}
            options={(meta.region || []).map((r) => ({ value: r, label: r }))}
          />
          <Input label="Tanggal mulai" type="date" value={form.start_date} onChange={(v) => setForm({ ...form, start_date: v })} />
          <Input label="Tanggal selesai" type="date" value={form.end_date} onChange={(v) => setForm({ ...form, end_date: v })} />
          <Select label="PIC" value={form.pic_id} onChange={(v) => setForm({ ...form, pic_id: v })} options={opsiAnggota} placeholder="Pilih PIC" />
          <Select
            label="VP project"
            value={form.vp_project_id}
            onChange={(v) => setForm({ ...form, vp_project_id: v })}
            options={opsiVp}
            placeholder="Pilih VP project"
          />
        </div>
        <div className="mt-3">
          <Input label="Tujuan" value={form.purpose} onChange={(v) => setForm({ ...form, purpose: v })} placeholder="Ringkasan tujuan perjalanan" />
        </div>
      </Card>

      {/* B. Peserta */}
      <Card>
        <div className="mb-1 text-sm font-semibold" style={{ fontFamily: FONT_B, color: C.text }}>
          B. Peserta
        </div>
        <p className="mb-3 text-xs" style={{ color: C.mute }}>
          Centang anggota yang ikut. Tanggal berangkat/kembali mengikuti tanggal kegiatan dan bisa diubah.
        </p>
        <div className="mb-3 max-h-56 overflow-y-auto rounded-lg border p-2" style={{ borderColor: C.line }}>
          {members.map((m) => {
            const dipilih = form.participants.some((p) => p.member_id === m.id);
            return (
              <label key={m.id} className="flex items-center gap-2 py-1 text-sm" style={{ color: C.text }}>
                <input type="checkbox" checked={dipilih} onChange={(e) => ubahPeserta(m.id, e.target.checked)} />
                <span>{m.name}</span>
                <span className="text-xs" style={{ color: C.mute }}>
                  {m.level}
                  {m.division_name ? ` · ${m.division_name}` : ""}
                </span>
              </label>
            );
          })}
        </div>

        {form.participants.length === 0 ? (
          <div className="text-xs" style={{ color: C.mute }}>
            Belum ada peserta.
          </div>
        ) : (
          <div className="space-y-2">
            {form.participants.map((p, i) => (
              <div key={p.member_id} className="flex flex-wrap items-end gap-2">
                <div className="min-w-[180px] text-sm" style={{ color: C.text }}>
                  {namaPeserta(p.member_id)}
                </div>
                <Input
                  type="date"
                  value={p.departure_date}
                  onChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      participants: f.participants.map((x, j) => (j === i ? { ...x, departure_date: v } : x)),
                    }))
                  }
                />
                <Input
                  type="date"
                  value={p.return_date}
                  onChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      participants: f.participants.map((x, j) => (j === i ? { ...x, return_date: v } : x)),
                    }))
                  }
                />
                <Input
                  placeholder="Catatan"
                  value={p.note}
                  onChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      participants: f.participants.map((x, j) => (j === i ? { ...x, note: v } : x)),
                    }))
                  }
                />
              </div>
            ))}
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
          Kategori “Uang saku” tidak diisi PIC — nominal ditentukan HCGA.
        </p>

        {form.costs.length === 0 ? (
          <EmptyState icon={<Plus size={18} />} title="Belum ada baris biaya" description="Tambahkan minimal satu baris biaya." />
        ) : (
          <div className="space-y-3">
            {form.costs.map((c, i) => (
              <div key={i} className="rounded-lg border p-3" style={{ borderColor: C.line }}>
                <div className="grid gap-2 sm:grid-cols-4">
                  <Select
                    label="Kategori"
                    value={c.category}
                    onChange={(v) => ubahBiaya(i, { category: v })}
                    options={(meta.kategori || []).map((k) => ({ value: k, label: k }))}
                  />
                  <Input label="Tanggal kebutuhan" type="date" value={c.service_date} onChange={(v) => ubahBiaya(i, { service_date: v })} />
                  <Select
                    label="Metode"
                    value={c.payment_method}
                    onChange={(v) => ubahBiaya(i, { payment_method: v })}
                    options={[
                      { value: "office", label: "Kantor membayar langsung" },
                      { value: "transfer", label: "Transfer ke karyawan" },
                    ]}
                  />
                  <Input
                    label="Nominal (Rp)"
                    type="number"
                    value={c.amount_requested}
                    onChange={(v) => ubahBiaya(i, { amount_requested: Math.max(0, Math.round(Number(v) || 0)) })}
                  />
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Input label="Rincian" value={c.description} onChange={(v) => ubahBiaya(i, { description: v })} placeholder="cth. Super Air Jet SUB–AAP 08:50–11:30" />
                  {c.payment_method === "transfer" && (
                    <Select
                      label="Penerima transfer"
                      value={c.recipient_member_id}
                      onChange={(v) => ubahBiaya(i, { recipient_member_id: v })}
                      options={form.participants.map((p) => ({ value: p.member_id, label: namaPeserta(p.member_id) }))}
                      placeholder="Pilih peserta"
                    />
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs" style={{ color: C.mute }}>
                  <span>Peserta pengguna:</span>
                  {form.participants.map((p) => (
                    <label key={p.member_id} className="flex items-center gap-1">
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
                  <button className="ml-auto flex items-center gap-1" style={{ color: "#a82121" }} onClick={() => hapusBiaya(i)}>
                    <Trash2 size={13} /> Hapus baris
                  </button>
                </div>
              </div>
            ))}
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
