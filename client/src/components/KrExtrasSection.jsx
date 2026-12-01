/**
 * Seksi tambahan di dalam Drawer Key Result (dipakai bersama oleh OKR Monitoring
 * dan Tugas Saya):
 * 1. Check-in Mingguan (M1–M4)
 * 2. Initiatives & Subtugas (1 level) yang menempel langsung pada KR
 * 3. Riwayat Perubahan (activity_log untuk KR & initiative-nya)
 */
import React, { useCallback, useEffect, useState } from "react";
import { Check, Trash2, X, History, ListChecks, CalendarCheck, Lock, ChevronRight, FolderKanban } from "lucide-react";
import { api } from "../api.js";
import { InisiatifDetail } from "./InisiatifDetail.jsx";
import { TButton, TInput, TTextarea, TSelect } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { monitoringMeta } from "../ui/monitoring.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";

const BULAN_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const MONITORING_OPTS = ["kick off", "on track", "problem", "for review", "tertinggal", "sucsess!", "postponed"];

function formatTanggalSingkat(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${BULAN_ID[m - 1]}`;
}

function formatWaktuWIB(ms) {
  if (!ms) return "";
  const d = new Date(Number(ms) + 7 * 3600 * 1000);
  const tgl = d.getUTCDate();
  const bln = BULAN_ID[d.getUTCMonth()];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${tgl} ${bln}, ${hh}:${mm}`;
}

export function KrExtrasSection({ t, kr, currentUser, canInteract = true, onUpdated }) {
  const [detail, setDetail] = useState(null);
  const [bukaIni, setBukaIni] = useState(null);
  const [bukaSub, setBukaSub] = useState(null);
  const [anggota, setAnggota] = useState([]);
  const [loading, setLoading] = useState(true);

  const [checkinForm, setCheckinForm] = useState({
    week: 1,
    qty_result: kr?.qty_result ?? 0,
    monitoring: kr?.monitoring || "on track",
    note: "",
  });
  const [savingCheckin, setSavingCheckin] = useState(false);

  const [initForm, setInitForm] = useState({ title: "", due_date: "", assignee_id: currentUser?.id || "", pm_list_id: "" });
  const [addingInit, setAddingInit] = useState(false);
  const [subInitDrafts, setSubInitDrafts] = useState({});
  const [subInitAssignees, setSubInitAssignees] = useState({});
  const [subInitLists, setSubInitLists] = useState({});

  const muat = useCallback(async () => {
    if (!kr?.id) return;
    try {
      setLoading(true);
      const det = await api.getKrDetail(kr.id);
      setDetail(det);
      if (det?.okr_workspace?.default_list_id) {
        setInitForm((prev) => (prev.pm_list_id ? prev : { ...prev, pm_list_id: det.okr_workspace.default_list_id }));
      }
      const cks = det?.checkins || [];
      const locks = det?.week_locks || {};
      const existingWeeks = new Set(cks.map((c) => Number(c.week)));
      // Pilih minggu pertama yang belum terkunci dan belum check-in (fallback: minggu terbuka pertama, atau 4)
      const nextWeek =
        [1, 2, 3, 4].find((w) => !locks[w] && !existingWeeks.has(w)) ||
        [1, 2, 3, 4].find((w) => !locks[w]) ||
        4;
      const matched = cks.find((c) => Number(c.week) === nextWeek);
      setCheckinForm({
        week: nextWeek,
        qty_result: matched ? matched.qty_result : det?.kr?.qty_result ?? kr?.qty_result ?? 0,
        monitoring: matched ? matched.monitoring : det?.kr?.monitoring || kr?.monitoring || "on track",
        note: matched ? matched.note || "" : "",
      });
    } catch (err) {
      showError("Gagal memuat detail KR: " + err.message);
    } finally {
      setLoading(false);
    }
  }, [kr?.id, kr?.qty_result, kr?.monitoring]);

  useEffect(() => {
    // daftar anggota aktif internal untuk pilihan leader/assignee/kolaborator
    api
      .members()
      .then((r) => {
        const list = Array.isArray(r) ? r : r?.members || [];
        setAnggota(
          list.filter(
            (m) => !m.is_bot && Number(m.is_active ?? 1) !== 0 && Number(m.is_external ?? 0) === 0
          )
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  function pilihMinggu(week) {
    const matched = (detail?.checkins || []).find((c) => Number(c.week) === week);
    setCheckinForm({
      week,
      qty_result: matched ? matched.qty_result : detail?.kr?.qty_result ?? kr?.qty_result ?? 0,
      monitoring: matched ? matched.monitoring : detail?.kr?.monitoring || kr?.monitoring || "on track",
      note: matched ? matched.note || "" : "",
    });
  }

  async function simpanCheckin(e) {
    e.preventDefault();
    if (!kr?.id) return;
    try {
      setSavingCheckin(true);
      await api.saveKrCheckin(kr.id, {
        week: Number(checkinForm.week),
        qty_result: Number(checkinForm.qty_result) || 0,
        monitoring: checkinForm.monitoring,
        note: checkinForm.note,
      });
      showSuccess(`Check-in M${checkinForm.week} tersimpan`);
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal menyimpan check-in: " + err.message);
    } finally {
      setSavingCheckin(false);
    }
  }

  async function tambahInitiative(e) {
    e.preventDefault();
    if (!kr?.id || !initForm.title.trim()) return;
    try {
      setAddingInit(true);
      await api.createKrInitiative(kr.id, {
        title: initForm.title.trim(),
        due_date: initForm.due_date || null,
        assignee_id: initForm.assignee_id || currentUser?.id || null,
        pm_list_id: initForm.pm_list_id || null,
      });
      setInitForm((prev) => ({
        title: "",
        due_date: "",
        assignee_id: currentUser?.id || "",
        pm_list_id: prev.pm_list_id || detail?.okr_workspace?.default_list_id || "",
      }));
      showSuccess("Initiative ditambahkan");
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal menambah initiative: " + err.message);
    } finally {
      setAddingInit(false);
    }
  }

  async function tambahSubInitiative(parentIni) {
    const parentInitId = parentIni.id;
    const judul = String(subInitDrafts[parentInitId] || "").trim();
    if (!kr?.id || !judul) return;
    const chosenListId =
      subInitLists[parentInitId] !== undefined
        ? subInitLists[parentInitId]
        : parentIni.pm_list_id || detail?.okr_workspace?.default_list_id || "";
    try {
      await api.createKrInitiative(kr.id, {
        title: judul,
        parent_id: parentInitId,
        assignee_id: subInitAssignees[parentInitId] || currentUser?.id || null,
        pm_list_id: chosenListId || null,
      });
      setSubInitDrafts((p) => ({ ...p, [parentInitId]: "" }));
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal menambah subtugas: " + err.message);
    }
  }

  async function toggleInitDone(ini) {
    const nextStatus = ini.status === "done" ? "todo" : "done";
    try {
      await api.updateKrInitiative(ini.id, { status: nextStatus });
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal mengubah status: " + err.message);
    }
  }

  async function hapusInit(ini) {
    const ok = await showConfirm(`Hapus "${ini.title}"?`);
    if (!ok.isConfirmed) return;
    try {
      await api.deleteKrInitiative(ini.id);
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal menghapus: " + err.message);
    }
  }

  const checkins = detail?.checkins || [];
  const weekLocks = detail?.week_locks || {};
  const initiatives = detail?.initiatives || [];
  const history = detail?.history || [];
  const okrWorkspace = detail?.okr_workspace || null;
  const selectedLocked = Boolean(weekLocks[checkinForm.week]);

  const renderWorkspaceListOptions = () => {
    const cats = okrWorkspace?.categories || [];
    const lists = okrWorkspace?.lists || [];
    return (
      <>
        <option value="">— Tidak masuk Workspace —</option>
        {cats.map((cat) => {
          const katLists = lists.filter((l) => l.category_id === cat.id);
          if (!katLists.length) return null;
          return (
            <optgroup key={cat.id} label={cat.name}>
              {katLists.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </optgroup>
          );
        })}
        {lists
          .filter((l) => !l.category_id)
          .map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
      </>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* 1. CHECK-IN MINGGUAN M1–M4 */}
      <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: t.text, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <CalendarCheck size={14} color={t.accent} /> Check-in Mingguan (M1–M4)
          </span>
          <span style={{ fontSize: 11, color: t.textMuted }}>{checkins.length}/4 terisi</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 10 }}>
          {[1, 2, 3, 4].map((w) => {
            const ck = checkins.find((c) => Number(c.week) === w);
            const locked = Boolean(weekLocks[w]);
            const active = Number(checkinForm.week) === w;

            // Warna kartu:
            // - Sudah terlewat + belum check-in -> MERAH + ikon gembok
            // - Sudah terlewat + sudah check-in -> HIJAU + ikon gembok
            // - Belum terlewat + sudah check-in -> HIJAU lembut
            // - Belum terlewat + belum check-in -> netral / aksen saat aktif
            const isMissed = locked && !ck;
            const isLockedDone = locked && Boolean(ck);

            const borderColor = isMissed
              ? "#DC2626"
              : isLockedDone || ck
              ? "#16A34A"
              : active
              ? t.accent
              : t.border;

            const bgColor = isMissed
              ? t.mode === "dark" ? "rgba(220,38,38,0.18)" : "#FEE2E2"
              : isLockedDone || ck
              ? t.mode === "dark" ? "rgba(22,163,74,0.18)" : "#DCFCE7"
              : active
              ? t.accentSoft
              : t.card;

            const statusColor = isMissed
              ? "#DC2626"
              : ck
              ? "#15803D"
              : t.textMuted;

            return (
              <button
                key={w}
                type="button"
                onClick={() => pilihMinggu(w)}
                title={
                  isMissed
                    ? `Minggu M${w} sudah terlewat tanpa check-in (terkunci)`
                    : isLockedDone
                    ? `Minggu M${w} sudah check-in & terkunci`
                    : `Minggu M${w}`
                }
                style={{
                  padding: "7px 6px",
                  borderRadius: t.radius.md,
                  border: `1.5px solid ${borderColor}`,
                  background: bgColor,
                  cursor: "pointer",
                  textAlign: "center",
                  boxShadow: active ? `0 0 0 2px ${borderColor}33` : "none",
                }}
              >
                <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 3, fontSize: 11.5, fontWeight: 800, color: isMissed ? "#DC2626" : isLockedDone ? "#15803D" : active ? t.accent : t.text }}>
                  <span>M{w}</span>
                  {locked && <Lock size={10} />}
                </div>
                <div style={{ fontSize: 10.5, color: statusColor, marginTop: 2, fontWeight: 700 }}>
                  {ck ? ck.qty_result : isMissed ? "Terlewat" : "Belum"}
                </div>
              </button>
            );
          })}
        </div>

        {canInteract && selectedLocked && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 12px",
              borderRadius: t.radius.md,
              border: `1px solid ${checkins.some((c) => Number(c.week) === Number(checkinForm.week)) ? "#16A34A80" : "#DC262680"}`,
              background: checkins.some((c) => Number(c.week) === Number(checkinForm.week))
                ? (t.mode === "dark" ? "rgba(22,163,74,0.14)" : "#F0FDF4")
                : (t.mode === "dark" ? "rgba(220,38,38,0.14)" : "#FEF2F2"),
              color: checkins.some((c) => Number(c.week) === Number(checkinForm.week)) ? "#15803D" : "#B91C1C",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <Lock size={14} style={{ flexShrink: 0 }} />
            <span>
              {checkins.some((c) => Number(c.week) === Number(checkinForm.week))
                ? `Check-in minggu M${checkinForm.week} sudah tersimpan dan terkunci karena periodenya telah terlewat.`
                : `Periode check-in minggu M${checkinForm.week} sudah terlewat tanpa check-in dan kini terkunci.`}
            </span>
          </div>
        )}

        {canInteract && !selectedLocked && (
          <form onSubmit={simpanCheckin} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: t.radius.md, border: `1px solid ${t.border}`, background: t.card }}>
            <div style={{ display: "grid", gridTemplateColumns: "82px 1fr 1fr", gap: 8 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>Minggu</label>
                <TSelect t={t} value={checkinForm.week} onChange={(e) => pilihMinggu(Number(e.target.value))}>
                  <option value={1}>M1</option>
                  <option value={2}>M2</option>
                  <option value={3}>M3</option>
                  <option value={4}>M4</option>
                </TSelect>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>Result terbaru</label>
                <TInput t={t} type="number" step="any" value={checkinForm.qty_result} onChange={(e) => setCheckinForm((p) => ({ ...p, qty_result: e.target.value }))} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>Monitoring</label>
                <TSelect t={t} value={checkinForm.monitoring} onChange={(e) => setCheckinForm((p) => ({ ...p, monitoring: e.target.value }))}>
                  {MONITORING_OPTS.map((m) => (
                    <option key={m} value={m}>{monitoringMeta(m)?.label || m}</option>
                  ))}
                </TSelect>
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Catatan Check-in M{checkinForm.week}
              </label>
              <TTextarea
                t={t}
                rows={2}
                value={checkinForm.note}
                onChange={(e) => setCheckinForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="Perkembangan atau kendala minggu ini…"
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <TButton t={t} size="sm" type="submit" variant="primary" disabled={savingCheckin} style={{ boxShadow: "none" }}>
                {savingCheckin ? "Menyimpan…" : `Simpan Check-in M${checkinForm.week}`}
              </TButton>
            </div>
          </form>
        )}

        {!loading && checkins.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
            {checkins.map((ck) => (
              <div key={ck.id} style={{ padding: "8px 10px", borderRadius: t.radius.sm, background: t.subtle, border: `1px solid ${t.border}`, fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: t.text }}>
                  <span>Minggu {ck.week} · Result: {ck.qty_result}</span>
                  <span style={{ fontSize: 11, color: t.textMuted }}>{ck.monitoring}</span>
                </div>
                {ck.note && <div style={{ color: t.textSecondary, marginTop: 3 }}>{ck.note}</div>}
                <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 3 }}>
                  Oleh {ck.updated_by_short || ck.updated_by_name} · {formatWaktuWIB(ck.updated_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. INITIATIVES & SUBTUGAS */}
      <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: t.text, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <ListChecks size={14} color={t.accent} /> Initiatives ({initiatives.filter((i) => i.status === "done").length}/{initiatives.length})
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
          {initiatives.map((ini) => {
            const done = ini.status === "done";
            const subs = ini.subtasks || [];
            return (
              <div key={ini.id} style={{ padding: "8px 10px", borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => canInteract && toggleInitDone(ini)}
                    disabled={!canInteract}
                    style={{
                      width: 17,
                      height: 17,
                      borderRadius: 4,
                      border: `1.5px solid ${done ? "#16A34A" : t.borderStrong}`,
                      background: done ? "#16A34A" : "transparent",
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: canInteract ? "pointer" : "default",
                      flexShrink: 0,
                    }}
                  >
                    {done && <Check size={11} strokeWidth={3} />}
                  </button>
                  <div
                    style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                    onClick={() => setBukaIni((prev) => (prev === ini.id ? null : ini.id))}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: done ? t.textMuted : t.text, textDecoration: done ? "line-through" : "none", display: "flex", alignItems: "center", gap: 6 }}>
                      {ini.title}
                      <ChevronRight
                        size={12}
                        style={{ transform: bukaIni === ini.id ? "rotate(90deg)" : "none", transition: "transform .15s", opacity: 0.6 }}
                      />
                    </div>
                    <div style={{ fontSize: 10.5, color: t.textMuted, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                      <span>
                        {ini.assignee_short || ini.assignee_name || ""}
                        {ini.due_date ? `${ini.assignee_short ? " · " : ""}Tenggat ${formatTanggalSingkat(ini.due_date)}` : ""}
                        {ini.qty_target ? ` · ${Number(ini.qty_result) || 0}/${Number(ini.qty_target)} ${ini.unit || ""}` : ""}
                        {ini.leader_name ? ` · Leader ${ini.leader_short || ini.leader_name}` : ""}
                        {(ini.comments || []).length ? ` · ${ini.comments.length} komentar` : ""}
                      </span>
                      {ini.pm_list_name && (
                        <a
                          href={`#workspaces:${ini.pm_workspace_id || okrWorkspace?.workspace?.id || ""}`}
                          onClick={(e) => e.stopPropagation()}
                          title={`Tersinkron ke ${okrWorkspace?.workspace?.name || "Workspace OKR"} → ${ini.pm_list_name}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            padding: "1px 6px",
                            borderRadius: 99,
                            background: t.accentSoft,
                            color: t.accent,
                            fontSize: 10,
                            fontWeight: 600,
                            textDecoration: "none",
                          }}
                        >
                          <FolderKanban size={10} />
                          {ini.pm_list_name}
                        </a>
                      )}
                    </div>
                  </div>
                  {canInteract && (
                    <button
                      type="button"
                      onClick={() => hapusInit(ini)}
                      title="Hapus initiative"
                      style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 3 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                {bukaIni === ini.id && (
                  <InisiatifDetail
                    t={t}
                    inisiatif={ini}
                    members={anggota}
                    okrWorkspace={okrWorkspace}
                    canInteract={canInteract}
                    onBerubah={muat}
                  />
                )}

                {/* Subtugas 1 level */}
                <div style={{ marginTop: 7, paddingLeft: 24, display: "flex", flexDirection: "column", gap: 5 }}>
                  {subs.map((sub) => {
                    const sDone = sub.status === "done";
                    return (
                      <div key={sub.id} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => canInteract && toggleInitDone(sub)}
                          disabled={!canInteract}
                          style={{
                            width: 15,
                            height: 15,
                            borderRadius: 4,
                            border: `1.5px solid ${sDone ? "#16A34A" : t.borderStrong}`,
                            background: sDone ? "#16A34A" : "transparent",
                            color: "#fff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: canInteract ? "pointer" : "default",
                            flexShrink: 0,
                          }}
                        >
                          {sDone && <Check size={10} strokeWidth={3} />}
                        </button>
                        <span
                          style={{ flex: 1, fontSize: 12, color: sDone ? t.textMuted : t.text, textDecoration: sDone ? "line-through" : "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}
                          onClick={() => setBukaSub((prev) => (prev === sub.id ? null : sub.id))}
                        >
                          {sub.title}
                          <ChevronRight
                            size={11}
                            style={{ transform: bukaSub === sub.id ? "rotate(90deg)" : "none", transition: "transform .15s", opacity: 0.6 }}
                          />
                          {sub.qty_target ? (
                            <span style={{ fontSize: 10.5, color: t.textMuted }}>
                              · {Number(sub.qty_result) || 0}/{Number(sub.qty_target)} {sub.unit || ""}
                            </span>
                          ) : null}
                          <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>
                            {sub.assignee_short || sub.assignee_name ? `· ${sub.assignee_short || sub.assignee_name}` : "· tanpa assignee"}
                            {sub.leader_short || sub.leader_name ? ` · Leader ${sub.leader_short || sub.leader_name}` : ""}
                          </span>
                          {sub.pm_list_name && (
                            <a
                              href={`#workspaces:${sub.pm_workspace_id || okrWorkspace?.workspace?.id || ""}`}
                              onClick={(e) => e.stopPropagation()}
                              title={`Tersinkron ke List ${sub.pm_list_name}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                                padding: "0 5px",
                                borderRadius: 99,
                                background: t.accentSoft,
                                color: t.accent,
                                fontSize: 9.5,
                                fontWeight: 600,
                                textDecoration: "none",
                              }}
                            >
                              <FolderKanban size={9} />
                              {sub.pm_list_name}
                            </a>
                          )}
                        </span>
                        {canInteract && (
                          <button
                            type="button"
                            onClick={() => hapusInit(sub)}
                            style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 2 }}
                          >
                            <X size={12} />
                          </button>
                        )}
                        {bukaSub === sub.id && (
                          <div style={{ paddingLeft: 21, flexBasis: "100%" }}>
                            <InisiatifDetail t={t} inisiatif={sub} members={anggota} okrWorkspace={okrWorkspace} canInteract={canInteract} onBerubah={muat} />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {canInteract && (
                    <div style={{ display: "flex", gap: 6, marginTop: 2, flexWrap: "wrap", alignItems: "center" }}>
                      <TInput
                        t={t}
                        value={subInitDrafts[ini.id] || ""}
                        onChange={(e) => setSubInitDrafts((p) => ({ ...p, [ini.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            tambahSubInitiative(ini);
                          }
                        }}
                        placeholder="+ Subtugas (tekan Enter)…"
                        style={{ height: 28, fontSize: 11.5, padding: "0 8px", flex: "1 1 140px" }}
                      />
                      {(okrWorkspace?.lists || []).length > 0 && (
                        <select
                          value={subInitLists[ini.id] ?? (ini.pm_list_id || okrWorkspace?.default_list_id || "")}
                          onChange={(e) => setSubInitLists((p) => ({ ...p, [ini.id]: e.target.value }))}
                          title={`Masuk ke List (${okrWorkspace?.workspace?.name || "Workspace OKR"})`}
                          style={{
                            height: 28,
                            maxWidth: 155,
                            padding: "0 6px",
                            borderRadius: t.radius.sm,
                            border: `1px solid ${t.border}`,
                            background: t.card,
                            color: t.text,
                            fontSize: 11,
                            outline: "none",
                          }}
                        >
                          {renderWorkspaceListOptions()}
                        </select>
                      )}
                      <select
                        value={subInitAssignees[ini.id] ?? (currentUser?.id || "")}
                        onChange={(e) => setSubInitAssignees((p) => ({ ...p, [ini.id]: e.target.value }))}
                        title="Assignee subtugas"
                        style={{
                          height: 28,
                          maxWidth: 125,
                          padding: "0 6px",
                          borderRadius: t.radius.sm,
                          border: `1px solid ${t.border}`,
                          background: t.card,
                          color: t.text,
                          fontSize: 11,
                          outline: "none",
                        }}
                      >
                        <option value="">Tanpa assignee</option>
                        {anggota.map((m) => (
                          <option key={m.id} value={m.id}>{m.short || m.name}</option>
                        ))}
                      </select>
                      <TButton
                        t={t}
                        size="sm"
                        type="button"
                        variant="default"
                        onClick={() => tambahSubInitiative(ini)}
                        disabled={!String(subInitDrafts[ini.id] || "").trim()}
                        style={{ height: 28, padding: "0 8px", fontSize: 11 }}
                      >
                        +
                      </TButton>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {!loading && initiatives.length === 0 && (
            <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada initiative pada KR ini.</div>
          )}
        </div>

        {canInteract && (
          <form onSubmit={tambahInitiative} style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: t.radius.md, background: t.subtle, border: `1px solid ${t.border}` }}>
            <TInput
              t={t}
              value={initForm.title}
              onChange={(e) => setInitForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="+ Tambah initiative baru pada KR ini…"
            />
            {(okrWorkspace?.lists || []).length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <FolderKanban size={13} color={t.accent} style={{ flexShrink: 0 }} />
                <select
                  value={initForm.pm_list_id}
                  onChange={(e) => setInitForm((p) => ({ ...p, pm_list_id: e.target.value }))}
                  aria-label="Masuk ke List"
                  title={`Masuk ke List di ${okrWorkspace?.workspace?.name || "Workspace OKR"}`}
                  style={{
                    height: 32,
                    flex: 1,
                    padding: "0 8px",
                    borderRadius: t.radius.sm,
                    border: `1px solid ${t.border}`,
                    background: t.card,
                    color: t.text,
                    fontSize: 12,
                    outline: "none",
                  }}
                >
                  {renderWorkspaceListOptions()}
                </select>
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 130px" }}>
                <DatePicker value={initForm.due_date} onChange={(v) => setInitForm((p) => ({ ...p, due_date: v }))} />
              </div>
              <select
                value={initForm.assignee_id ?? (currentUser?.id || "")}
                onChange={(e) => setInitForm((p) => ({ ...p, assignee_id: e.target.value }))}
                title="Assignee initiative"
                style={{
                  height: 32,
                  flex: "1 1 140px",
                  padding: "0 8px",
                  borderRadius: t.radius.sm,
                  border: `1px solid ${t.border}`,
                  background: t.card,
                  color: t.text,
                  fontSize: 12,
                  outline: "none",
                }}
              >
                <option value="">Tanpa assignee</option>
                {anggota.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <TButton t={t} size="sm" type="submit" variant="primary" disabled={addingInit || !initForm.title.trim()} style={{ boxShadow: "none" }}>
                {addingInit ? "Menambah…" : "+ Tambah"}
              </TButton>
            </div>
          </form>
        )}
      </div>

      {/* 3. RIWAYAT PERUBAHAN */}
      <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 8 }}>
          <History size={14} color={t.accent} /> Riwayat Perubahan
        </div>
        {loading ? (
          <div style={{ fontSize: 12, color: t.textMuted }}>Memuat riwayat…</div>
        ) : history.length === 0 ? (
          <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada riwayat perubahan pada KR ini.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
            {history.map((h) => (
              <div key={h.id} style={{ padding: "7px 10px", borderRadius: t.radius.sm, background: t.subtle, border: `1px solid ${t.border}`, fontSize: 11.5 }}>
                <div style={{ color: t.text, lineHeight: 1.4 }}>{h.summary}</div>
                <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 2 }}>
                  {h.actor_short || h.actor_name || "Sistem"} · {formatWaktuWIB(h.created_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
