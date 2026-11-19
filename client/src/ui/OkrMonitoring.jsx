/**
 * OKR Monitoring: daftar objective & key result dengan aksi edit di panel kanan
 * (drawer), seragam dengan halaman workspace.
 */
import React, { useEffect, useMemo, useState } from "react";
import { ChevronRight, Circle, CheckCircle2, Pencil, Trash2, Target, Plus } from "lucide-react";
import { TCard, TProgress, TEmpty, TAvatar, TAvatarList, TButton, TIconButton, TDrawer, TNumberInput, TInput, TTextarea, TSelect } from "./kit.jsx";
import { api } from "../api.js";
import { monitoringMeta, persenKr, URUTAN_MONITORING, TIPE_OKR, tipeNormal, tipeAdaCapping, daftarChecklist, ringkasChecklist, hariBerjalan, tanggalSelesai, ringkasNilai } from "./monitoring.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { bolehModul } from "../lib/izin.js";

const labelPeriode = (p) => {
  if (!p) return "Belum ada periode aktif";
  const nama = String(p.name || "");
  return nama.includes(String(p.year)) ? nama : `${nama} ${p.year || ""}`.trim();
};

const krPct = (kr) => persenKr(kr);

const MONITORING = ["kick off", "on track", "problem", "tertinggal"];
const CAPPING = ["unlimited", "Cap 100%", "Cap 125%", "Cap 150%", "Cap 200%"];

export function OkrMonitoring({ t, objectives, krsByObjective, objectivePct, period, currentUser, onReload }) {
  const [buka, setBuka] = useState({});
  const [members, setMembers] = useState([]);

  const [lingkup, setLingkup] = useState("semua"); // "semua" | "saya"
  const [drawer, setDrawer] = useState(null);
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
    const bobot = daftar.reduce((n, kr) => n + (Number(kr.bobot) || 1), 0);
    const skor = daftar.reduce((n, kr) => n + krPct(kr) * (Number(kr.bobot) || 1), 0);
    return bobot ? Math.round(skor / bobot) : 0;
  };

  /**
   * Admin/helpdesk/HR atau pemegang izin hasil plotting Level & Hak Akses
   * (okr_monthly.edit / master_okr.edit / monitoring.edit) boleh mengedit semua KR;
   * selain itu hanya leader KR.
   */
  const isHr = bolehModul(currentUser, "okr_monthly.edit", "master_okr.edit", "monitoring.edit");
  const bolehEditKr = (kr) => {
    if (isHr) return true; // admin/helpdesk/HR
    // Hanya leader KR yang boleh mengubah (assignee tidak).
    return String(kr.leader_id || "") === String(currentUser?.id || "");
  };

  /* ------------------------------------------------------------------ aksi */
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
    setForm({ name: o.name || "", description: o.description || "" });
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

        await api.updateKeyResult(drawer.data.id, {
          name: form.name,
          tipe_okr: tipe,
          capping_point: tipeAdaCapping(tipe) ? form.capping_point || "unlimited" : "unlimited",
          bobot: Number(form.bobot) || 0,
          qty_target,
          qty_result,
          durasi_hari: tipe === "waktu" ? durasi : 0,
          checklist: tipe === "%check" ? itemChecklist : null,
          monitoring: form.monitoring,
          start_date: form.start_date || null,
          due_date: form.due_date || null,
          leader_id: form.leader_id || null,
          assignee_ids: form.assignee_ids || [],
          catatan: form.catatan || null,
        });
      } else {
        await api.updateObjective(drawer.data.id, {
          name: form.name,
          description: form.description,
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
      await api.deleteKeyResult(kr.id);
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
                <span style={{ fontSize: 12.5, fontWeight: 700, color: t.accent, width: 42, textAlign: "right" }}>{pct}%</span>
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
                        style={{
                          display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
                          borderTop: `1px solid ${t.border}`, flexWrap: "wrap", rowGap: 6,
                        }}>
                        {p >= 100
                          ? <CheckCircle2 size={15} color={t.success} />
                          : <Circle size={15} color={t.gray400} />}

                        <button
                          onClick={() => { if (bolehEditKr(kr)) bukaKR(kr); }}
                          style={{
                            flex: 1, minWidth: 0, textAlign: "left", cursor: bolehEditKr(kr) ? "pointer" : "default",
                            background: "transparent",
                            border: 0, cursor: "pointer", padding: 0, fontFamily: t.font,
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
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: t.accent, width: 38, textAlign: "right" }}>{p}%</span>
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
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            <TInput
              t={t}
              label="Nama key result"
              value={form.name || ""}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              autoFocus
            />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <TSelect
                t={t}
                label="Tipe"
                value={tipeNormal(form.tipe_okr)}
                onChange={(e) => setForm((p) => ({ ...p, tipe_okr: e.target.value }))}>
                {TIPE_OKR.map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
              </TSelect>
              <TSelect
                t={t}
                label="Monitoring"
                value={form.monitoring || "on track"}
                onChange={(e) => setForm((p) => ({ ...p, monitoring: e.target.value }))}>
                {MONITORING.map((x) => <option key={x} value={x}>{x}</option>)}
              </TSelect>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <TNumberInput
                t={t}
                label="Bobot"
                value={form.bobot ?? 1}
                min={1}
                max={5}
                step={1}
                onEnter={simpan}
                onChange={(v) => setForm((p) => ({ ...p, bobot: v }))}
              />
              <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 10 }}>
                <span style={{ fontSize: 11, color: t.textMuted, lineHeight: 1.4 }}>
                  {(TIPE_OKR.find((x) => x.id === tipeNormal(form.tipe_okr)) || {}).ket}
                </span>
              </div>
            </div>

            {/* Kuantitas & %progress: target, hasil, capping point */}
            {tipeAdaCapping(form.tipe_okr) && (
              <>
                <TSelect
                  t={t}
                  label="Capping point (batas maksimum capaian)"
                  value={form.capping_point || "unlimited"}
                  onChange={(e) => setForm((p) => ({ ...p, capping_point: e.target.value }))}>
                  {CAPPING.map((x) => (
                    <option key={x} value={x}>{x === "unlimited" ? "Tanpa batas (unlimited)" : x}</option>
                  ))}
                </TSelect>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <TNumberInput
                    t={t}
                    label="Target"
                    value={form.qty_target ?? 0}
                    min={0}
                    step={1}
                    onEnter={simpan}
                    onChange={(v) => setForm((p) => ({ ...p, qty_target: v }))}
                  />
                  <TNumberInput
                    t={t}
                    label="Hasil"
                    value={form.qty_result ?? 0}
                    min={0}
                    step={1}
                    onEnter={simpan}
                    onChange={(v) => setForm((p) => ({ ...p, qty_result: v }))}
                  />
                </div>
              </>
            )}

            {/* 1 Atau 0: target hanya 1 atau 0 (sudah / belum) */}
            {tipeNormal(form.tipe_okr) === "1 Atau 0" && (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
                    Status capaian
                  </span>
                  <span style={{ fontSize: 11, color: t.textMuted }}>
                    target selalu 1 (maksimal 1), hasil 0 atau 1
                  </span>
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

            {/* Check: daftar item yang bisa dicentang */}
            {tipeNormal(form.tipe_okr) === "%check" && (
              <div>
                <div style={{ marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
                  Daftar item ({ringkasChecklist({ checklist: form.checklist }).selesai}/
                  {ringkasChecklist({ checklist: form.checklist }).total} selesai)
                </div>

                <div style={{ display: "grid", gap: 6 }}>
                  {(form.checklist || []).map((item, idx) => (
                    <div key={item.id || idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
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
                      <input
                        value={item.label || ""}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            checklist: (p.checklist || []).map((x, i) =>
                              i === idx ? { ...x, label: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder={`Item ${idx + 1}`}
                        style={{
                          flex: 1, minWidth: 0, height: 34, padding: "0 10px",
                          borderRadius: t.radius.sm, border: `1px solid ${t.border}`,
                          background: t.subtle, color: t.text, fontSize: 12.5, fontFamily: t.font,
                          outline: "none",
                          textDecoration: item.done ? "line-through" : "none",
                          opacity: item.done ? 0.65 : 1,
                        }}
                      />
                      <button
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            checklist: (p.checklist || []).filter((_, i) => i !== idx),
                          }))
                        }
                        title="Hapus item"
                        style={{
                          width: 30, height: 30, display: "grid", placeItems: "center",
                          border: `1px solid ${t.border}`, borderRadius: t.radius.sm,
                          background: t.card, color: t.danger, cursor: "pointer",
                        }}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>

                <TButton
                  t={t}
                  icon={<Plus size={13} />}
                  style={{ marginTop: 8, height: 32 }}
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      checklist: [
                        ...(p.checklist || []),
                        { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), label: "", done: false },
                      ],
                    }))
                  }>
                  Tambah item
                </TButton>
              </div>
            )}

            {/* Waktu: deadline dalam hari, progres berjalan otomatis */}
            {tipeNormal(form.tipe_okr) === "waktu" && (
              <TNumberInput
                t={t}
                label="Deadline (hari)"
                value={form.durasi_hari ?? 0}
                min={1}
                step={1}
                onEnter={simpan}
                hint={(() => {
                  const selesai = tanggalSelesai(form);
                  if (!selesai) return "Progres dihitung dari tanggal mulai sampai hari ini";
                  const tanggal = selesai.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
                  return `Progres ${hariBerjalan(form)} dari ${Number(form.durasi_hari) || 0} hari - selesai sekitar ${tanggal}`;
                })()}
                onChange={(v) => setForm((p) => ({ ...p, durasi_hari: v }))}
              />
            )}

            {/* pratinjau capaian mengikuti aturan capping & tipe yang dipilih */}
            <div style={{
              display: "flex", alignItems: "center", gap: 8, padding: "8px 11px",
              borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}`,
              fontSize: 11.5, color: t.textSecondary,
            }}>
              <span>Capaian saat ini</span>
              <b style={{ color: t.accent, fontSize: 13 }}>
                {persenKr({
                  ...form,
                  qty_target: Number(form.qty_target) || 0,
                  qty_result: Number(form.qty_result) || 0,
                  durasi_hari: Number(form.durasi_hari) || 0,
                })}%
              </b>
              <span style={{ marginLeft: "auto", color: t.textMuted }}>
                {(() => {
                  const tipe = tipeNormal(form.tipe_okr);
                  if (tipe === "%check") {
                    const r = ringkasChecklist({ checklist: form.checklist });
                    return `${r.selesai}/${r.total} item`;
                  }
                  if (tipe === "waktu") {
                    const durasi = Number(form.durasi_hari) || 0;
                    return durasi ? `${hariBerjalan(form)}/${durasi} hari` : "deadline belum diisi";
                  }
                  if (tipe === "1 Atau 0") {
                    return Number(form.qty_result) >= 1 ? "sudah" : "belum";
                  }
                  return form.capping_point && form.capping_point !== "unlimited"
                    ? form.capping_point
                    : "tanpa batas";
                })()}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <TInput
                t={t}
                label="Mulai"
                type="date"
                value={form.start_date || ""}
                onChange={(e) => setForm((p) => ({ ...p, start_date: e.target.value }))}
              />
              <TInput
                t={t}
                label="Deadline"
                type="date"
                value={form.due_date || ""}
                onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))}
              />
            </div>

            <TSelect
              t={t}
              label="Leader"
              value={form.leader_id || ""}
              onChange={(e) => setForm((p) => ({ ...p, leader_id: e.target.value }))}>
              <option value="">— pilih leader —</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </TSelect>

            <div>
              <div style={{ marginBottom: 6, fontSize: 12, fontWeight: 600, color: t.textSecondary }}>Assignee</div>
              <div style={{
                display: "grid", gap: 6, maxHeight: 168, overflowY: "auto", padding: 8,
                border: `1px solid ${t.border}`, borderRadius: t.radius.md, background: t.subtle,
              }}>
                {members.length === 0 && <span style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada anggota</span>}
                {members.map((m) => {
                  const aktif = (form.assignee_ids || []).includes(m.id);
                  return (
                    <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: t.text, cursor: "pointer" }}>
                      <input type="checkbox" checked={aktif} onChange={() => toggleAssignee(m.id)} />
                      <TAvatar t={t} name={m.name} size={18} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</span>
                      <span style={{ marginLeft: "auto", fontSize: 10, color: t.textMuted }}>{namaMember[m.id]?.role || ""}</span>
                    </label>
                  );
                })}
              </div>
            </div>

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
