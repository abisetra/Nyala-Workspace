import React from "react";
import { PageControlUI, PageContentView, paletDari } from "../components/PageControlUI.jsx";

/** Page Control (tampilan modern). */
export function PagesAdmin({ t, onNavigate }) {
  const palet = paletDari(t, "modern");
  return <PageControlUI palet={palet} onLihat={(slug) => onNavigate?.(`page:${slug}`)} />;
}

/** Penampil halaman konten (tampilan modern) — tanpa tombol kembali. */
export function PageViewer({ t, slug }) {
  const palet = paletDari(t, "modern");
  return <PageContentView slug={slug} palet={palet} />;
}
