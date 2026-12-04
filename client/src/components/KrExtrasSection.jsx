/**
 * Seksi tambahan di dalam Drawer Key Result (dipakai bersama oleh OKR Monitoring
 * dan Tugas Saya):
 * 1. Check-in Mingguan (M1–M4)
 * 2. Initiatives & Subtugas (1 level) yang menempel langsung pada KR
 * 3. Riwayat Perubahan (activity_log untuk KR & initiative-nya)
 */
import React, { useCallback, useEffect, useState } from "react";
import { Check, Trash2, Pencil, X, History, ListChecks, CalendarCheck, Lock, ChevronRight, FolderKanban, Plus, GripVertical } from "lucide-react";
import { api } from "../api.js";
import { InisiatifDetail } from "./InisiatifDetail.jsx";
import { AssigneePicker } from "./AssigneePicker.jsx";
import { TButton, TInput, TTextarea, TSelect, TDrawer } from "../ui/kit.jsx";
import { DatePicker } from "./DatePicker.jsx";
import { monitoringMeta } from "../ui/monitoring.js";
import { isAssignedKr, canManageInitiativeItem } from "../lib/okrRules.js";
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

export function KrExtrasSection({ t, kr, currentUser, canInteract = true, canCheckin = null, initiativesOnly = false, showHistory = false, onUpdated }) {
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

  // Slide-over drawer kanan untuk + Tambah Initiative / + Tambah Subtugas
  // { mode: "initiative" | "subtugas", parentIni?: object } | null
  const [slideTambah, setSlideTambah] = useState(null);
  const [quickSubTitle, setQuickSubTitle] = useState("");
  const [addingQuickSub, setAddingQuickSub] = useState(false);
  const [slideForm, setSlideForm] = useState({
    title: "",
    description: "",
    status: "todo",
    priority: "medium",
    leader_id: "",
    assignee_ids: currentUser?.id ? [String(currentUser.id)] : [],
    pm_list_id: "",
    start_date: "",
    due_date: "",
    qty_target: "",
    qty_result: "",
    unit: "",
  });
  const [savingSlide, setSavingSlide] = useState(false);

  function bukaSlideInitiative() {
    setSlideForm({
      title: "",
      description: "",
      status: "todo",
      priority: "medium",
      leader_id: "",
      assignee_ids: currentUser?.id ? [String(currentUser.id)] : [],
      pm_list_id: detail?.okr_workspace?.default_list_id || "",
      start_date: "",
      due_date: "",
      qty_target: "",
      qty_result: "",
      unit: "",
    });
    setSlideTambah({ mode: "initiative", parentIni: null });
  }

  function bukaSlideSubtugas(parentIni) {
    setSlideForm({
      title: "",
      description: "",
      status: "todo",
      priority: "medium",
      leader_id: parentIni?.leader_id ? String(parentIni.leader_id) : "",
      assignee_ids: currentUser?.id ? [String(currentUser.id)] : [],
      pm_list_id: parentIni?.pm_list_id || detail?.okr_workspace?.default_list_id || "",
      start_date: "",
      due_date: parentIni?.due_date || "",
      qty_target: "",
      qty_result: "",
      unit: "",
    });
    setSlideTambah({ mode: "subtugas", parentIni });
  }

  const muat = useCallback(async () => {
    if (!kr?.id) return;
    try {
      setLoading(true);
      const det = await api.getKrDetail(kr.id);
      setDetail(det);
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

  function bukaSlideEdit(item, parentIni = null) {
    const isSub = Boolean(item?.parent_id);
    const ids =
      Array.isArray(item?.assignee_ids) && item.assignee_ids.length
        ? [...new Set(item.assignee_ids.map(String).filter(Boolean))]
        : item?.assignee_id
          ? [String(item.assignee_id)]
          : [];
    setSlideForm({
      title: item?.title || "",
      description: item?.description || "",
      status: item?.status || "todo",
      priority: item?.priority || "medium",
      leader_id: item?.leader_id ? String(item.leader_id) : "",
      assignee_ids: ids,
      pm_list_id: item?.pm_list_id ? String(item.pm_list_id) : "",
      start_date: item?.start_date || "",
      due_date: item?.due_date || "",
      qty_target: item?.qty_target ?? "",
      qty_result: item?.qty_result ?? "",
      unit: item?.unit || "",
    });
    setSlideTambah({
      mode: isSub ? "edit_subtugas" : "edit_initiative",
      editingItem: item,
      parentIni,
    });
    setQuickSubTitle("");
  }

  async function tambahSubtugasCepatDalamDrawer(parentItem) {
    const judul = quickSubTitle.trim();
    if (!judul || !kr?.id || !parentItem?.id) return;
    try {
      setAddingQuickSub(true);
      await api.createKrInitiative(kr.id, {
        title: judul,
        parent_id: parentItem.id,
        status: "todo",
        priority: "medium",
        pm_list_id: parentItem.pm_list_id || null,
      });
      setQuickSubTitle("");
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal menambah subtugas: " + err.message);
    } finally {
      setAddingQuickSub(false);
    }
  }

  async function simpanSlideTambah(e) {
    e?.preventDefault?.();
    if (!kr?.id || !slideTambah || !slideForm.title.trim()) return;
    const isEdit = Boolean(slideTambah.editingItem?.id);
    const isSub =
      slideTambah.mode === "subtugas" ||
      slideTambah.mode === "edit_subtugas" ||
      Boolean(slideTambah.editingItem?.parent_id);
    const chosenIds = Array.isArray(slideForm.assignee_ids) ? slideForm.assignee_ids : [];
    const payload = {
      title: slideForm.title.trim(),
      description: slideForm.description.trim() || null,
      status: slideForm.status || "todo",
      priority: slideForm.priority || "medium",
      leader_id: slideForm.leader_id || null,
      assignee_id: chosenIds[0] || null,
      assignee_ids: chosenIds,
      pm_list_id: slideForm.pm_list_id || null,
      start_date: slideForm.start_date || null,
      due_date: slideForm.due_date || null,
      qty_target: slideForm.qty_target === "" ? null : Number(slideForm.qty_target),
      qty_result: slideForm.qty_result === "" ? null : Number(slideForm.qty_result),
      unit: slideForm.unit.trim() || null,
    };
    try {
      setSavingSlide(true);
      if (isEdit) {
        await api.updateKrInitiative(slideTambah.editingItem.id, payload);
        showSuccess(isSub ? "Subtugas diperbarui" : "Initiative diperbarui");
      } else {
        await api.createKrInitiative(kr.id, {
          ...payload,
          parent_id: isSub && slideTambah.parentIni?.id ? slideTambah.parentIni.id : null,
        });
        showSuccess(isSub ? "Subtugas ditambahkan" : "Initiative ditambahkan");
      }
      setSlideTambah(null);
      await muat();
      onUpdated?.();
    } catch (err) {
      showError(`Gagal ${isEdit ? "menyimpan" : "menambah"} ${isSub ? "subtugas" : "initiative"}: ` + err.message);
    } finally {
      setSavingSlide(false);
    }
  }

  async function ubahOrangCepat(item, patch) {
    try {
      await api.updateKrInitiative(item.id, patch);
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal memperbarui: " + err.message);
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

  const [dragInit, setDragInit] = useState(null); // { groupKey, id }
  const [dragOverInitId, setDragOverInitId] = useState(null);

  async function lepasSeretInit(daftar, fromId, toId) {
    setDragInit(null);
    setDragOverInitId(null);
    if (!fromId || !toId || String(fromId) === String(toId)) return;
    const fromIdx = daftar.findIndex((x) => String(x.id) === String(fromId));
    const toIdx = daftar.findIndex((x) => String(x.id) === String(toId));
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const next = [...daftar];
    const [dipindah] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, dipindah);
    try {
      await api.reorderOkr("initiative", next.map((x) => x.id));
      await muat();
      onUpdated?.();
    } catch (err) {
      showError("Gagal mengubah urutan: " + err.message);
    }
  }

  const checkins = detail?.checkins || [];
  const weekLocks = detail?.week_locks || {};
  const initiatives = detail?.initiatives || [];
  const history = detail?.history || [];
  const okrWorkspace = detail?.okr_workspace || null;
  const selectedLocked = Boolean(weekLocks[checkinForm.week]);

  // Check-in hanya boleh dilakukan pada OKR yang di-assignee (atau leader) kepada user login (via okrRules)
  const bolehCheckin = typeof canCheckin === "boolean"
    ? canCheckin
    : isAssignedKr(detail?.kr || kr, currentUser);

  // Pengguna boleh mencentang & mengedit Initiative/Subtugas bila punya akses KR atau pemilik item (via okrRules)
  const bolehKelolaItem = (item) => canManageInitiativeItem(item, currentUser, canInteract);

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
    <div style={{ display: "flex", flexDirection: "column", gap: initiativesOnly ? 10 : 18 }}>
      {/* 1. CHECK-IN MINGGUAN M1–M4 */}
      {!initiativesOnly && (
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

        {bolehCheckin && selectedLocked && (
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

        {!bolehCheckin && (
          <div style={{ fontSize: 11.5, color: t.textMuted, padding: "6px 10px", borderRadius: t.radius.sm, background: t.subtle, border: `1px solid ${t.border}` }}>
            Check-in hanya dapat dilakukan pada OKR yang di-assignee kepada Anda.
          </div>
        )}

        {bolehCheckin && !selectedLocked && (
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
      )}

      {/* 2. INITIATIVES & SUBTUGAS */}
      <div style={initiativesOnly ? {} : { borderTop: `1px solid ${t.border}`, paddingTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: t.text, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <ListChecks size={14} color={t.accent} /> Initiatives ({initiatives.filter((i) => i.status === "done").length}/{initiatives.length})
          </span>
          {canInteract && (
            <TButton
              t={t}
              size="sm"
              type="button"
              variant="primary"
              onClick={bukaSlideInitiative}
              style={{ boxShadow: "none" }}
            >
              <Plus size={13} /> Tambah Initiative
            </TButton>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
          {initiatives.map((ini, iniIdx) => {
            const done = ini.status === "done";
            const subs = ini.subtasks || [];
            const bisaIni = bolehKelolaItem(ini);
            const bisaSeretIni = bisaIni && initiatives.length > 1;
            const sedangOverIni = dragInit?.groupKey === "initiatives" && dragOverInitId === ini.id && dragInit.id !== ini.id;
            return (
              <div
                key={ini.id}
                draggable={bisaSeretIni}
                onDragStart={(e) => {
                  if (!bisaSeretIni) return;
                  e.stopPropagation();
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(ini.id));
                  setDragInit({ groupKey: "initiatives", id: ini.id });
                }}
                onDragOver={(e) => {
                  if (dragInit?.groupKey !== "initiatives") return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverInitId !== ini.id) setDragOverInitId(ini.id);
                }}
                onDragLeave={() => {
                  if (dragOverInitId === ini.id) setDragOverInitId(null);
                }}
                onDrop={(e) => {
                  if (dragInit?.groupKey !== "initiatives") return;
                  e.preventDefault();
                  e.stopPropagation();
                  lepasSeretInit(initiatives, dragInit.id, ini.id);
                }}
                onDragEnd={() => {
                  setDragInit(null);
                  setDragOverInitId(null);
                }}
                style={{
                  padding: "8px 10px",
                  borderRadius: t.radius.md,
                  background: sedangOverIni ? t.accentSoft : t.subtle,
                  border: sedangOverIni ? `1.5px solid ${t.accent}` : `1px solid ${t.border}`,
                  opacity: dragInit?.groupKey === "initiatives" && dragInit.id === ini.id ? 0.45 : 1,
                  transition: "border-color .12s, background .12s, opacity .12s",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {bisaSeretIni && (
                    <span
                      title="Seret untuk ubah urutan initiative"
                      style={{ display: "inline-flex", cursor: "grab", color: t.textMuted, flexShrink: 0 }}
                    >
                      <GripVertical size={13} />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => bisaIni && toggleInitDone(ini)}
                    disabled={!bisaIni}
                    style={{
                      width: 17,
                      height: 17,
                      borderRadius: 4,
                      border: `1.5px solid ${done ? "#16A34A" : t.borderStrong || "#94A3B8"}`,
                      background: done ? "#16A34A" : t.card,
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: bisaIni ? "pointer" : "default",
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
                    <div style={{ fontSize: 10.5, color: t.textMuted, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 3 }}>
                      {bisaIni ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}
                        >
                          <AssigneePicker
                            t={t}
                            members={anggota}
                            value={ini.leader_id ? [String(ini.leader_id)] : []}
                            currentUserId={currentUser?.id}
                            single
                            compact
                            prefix="Leader"
                            placeholder="Leader"
                            onChange={(id) => ubahOrangCepat(ini, { leader_id: id || null })}
                          />
                          <AssigneePicker
                            t={t}
                            members={anggota}
                            value={
                              Array.isArray(ini.assignee_ids) && ini.assignee_ids.length
                                ? ini.assignee_ids
                                : ini.assignee_id ? [String(ini.assignee_id)] : []
                            }
                            currentUserId={currentUser?.id}
                            compact
                            prefix="Assignee"
                            placeholder="Assignee"
                            onChange={(ids) => ubahOrangCepat(ini, { assignee_id: ids[0] || null, assignee_ids: ids })}
                          />
                        </div>
                      ) : (
                        <span>
                          {ini.leader_name ? `Leader ${ini.leader_short || ini.leader_name}` : ""}
                          {ini.leader_name && (ini.assignees?.length || ini.assignee_short || ini.assignee_name) ? " · " : ""}
                          {Array.isArray(ini.assignees) && ini.assignees.length
                            ? ini.assignees.map((a) => a.short || a.name).join(", ")
                            : (ini.assignee_short || ini.assignee_name || "")}
                        </span>
                      )}
                      <span>
                        {ini.due_date ? `Tenggat ${formatTanggalSingkat(ini.due_date)}` : ""}
                        {ini.qty_target ? `${ini.due_date ? " · " : ""}${Number(ini.qty_result) || 0}/${Number(ini.qty_target)} ${ini.unit || ""}` : ""}
                        {initiativesOnly && subs.length > 0 ? ` · ${subs.filter((s) => s.status === "done").length}/${subs.length} subtugas` : ""}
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
                  {bisaIni && (
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => bukaSlideEdit(ini)}
                        title="Edit initiative"
                        style={{
                          border: 0,
                          background: "transparent",
                          color: t.textMuted,
                          cursor: "pointer",
                          padding: 4,
                          borderRadius: 6,
                          display: "inline-flex",
                          alignItems: "center",
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => hapusInit(ini)}
                        title="Hapus initiative"
                        style={{
                          border: 0,
                          background: "transparent",
                          color: t.textMuted,
                          cursor: "pointer",
                          padding: 4,
                          borderRadius: 6,
                          display: "inline-flex",
                          alignItems: "center",
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {bukaIni === ini.id && (
                  <InisiatifDetail
                    t={t}
                    inisiatif={ini}
                    members={anggota}
                    okrWorkspace={okrWorkspace}
                    currentUserId={currentUser?.id}
                    canInteract={bisaIni}
                    onBerubah={muat}
                  />
                )}

                {/* Subtugas 1 level — hanya ditampilkan di drawer detail KR, tidak di card KR */}
                {!initiativesOnly && (
                <div style={{ marginTop: 7, paddingLeft: 24, display: "flex", flexDirection: "column", gap: 5 }}>
                  {subs.map((sub, subIdx) => {
                    const sDone = sub.status === "done";
                    const bisaSub = bisaIni || bolehKelolaItem(sub);
                    const subAssigneeTeks = Array.isArray(sub.assignees) && sub.assignees.length
                      ? sub.assignees.map((a) => a.short || a.name).join(", ")
                      : (sub.assignee_short || sub.assignee_name || "");
                    const bisaSeretSub = bisaSub && subs.length > 1;
                    const sedangOverSub = dragInit?.groupKey === ini.id && dragOverInitId === sub.id && dragInit.id !== sub.id;
                    return (
                      <div
                        key={sub.id}
                        draggable={bisaSeretSub}
                        onDragStart={(e) => {
                          if (!bisaSeretSub) return;
                          e.stopPropagation();
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(sub.id));
                          setDragInit({ groupKey: ini.id, id: sub.id });
                        }}
                        onDragOver={(e) => {
                          if (dragInit?.groupKey !== ini.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverInitId !== sub.id) setDragOverInitId(sub.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverInitId === sub.id) setDragOverInitId(null);
                        }}
                        onDrop={(e) => {
                          if (dragInit?.groupKey !== ini.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          lepasSeretInit(subs, dragInit.id, sub.id);
                        }}
                        onDragEnd={() => {
                          setDragInit(null);
                          setDragOverInitId(null);
                        }}
                        style={{
                          display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap",
                          padding: "2px 4px", borderRadius: 6,
                          background: sedangOverSub ? t.accentSoft : "transparent",
                          borderTop: sedangOverSub ? `2px solid ${t.accent}` : "2px solid transparent",
                          opacity: dragInit?.groupKey === ini.id && dragInit.id === sub.id ? 0.45 : 1,
                        }}
                      >
                        {bisaSeretSub && (
                          <span
                            title="Seret untuk ubah urutan subtugas"
                            style={{ display: "inline-flex", cursor: "grab", color: t.textMuted, flexShrink: 0 }}
                          >
                            <GripVertical size={12} />
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => bisaSub && toggleInitDone(sub)}
                          disabled={!bisaSub}
                          style={{
                            width: 15,
                            height: 15,
                            borderRadius: 4,
                            border: `1.5px solid ${sDone ? "#16A34A" : t.borderStrong || "#94A3B8"}`,
                            background: sDone ? "#16A34A" : t.card,
                            color: "#fff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: bisaSub ? "pointer" : "default",
                            flexShrink: 0,
                          }}
                        >
                          {sDone && <Check size={10} strokeWidth={3} />}
                        </button>
                        <span
                          style={{ flex: 1, fontSize: 12, color: sDone ? t.textMuted : t.text, textDecoration: sDone ? "line-through" : "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}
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
                          {!bisaSub && (
                            <span style={{ fontSize: 10.5, color: t.textMuted, whiteSpace: "nowrap" }}>
                              {sub.leader_short || sub.leader_name ? `Leader ${sub.leader_short || sub.leader_name}` : ""}
                              {(sub.leader_short || sub.leader_name) && subAssigneeTeks ? " · " : ""}
                              {subAssigneeTeks || (!(sub.leader_short || sub.leader_name) ? "tanpa assignee" : "")}
                            </span>
                          )}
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
                        {bisaSub && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}
                          >
                            <AssigneePicker
                              t={t}
                              members={anggota}
                              value={sub.leader_id ? [String(sub.leader_id)] : []}
                              currentUserId={currentUser?.id}
                              single
                              compact
                              prefix="Leader"
                              placeholder="Leader"
                              onChange={(id) => ubahOrangCepat(sub, { leader_id: id || null })}
                            />
                            <AssigneePicker
                              t={t}
                              members={anggota}
                              value={
                                Array.isArray(sub.assignee_ids) && sub.assignee_ids.length
                                  ? sub.assignee_ids
                                  : sub.assignee_id ? [String(sub.assignee_id)] : []
                              }
                              currentUserId={currentUser?.id}
                              compact
                              prefix="Assignee"
                              placeholder="Assignee"
                              onChange={(ids) => ubahOrangCepat(sub, { assignee_id: ids[0] || null, assignee_ids: ids })}
                            />
                          </div>
                        )}
                        {bisaSub && (
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
                            <button
                              type="button"
                              onClick={() => bukaSlideEdit(sub, ini)}
                              title="Edit subtugas"
                              style={{
                                border: 0,
                                background: "transparent",
                                color: t.textMuted,
                                cursor: "pointer",
                                padding: 3,
                                borderRadius: 5,
                                display: "inline-flex",
                                alignItems: "center",
                              }}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => hapusInit(sub)}
                              title="Hapus subtugas"
                              style={{
                                border: 0,
                                background: "transparent",
                                color: t.textMuted,
                                cursor: "pointer",
                                padding: 3,
                                borderRadius: 5,
                                display: "inline-flex",
                                alignItems: "center",
                              }}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        )}
                        {bukaSub === sub.id && (
                          <div style={{ paddingLeft: 21, flexBasis: "100%" }}>
                            <InisiatifDetail t={t} inisiatif={sub} members={anggota} okrWorkspace={okrWorkspace} currentUserId={currentUser?.id} canInteract={bisaSub} onBerubah={muat} />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {bisaIni && (
                    <div style={{ marginTop: 2 }}>
                      <button
                        type="button"
                        onClick={() => bukaSlideSubtugas(ini)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "4px 9px",
                          borderRadius: t.radius.sm,
                          border: `1px dashed ${t.borderStrong || t.border}`,
                          background: "transparent",
                          color: t.accent,
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                          fontFamily: t.font,
                        }}
                      >
                        <Plus size={12} /> Tambah Subtugas
                      </button>
                    </div>
                  )}
                </div>
                )}
              </div>
            );
          })}

          {!loading && initiatives.length === 0 && (
            <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada initiative pada KR ini.</div>
          )}
        </div>
      </div>

      {/* SLIDE-OVER KANAN: TAMBAH / EDIT INITIATIVE / SUBTUGAS */}
      <TDrawer
        t={t}
        open={Boolean(slideTambah)}
        onClose={() => !savingSlide && setSlideTambah(null)}
        zIndex={95}
        width={460}
        title={
          slideTambah?.mode === "edit_subtugas"
            ? "Edit Subtugas"
            : slideTambah?.mode === "edit_initiative"
              ? "Edit Initiative"
              : slideTambah?.mode === "subtugas"
                ? "Tambah Subtugas"
                : "Tambah Initiative"
        }
        subtitle={
          slideTambah?.mode === "subtugas" || slideTambah?.mode === "edit_subtugas"
            ? `Subtugas dari "${slideTambah?.parentIni?.title || ""}"`
            : `KR · ${kr?.name || ""}`
        }
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <TButton
              t={t}
              size="sm"
              type="button"
              variant="default"
              disabled={savingSlide}
              onClick={() => setSlideTambah(null)}
            >
              Batal
            </TButton>
            <TButton
              t={t}
              size="sm"
              type="button"
              variant="primary"
              disabled={savingSlide || !slideForm.title.trim()}
              onClick={simpanSlideTambah}
              style={{ boxShadow: "none" }}
            >
              {savingSlide
                ? "Menyimpan…"
                : slideTambah?.editingItem
                  ? "Simpan Perubahan"
                  : slideTambah?.mode === "subtugas"
                    ? "Simpan Subtugas"
                    : "Simpan Initiative"}
            </TButton>
          </div>
        }
      >
        <form onSubmit={simpanSlideTambah} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Judul {slideTambah?.mode === "subtugas" || slideTambah?.mode === "edit_subtugas" ? "Subtugas" : "Initiative"} *
            </label>
            <TInput
              t={t}
              autoFocus
              value={slideForm.title}
              onChange={(e) => setSlideForm((p) => ({ ...p, title: e.target.value }))}
              placeholder={
                slideTambah?.mode === "subtugas" || slideTambah?.mode === "edit_subtugas"
                  ? "Tulis rincian subtugas…"
                  : "Tulis nama initiative…"
              }
            />
          </div>

          {(okrWorkspace?.lists || []).length > 0 && (
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                <FolderKanban size={13} color={t.accent} />
                Masuk ke List ({okrWorkspace?.workspace?.name || "Workspace OKR"})
              </label>
              <TSelect
                t={t}
                value={slideForm.pm_list_id}
                onChange={(e) => setSlideForm((p) => ({ ...p, pm_list_id: e.target.value }))}
              >
                {renderWorkspaceListOptions()}
              </TSelect>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Leader
              </label>
              <AssigneePicker
                t={t}
                members={anggota}
                value={slideForm.leader_id ? [slideForm.leader_id] : []}
                currentUserId={currentUser?.id}
                single
                onChange={(id) => setSlideForm((p) => ({ ...p, leader_id: id }))}
                placeholder="Pilih Leader…"
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Prioritas
              </label>
              <TSelect
                t={t}
                value={slideForm.priority}
                onChange={(e) => setSlideForm((p) => ({ ...p, priority: e.target.value }))}
              >
                <option value="low">Rendah</option>
                <option value="medium">Sedang</option>
                <option value="high">Tinggi</option>
                <option value="urgent">Mendesak</option>
              </TSelect>
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Assignee ({slideForm.assignee_ids.length} dipilih)
            </label>
            <AssigneePicker
              t={t}
              members={anggota}
              value={slideForm.assignee_ids}
              currentUserId={currentUser?.id}
              onChange={(ids) => setSlideForm((p) => ({ ...p, assignee_ids: ids }))}
              placeholder="Pilih Assignee…"
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Tanggal Mulai
              </label>
              <DatePicker value={slideForm.start_date} onChange={(v) => setSlideForm((p) => ({ ...p, start_date: v }))} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Tenggat
              </label>
              <DatePicker value={slideForm.due_date} onChange={(v) => setSlideForm((p) => ({ ...p, due_date: v }))} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <div>
              <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Target
              </label>
              <TInput
                t={t}
                type="number"
                value={slideForm.qty_target}
                onChange={(e) => setSlideForm((p) => ({ ...p, qty_target: e.target.value }))}
                placeholder="0"
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Realisasi
              </label>
              <TInput
                t={t}
                type="number"
                value={slideForm.qty_result}
                onChange={(e) => setSlideForm((p) => ({ ...p, qty_result: e.target.value }))}
                placeholder="0"
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
                Satuan
              </label>
              <TInput
                t={t}
                value={slideForm.unit}
                onChange={(e) => setSlideForm((p) => ({ ...p, unit: e.target.value }))}
                placeholder="mis. peserta"
              />
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 4 }}>
              Deskripsi (opsional)
            </label>
            <TTextarea
              t={t}
              rows={3}
              value={slideForm.description}
              onChange={(e) => setSlideForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Catatan tambahan atau langkah kerja…"
            />
          </div>

          {/* Seksi Subtugas saat mengedit Initiative */}
          {slideTambah?.mode === "edit_initiative" && slideTambah.editingItem?.id && (() => {
            const liveParent =
              initiatives.find((x) => String(x.id) === String(slideTambah.editingItem.id)) ||
              slideTambah.editingItem;
            const drawerSubs = Array.isArray(liveParent?.subtasks) ? liveParent.subtasks : [];
            return (
              <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: t.text }}>
                    Subtugas ({drawerSubs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => bukaSlideSubtugas(liveParent)}
                    style={{
                      border: 0,
                      background: "transparent",
                      color: t.accent,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                      padding: 0,
                      fontFamily: t.font,
                    }}
                  >
                    + Form lengkap
                  </button>
                </div>

                {drawerSubs.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    {drawerSubs.map((sub) => {
                      const sDone = sub.status === "done";
                      return (
                        <div
                          key={sub.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 7,
                            padding: "6px 8px",
                            borderRadius: t.radius.sm,
                            background: t.subtle,
                            border: `1px solid ${t.border}`,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => toggleInitDone(sub)}
                            style={{
                              width: 15,
                              height: 15,
                              borderRadius: 4,
                              border: `1.5px solid ${sDone ? "#16A34A" : t.borderStrong || "#94A3B8"}`,
                              background: sDone ? "#16A34A" : t.card,
                              color: "#fff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer",
                              flexShrink: 0,
                            }}
                          >
                            {sDone && <Check size={10} strokeWidth={3} />}
                          </button>
                          <span
                            onClick={() => bukaSlideEdit(sub, liveParent)}
                            title="Klik untuk edit judul & detail subtugas"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: 12,
                              color: sDone ? t.textMuted : t.text,
                              textDecoration: sDone ? "line-through" : "none",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              cursor: "pointer",
                            }}
                          >
                            {sub.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => bukaSlideEdit(sub, liveParent)}
                            title="Edit subtugas"
                            style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 3, display: "inline-flex" }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => hapusInit(sub)}
                            title="Hapus subtugas"
                            style={{ border: 0, background: "transparent", color: t.textMuted, cursor: "pointer", padding: 3, display: "inline-flex" }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: "flex", gap: 6 }}>
                  <TInput
                    t={t}
                    value={quickSubTitle}
                    onChange={(e) => setQuickSubTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        tambahSubtugasCepatDalamDrawer(liveParent);
                      }
                    }}
                    placeholder="Tambah subtugas cepat…"
                    style={{ height: 32, fontSize: 12 }}
                  />
                  <TButton
                    t={t}
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={addingQuickSub || !quickSubTitle.trim()}
                    onClick={() => tambahSubtugasCepatDalamDrawer(liveParent)}
                  >
                    <Plus size={13} /> {addingQuickSub ? "…" : "Tambah"}
                  </TButton>
                </div>
              </div>
            );
          })()}
        </form>
      </TDrawer>

      {/* 3. RIWAYAT PERUBAHAN */}
      {(!initiativesOnly || showHistory) && (
      <div style={{ borderTop: `1px solid ${t.border}`, paddingTop: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: t.text, marginBottom: 8 }}>
          <History size={14} color={t.accent} />
          <span>Riwayat Perubahan</span>
          {!loading && (
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                padding: "1px 7px",
                borderRadius: 99,
                background: t.subtle,
                border: `1px solid ${t.border}`,
                color: t.textSecondary,
              }}
            >
              {history.length}
            </span>
          )}
        </div>
        {loading ? (
          <div style={{ fontSize: 12, color: t.textMuted }}>Memuat riwayat…</div>
        ) : history.length === 0 ? (
          <div style={{ fontSize: 12, color: t.textMuted }}>Belum ada riwayat perubahan pada KR ini.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
            {history.map((h) => {
              const labelJenis =
                h.entity_type === "initiative"
                  ? "Initiative"
                  : h.entity_type === "subtugas"
                  ? "Subtugas"
                  : "Key Result";
              return (
                <div key={h.id} style={{ padding: "7px 10px", borderRadius: t.radius.sm, background: t.card, border: `1px solid ${t.border}`, fontSize: 11.5 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 2 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 99, background: t.accentSoft, color: t.accent }}>
                      {labelJenis}
                    </span>
                    <span style={{ fontSize: 10.5, color: t.textMuted }}>
                      {h.actor_short || h.actor_name || "Sistem"} · {formatWaktuWIB(h.created_at)}
                    </span>
                  </div>
                  <div style={{ color: t.text, lineHeight: 1.4 }}>{h.summary}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
