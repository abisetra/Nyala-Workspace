import React, { useEffect, useMemo, useState } from "react";
import { Plane, Settings2 } from "lucide-react";
import { C, FONT_B } from "../constants.js";
import { Card } from "../components/UI.jsx";
import { api } from "../api.js";
import { boleh } from "../lib/izin.js";
import { PerdinListPage } from "./PerdinListPage.jsx";
import { PerdinFormPage } from "./PerdinFormPage.jsx";
import { PerdinDetailPage } from "./PerdinDetailPage.jsx";
import { PerdinConfigEditor } from "../components/PerdinConfigEditor.jsx";

/**
 * Orkestrator modul Perdin dalam satu halaman:
 * - daftar pengajuan
 * - formulir (baru / ubah draf)
 * - detail pengajuan
 * - pengaturan modul (sub-menu, hanya pemegang perdin.config)
 *
 * Deep link memakai hash `#perdin:<id>`, `#perdin-baru`, dan
 * `#perdin-konfigurasi`, sehingga tautan notifikasi atau bookmark tetap
 * membuka halaman yang benar.
 */
export function PerdinPage({ currentUser }) {
  const [tampilan, setTampilan] = useState(() => bacaHash());
  const [tab, setTab] = useState(() => (bacaHash().tipe === "konfigurasi" ? "konfigurasi" : "pengajuan"));

  const bolehKonfigurasi = useMemo(
    () => !!(currentUser?.is_admin || currentUser?.role === "helpdesk" || boleh(currentUser, "perdin.config")),
    [currentUser]
  );

  useEffect(() => {
    const onHash = () => {
      const baru = bacaHash();
      setTampilan(baru);
      if (baru.tipe === "konfigurasi") setTab("konfigurasi");
      else if (baru.tipe === "daftar") setTab("pengajuan");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function buka(nilai) {
    setTampilan(nilai);
    if (nilai.tipe === "detail") window.location.hash = `perdin:${nilai.id}`;
    else if (nilai.tipe === "form") window.location.hash = "perdin-baru";
    else if (nilai.tipe === "konfigurasi") window.location.hash = "perdin-konfigurasi";
    else window.location.hash = "perdin";
  }

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2" style={{ fontFamily: FONT_B, color: C.text }}>
        <Plane size={18} />
        <h1 className="text-lg font-semibold">Perjalanan Dinas</h1>
      </div>
      {bolehKonfigurasi && (
        <div className="flex items-center gap-1 rounded-lg p-1" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
          {[
            ["pengajuan", "Pengajuan"],
            ["konfigurasi", "Pengaturan Modul"],
          ].map(([kunci, label]) => (
            <button
              key={kunci}
              onClick={() => {
                setTab(kunci);
                buka({ tipe: kunci === "konfigurasi" ? "konfigurasi" : "daftar" });
              }}
              className="rounded-md px-3 py-1.5 text-sm"
              style={{
                background: tab === kunci ? C.card : "transparent",
                color: tab === kunci ? C.text : C.mute,
                fontFamily: FONT_B,
                boxShadow: tab === kunci ? "0 1px 2px rgba(16,24,40,.06)" : "none",
              }}>
              {kunci === "konfigurasi" ? <Settings2 size={13} className="mr-1 inline" /> : null}
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (tab === "konfigurasi" && bolehKonfigurasi) {
    return (
      <div className="space-y-4">
        {header}
        <PengaturanPerdin />
      </div>
    );
  }

  if (tampilan.tipe === "form") {
    return (
      <PerdinFormPage
        id={tampilan.id || null}
        currentUser={currentUser}
        onBatal={() => buka({ tipe: "daftar" })}
        onSelesai={(id) => buka({ tipe: "detail", id })}
      />
    );
  }

  if (tampilan.tipe === "detail") {
    return (
      <PerdinDetailPage
        id={tampilan.id}
        currentUser={currentUser}
        onKembali={() => buka({ tipe: "daftar" })}
        onEdit={(id) => buka({ tipe: "form", id })}
      />
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <PerdinListPage
        currentUser={currentUser}
        onBuat={() => buka({ tipe: "form" })}
        onBuka={(id) => buka({ tipe: "detail", id })}
      />
    </div>
  );
}

/** Pengaturan modul: memakai editor yang sama dengan Konfigurasi Sistem. */
function PengaturanPerdin() {
  const [konfig, setKonfig] = useState([]);
  const [memuat, setMemuat] = useState(true);

  async function muat() {
    setMemuat(true);
    try {
      const semua = await api.getSystemConfig();
      setKonfig((semua || []).filter((it) => it.category === "perdin"));
    } catch {
      setKonfig([]);
    }
    setMemuat(false);
  }

  useEffect(() => {
    muat();
  }, []);

  if (memuat) {
    return (
      <Card>
        <div className="text-sm" style={{ color: C.mute }}>
          Memuat pengaturan…
        </div>
      </Card>
    );
  }

  if (!konfig.length) {
    return (
      <Card>
        <div className="text-sm" style={{ color: C.mute }}>
          Konfigurasi modul belum tersedia. Jalankan ulang server agar nilai bawaan dibuat.
        </div>
      </Card>
    );
  }

  return (
    <PerdinConfigEditor
      items={konfig}
      onSave={async (item, nilai) => {
        await api.updateSystemConfig(item.id, nilai);
        await muat();
      }}
    />
  );
}

function bacaHash() {
  const hash = String(window.location.hash || "").replace("#", "");
  if (hash.startsWith("perdin-baru")) return { tipe: "form" };
  if (hash.startsWith("perdin-konfigurasi")) return { tipe: "konfigurasi" };
  if (hash.startsWith("perdin:")) return { tipe: "detail", id: hash.split(":")[1] };
  return { tipe: "daftar" };
}
