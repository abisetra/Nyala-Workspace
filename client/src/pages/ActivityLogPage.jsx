import React, { useEffect, useMemo, useState } from "react";
import { Activity, Search, Download, ChevronLeft, ChevronRight, ChevronDown, RefreshCw } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card, Avatar } from "../components/UI.jsx";
import { DatePicker } from "../components/DatePicker.jsx";
import { FormDropdown } from "../components/FormDropdown.jsx";
import { api } from "../api.js";
import { usePolling } from "../lib/usePolling.js";

// Label yang enak dibaca untuk jenis entitas di log.
const LABEL_ENTITAS = {
  page: "Halaman",
  workspace: "Workspace",
  task: "Task",
  list: "List",
  member: "Anggota",
  session: "Sesi",
  okr_monthly: "OKR Bulanan",
  okr_raport: "Raport OKR",
  role: "Hak Akses",
  settings: "Pengaturan",
  perdin: "Perjalanan Dinas",
};

const WARNA_AKSI = {
  buat: { bg: "#e7f7ee", fg: "#1c7c47" },
  ubah: { bg: "#eef2ff", fg: "#2946a8" },
  login: { bg: "#f2f4f8", fg: "#4b5563" },
  logout: { bg: "#f2f4f8", fg: "#4b5563" },
  hapus: { bg: "#fdeaea", fg: "#a82121" },
  "hapus-permanen": { bg: "#fdeaea", fg: "#a82121" },
  pulihkan: { bg: "#e7f7ee", fg: "#1c7c47" },
  "pulihkan-versi": { bg: "#e7f7ee", fg: "#1c7c47" },
  "ubah-visibilitas": { bg: "#eef2ff", fg: "#2946a8" },
};

const PER_HALAMAN = 50;

// Label & format untuk kolom yang sering muncul di `changes`.
const LABEL_KOLOM = {
  isi: "Panjang isi",
  status: "Status",
  "in_sidebar": "Sidebar",
  is_private: "Visibilitas",
  kolom: "Bagian berubah",
  versi_id: "Versi",
};

function angka(n) {
  return Number(n || 0).toLocaleString("id-ID");
}

/** 0/1 atau true/false → teks yang dimengerti. */
function teksBool(kunci, nilai) {
  const ya = nilai === 1 || nilai === true || nilai === "1" || nilai === "true";
  if (kunci === "in_sidebar") return ya ? "Tampil" : "Disembunyikan";
  if (kunci === "is_private") return ya ? "Privat" : "Publik";
  if (kunci === "status") return String(nilai || "-");
  return ya ? "Ya" : "Tidak";
}

/** Pecah `changes` menjadi baris "sebelum → sesudah" + baris nilai tunggal. */
function barisPerubahan(changes) {
  if (!changes || typeof changes !== "object") return [];
  const baris = [];
  const dipakai = new Set();

  for (const kunci of Object.keys(changes)) {
    if (!kunci.endsWith("_sebelum")) continue;
    const dasar = kunci.slice(0, -"_sebelum".length);
    const pasangan = `${dasar}_sesudah`;
    if (!(pasangan in changes)) continue;
    baris.push({
      kunci: dasar,
      label: LABEL_KOLOM[dasar] || dasar,
      sebelum: changes[kunci],
      sesudah: changes[pasangan],
    });
    dipakai.add(kunci);
    dipakai.add(pasangan);
  }

  for (const kunci of Object.keys(changes)) {
    if (dipakai.has(kunci)) continue;
    baris.push({ kunci, label: LABEL_KOLOM[kunci] || kunci, nilai: changes[kunci] });
  }
  return baris;
}

/** Satu baris perubahan: label + (sebelum → sesudah) atau nilai tunggal. */
function BarisPerubahan({ baris }) {
  const { kunci, label, sebelum, sesudah, nilai } = baris;
  const adaPasangan = sebelum !== undefined || sesudah !== undefined;

  const renderNilai = (v) => {
    if (kunci === "isi") return `${angka(v)} kar.`;
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "object" && v !== null) return JSON.stringify(v);
    if (kunci === "in_sidebar" || kunci === "is_private" || kunci === "status") return teksBool(kunci, v);
    return v === null || v === undefined || v === "" ? "—" : String(v);
  };

  // Angka isi: sorot kalau mengecil (potensi kehilangan konten).
  let warnaSesudah = C.text;
  let selisih = null;
  if (adaPasangan && kunci === "isi") {
    const d = Number(sesudah || 0) - Number(sebelum || 0);
    selisih = d;
    warnaSesudah = d < 0 ? "#a82121" : d > 0 ? "#1c7c47" : C.text;
  }

  if (Array.isArray(nilai)) {
    return (
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", padding: "3px 0" }}>
        <span style={{ fontSize: 11.5, color: C.mute, minWidth: 96 }}>{label}</span>
        <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
          {nilai.map((v, i) => (
            <span key={i} style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 999, background: C.paper, color: C.text }}>{String(v)}</span>
          ))}
        </span>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", padding: "3px 0" }}>
      <span style={{ fontSize: 11.5, color: C.mute, minWidth: 96 }}>{label}</span>
      {adaPasangan ? (
        <span style={{ fontSize: 12, display: "inline-flex", gap: 6, alignItems: "baseline", flexWrap: "wrap" }}>
          <span style={{ color: C.mute, textDecoration: "line-through" }}>{renderNilai(sebelum)}</span>
          <span style={{ color: C.mute }}>→</span>
          <span style={{ color: warnaSesudah, fontWeight: 700 }}>{renderNilai(sesudah)}</span>
          {selisih !== null && selisih !== 0 && (
            <span style={{ fontSize: 10.5, color: warnaSesudah }}>
              ({selisih > 0 ? "+" : ""}{angka(selisih)})
            </span>
          )}
        </span>
      ) : (
        <span style={{ fontSize: 12, color: C.text }}>{renderNilai(nilai)}</span>
      )}
    </div>
  );
}

function waktuRingkas(ts) {
  const selisih = Date.now() - Number(ts);
  const menit = Math.floor(selisih / 60000);
  if (menit < 1) return "baru saja";
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.floor(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  const hari = Math.floor(jam / 24);
  if (hari < 7) return `${hari} hari lalu`;
  return new Date(ts).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function waktuPenuh(ts) {
  return new Date(Number(ts)).toLocaleString("id-ID", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function ActivityLogPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [actors, setActors] = useState([]);
  const [entitas, setEntitas] = useState([]);

  const [cari, setCari] = useState("");
  const [cariTertunda, setCariTertunda] = useState("");
  const [actorId, setActorId] = useState("");
  const [entityType, setEntityType] = useState("");
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [halaman, setHalaman] = useState(0);
  const [bukaDetail, setBukaDetail] = useState(null);
  const [otomatis, setOtomatis] = useState(false);

  // Ketik di kotak cari: tunggu 350 ms supaya API tidak dipanggil tiap huruf.
  useEffect(() => {
    const t = setTimeout(() => setCariTertunda(cari.trim()), 350);
    return () => clearTimeout(t);
  }, [cari]);

  useEffect(() => {
    api.members().then((d) => setActors((d || []).filter((m) => !m.is_bot))).catch(() => {});
    api.getActivityEntities().then((d) => setEntitas(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  const filter = useMemo(() => {
    const f = { limit: PER_HALAMAN, offset: halaman * PER_HALAMAN };
    if (cariTertunda) f.q = cariTertunda;
    if (actorId) f.actorId = actorId;
    if (entityType) f.entityType = entityType;
    if (dari) f.dari = new Date(`${dari}T00:00:00`).getTime();
    if (sampai) f.sampai = new Date(`${sampai}T23:59:59`).getTime();
    return f;
  }, [cariTertunda, actorId, entityType, dari, sampai, halaman]);

  async function muat() {
    setMemuat(true);
    setGalat("");
    try {
      const res = await api.getActivityLog(filter);
      // API mengembalikan { items, total }; dukung bentuk lama (array) juga.
      if (Array.isArray(res)) {
        setItems(res);
        setTotal(res.length);
      } else {
        setItems(res.items || []);
        setTotal(res.total || 0);
      }
    } catch (e) {
      setGalat(e.message || "Gagal memuat log aktivitas");
    } finally {
      setMemuat(false);
    }
  }

  useEffect(() => {
    muat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  // Segarkan otomatis tiap 30 detik bila diaktifkan (berhenti saat tab sembunyi).
  usePolling(muat, 30000, { aktif: otomatis });

  // Filter berubah → kembali ke halaman pertama.
  useEffect(() => {
    setHalaman(0);
  }, [cariTertunda, actorId, entityType, dari, sampai]);

  const totalHalaman = Math.max(1, Math.ceil(total / PER_HALAMAN));

  function unduhCsv() {
    const params = { ...filter };
    delete params.limit;
    delete params.offset;
    window.open(api.activityLogExportUrl(params), "_blank");
  }

  const gayaKontrol = {
    height: 36, padding: "0 10px", borderRadius: 8, border: `1px solid ${C.line}`,
    background: C.card, color: C.text, fontSize: 12.5, fontFamily: "inherit", minWidth: 0,
  };

  return (
    <div style={{ padding: "20px 24px 48px", display: "grid", gap: 14, width: "100%", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: C.text }}>
            Activity Log
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.mute }}>
            {total.toLocaleString("id-ID")} catatan aktivitas sistem
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.mute, cursor: "pointer" }}>
            <input type="checkbox" checked={otomatis} onChange={(e) => setOtomatis(e.target.checked)} />
            Segarkan tiap 30 detik
          </label>
          <button onClick={unduhCsv} style={{ ...gayaKontrol, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <Download size={14} /> Unduh CSV
          </button>
        </div>
      </div>

      {/* Filter */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 220px", minWidth: 170 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: C.mute }} />
          <input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari ringkasan, objek, atau aksi…"
            style={{ ...gayaKontrol, width: "100%", paddingLeft: 30 }}
          />
        </div>
        <FormDropdown
          searchable
          value={actorId}
          onChange={setActorId}
          style={{ ...gayaKontrol, width: 190 }}
          placeholder="Semua pelaku"
          options={[
            { value: "", label: "Semua pelaku" },
            ...actors.map((m) => ({
              value: m.id,
              label: m.name,
              sub: [m.level, m.division_name].filter(Boolean).join(" · "),
              user: m,
            })),
          ]}
        />
        <FormDropdown
          value={entityType}
          onChange={setEntityType}
          style={{ ...gayaKontrol, width: 175 }}
          placeholder="Semua jenis"
          options={[
            { value: "", label: "Semua jenis" },
            ...(entitas.length ? entitas : Object.keys(LABEL_ENTITAS).map((k) => ({ entity_type: k }))).map((e) => ({
              value: e.entity_type,
              label: `${LABEL_ENTITAS[e.entity_type] || e.entity_type}${e.n ? ` (${e.n})` : ""}`,
            })),
          ]}
        />
        <DatePicker value={dari} onChange={setDari} style={{ ...gayaKontrol, width: 148 }} placeholder="Dari (dd/mm/yyyy)" title="Dari tanggal" />
        <DatePicker value={sampai} onChange={setSampai} style={{ ...gayaKontrol, width: 148 }} placeholder="Sampai (dd/mm/yyyy)" title="Sampai tanggal" />
        {(cari || actorId || entityType || dari || sampai) && (
          <button
            onClick={() => { setCari(""); setActorId(""); setEntityType(""); setDari(""); setSampai(""); }}
            style={{ ...gayaKontrol, cursor: "pointer", fontWeight: 600 }}>
            Reset
          </button>
        )}
        <button onClick={muat} title="Muat ulang" style={{ ...gayaKontrol, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <RefreshCw size={13} /> {memuat ? "Memuat…" : "Muat"}
        </button>
      </div>

      {galat && (
        <div style={{ padding: "10px 12px", borderRadius: 8, background: "#fdeaea", color: "#a82121", fontSize: 12.5 }}>
          {galat}
        </div>
      )}

      <Card padded={false}>
        {items.length === 0 && !memuat ? (
          <div style={{ padding: 24, textAlign: "center", color: C.mute, fontSize: 12.5 }}>
            Tidak ada aktivitas yang cocok dengan filter.
          </div>
        ) : (
          <div>
            {items.map((l, i) => {
              const warna = WARNA_AKSI[l.action] || { bg: "#f2f4f8", fg: "#4b5563" };
              const terbuka = bukaDetail === l.id;
              let perubahan = null;
              if (l.changes) {
                try { perubahan = JSON.parse(l.changes); } catch { perubahan = l.changes; }
              }
              return (
                <div
                  key={l.id}
                  onClick={() => perubahan && setBukaDetail(terbuka ? null : l.id)}
                  style={{
                    display: "flex", gap: 10, padding: "10px 12px", alignItems: "flex-start", flexWrap: "wrap",
                    borderTop: i === 0 ? "none" : `1px solid ${C.line}`,
                    cursor: perubahan ? "pointer" : "default",
                  }}>
                  <Avatar user={{ name: l.actor_name, color: l.actor_color, init: l.actor_init, short: l.actor_short }} size={30} />
                  <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.text }}>{l.actor_name}</span>
                      <span style={{ fontSize: 10.5, fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: warna.bg, color: warna.fg }}>
                        {l.action}
                      </span>
                      <span style={{ fontSize: 11, color: C.mute }}>
                        {LABEL_ENTITAS[l.entity_type] || l.entity_type}
                        {l.entity_name ? ` · ${l.entity_name}` : ""}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: C.text, marginTop: 2 }}>{l.summary}</div>
                    {terbuka && perubahan && (
                      <div
                        // Jangan biarkan klik di dalam panel menutup panelnya sendiri
                        // (baris induk punya onClick buka/tutup).
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          marginTop: 6, padding: "8px 10px", borderRadius: 6,
                          background: C.paper, border: `1px solid ${C.line}`,
                        }}>
                        {barisPerubahan(perubahan).map((b, idx) => (
                          <BarisPerubahan key={`${b.kunci}-${idx}`} baris={b} />
                        ))}
                        <details style={{ marginTop: 6 }}>
                          <summary style={{ fontSize: 11, color: C.mute, cursor: "pointer", userSelect: "none" }}>
                            Lihat JSON mentah
                          </summary>
                          <pre style={{
                            marginTop: 6, padding: 8, borderRadius: 6, background: C.card,
                            fontSize: 11, color: C.mute, overflowX: "auto", whiteSpace: "pre-wrap",
                          }}>{JSON.stringify(perubahan, null, 2)}</pre>
                        </details>
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: C.mute, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {waktuRingkas(l.created_at)}
                    {perubahan && (
                      <ChevronDown
                        size={13}
                        style={{
                          color: C.mute, flex: "none",
                          transform: terbuka ? "rotate(180deg)" : "none",
                          transition: "transform .15s ease",
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button
          onClick={() => setHalaman((h) => Math.max(0, h - 1))}
          disabled={halaman === 0}
          style={{ ...gayaKontrol, opacity: halaman === 0 ? 0.5 : 1, display: "inline-flex", alignItems: "center", gap: 4, cursor: halaman === 0 ? "not-allowed" : "pointer" }}>
          <ChevronLeft size={14} /> Sebelumnya
        </button>
        <div style={{ fontSize: 12, color: C.mute }}>Halaman {halaman + 1} dari {totalHalaman}</div>
        <button
          onClick={() => setHalaman((h) => (h + 1 < totalHalaman ? h + 1 : h))}
          disabled={halaman + 1 >= totalHalaman}
          style={{ ...gayaKontrol, opacity: halaman + 1 >= totalHalaman ? 0.5 : 1, display: "inline-flex", alignItems: "center", gap: 4, cursor: halaman + 1 >= totalHalaman ? "not-allowed" : "pointer" }}>
          Berikutnya <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
