import React, { useEffect, useState } from "react";
import { PerdinListPage } from "./PerdinListPage.jsx";
import { PerdinFormPage } from "./PerdinFormPage.jsx";
import { PerdinDetailPage } from "./PerdinDetailPage.jsx";

/**
 * Orkestrator modul Perdin dalam satu halaman:
 * - tampilan daftar
 * - formulir (baru / ubah draf)
 * - detail pengajuan
 *
 * Deep link memakai hash `#perdin:<id>` dan `#perdin-baru`, sehingga tautan
 * notifikasi atau bookmark tetap membuka pengajuan yang benar.
 */
export function PerdinPage({ currentUser }) {
  const [tampilan, setTampilan] = useState(() => bacaHash());

  useEffect(() => {
    const onHash = () => setTampilan(bacaHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function buka(nilai) {
    setTampilan(nilai);
    if (nilai.tipe === "detail") window.location.hash = `perdin:${nilai.id}`;
    else if (nilai.tipe === "form") window.location.hash = "perdin-baru";
    else window.location.hash = "perdin";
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

function bacaHash() {
  const hash = String(window.location.hash || "").replace("#", "");
  if (hash.startsWith("perdin-baru")) return { tipe: "form" };
  if (hash.startsWith("perdin:")) return { tipe: "detail", id: hash.split(":")[1] };
  return { tipe: "daftar" };
}
