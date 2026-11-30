/**
 * OKR Monitoring: daftar objective & key result dengan aksi edit di panel kanan
 * (drawer), seragam dengan halaman workspace.
 */
import React, { useEffect, useMemo, useState } from "react";
import { ChevronRight, Circle, CheckCircle2, Pencil, Trash2, Target, Plus } from "lucide-react";
import { TCard, TProgress, TEmpty, TAvatar, TAvatarList, TButton, TIconButton, TDrawer, TNumberInput, TInput, TTextarea, TSelect } from "./kit.jsx";
import { api } from "../api.js";
import { ambilTujuan, hapusTujuan, KUNCI_KR } from "../lib/notif.js";
import { monitoringMeta, persenKr, URUTAN_MONITORING, TIPE_OKR, tipeNormal, tipeAdaCapping, daftarChecklist, ringkasChecklist, hariBerjalan, tanggalSelesai, ringkasNilai } from "./monitoring.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { formatPersen } from "../lib/rupiah.js";

const labelPeriode = (p) => {
  if (!p) return "Belum ada periode aktif";
  const nama = String(p.name || "");
  return nama.includes(String(p.year)) ? nama : `${nama} ${p.year || ""}`.trim();
};

const krPct = (kr) => persenKr(kr);

const MONITORING = ["kick off", "on track", "problem", "tertinggal"];
const CAPPING = ["unlimited", "Cap 100%", "Cap 125%", "Cap 150%", "Cap 200%"];

export function OkrMonitoring({
  t,
  objectives,
  krsByObjective,
  objectivePct,
  period,
  currentUser,
  onReload,
  mode = "monthly", // "monthly" | "yearly" — menentukan API yang dipakai
  onModeChange,
}) {
  // KR/objective tahunan disimpan lewat /api/okr-yearly/*. Sebelumnya semua
  // simpan/hapus memakai API bulanan sehingga gagal saat mode Tahunan.
  const tahunan = mode === "yearly";
  const apiKr = tahunan
    ? { update: api.updateYearlyKeyResult, hapus: api.deleteYearlyKeyResult, updateObjective: api.updateYearlyObjective }
    : { update: api.updateKeyResult, hapus: api.deleteKeyResult, updateObjective: api.updateObjective };
  const [buka, setBuka] = useState({});
  const [members, setMembers] = useState([]);

  const [lingkup, setLingkup] = useState("semua"); // "semua" | "saya"
  const [drawer, setDrawer] = useState(null);
  const [sorotKr, setSorotKr] = useState(null);
  // Dari notifikasi "Key Result ditugaskan": buka objective-nya, gulir ke KR,
  // dan sorot sebentar supaya mata langsung menemukannya.
  useEffect(() => {
    const id = ambilTujuan(KUNCI_KR);
    if (!id) return;
    const peta = krsByObjective || {};
    const objId = Object.keys(peta).find((k) =>
      (peta[k] || []).some((kr) => String(kr.id) === String(id))
    );
    if (!objId) return;
    hapusTujuan(KUNCI_KR);
    setBuka((prev) => ({ ...prev, [objId]: true }));
    setSorotKr(id);
    const gulir = setTimeout(() => {
      const el = document.getElementById("kr-" + id);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 350);
    const hapus = setTimeout(() => setSorotKr(null), 5000);
    return () => {
      clearTimeout(gulir);
      clearTimeout(hapus);
    };
  }, [krsByObjective]);


  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .members()
      .then((d) => setMembers(Array.isArray(d) ? d : []))
      .catch(() => setMembers([]));
  }, []);

  const namaMember = useMemo(() => {
    const map = {};
    members.forEach((m) => { map[m.id] = m; });
    return map;
  }, [members]);

  const semuaKr = useMemo(
    () => objectives.flatMap((o) => krsByObjective[o.id] || []),
    [objectives, krsByObjective]
  );

  /** KR yang melibatkan pengguna: sebagai leader atau assignee. */
  const krMilikSaya = (kr) => {
    const uid = String(currentUser?.id || "");
    if (!uid) return false;
    if (String(kr.leader_id || "") === uid) return true;
    const ids = String(kr.assignee_ids || kr.assignee_id || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    return ids.includes(uid);
  };

  const krsTampil = useMemo(() => {
    if (lingkup === "semua") return krsByObjective;
    const hasil = {};
    Object.entries(krsByObjective).forEach(([oid, daftar]) => {
      const milik = (daftar || []).filter(krMilikSaya);
      if (milik.length) hasil[oid] = milik;
    });
    return hasil;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [krsByObjective, lingkup, currentUser?.id]);

  const objectivesTampil = useMemo(
    () => objectives.filter((o) => (krsTampil[o.id] || []).length > 0),
    [objectives, krsTampil]
  );

  const semuaKrTampil = useMemo(
    () => objectivesTampil.flatMap((o) => krsTampil[o.id] || []),
    [objectivesTampil, krsTampil]
  );

  /** Progres objective: seluruh KR, atau hanya KR milik pengguna. */
  const persenObjective = (o) => {
    if (lingkup === "semua") return objectivePct(o.id);
    const daftar = krsTampil[o.id] || [];
    if (!daftar.length) return 0;
    const total = daftar.reduce((n, kr) => n + krPct(kr), 0);
    return Math.round((total / daftar.length) * 100) / 100;
  };

  /** Pembanding: rata-rata berbobot, ditampilkan di kanan angka utama. */
  const persenObjectiveBerbobot = (o) => {
    const daftar = lingkup === "semua" ? (krsByObjective[o.id] || []) : (krsTampil[o.id] || []);
    if (!daftar.length) return 0;
    const bobot = daftar.reduce((n, kr) => n + (Number(kr.bobot) || 1), 0);
    const skor = daftar.reduce((n, kr) => n + krPct(kr) * (Number(kr.bobot) || 1), 0);
    return bobot ? Math.round((skor / bobot) * 100) / 100 : 0;
  };

  /**
   * Admin/helpdesk/HR atau pemegang izin hasil plotting Level & Hak Akses
   * (okr_monthly.edit / master_okr.edit / monitoring.edit) boleh mengedit semua KR;
   * selain itu hanya leader KR.
   */
  // Hanya admin/helpdesk/HR yang boleh mengedit seluruh KR di halaman ini;
  // pengguna lain hanya KR yang dia pimpin sebagai leader.
  const isHr = !!(currentUser?.is_admin || currentUser?.role === "helpdesk" || Number(currentUser?.is_hr) === 1);
  const bolehEditKr = (kr) => {
    if (isHr) return true; // admin/helpdesk/HR
    // Hanya leader KR yang boleh mengubah (assignee tidak).
    return String(kr.leader_id || "") === String(currentUser?.id || "");
  };

  /* ------------------------------------------------------------------ aksi */
  // Assignee hanya untuk ditampilkan (tidak bisa diubah dari halaman ini).
  const assigneeTeks = (() => {
    const d = drawer?.data || {};
    const dariNama = String(d.assignee_names || "").split(",").map((x) => x.trim()).filter(Boolean);
    if (dariNama.length) return dariNama.join(", ");
    return (d.assignees || []).map((a) => a.name || a.short).filter(Boolean).join(", ");
  })();

  function bukaKR(kr) {
    const assignee = Array.isArray(kr.assignee_ids)
      ? kr.assignee_ids
      : String(kr.assignee_ids || "").split(",").filter(Boolean);
    setForm({
      name: kr.name || "",
      tipe_okr: tipeNormal(kr.tipe_okr),
      capping_point: kr.capping_point || "unlimited",
      durasi_hari: kr.durasi_hari ?? 0,
      checklist: daftarChecklist(kr),
      bobot: kr.bobot ?? 1,
      qty_target: kr.qty_target ?? 0,
      qty_result: kr.qty_result ?? 0,
      monitoring: kr.monitoring || "on track",
      start_date: kr.start_date ? String(kr.start_date).slice(0, 10) : "",
      due_date: kr.due_date ? String(kr.due_date).slice(0, 10) : "",
      leader_id: kr.leader_id || "",
      assignee_ids: assignee,
      catatan: kr.catatan || "",
    });
    setDrawer({ jenis: "kr", data: kr });
  }

  function bukaObjective(o) {
    setForm({
      name: o.name || "",
      description: o.description || "",
      leader_id: o.leader_id || "",
      assignee_ids: Array.isArray(o.assignee_ids) ? o.assignee_ids : [],
      bobot: o.bobot ?? 1,
      qty_target: o.qty_target ?? 0,
      qty_result: o.qty_result ?? 0,
    });
    setDrawer({ jenis: "objective", data: o });
  }

  async function simpan() {
    if (!drawer) return;
    try {
      setBusy(true);
      if (drawer.jenis === "kr") {
        // Target & hasil mengikuti tipe KR.
        const tipe = tipeNormal(form.tipe_okr);
        const itemChecklist = Array.isArray(form.checklist) ? form.checklist : [];
        const durasi = Number(form.durasi_hari) || 0;

        let qty_target = Number(form.qty_target) || 0;
        let qty_result = Number(form.qty_result) || 0;

        if (tipe === "1 Atau 0") {
          qty_target = 1;
          qty_result = Number(form.qty_result) >= 1 ? 1 : 0;
        } else if (tipe === "%check") {
          qty_target = itemChecklist.length;
          qty_result = itemChecklist.filter((x) => x && x.done).length;
        } else if (tipe === "waktu") {
          qty_target = durasi;
          qty_result = Math.min(hariBerjalan(form), durasi);
        }

        // OKR Monitoring hanya mengirim nilai hasil/item dan catatan.
        // Pengaturan lain (tipe, bobot, target, tanggal, leader, assignee,
        // monitoring, capping) milik Master OKR dan tidak ikut terkirim.
        const kirim = { catatan: form.catatan || null };
        if (tipe === "waktu") {
          const realisasi = Number(form.qty_result) || 0;
          if (realisasi <= 0) {
            showError("Realisasi penyelesaian (hari) harus lebih dari 0");
            setBusy(false);
            return;
          }
          kirim.qty_result = realisasi;
        } else {
          kirim.qty_result = qty_result;
        }
        if (tipe === "%check") kirim.checklist = itemChecklist;
        await apiKr.update(drawer.data.id, kirim);
      } else {
        await apiKr.updateObjective(drawer.data.id, {
          name: form.name,
          description: form.description,
          leader_id: form.leader_id || null,
          assignee_ids: Array.isArray(form.assignee_ids) ? form.assignee_ids : [],
          bobot: Number(form.bobot) || 1,
          qty_target: Number(form.qty_target) || 0,
          qty_result: Number(form.qty_result) || 0,
        });
      }
      showSuccess("Perubahan disimpan");
      setDrawer(null);
      onReload?.();
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function hapusKR(kr) {
    const ok = await showConfirm(`Hapus key result "${kr.name}"?`);
    if (!ok.isConfirmed) return;
    try {
      await apiKr.hapus(kr.id);
      showSuccess("Key result dihapus");
      onReload?.();
    } catch (e) {
      showError("Gagal menghapus: " + e.message);
    }
  }

  const toggleAssignee = (id) => {
    setForm((p) => {
      const ada = (p.assignee_ids || []).includes(id);
      return {
        ...p,
        assignee_ids: ada ? p.assignee_ids.filter((x) => x !== id) : [...(p.assignee_ids || []), id],
      };
    });
  };

  return (
    <div style={{ padding: 20, overflowY: "auto" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
            OKR Monitoring
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: t.textSecondary }}>
            {`Periode ${labelPeriode(period)}`} · {objectivesTampil.length} objective · {semuaKrTampil.length} key result
          </p>
        </div>

        {/* switch periode: bulanan / tahunan (sama dengan pilihan di dashboard) */}
        {onModeChange && (
          <div style={{
            display: "inline-flex", padding: 3, gap: 2, borderRadius: 999,
            background: t.subtle, border: `1px solid ${t.border}`, flex: "none",
          }}>
            {[
              { id: "monthly", label: "Bulanan" },
              { id: "yearly", label: "Tahunan" },
            ].map((opsi) => {
              const aktif = mode === opsi.id;
              return (
                <button
                  key={opsi.id}
                  onClick={() => onModeChange(opsi.id)}
                  aria-pressed={aktif}
                  style={{
                    height: 30, padding: "0 14px", borderRadius: 999, cursor: "pointer",
                    border: 0, fontFamily: t.font, fontSize: 12, fontWeight: 700,
                    background: aktif ? t.card : "transparent",
                    color: aktif ? t.accent : t.textSecondary,
                    boxShadow: aktif ? "0 1px 2px rgba(16,24,40,.10)" : "none",
                    transition: "background .15s ease, color .15s ease",
                  }}>
                  {opsi.label}
                </button>
              );
            })}
          </div>
        )}

        {/* switch lingkup: OKR saya / semua OKR */}
        <div style={{
          display: "inline-flex", padding: 3, gap: 2, borderRadius: 999,
          background: t.subtle, border: `1px solid ${t.border}`, flex: "none",
        }}>
          {[
            { id: "saya", label: "OKR saya" },
            { id: "semua", label: "Semua OKR" },
          ].map((opsi) => {
            const aktif = lingkup === opsi.id;
            return (
              <button
                key={opsi.id}
                onClick={() => setLingkup(opsi.id)}
                aria-pressed={aktif}
                style={{
                  height: 30, padding: "0 14px", borderRadius: 999, cursor: "pointer",
                  border: 0, fontFamily: t.font, fontSize: 12, fontWeight: 700,
                  background: aktif ? t.card : "transparent",
                  color: aktif ? t.accent : t.textSecondary,
                  boxShadow: aktif ? "0 1px 2px rgba(16,24,40,.10)" : "none",
                  transition: "background .15s ease, color .15s ease",
                }}>
                {opsi.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ margin: "12px 0 14px", display: "flex", gap: 6, flexWrap: "wrap" }}>
        {URUTAN_MONITORING.map((m) => {
          const meta = monitoringMeta(m);
          const jumlah = semuaKrTampil.filter((kr) => String(kr.monitoring || "kick off").toLowerCase() === m).length;
          return (
            <span key={m} style={{
              display: "inline-flex", alignItems: "center", gap: 6, height: 26, padding: "0 10px",
              borderRadius: 999, background: t.card, border: `1px solid ${t.border}`,
              fontSize: 11, color: t.textSecondary,
            }}>
              <span style={{ width: 7, height: 7, borderRadius: 3, background: meta.warna }} />
              {meta.label} <b style={{ color: t.text }}>{jumlah}</b>
            </span>
          );
        })}
      </div>

      {objectives.length === 0 && (
        <TCard t={t} padding={26}><TEmpty t={t} title="Belum ada objective" /></TCard>
      )}

      {objectives.length > 0 && objectivesTampil.length === 0 && (
        <TCard t={t} padding={26}>
          <TEmpty
            t={t}
            title="Belum ada OKR untuk Anda"
            hint="Pada periode ini Anda belum tercatat sebagai leader maupun assignee key result. Pilih “Semua OKR” untuk melihat keseluruhan."
          />
        </TCard>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {objectivesTampil.map((o) => {
          const pct = persenObjective(o);
          const pctBerbobot = persenObjectiveBerbobot(o);
          const list = krsTampil[o.id] || [];
          const terbuka = buka[o.id] !== false; // default terbuka agar mudah dipindai

          return (
            <TCard key={o.id} t={t}>
              <div style={{
                display: "flex", alignItems: "center", gap: 10, padding: "11px 14px",
                background: t.subtle, borderBottom: `1px solid ${t.border}`,
              }}>
                <button
                  onClick={() => setBuka((p) => ({ ...p, [o.id]: !terbuka }))}
                  title={terbuka ? "Tutup" : "Buka"}
                  style={{ display: "flex", background: "transparent", border: 0, cursor: "pointer", padding: 0 }}>
                  <ChevronRight
                    size={15}
                    color={t.textMuted}
                    style={{ transform: terbuka ? "rotate(90deg)" : "none", transition: "transform .15s" }}
                  />
                </button>
                <Target size={15} color={t.accent} />
                <button
                  onClick={() => bukaObjective(o)}
                  style={{
                    flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: 0,
                    cursor: "pointer", padding: 0, fontFamily: t.font,
                  }}>
                  <span className="teks-lentur" style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: t.text }}>
                    {o.name}
                  </span>
                  <span style={{ display: "block", fontSize: 10.5, color: t.textMuted, marginTop: 2 }}>
                    {list.length} key result
                  </span>
                </button>
                <span style={{ width: 90 }}><TProgress t={t} value={pct} width={90} height={6} /></span>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: t.accent, width: 66, textAlign: "right" }}>{formatPersen(pct)}</span>
                <span className="hidden sm:block" style={{ fontSize: 10.5, color: t.textMuted, width: 104, textAlign: "right", whiteSpace: "nowrap" }}>
                  Berbobot {formatPersen(pctBerbobot)}
                </span>
                {isHr && (
                  <TIconButton t={t} title="Edit objective" onClick={() => bukaObjective(o)} style={{ width: 28, height: 28 }}>
                    <Pencil size={13} />
                  </TIconButton>
                )}
              </div>

              {terbuka && (
                <div>
                  {list.length === 0 && (
                    <div style={{ padding: "14px", fontSize: 11.5, color: t.textMuted }}>Belum ada key result</div>
                  )}
                  {list.map((kr) => {
                    const p = krPct(kr);
                    const monMeta = monitoringMeta(kr.monitoring);
                    const assignee = (kr.assignee_names || "").split(",").filter(Boolean);
                    return (
                      <div
                        key={kr.id}
                        id={"kr-" + kr.id}
                        style={{
                          display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
                          borderTop: `1px solid ${t.border}`, flexWrap: "wrap", rowGap: 6,
                          background: String(sorotKr) === String(kr.id) ? t.subtle : "transparent",
                          boxShadow: String(sorotKr) === String(kr.id) ? `inset 3px 0 0 ${t.accent}` : "none",
                          transition: "background .3s ease",
                        }}>
                        {p >= 100
                          ? <CheckCircle2 size={15} color={t.success} />
                          : <Circle size={15} color={t.gray400} />}

                        <button
                          onClick={() => { if (bolehEditKr(kr)) bukaKR(kr); }}
                          style={{
                            flex: 1, minWidth: 0, textAlign: "left", cursor: bolehEditKr(kr) ? "pointer" : "default",
                            background: "transparent",
                            border: 0, padding: 0, fontFamily: t.font,
                          }}>
                          <span className="teks-lentur" style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: t.text }}>
                            {kr.name}
                          </span>
                          <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, fontSize: 10.5, color: t.textMuted, flexWrap: "wrap" }}>
                            <TAvatarList t={t} names={assignee} size={16} />
                            <span>Leader: <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.leader_name || "—"}</b></span>
                            <span>Bobot <b style={{ color: t.textSecondary, fontWeight: 600 }}>{kr.bobot ?? 1}</b></span>
                            {(() => {
                              const n = ringkasNilai(kr);
                              return (
                                <>
                                  <span>Target <b style={{ color: t.textSecondary, fontWeight: 600 }}>{n.target}{n.satuan ? " " + n.satuan : ""}</b></span>
                                  <span>Hasil <b style={{ color: t.textSecondary, fontWeight: 600 }}>{n.hasil}{n.satuan ? " " + n.satuan : ""}</b></span>
                                </>
                              );
                            })()}
                            {kr.due_date && <span>· {String(kr.due_date).slice(0, 10)}</span>}
                          </span>
                        </button>

                        <span style={{
                          fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999,
                          background: `color-mix(in srgb, ${monMeta.warna} 14%, transparent)`,
                          color: monMeta.warna, whiteSpace: "nowrap",
                        }}>
                          {monMeta.label}
                        </span>
                        {kr.restructure_approval === "restructured" && (
                          <span
                            title="Diubah saat periode restrukturisasi"
                            style={{
                              fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999,
                              background: `color-mix(in srgb, ${t.warning || "#D97706"} 16%, transparent)`,
                              color: t.warning || "#D97706", whiteSpace: "nowrap",
                            }}>
                            Restructured
                          </span>
                        )}
                        <span className="hidden sm:block" style={{ width: 80 }}><TProgress t={t} value={p} width={80} height={5} /></span>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: t.accent, width: 62, textAlign: "right" }}>{formatPersen(p)}</span>
                        {bolehEditKr(kr) && (
                          <TIconButton t={t} title="Edit key result" onClick={() => bukaKR(kr)} style={{ width: 28, height: 28 }}>
                            <Pencil size={13} />
                          </TIconButton>
                        )}
                        {isHr && (
                          <TIconButton t={t} title="Hapus key result" onClick={() => hapusKR(kr)} style={{ width: 28, height: 28, color: t.danger }}>
                            <Trash2 size={13} />
                          </TIconButton>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </TCard>
          );
        })}
      </div>

      {/* ------------------------------------------------------- panel edit */}
      <TDrawer
        t={t}
        open={!!drawer}
        onClose={() => setDrawer(null)}
        title={drawer?.jenis === "kr" ? "Edit key result" : "Edit objective"}
        subtitle={drawer?.data?.name}
        footer={(
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <TButton t={t} onClick={() => setDrawer(null)}>Batal</TButton>
            <TButton t={t} variant="primary" disabled={busy || !form.name?.trim()} onClick={simpan}>
              {busy ? "Menyimpan…" : "Simpan"}
            </TButton>
          </div>
        )}>
        {drawer?.jenis === "objective" ? (
          <div style={{ display: "grid", gap: 14 }}>
            <TInput
              t={t}
              label="Nama objective"
              value={form.name || ""}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              autoFocus
            />
            <TTextarea
              t={t}
              label="Deskripsi"
              rows={4}
              value={form.description || ""}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Penjelasan singkat objective"
            />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
              {[
                { kunci: "bobot", label: "Bobot" },
                { kunci: "qty_target", label: "Target" },
                { kunci: "qty_result", label: "Hasil" },
              ].map((f) => (
                <label key={f.kunci} style={{ display: "grid", gap: 6 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: t.textSecondary }}>{f.label}</span>
                  <input
                    type="number"
                    value={form[f.kunci] ?? 0}
                    onChange={(e) => setForm((p2) => ({ ...p2, [f.kunci]: e.target.value }))}
                    style={{
                      height: 38, padding: "0 10px", borderRadius: t.radius.md, fontFamily: t.font,
                      border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 12.5,
                    }}
                  />
                </label>
              ))}
            </div>
            <label style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: t.textSecondary }}>Leader objective</span>
              <select
                value={form.leader_id || ""}
                onChange={(e) => setForm((p) => ({ ...p, leader_id: e.target.value }))}
                style={{
                  height: 38, padding: "0 10px", borderRadius: t.radius.md, fontFamily: t.font,
                  border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 12.5,
                }}>
                <option value="">— belum dipilih —</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </label>
            <div style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: t.textSecondary }}>
                Assignee objective ({(form.assignee_ids || []).length} dipilih)
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 168, overflowY: "auto" }}>
                {members.map((m) => {
                  const aktif = (form.assignee_ids || []).includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          assignee_ids: aktif
                            ? (p.assignee_ids || []).filter((x) => x !== m.id)
                            : [...(p.assignee_ids || []), m.id],
                        }))
                      }
                      style={{
                        fontSize: 11.5, padding: "4px 9px", borderRadius: 999, cursor: "pointer",
                        fontFamily: t.font,
                        border: `1px solid ${aktif ? t.accent : t.border}`,
                        background: aktif ? t.accent : t.card,
                        color: aktif ? (t.onAccent || "#fff") : t.text,
                      }}>
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {/* Pengaturan struktural hanya-baca: diatur dari Master OKR. */}
            <div style={{
              padding: "12px 14px", borderRadius: t.radius.md, background: t.subtle,
              border: `1px solid ${t.border}`, display: "grid", gap: 8,
            }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: t.text, lineHeight: 1.35 }}>
                {drawer?.data?.name}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", fontSize: 11.5, color: t.textSecondary }}>
                <span>Tipe <b style={{ color: t.text }}>{tipeNormal(form.tipe_okr)}</b></span>
                <span>Bobot <b style={{ color: t.text }}>{form.bobot ?? 1}</b></span>
                <span>Target <b style={{ color: t.text }}>{form.qty_target ?? 0}</b></span>
                <span>Mulai <b style={{ color: t.text }}>{form.start_date || "—"}</b></span>
                <span>Deadline <b style={{ color: t.text }}>{form.due_date || "—"}</b></span>
              </div>
              <div style={{ fontSize: 11.5, color: t.textSecondary }}>
                Leader <b style={{ color: t.text }}>{drawer?.data?.leader_name || namaMember[form.leader_id]?.name || "—"}</b>
              </div>
              <div style={{ fontSize: 11.5, color: t.textSecondary }}>
                Assignee <b style={{ color: t.text }}>{assigneeTeks || "—"}</b>
              </div>
              <div style={{ fontSize: 11.5, color: t.textSecondary }}>
                Monitoring <b style={{ color: t.text }}>{form.monitoring || "—"}</b>
              </div>
              <div style={{ fontSize: 11, color: t.textMuted, lineHeight: 1.45 }}>
                Tipe, bobot, target, tanggal, leader, assignee, dan status monitoring diatur di Master OKR.
              </div>
            </div>

            {/* Yang boleh diubah di sini: nilai hasil / item + catatan. */}
            {tipeAdaCapping(form.tipe_okr) && (
              <TNumberInput
                t={t}
                label={tipeNormal(form.tipe_okr) === "waktu" ? "Realisasi Penyelesaian (Hari)" : "Hasil"}
                value={form.qty_result ?? 0}
                min={tipeNormal(form.tipe_okr) === "waktu" ? 0 : -999999}
                step={1}
                onEnter={simpan}
                onChange={(v) => setForm((p) => ({ ...p, qty_result: v }))}
                hint={
                  tipeNormal(form.tipe_okr) === "waktu"
                    ? `Target ${Number(form.durasi_hari ?? form.qty_target) || 0} hari - capaian = target ÷ realisasi`
                    : `Target ${form.qty_target ?? 0}`
                }
              />
            )}

            {tipeNormal(form.tipe_okr) === "1 Atau 0" && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>
                  Status capaian
                </div>
                <div style={{ display: "inline-flex", padding: 3, gap: 2, borderRadius: 999, background: t.subtle, border: `1px solid ${t.border}` }}>
                  {[
                    { nilai: 0, label: "Belum (0)" },
                    { nilai: 1, label: "Sudah (1)" },
                  ].map((opsi) => {
                    const aktif = (Number(form.qty_result) >= 1 ? 1 : 0) === opsi.nilai;
                    return (
                      <button
                        key={opsi.nilai}
                        onClick={() => setForm((p) => ({ ...p, qty_result: opsi.nilai }))}
                        style={{
                          height: 30, padding: "0 16px", borderRadius: 999, border: 0, cursor: "pointer",
                          fontFamily: t.font, fontSize: 12, fontWeight: 700,
                          background: aktif ? t.card : "transparent",
                          color: aktif ? t.accent : t.textSecondary,
                          boxShadow: aktif ? "0 1px 2px rgba(16,24,40,.10)" : "none",
                        }}>
                        {opsi.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tipeNormal(form.tipe_okr) === "%check" && (
              <div>
                <div style={{ marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
                  Item ({ringkasChecklist({ checklist: form.checklist }).selesai}/
                  {ringkasChecklist({ checklist: form.checklist }).total} selesai)
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  {(form.checklist || []).map((item, idx) => (
                    <label
                      key={item.id || idx}
                      style={{
                        display: "flex", alignItems: "center", gap: 8, padding: "7px 10px",
                        borderRadius: t.radius.sm, border: `1px solid ${t.border}`, background: t.card,
                        fontSize: 12.5, color: t.text, cursor: "pointer",
                      }}>
                      <input
                        type="checkbox"
                        checked={!!item.done}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            checklist: (p.checklist || []).map((x, i) =>
                              i === idx ? { ...x, done: e.target.checked } : x
                            ),
                          }))
                        }
                        style={{ width: 16, height: 16, accentColor: t.accent, cursor: "pointer" }}
                      />
                      <span style={{ textDecoration: item.done ? "line-through" : "none", opacity: item.done ? 0.65 : 1 }}>
                        {item.label || `Item ${idx + 1}`}
                      </span>
                    </label>
                  ))}
                  {(form.checklist || []).length === 0 && (
                    <span style={{ fontSize: 11.5, color: t.textMuted }}>
                      Belum ada item. Tambahkan item lewat Master OKR.
                    </span>
                  )}
                </div>
              </div>
            )}

            {tipeNormal(form.tipe_okr) === "waktu" && (
              <div style={{
                padding: "8px 11px", borderRadius: t.radius.md, background: t.subtle,
                border: `1px solid ${t.border}`, fontSize: 11.5, color: t.textSecondary,
              }}>
                Capaian = target hari ÷ realisasi hari. Contoh: target 5 hari, realisasi 4 hari → 125%.
              </div>
            )}

            <TTextarea
              t={t}
              label="Catatan"
              rows={3}
              value={form.catatan || ""}
              onChange={(e) => setForm((p) => ({ ...p, catatan: e.target.value }))}
              placeholder="Kendala / rencana tindak lanjut"
            />
          </div>
        )}
      </TDrawer>
    </div>
  );
}
