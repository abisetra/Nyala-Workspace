import React from "react";
import { PageControlUI, PageContentView, paletDari } from "../components/PageControlUI.jsx";
import { C } from "../constants.js";

/** Page Control (tampilan klasik). */
export function PagesAdminPage({ onNavigate }) {
  const palet = paletDari(C, "classic");
  return <PageControlUI palet={palet} onLihat={(slug) => onNavigate?.(`halaman:${slug}`)} />;
}

/** Penampil halaman konten (tampilan klasik) — tanpa tombol kembali. */
export function PageViewPage({ slug, onKembali = null, kembaliLabel, onJudul = null }) {
  const palet = paletDari(C, "classic");
  return <PageContentView slug={slug} palet={palet} onKembali={onKembali} kembaliLabel={kembaliLabel} onJudul={onJudul} />;
}
