import { bolehHalaman } from "../lib/izin.js";
import React, { useEffect, useMemo, useState } from "react";
import { C, FONT_B } from "../constants.js";
import { Card } from "../components/UI.jsx";
import { api } from "../api.js";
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

  // Konfigurasi modul: izin perdin.config, atau HR/helpdesk/admin (lib/izin.js).
  const bolehKonfigurasi = useMemo(() => bolehHalaman(currentUser, "perdin-konfigurasi"), [currentUser]);

  useEffect(() => {
    const onHash = () => setTampilan(bacaHash());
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

  if (tampilan.tipe === "konfigurasi") {
    if (!bolehKonfigurasi) {
      // Bukan HR/helpdesk: kembalikan ke daftar tanpa membocorkan apa pun.
      window.location.hash = "perdin";
      return null;
    }
    return (
      <div className="space-y-4">
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: C.text }}>
            Konfigurasi Perjalanan Dinas
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: C.mute }}>
            Tarif uang makan, hari libur, SLA, dan kebijakan approval. Hanya HR, helpdesk, dan admin.
          </p>
        </div>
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
    <PerdinListPage
      currentUser={currentUser}
      onBuat={() => buka({ tipe: "form" })}
      onBuka={(id) => buka({ tipe: "detail", id })}
    />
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
