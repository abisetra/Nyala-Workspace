/**
 * OKR Monitoring: daftar objective & key result dengan aksi edit di panel kanan
 * (drawer), seragam dengan halaman workspace.
 */
import React, { useEffect, useMemo, useState } from "react";
import { ChevronRight, ChevronDown, ListChecks, Circle, CheckCircle2, Pencil, Trash2, Target, Plus, LayoutGrid, Table2, Search, RotateCcw, GripVertical } from "lucide-react";
import { TCard, TProgress, TEmpty, TAvatar, TAvatarList, TButton, TIconButton, TDrawer, TNumberInput, TInput, TTextarea, TSelect } from "./kit.jsx";
import { api } from "../api.js";
import { ambilTujuan, hapusTujuan, KUNCI_KR, EVENT_TUJUAN } from "../lib/notif.js";
import { monitoringMeta, persenKr, URUTAN_MONITORING, TIPE_OKR, tipeNormal, tipeAdaCapping, daftarChecklist, ringkasChecklist, hariBerjalan, tanggalSelesai, ringkasNilai, krTidakBerlaku, krBerlaku, LABEL_NA } from "./monitoring.js";
import { showError, showSuccess, showConfirm } from "../utils/alert.js";
import { formatPersen } from "../lib/rupiah.js";
import { isAssignedKr, canInteractKr, isDireksiUser, isVpUser } from "../lib/okrRules.js";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { AssigneePicker } from "../components/AssigneePicker.jsx";
import { DatePicker } from "../components/DatePicker.jsx";
import { KrExtrasSection } from "../components/KrExtrasSection.jsx";

const labelPeriode = (p) => {
  if (!p) return "Belum ada periode aktif";
  const nama = String(p.name || "");
  return nama.includes(String(p.year)) ? nama : `${nama} ${p.year || ""}`.trim();
};

const krPct = (kr) => persenKr(kr);

/** Hitung laju waktu periode berjalan (0..100%). */
function hitungLajuWaktu(period) {
  if (!period?.start_date || !period?.due_date) return 0;
  const start = new Date(String(period.start_date).slice(0, 10) + "T00:00:00Z").getTime();
  const end = new Date(String(period.due_date).slice(0, 10) + "T23:59:59Z").getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const now = Date.now() + 7 * 3600 * 1000;
  if (now <= start) return 0;
  if (now >= end) return 100;
  return Math.round(((now - start) / (end - start)) * 100);
}

/** Ring/Donut SVG untuk Summary Banner OKR. */
function RingPersen({ t, value = 0, size = 56, stroke = 6 }) {
  const pct = Math.min(100, Math.max(0, Number(value) || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  const track = t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)", display: "block" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={pct >= 95 ? "#16A34A" : t.accent}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          fontWeight: 800,
          color: t.text,
        }}
      >
        {Math.round(Number(value) || 0)}%
      </div>
    </div>
  );
}

/** Hitung posisi pembatas Target Week 2 (hanya untuk OKR Bulanan yang punya qty_target_w2 > 0). */
function infoTargetW2(kr, tahunan) {
  if (tahunan) return null;
  const targetW2 = Number(kr?.qty_target_w2 || 0);
  const target = Number(kr?.qty_target || 0);
  if (!(targetW2 > 0) || !(target > 0)) return null;
  const w2Pct = Math.min(100, Math.max(0, (targetW2 / target) * 100));
  const result = Number(kr?.qty_result || 0);
  return {
    targetW2,
    w2Pct,
    diBawahW2: result < targetW2,
  };
}

/** Progress bar dengan pembatas vertikal persentase Target Week 2 (W2). */
function ProgressDenganW2({ t, value = 0, w2Info = null, width = 96, height = 6 }) {
  const pct = Math.min(100, Math.max(0, Number(value) || 0));
  const fillColor = pct >= 100 ? (t.success || "#16A34A") : w2Info?.diBawahW2 ? "#D97706" : t.accent;
  const trackBg = t.mode === "dark" ? "rgba(255,255,255,0.12)" : "#E5E7EB";
  return (
    <div
      title={
        w2Info
          ? `Capaian ${pct.toFixed(1)}% · Target W2: ${w2Info.targetW2} (${w2Info.w2Pct.toFixed(0)}%)`
          : `Capaian ${pct.toFixed(1)}%`
      }
      style={{
        position: "relative",
        width,
        height,
        borderRadius: 999,
        background: trackBg,
        overflow: "visible",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: 999,
          background: fillColor,
          transition: "width .2s ease",
        }}
      />
      {w2Info && (
        <span
          aria-label={`Pembatas Target W2 ${w2Info.w2Pct.toFixed(0)}%`}
          style={{
            position: "absolute",
            left: `${w2Info.w2Pct}%`,
            top: -3,
            bottom: -3,
            width: 2,
            borderRadius: 2,
            background: w2Info.diBawahW2 ? "#D97706" : "#059669",
            boxShadow: `0 0 0 1px ${t.card}`,
            transform: "translateX(-1px)",
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}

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
  const [bukaIniKr, setBukaIniKr] = useState({});
  const [members, setMembers] = useState([]);

  const [lingkup, setLingkup] = useState("saya"); // "semua" | "saya"
  const [tampilan, setTampilan] = useState("kartu"); // "kartu" | "tabel"
  const [cari, setCari] = useState("");
  const [filterLeader, setFilterLeader] = useState("");
  const [filterAssignees, setFilterAssignees] = useState([]);
  const [filterStatus, setFilterStatus] = useState("all");
  const [reordering, setReordering] = useState(false);
  const [dragState, setDragState] = useState(null); // { type: 'objective'|'kr', groupKey, id }
  const [dragOverId, setDragOverId] = useState(null);

  const lepasSeretUrutan = async (entity, daftar, fromId, toId) => {
    setDragState(null);
    setDragOverId(null);
    if (reordering || !fromId || !toId || String(fromId) === String(toId)) return;
    const fromIdx = daftar.findIndex((x) => String(x.id) === String(fromId));
    const toIdx = daftar.findIndex((x) => String(x.id) === String(toId));
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const next = [...daftar];
    const [dipindah] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, dipindah);
    try {
      setReordering(true);
      await api.reorderOkr(entity, next.map((x) => x.id));
      await onReload?.();
    } catch (err) {
      showError("Gagal mengubah urutan: " + err.message);
    } finally {
      setReordering(false);
    }
  };

  const [drawer, setDrawer] = useState(null);
  const [sorotKr, setSorotKr] = useState(null);
  // Dari notifikasi "Key Result ditugaskan" / mention: buka objective-nya, gulir ke KR,
  // dan sorot sebentar supaya mata langsung menemukannya (termasuk saat sudah di halaman OKR).
  useEffect(() => {
    let gulir = null;
    let hapus = null;
    const cekTujuanKr = () => {
      const id = ambilTujuan(KUNCI_KR);
      if (!id) return;
      const peta = krsByObjective || {};
      const objId = Object.keys(peta).find((k) =>
        (peta[k] || []).some((kr) => String(kr.id) === String(id))
      );
      if (!objId) return;
      hapusTujuan(KUNCI_KR);
      setLingkup("semua");
      setBuka((prev) => ({ ...prev, [objId]: true }));
      setSorotKr(id);
      if (gulir) clearTimeout(gulir);
      if (hapus) clearTimeout(hapus);
      gulir = setTimeout(() => {
        const el = document.getElementById("kr-" + id);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 350);
      hapus = setTimeout(() => setSorotKr(null), 5000);
    };
    cekTujuanKr();
    window.addEventListener(EVENT_TUJUAN, cekTujuanKr);
    return () => {
      window.removeEventListener(EVENT_TUJUAN, cekTujuanKr);
      if (gulir) clearTimeout(gulir);
      if (hapus) clearTimeout(hapus);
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

  /** KR yang melibatkan pengguna: sebagai leader atau assignee (via okrRules). */
  const krMilikSaya = (kr) => isAssignedKr(kr, currentUser);

  const lajuWaktu = useMemo(() => hitungLajuWaktu(period), [period]);

  /** Daftar leader & assignee unik dari seluruh KR (untuk AssigneePicker filter). */
  const leaderMembers = useMemo(() => {
    const map = new Map();
    semuaKr.forEach((kr) => {
      if (kr.leader_id) {
        const sid = String(kr.leader_id);
        const m = namaMember[sid];
        map.set(
          sid,
          m || { id: sid, name: kr.leader_name || sid, short: kr.leader_short || kr.leader_name || sid }
        );
      }
    });
    return [...map.values()].sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"));
  }, [semuaKr, namaMember]);

  const assigneeMembers = useMemo(() => {
    const map = new Map();
    semuaKr.forEach((kr) => {
      const ids = String(kr.assignee_ids || kr.assignee_id || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const names = String(kr.assignee_names || "")
        .split(",")
        .map((x) => x.trim());
      ids.forEach((id, idx) => {
        const sid = String(id);
        const m = namaMember[sid];
        map.set(sid, m || { id: sid, name: names[idx] || sid, short: names[idx] || sid });
      });
    });
    return [...map.values()].sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"));
  }, [semuaKr, namaMember]);

  const statusOptions = useMemo(() => {
    const opts = [
      { value: "all", label: "Semua status" },
      { value: "problem", label: "Problem" },
      { value: "on track", label: "On track" },
      { value: "kick off", label: "Kick off" },
      { value: "tertinggal", label: "Tertinggal" },
      { value: "behind_pace", label: "Tertinggal dari laju" },
      { value: "achieved", label: "Tercapai ≥ 100%" },
    ];
    if (!tahunan) {
      opts.splice(5, 0, { value: "below_w2", label: "Di bawah Target W2" });
    }
    return opts;
  }, [tahunan]);

  const adaFilterAktif =
    Boolean(cari.trim()) ||
    Boolean(filterLeader) ||
    filterAssignees.length > 0 ||
    filterStatus !== "all";

  const krsTampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const objMap = {};
    objectives.forEach((o) => { objMap[o.id] = o; });

    const hasil = {};
    Object.entries(krsByObjective).forEach(([oid, daftar]) => {
      const objName = String(objMap[oid]?.name || "").toLowerCase();
      const cocok = (daftar || []).filter((kr) => {
        if (lingkup === "saya" && !krMilikSaya(kr)) return false;
        if (q) {
          const krName = String(kr.name || "").toLowerCase();
          if (!krName.includes(q) && !objName.includes(q)) return false;
        }
        if (filterLeader && String(kr.leader_id || "") !== String(filterLeader)) return false;
        if (filterAssignees.length > 0) {
          const ids = String(kr.assignee_ids || kr.assignee_id || "")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);
          if (!filterAssignees.some((aid) => ids.includes(String(aid)))) return false;
        }
        if (filterStatus !== "all") {
          const mon = String(kr.monitoring || "kick off").toLowerCase();
          const p = krPct(kr);
          if (filterStatus === "below_w2") {
            const w2 = infoTargetW2(kr, tahunan);
            if (!w2?.diBawahW2) return false;
          } else if (filterStatus === "behind_pace") {
            if (krTidakBerlaku(kr) || !(lajuWaktu > 0 && p < lajuWaktu)) return false;
          } else if (filterStatus === "achieved") {
            if (krTidakBerlaku(kr) || p < 100) return false;
          } else if (mon !== filterStatus) {
            return false;
          }
        }
        return true;
      });
      if (cocok.length) hasil[oid] = cocok;
    });
    return hasil;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [krsByObjective, objectives, lingkup, cari, filterLeader, filterAssignees, filterStatus, tahunan, lajuWaktu, currentUser?.id]);

  const objectivesTampil = useMemo(
    () => objectives.filter((o) => (krsTampil[o.id] || []).length > 0),
    [objectives, krsTampil]
  );

  const semuaKrTampil = useMemo(
    () => objectivesTampil.flatMap((o) => krsTampil[o.id] || []),
    [objectivesTampil, krsTampil]
  );

  /** Progres objective: seluruh KR, atau hanya KR milik pengguna. KR N/A dilewati. */
  const persenObjective = (o) => {
    if (lingkup === "semua") return objectivePct(o.id);
    const daftar = krBerlaku(krsTampil[o.id] || []);
    if (!daftar.length) return 0;
    const total = daftar.reduce((n, kr) => n + krPct(kr), 0);
    return Math.round((total / daftar.length) * 100) / 100;
  };

  /** Pembanding: rata-rata berbobot, ditampilkan di kanan angka utama. */
  const persenObjectiveBerbobot = (o) => {
    const daftar = krBerlaku(lingkup === "semua" ? (krsByObjective[o.id] || []) : (krsTampil[o.id] || []));
    if (!daftar.length) return 0;
    const bobot = daftar.reduce((n, kr) => n + (Number(kr.bobot) || 1), 0);
    const skor = daftar.reduce((n, kr) => n + krPct(kr) * (Number(kr.bobot) || 1), 0);
    return bobot ? Math.round((skor / bobot) * 100) / 100 : 0;
  };

  /** Objective N/A: semua KR yang tampil bertarget 0. */
  const objectiveNa = (o) => {
    const daftar = lingkup === "semua" ? (krsByObjective[o.id] || []) : (krsTampil[o.id] || []);
    return daftar.length > 0 && krBerlaku(daftar).length === 0;
  };

  /**
   * Admin/helpdesk/HR atau pemegang izin hasil plotting Level & Hak Akses
   * (okr_monthly.edit / master_okr.edit / monitoring.edit) boleh mengedit semua KR;
   * selain itu hanya leader KR.
   */
  const objById = useMemo(() => {
    const map = {};
    objectives.forEach((o) => { map[o.id] = o; });
    return map;
  }, [objectives]);

  // Admin/helpdesk/HR, Direksi, dan VP boleh mengedit seluruh OKR di OKR Monitoring.
  // Direksi & Admin/helpdesk/HR juga boleh mengubah detail struktural (seperti Master OKR)
  // langsung dari OKR Monitoring. Pengguna lain hanya KR yang dia pimpin sebagai leader.
  const isHr = !!(currentUser?.is_admin || currentUser?.role === "helpdesk" || Number(currentUser?.is_hr) === 1);
  const isDireksi = isDireksiUser(currentUser);
  const isVp = isVpUser(currentUser);
  const bolehEditMaster = isDireksi || isHr;
  const bolehEditObjective = () => isHr || isDireksi || isVp;
  const bolehEditKr = (kr) => {
    if (isHr || isDireksi || isVp) return true;
    return String(kr.leader_id || "") === String(currentUser?.id || "");
  };
  // User biasa yang di-assign ke KR (atau leader / VP / Direksi / HR) boleh membuka drawer KR
  // untuk melihat detail, check-in mingguan, menambah initiative/subtugas, dan riwayat.
  const bolehAksesKr = (kr) => canInteractKr(kr, currentUser, objById[kr.objective_id], namaMember);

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
      qty_target_w2: kr.qty_target_w2 ?? 0,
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

        // Direksi & Admin/HR/Helpdesk dapat mengubah seluruh detail struktural
        // (seperti di Master OKR) langsung dari OKR Monitoring.
        // VP & Leader mengirim nilai hasil/item dan catatan.
        const kirim = { catatan: form.catatan || null };
        if (bolehEditMaster) {
          kirim.name = form.name;
          kirim.tipe_okr = tipe;
          kirim.capping_point = form.capping_point || "unlimited";
          kirim.durasi_hari = durasi;
          kirim.bobot = Number(form.bobot) || 1;
          kirim.qty_target = qty_target;
          if (!tahunan) kirim.qty_target_w2 = Number(form.qty_target_w2) || 0;
          kirim.start_date = form.start_date || null;
          kirim.due_date = form.due_date || null;
          kirim.leader_id = form.leader_id || null;
          kirim.assignee_ids = Array.isArray(form.assignee_ids) ? form.assignee_ids : [];
          kirim.monitoring = form.monitoring || "on track";
        }
        if (tipe === "waktu") {
          const realisasi = Number(form.qty_result) || 0;
          if (!bolehEditMaster && realisasi <= 0) {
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
        const objPayload = {
          name: form.name,
          description: form.description,
        };
        if (bolehEditMaster) {
          objPayload.leader_id = form.leader_id || null;
          objPayload.assignee_ids = Array.isArray(form.assignee_ids) ? form.assignee_ids : [];
          objPayload.bobot = Number(form.bobot) || 1;
          objPayload.qty_target = Number(form.qty_target) || 0;
          objPayload.qty_result = Number(form.qty_result) || 0;
        }
        await apiKr.updateObjective(drawer.data.id, objPayload);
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
    <div style={{ padding: "20px 24px 48px", overflowY: "auto" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: t.text }}>
            OKR Monitoring
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: t.textSecondary }}>
            {`Periode ${labelPeriode(period)}`} · {objectivesTampil.length} objective · {semuaKrTampil.length} key result
          </p>
        </div>

        {/* switch tampilan: Kartu / Tabel */}
        <div style={{
          display: "inline-flex", padding: 3, gap: 2, borderRadius: 999,
          background: t.subtle, border: `1px solid ${t.border}`, flex: "none",
        }}>
          {[
            { id: "kartu", label: "Kartu", icon: LayoutGrid },
            { id: "tabel", label: "Tabel", icon: Table2 },
          ].map((opsi) => {
            const aktif = tampilan === opsi.id;
            const Icon = opsi.icon;
            return (
              <button
                key={opsi.id}
                onClick={() => setTampilan(opsi.id)}
                aria-pressed={aktif}
                style={{
                  height: 30, padding: "0 12px", borderRadius: 999, cursor: "pointer",
                  border: 0, fontFamily: t.font, fontSize: 12, fontWeight: 700,
                  display: "inline-flex", alignItems: "center", gap: 5,
                  background: aktif ? t.card : "transparent",
                  color: aktif ? t.accent : t.textSecondary,
                  boxShadow: aktif ? "0 1px 2px rgba(16,24,40,.10)" : "none",
                  transition: "background .15s ease, color .15s ease",
                }}>
                <Icon size={13} /> {opsi.label}
              </button>
            );
          })}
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

      {/* SUMMARY BANNER (Ring Chart + 5 Metrik Utama ala NyalaKerja) */}
      {(() => {
        // KR N/A (target 0) tidak ikut skor maupun bobot.
        const krAktifTampil = krBerlaku(semuaKrTampil);
        const totalBobot = krAktifTampil.reduce((s, kr) => s + (Number(kr.bobot) || 1), 0);
        const totalSkor = krAktifTampil.reduce((s, kr) => s + krPct(kr) * (Number(kr.bobot) || 1), 0);
        const skorPerusahaan = totalBobot > 0 ? Math.round((totalSkor / totalBobot) * 100) / 100 : 0;
        const onTrackCount = semuaKrTampil.filter((kr) => String(kr.monitoring || "").toLowerCase() === "on track").length;
        const problemCount = semuaKrTampil.filter((kr) => String(kr.monitoring || "").toLowerCase() === "problem").length;
        const behindPaceCount = lajuWaktu > 0 ? krAktifTampil.filter((kr) => krPct(kr) < lajuWaktu).length : 0;
        const initTotal = semuaKrTampil.reduce((s, kr) => s + Number(kr.initiatives_total || 0), 0);
        const initDone = semuaKrTampil.reduce((s, kr) => s + Number(kr.initiatives_done || 0), 0);
        const semuaTerbuka = objectivesTampil.length > 0 && objectivesTampil.every((o) => buka[o.id] !== false);

        return (
          <>
            <TCard t={t} style={{ marginTop: 14, padding: "14px 18px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <RingPersen t={t} value={skorPerusahaan} size={56} stroke={6} />
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: t.textMuted }}>
                      {lingkup === "saya" ? "Total skor OKR Anda" : "Total skor perusahaan"}
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: t.text, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
                      {formatPersen(skorPerusahaan)}
                    </div>
                    {lajuWaktu > 0 && (
                      <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>
                        Laju waktu periode: <strong style={{ color: t.textSecondary }}>{lajuWaktu}%</strong>
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 14, flex: "1 1 420px" }}>
                  <div style={{ borderLeft: `1px solid ${t.border}`, paddingLeft: 14 }}>
                    <div style={{ fontSize: 11, color: t.textMuted }}>Objective</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: t.text, marginTop: 2 }}>{objectivesTampil.length}</div>
                  </div>
                  <div style={{ borderLeft: `1px solid ${t.border}`, paddingLeft: 14 }}>
                    <div style={{ fontSize: 11, color: t.textMuted }}>Key Result</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: t.text, marginTop: 2 }}>{semuaKrTampil.length}</div>
                  </div>
                  <div style={{ borderLeft: `1px solid ${t.border}`, paddingLeft: 14 }}>
                    <div style={{ fontSize: 11, color: t.textMuted }}>On track · Problem</div>
                    <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>
                      <span style={{ color: "#16A34A" }}>{onTrackCount}</span>
                      <span style={{ color: t.textMuted, margin: "0 4px" }}>·</span>
                      <span style={{ color: "#DC2626" }}>{problemCount}</span>
                    </div>
                  </div>
                  <div style={{ borderLeft: `1px solid ${t.border}`, paddingLeft: 14 }}>
                    <div style={{ fontSize: 11, color: t.textMuted }}>Tertinggal laju</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: behindPaceCount > 0 ? "#D97706" : t.text, marginTop: 2 }}>
                      {behindPaceCount}
                    </div>
                  </div>
                  <div style={{ borderLeft: `1px solid ${t.border}`, paddingLeft: 14 }}>
                    <div style={{ fontSize: 11, color: t.textMuted }}>Initiatives selesai</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: initTotal > 0 && initDone === initTotal ? "#16A34A" : t.text, marginTop: 2 }}>
                      {initDone}/{initTotal}
                    </div>
                  </div>
                </div>
              </div>
            </TCard>

            {/* FILTER BAR */}
            <TCard t={t} style={{ margin: "12px 0 14px", padding: "10px 14px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ position: "relative", flex: "1 1 200px", minWidth: 180 }}>
                <Search
                  size={14}
                  color={t.textMuted}
                  style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
                />
                <TInput
                  t={t}
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari objective atau key result…"
                  style={{ paddingLeft: 32 }}
                />
              </div>

              <AssigneePicker
                t={t}
                members={leaderMembers}
                value={filterLeader ? [filterLeader] : []}
                currentUserId={currentUser?.id}
                single
                compact
                highlight
                prefix="Leader"
                placeholder="Semua leader"
                onChange={(id) => setFilterLeader(id || "")}
              />

              <AssigneePicker
                t={t}
                members={assigneeMembers}
                value={filterAssignees}
                currentUserId={currentUser?.id}
                compact
                highlight
                prefix="Assignee"
                placeholder="Semua assignee"
                onChange={(ids) => setFilterAssignees(Array.isArray(ids) ? ids : [])}
              />

              <div style={{ minWidth: 165 }}>
                <FormDropdown
                  value={filterStatus}
                  onChange={setFilterStatus}
                  placeholder="Semua status"
                  options={statusOptions}
                />
              </div>

              {tampilan === "kartu" && objectivesTampil.length > 0 && (
                <TButton
                  t={t}
                  size="sm"
                  variant="default"
                  onClick={() => {
                    const next = {};
                    objectivesTampil.forEach((o) => { next[o.id] = !semuaTerbuka; });
                    setBuka(next);
                  }}
                >
                  {semuaTerbuka ? "Tutup semua" : "Buka semua"}
                </TButton>
              )}

              {adaFilterAktif && (
                <TButton
                  t={t}
                  size="sm"
                  variant="default"
                  onClick={() => {
                    setCari("");
                    setFilterLeader("");
                    setFilterAssignees([]);
                    setFilterStatus("all");
                  }}
                >
                  <RotateCcw size={13} /> Reset
                </TButton>
              )}
            </TCard>
          </>
        );
      })()}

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

      {tampilan === "tabel" && objectivesTampil.length > 0 ? (
        <TCard t={t} style={{ overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: t.subtle, borderBottom: `1px solid ${t.border}`, textAlign: "left" }}>
                  <th style={{ padding: "10px 12px", fontSize: 11, fontWeight: 700, color: t.textMuted, minWidth: 230 }}>KEY RESULT</th>
                  <th style={{ padding: "10px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, minWidth: 110 }}>LEADER</th>
                  <th style={{ padding: "10px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted }}>ASSIGNEE</th>
                  <th style={{ padding: "10px 8px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "center" }}>BOBOT</th>
                  <th style={{ padding: "10px 8px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>TARGET</th>
                  {!tahunan && (
                    <th style={{ padding: "10px 8px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right", whiteSpace: "nowrap" }}>TARGET W2</th>
                  )}
                  <th style={{ padding: "10px 8px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>HASIL</th>
                  <th style={{ padding: "10px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, minWidth: 165 }}>% FINAL</th>
                  <th style={{ padding: "10px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted }}>MONITORING</th>
                  {!tahunan && (
                    <th style={{ padding: "10px 8px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "center", whiteSpace: "nowrap" }}>INITIATIVES</th>
                  )}
                  <th style={{ padding: "10px 10px", fontSize: 11, fontWeight: 700, color: t.textMuted, textAlign: "right" }}>SKOR</th>
                  <th style={{ padding: "10px 8px", width: 52 }}></th>
                </tr>
              </thead>
              <tbody>
                {objectivesTampil.map((o) => {
                  const krs = krsTampil[o.id] || [];
                  const pct = persenObjective(o);
                  const pctBerbobot = persenObjectiveBerbobot(o);
                  return (
                    <React.Fragment key={o.id}>
                      <tr style={{ background: t.subtle, borderTop: `1px solid ${t.border}`, borderBottom: `1px solid ${t.border}` }}>
                        <td colSpan={tahunan ? 10 : 12} style={{ padding: "9px 12px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <Target size={14} color={t.accent} />
                              <span style={{ fontWeight: 800, color: t.text, fontSize: 13 }}>{o.name}</span>
                              <span style={{ fontSize: 11, color: t.textMuted }}>{krs.length} KR</span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <span style={{ fontSize: 11, color: t.textMuted }}>{objectiveNa(o) ? "N/A" : `Berbobot ${formatPersen(pctBerbobot)}`}</span>
                              <span style={{ fontSize: 12.5, fontWeight: 800, color: objectiveNa(o) ? t.textMuted : t.accent }}>{objectiveNa(o) ? LABEL_NA : formatPersen(pct)}</span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {krs.map((kr) => {
                        const krNa = krTidakBerlaku(kr);
                        const p = krNa ? 0 : krPct(kr);
                        const monMeta = monitoringMeta(kr.monitoring);
                        const assignee = (kr.assignee_names || "").split(",").filter(Boolean);
                        const w2 = infoTargetW2(kr, tahunan);
                        const n = ringkasNilai(kr);
                        const skor = krNa ? 0 : Math.round(p * (Number(kr.bobot) || 1) * 100) / 100;
                        return (
                          <React.Fragment key={kr.id}>
                          <tr
                            id={"kr-" + kr.id}
                            onClick={() => { if (bolehAksesKr(kr)) bukaKR(kr); }}
                            style={{
                              borderBottom: `1px solid ${t.border}`,
                              cursor: bolehAksesKr(kr) ? "pointer" : "default",
                              background: String(sorotKr) === String(kr.id) ? t.subtle : "transparent",
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = t.subtle)}
                            onMouseLeave={(e) => (e.currentTarget.style.background = String(sorotKr) === String(kr.id) ? t.subtle : "transparent")}
                          >
                            <td style={{ padding: "9px 12px", fontWeight: 600, color: t.text }}>
                              <div>{kr.name}</div>
                              {kr.due_date && (
                                <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 2 }}>
                                  Tenggat {String(kr.due_date).slice(0, 10)}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "9px 10px", color: t.textSecondary, fontSize: 12 }}>
                              {kr.leader_name || "—"}
                            </td>
                            <td style={{ padding: "9px 10px" }}>
                              <TAvatarList t={t} names={assignee} size={20} />
                            </td>
                            <td style={{ padding: "9px 8px", textAlign: "center", fontWeight: 600, color: t.textSecondary }}>
                              {kr.bobot ?? 1}
                            </td>
                            <td style={{ padding: "9px 8px", textAlign: "right", color: t.textSecondary }}>
                              {n.target}{n.satuan ? " " + n.satuan : ""}
                            </td>
                            {!tahunan && (
                              <td style={{ padding: "9px 8px", textAlign: "right", color: w2 ? (w2.diBawahW2 ? "#D97706" : "#059669") : t.textMuted, fontWeight: w2 ? 700 : 400 }}>
                                {w2 ? w2.targetW2 : "—"}
                              </td>
                            )}
                            <td style={{ padding: "9px 8px", textAlign: "right", fontWeight: 700, color: t.text }}>
                              {n.hasil}{n.satuan ? " " + n.satuan : ""}
                            </td>
                            <td style={{ padding: "9px 10px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <ProgressDenganW2 t={t} value={p} w2Info={krNa ? null : w2} width={84} height={6} />
                                <span
                                  title={krNa ? "Target 0: KR tidak berlaku periode ini (tidak dihitung)" : undefined}
                                  style={{ fontSize: 11.5, fontWeight: 700, color: krNa ? t.textMuted : t.accent, minWidth: 52, textAlign: "right" }}>
                                  {krNa ? LABEL_NA : formatPersen(p)}
                                </span>
                              </div>
                              {!krNa && w2?.diBawahW2 && (
                                <span style={{
                                  display: "inline-block", marginTop: 3, fontSize: 10, fontWeight: 700,
                                  padding: "1px 6px", borderRadius: 999,
                                  background: t.mode === "dark" ? "rgba(217,119,6,0.2)" : "#FEF3C7",
                                  color: "#B45309",
                                }}>
                                  di bawah W2 ({w2.w2Pct.toFixed(0)}%)
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "9px 10px" }}>
                              <span style={{
                                fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999,
                                background: `color-mix(in srgb, ${monMeta.warna} 14%, transparent)`,
                                color: monMeta.warna, whiteSpace: "nowrap",
                              }}>
                                {monMeta.label}
                              </span>
                            </td>
                            {!tahunan && (
                              <td style={{ padding: "9px 8px", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => setBukaIniKr((prev) => ({ ...prev, [kr.id]: !prev[kr.id] }))}
                                  title="Buka / tutup daftar Initiatives & Subtugas"
                                  style={{
                                    display: "inline-flex", alignItems: "center", gap: 4,
                                    padding: "3px 8px", borderRadius: 999, cursor: "pointer",
                                    border: `1px solid ${bukaIniKr[kr.id] ? t.accent : t.border}`,
                                    background: bukaIniKr[kr.id] ? t.accentSoft : t.card,
                                    color: bukaIniKr[kr.id] ? t.accent : t.textSecondary,
                                    fontSize: 11, fontWeight: 700, whiteSpace: "nowrap",
                                  }}
                                >
                                  <ListChecks size={11} />
                                  {Number(kr.initiatives_done || 0)}/{Number(kr.initiatives_total || 0)}
                                  <ChevronDown
                                    size={11}
                                    style={{
                                      transform: bukaIniKr[kr.id] ? "rotate(180deg)" : "none",
                                      transition: "transform .15s",
                                    }}
                                  />
                                </button>
                              </td>
                            )}
                            <td style={{ padding: "9px 10px", textAlign: "right", fontWeight: 700, color: krNa ? t.textMuted : t.text }}>
                              {krNa ? LABEL_NA : formatPersen(skor)}
                            </td>
                            <td style={{ padding: "9px 8px" }} onClick={(e) => e.stopPropagation()}>
                              <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                                {bolehAksesKr(kr) && (
                                  <TIconButton t={t} title="Detail, Check-in & Initiative" onClick={() => bukaKR(kr)} style={{ width: 26, height: 26 }}>
                                    <Pencil size={12} />
                                  </TIconButton>
                                )}
                                {bolehEditMaster && (
                                  <TIconButton t={t} title="Hapus key result" onClick={() => hapusKR(kr)} style={{ width: 26, height: 26, color: t.danger }}>
                                    <Trash2 size={12} />
                                  </TIconButton>
                                )}
                              </div>
                            </td>
                          </tr>
                          {!tahunan && bukaIniKr[kr.id] && (
                            <tr style={{ background: t.subtle + "66", borderBottom: `1px solid ${t.border}` }}>
                              <td colSpan={12} style={{ padding: "12px 18px 14px 36px" }}>
                                <KrExtrasSection
                                  t={t}
                                  kr={kr}
                                  currentUser={currentUser}
                                  canInteract={bolehAksesKr(kr)}
                                  initiativesOnly
                                  showHistory
                                  onUpdated={() => onReload?.()}
                                />
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TCard>
      ) : (
      <div style={{ display: "grid", gap: 12 }}>
        {objectivesTampil.map((o, objIdx) => {
          const pct = persenObjective(o);
          const pctBerbobot = persenObjectiveBerbobot(o);
          const list = krsTampil[o.id] || [];
          const terbuka = buka[o.id] !== false; // default terbuka agar mudah dipindai

          const bisaSeretObj = bolehEditObjective(o) && objectivesTampil.length > 1;
          const sedangOverObj = dragState?.type === "objective" && dragOverId === o.id && dragState.id !== o.id;

          return (
            <div
              key={o.id}
              draggable={bisaSeretObj}
              onDragStart={(e) => {
                if (!bisaSeretObj) return;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(o.id));
                setDragState({ type: "objective", groupKey: "root", id: o.id });
              }}
              onDragOver={(e) => {
                if (dragState?.type !== "objective") return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverId !== o.id) setDragOverId(o.id);
              }}
              onDragLeave={() => {
                if (dragOverId === o.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                if (dragState?.type !== "objective") return;
                e.preventDefault();
                lepasSeretUrutan(tahunan ? "yearly_objective" : "objective", objectivesTampil, dragState.id, o.id);
              }}
              onDragEnd={() => {
                setDragState(null);
                setDragOverId(null);
              }}
              style={{
                opacity: dragState?.type === "objective" && dragState.id === o.id ? 0.5 : 1,
                borderRadius: t.radius.md,
                boxShadow: sedangOverObj ? `0 -3px 0 0 ${t.accent}` : "none",
                transition: "box-shadow .12s, opacity .12s",
              }}
            >
            <TCard t={t}>
              <div style={{
                display: "flex", alignItems: "center", gap: 10, padding: "11px 14px",
                background: sedangOverObj ? t.accentSoft : t.subtle, borderBottom: `1px solid ${t.border}`,
              }}>
                {bisaSeretObj && (
                  <span
                    title="Seret untuk ubah urutan objective"
                    style={{ display: "inline-flex", cursor: "grab", color: t.textMuted, flexShrink: 0 }}
                  >
                    <GripVertical size={14} />
                  </span>
                )}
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
                <span style={{ fontSize: 12.5, fontWeight: 700, color: objectiveNa(o) ? t.textMuted : t.accent, width: 66, textAlign: "right" }}>{objectiveNa(o) ? LABEL_NA : formatPersen(pct)}</span>
                <span className="hidden sm:block" style={{ fontSize: 10.5, color: t.textMuted, width: 104, textAlign: "right", whiteSpace: "nowrap" }}>
                  {objectiveNa(o) ? "N/A" : `Berbobot ${formatPersen(pctBerbobot)}`}
                </span>
                {bolehEditObjective(o) && (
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
                  {list.map((kr, krIdx) => {
                    const krNa = krTidakBerlaku(kr);
                    const p = krNa ? 0 : krPct(kr);
                    const monMeta = monitoringMeta(kr.monitoring);
                    const assignee = (kr.assignee_names || "").split(",").filter(Boolean);
                    const w2 = infoTargetW2(kr, tahunan);
                    const bisaSeretKr = bolehEditKr(kr) && list.length > 1;
                    const sedangOverKr = dragState?.type === "kr" && dragState.groupKey === o.id && dragOverId === kr.id && dragState.id !== kr.id;
                    return (
                      <React.Fragment key={kr.id}>
                      <div
                        id={"kr-" + kr.id}
                        draggable={bisaSeretKr}
                        onDragStart={(e) => {
                          if (!bisaSeretKr) return;
                          e.stopPropagation();
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(kr.id));
                          setDragState({ type: "kr", groupKey: o.id, id: kr.id });
                        }}
                        onDragOver={(e) => {
                          if (dragState?.type !== "kr" || dragState.groupKey !== o.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverId !== kr.id) setDragOverId(kr.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverId === kr.id) setDragOverId(null);
                        }}
                        onDrop={(e) => {
                          if (dragState?.type !== "kr" || dragState.groupKey !== o.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          lepasSeretUrutan(tahunan ? "yearly_key_result" : "key_result", list, dragState.id, kr.id);
                        }}
                        onDragEnd={() => {
                          setDragState(null);
                          setDragOverId(null);
                        }}
                        style={{
                          display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
                          borderTop: sedangOverKr ? `2px solid ${t.accent}` : `1px solid ${t.border}`,
                          flexWrap: "wrap", rowGap: 6,
                          opacity: dragState?.type === "kr" && dragState.id === kr.id ? 0.45 : 1,
                          background: sedangOverKr ? t.accentSoft : String(sorotKr) === String(kr.id) ? t.subtle : "transparent",
                          boxShadow: String(sorotKr) === String(kr.id) ? `inset 3px 0 0 ${t.accent}` : "none",
                          transition: "background .2s ease, opacity .12s",
                        }}>
                        {bisaSeretKr && (
                          <span
                            title="Seret untuk ubah urutan key result"
                            style={{ display: "inline-flex", cursor: "grab", color: t.textMuted, flexShrink: 0 }}
                          >
                            <GripVertical size={13} />
                          </span>
                        )}
                        {p >= 100
                          ? <CheckCircle2 size={15} color={t.success} />
                          : <Circle size={15} color={t.gray400} />}

                        <button
                          onClick={() => { if (bolehAksesKr(kr)) bukaKR(kr); }}
                          style={{
                            flex: 1, minWidth: 0, textAlign: "left", cursor: bolehAksesKr(kr) ? "pointer" : "default",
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
                                  {w2 && (
                                    <span>Target W2 <b style={{ color: w2.diBawahW2 ? "#D97706" : "#059669", fontWeight: 700 }}>{w2.targetW2}</b></span>
                                  )}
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
                        {w2?.diBawahW2 && (
                          <span
                            title={`Hasil saat ini di bawah Target Week 2 (${w2.targetW2} = ${w2.w2Pct.toFixed(0)}%)`}
                            style={{
                              fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999,
                              background: t.mode === "dark" ? "rgba(217,119,6,0.2)" : "#FEF3C7",
                              color: "#B45309", whiteSpace: "nowrap",
                            }}>
                            di bawah W2
                          </span>
                        )}
                        {!tahunan && (
                          <button
                            type="button"
                            onClick={() => setBukaIniKr((prev) => ({ ...prev, [kr.id]: !prev[kr.id] }))}
                            title="Klik untuk buka / tutup Initiatives & Subtugas"
                            style={{
                              display: "inline-flex", alignItems: "center", gap: 4,
                              padding: "3px 8px", borderRadius: 999, cursor: "pointer",
                              border: `1px solid ${bukaIniKr[kr.id] ? t.accent : t.border}`,
                              background: bukaIniKr[kr.id] ? t.accentSoft : t.subtle,
                              color: bukaIniKr[kr.id] ? t.accent : t.textSecondary,
                              fontSize: 11, fontWeight: 700, whiteSpace: "nowrap",
                            }}
                          >
                            <ListChecks size={11} />
                            {Number(kr.initiatives_done || 0)}/{Number(kr.initiatives_total || 0)}
                            <ChevronDown
                              size={11}
                              style={{
                                transform: bukaIniKr[kr.id] ? "rotate(180deg)" : "none",
                                transition: "transform .15s",
                              }}
                            />
                          </button>
                        )}
                        <span className="hidden sm:block" style={{ width: 92 }}>
                          <ProgressDenganW2 t={t} value={p} w2Info={krNa ? null : w2} width={92} height={6} />
                        </span>
                        <span
                          title={krNa ? "Target 0: KR tidak berlaku periode ini (tidak dihitung)" : undefined}
                          style={{ fontSize: 11.5, fontWeight: 700, color: krNa ? t.textMuted : t.accent, width: 62, textAlign: "right" }}>{krNa ? LABEL_NA : formatPersen(p)}</span>
                        {bolehAksesKr(kr) && (
                          <TIconButton t={t} title={bolehEditKr(kr) ? "Detail & Edit key result" : "Detail, Check-in & Initiative"} onClick={() => bukaKR(kr)} style={{ width: 28, height: 28 }}>
                            <Pencil size={13} />
                          </TIconButton>
                        )}
                        {bolehEditMaster && (
                          <TIconButton t={t} title="Hapus key result" onClick={() => hapusKR(kr)} style={{ width: 28, height: 28, color: t.danger }}>
                            <Trash2 size={13} />
                          </TIconButton>
                        )}
                      </div>
                      {!tahunan && bukaIniKr[kr.id] && (
                        <div style={{ padding: "10px 18px 14px 44px", background: t.subtle + "66", borderTop: `1px dashed ${t.border}` }}>
                          <KrExtrasSection
                            t={t}
                            kr={kr}
                            currentUser={currentUser}
                            canInteract={bolehAksesKr(kr)}
                            initiativesOnly
                            showHistory
                            onUpdated={() => onReload?.()}
                          />
                        </div>
                      )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </TCard>
            </div>
          );
        })}
      </div>
      )}

      {/* ------------------------------------------------------- panel edit */}
      <TDrawer
        t={t}
        open={!!drawer}
        onClose={() => setDrawer(null)}
        title={drawer?.jenis === "kr" ? (drawer?.data && bolehEditKr(drawer.data) ? "Detail & Edit Key Result" : "Detail Key Result") : "Edit objective"}
        subtitle={drawer?.data?.name}
        footer={(
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <TButton t={t} onClick={() => setDrawer(null)}>
              {drawer?.jenis === "kr" && drawer?.data && !bolehEditKr(drawer.data) ? "Tutup" : "Batal"}
            </TButton>
            {(drawer?.jenis === "objective" || (drawer?.data && bolehEditKr(drawer.data))) && (
              <TButton t={t} variant="primary" disabled={busy || !form.name?.trim()} onClick={simpan}>
                {busy ? "Menyimpan…" : "Simpan"}
              </TButton>
            )}
          </div>
        )}>
        {drawer?.jenis === "objective" ? (
          <div style={{ display: "grid", gap: 14 }}>
            {!bolehEditMaster && (
              <div style={{
                padding: "12px 14px", borderRadius: t.radius.md, background: t.subtle,
                border: `1px solid ${t.border}`, display: "grid", gap: 6,
              }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", fontSize: 11.5, color: t.textSecondary }}>
                  <span>Bobot <b style={{ color: t.text }}>{form.bobot ?? 1}</b></span>
                  <span>Target <b style={{ color: t.text }}>{form.qty_target ?? 0}</b></span>
                </div>
                <div style={{ fontSize: 11.5, color: t.textSecondary }}>
                  Leader <b style={{ color: t.text }}>{namaMember[form.leader_id]?.name || "—"}</b>
                </div>
                <div style={{ fontSize: 11.5, color: t.textSecondary }}>
                  Assignee <b style={{ color: t.text }}>
                    {(form.assignee_ids || []).map((id) => namaMember[id]?.name).filter(Boolean).join(", ") || "—"}
                  </b>
                </div>
                <div style={{ fontSize: 11, color: t.textMuted, lineHeight: 1.45 }}>
                  Leader, assignee, bobot, dan target objective hanya dapat diatur di Master OKR.
                </div>
              </div>
            )}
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
            {bolehEditMaster && (
              <>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>
                    Leader
                  </div>
                  <AssigneePicker
                    t={t}
                    single
                    members={members}
                    value={form.leader_id ? [String(form.leader_id)] : []}
                    currentUserId={currentUser?.id}
                    onChange={(v) => setForm((p) => ({ ...p, leader_id: v || "" }))}
                    placeholder="Pilih leader objective"
                  />
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 6 }}>
                    Assignee
                  </div>
                  <AssigneePicker
                    t={t}
                    members={members}
                    value={Array.isArray(form.assignee_ids) ? form.assignee_ids : []}
                    currentUserId={currentUser?.id}
                    onChange={(v) => setForm((p) => ({ ...p, assignee_ids: v }))}
                    placeholder="Pilih assignee objective"
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <TNumberInput
                    t={t}
                    label="Bobot"
                    value={form.bobot ?? 1}
                    min={0}
                    step={1}
                    onChange={(v) => setForm((p) => ({ ...p, bobot: v }))}
                  />
                  <TNumberInput
                    t={t}
                    label="Target"
                    value={form.qty_target ?? 0}
                    min={0}
                    step={1}
                    onChange={(v) => setForm((p) => ({ ...p, qty_target: v }))}
                  />
                  <TNumberInput
                    t={t}
                    label="Realisasi"
                    value={form.qty_result ?? 0}
                    min={0}
                    step={1}
                    onChange={(v) => setForm((p) => ({ ...p, qty_result: v }))}
                  />
                </div>
              </>
            )}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {bolehEditMaster ? (
              <div style={{
                padding: "12px 14px", borderRadius: t.radius.md, background: t.subtle,
                border: `1px solid ${t.border}`, display: "grid", gap: 12,
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: t.accent }}>
                    Detail Master OKR
                  </span>
                  <span style={{ fontSize: 10.5, color: t.textMuted }}>
                    Akses penuh Direksi / Admin
                  </span>
                </div>
                <TInput
                  t={t}
                  label="Nama Key Result"
                  value={form.name || ""}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <TSelect
                    t={t}
                    label="Tipe OKR"
                    value={tipeNormal(form.tipe_okr)}
                    onChange={(e) => setForm((p) => ({ ...p, tipe_okr: e.target.value }))}
                  >
                    {TIPE_OKR.map((x) => (
                      <option key={x.id} value={x.id}>{x.label}</option>
                    ))}
                  </TSelect>
                  <TSelect
                    t={t}
                    label="Capping Point"
                    value={form.capping_point || "unlimited"}
                    onChange={(e) => setForm((p) => ({ ...p, capping_point: e.target.value }))}
                  >
                    {CAPPING.map((c) => (
                      <option key={c} value={c}>{c === "unlimited" ? "Unlimited" : c}</option>
                    ))}
                  </TSelect>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: !tahunan && tipeNormal(form.tipe_okr) !== "1 Atau 0" && tipeNormal(form.tipe_okr) !== "%check" ? "1fr 1fr 1fr" : "1fr 1fr", gap: 10 }}>
                  <TNumberInput
                    t={t}
                    label="Bobot"
                    value={form.bobot ?? 1}
                    min={0}
                    step={1}
                    onChange={(v) => setForm((p) => ({ ...p, bobot: v }))}
                  />
                  {tipeNormal(form.tipe_okr) === "waktu" ? (
                    <TNumberInput
                      t={t}
                      label="Target Durasi (Hari)"
                      value={form.durasi_hari ?? 0}
                      min={0}
                      step={1}
                      onChange={(v) => setForm((p) => ({ ...p, durasi_hari: v, qty_target: v }))}
                    />
                  ) : tipeNormal(form.tipe_okr) !== "1 Atau 0" && tipeNormal(form.tipe_okr) !== "%check" ? (
                    <TNumberInput
                      t={t}
                      label="Target"
                      value={form.qty_target ?? 0}
                      min={0}
                      step={1}
                      onChange={(v) => setForm((p) => ({ ...p, qty_target: v }))}
                    />
                  ) : null}
                  {!tahunan && tipeNormal(form.tipe_okr) !== "1 Atau 0" && tipeNormal(form.tipe_okr) !== "%check" && (
                    <TNumberInput
                      t={t}
                      label="Target W2"
                      value={form.qty_target_w2 ?? 0}
                      min={0}
                      step={1}
                      onChange={(v) => setForm((p) => ({ ...p, qty_target_w2: v }))}
                    />
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 5 }}>Tanggal Mulai</div>
                    <DatePicker
                      value={form.start_date || ""}
                      onChange={(v) => setForm((p) => ({ ...p, start_date: v }))}
                      placeholder="Pilih tanggal mulai"
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 5 }}>Deadline</div>
                    <DatePicker
                      value={form.due_date || ""}
                      onChange={(v) => setForm((p) => ({ ...p, due_date: v }))}
                      placeholder="Pilih deadline"
                    />
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 5 }}>Leader</div>
                  <AssigneePicker
                    t={t}
                    single
                    members={members}
                    value={form.leader_id ? [String(form.leader_id)] : []}
                    currentUserId={currentUser?.id}
                    onChange={(v) => setForm((p) => ({ ...p, leader_id: v || "" }))}
                    placeholder="Pilih leader KR"
                  />
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary, marginBottom: 5 }}>Assignee</div>
                  <AssigneePicker
                    t={t}
                    members={members}
                    value={Array.isArray(form.assignee_ids) ? form.assignee_ids : []}
                    currentUserId={currentUser?.id}
                    onChange={(v) => setForm((p) => ({ ...p, assignee_ids: v }))}
                    placeholder="Pilih assignee KR"
                  />
                </div>
                <TSelect
                  t={t}
                  label="Status Monitoring"
                  value={form.monitoring || "on track"}
                  onChange={(e) => setForm((p) => ({ ...p, monitoring: e.target.value }))}
                >
                  {URUTAN_MONITORING.map((m) => (
                    <option key={m} value={m}>{monitoringMeta(m).label}</option>
                  ))}
                </TSelect>
              </div>
            ) : (
              /* Pengaturan struktural hanya-baca: diatur dari Master OKR. */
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
                  {!tahunan && Number(form.qty_target_w2 || 0) > 0 && (
                    <span>Target W2 <b style={{ color: "#D97706" }}>{form.qty_target_w2}</b></span>
                  )}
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
            )}

            {/* Yang boleh diubah langsung di sini (Leader / HR / Helpdesk): nilai hasil / item + catatan. */}
            {drawer?.data && bolehEditKr(drawer.data) && (
              <>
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
                <div style={{ marginBottom: 6, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: t.textSecondary }}>
                    Item ({ringkasChecklist({ checklist: form.checklist }).selesai}/
                    {ringkasChecklist({ checklist: form.checklist }).total} selesai)
                  </span>
                  {bolehEditMaster && (
                    <TButton
                      t={t}
                      size="sm"
                      variant="default"
                      icon={<Plus size={12} />}
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          checklist: [...(p.checklist || []), { id: "chk_" + Date.now(), label: "", done: false }],
                        }))
                      }
                    >
                      Tambah item
                    </TButton>
                  )}
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  {(form.checklist || []).map((item, idx) => (
                    <div
                      key={item.id || idx}
                      style={{
                        display: "flex", alignItems: "center", gap: 8, padding: "7px 10px",
                        borderRadius: t.radius.sm, border: `1px solid ${t.border}`, background: t.card,
                        fontSize: 12.5, color: t.text,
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
                        style={{ width: 16, height: 16, accentColor: t.accent, cursor: "pointer", flexShrink: 0 }}
                      />
                      {bolehEditMaster ? (
                        <>
                          <input
                            value={item.label || ""}
                            placeholder={`Item ${idx + 1}`}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                checklist: (p.checklist || []).map((x, i) =>
                                  i === idx ? { ...x, label: e.target.value } : x
                                ),
                              }))
                            }
                            style={{
                              flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent",
                              color: t.text, fontSize: 12.5, fontFamily: t.font,
                              textDecoration: item.done ? "line-through" : "none",
                              opacity: item.done ? 0.65 : 1,
                            }}
                          />
                          <TIconButton
                            t={t}
                            title="Hapus item"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                checklist: (p.checklist || []).filter((_, i) => i !== idx),
                              }))
                            }
                            style={{ width: 24, height: 24, color: t.danger }}
                          >
                            <Trash2 size={12} />
                          </TIconButton>
                        </>
                      ) : (
                        <span style={{ textDecoration: item.done ? "line-through" : "none", opacity: item.done ? 0.65 : 1 }}>
                          {item.label || `Item ${idx + 1}`}
                        </span>
                      )}
                    </div>
                  ))}
                  {(form.checklist || []).length === 0 && (
                    <span style={{ fontSize: 11.5, color: t.textMuted }}>
                      {bolehEditMaster ? "Belum ada item. Klik Tambah item untuk menambahkan." : "Belum ada item. Tambahkan item lewat Master OKR."}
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
              </>
            )}

            {/* Check-in Mingguan (M1–M4), Initiatives & Subtugas, dan Riwayat Perubahan */}
            {!tahunan && drawer?.data?.id && (
              <KrExtrasSection
                t={t}
                kr={drawer.data}
                currentUser={currentUser}
                canInteract={bolehAksesKr(drawer.data)}
                canCheckin={krMilikSaya(drawer.data) || isDireksi || isVp || isHr}
                onUpdated={() => onReload?.()}
              />
            )}
          </div>
        )}
      </TDrawer>
    </div>
  );
}
