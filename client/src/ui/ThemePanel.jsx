/**
 * Panel "Tema & Desain" — hanya untuk admin/helpdesk.
 *
 * Mengubah palet warna aplikasi untuk SEMUA pengguna:
 *   - variant : "nyala" (oranye) | "navy" (biru tua)
 * Pilihan design system (Klasik/Modern) dihapus di 2.4.0: hanya ada satu
 * tampilan. Nilai `design` tetap dikirim "fresh" agar data lama konsisten.
 *
 * Nilainya disimpan di system_settings lewat /api/settings/ui-design.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Palette, Check, RefreshCw, ShieldAlert } from "lucide-react";
import { api } from "../api.js";
import { showError, showSuccess } from "../utils/alert.js";
import { themeTokens } from "./tokens.js";
import { TButton, TCard } from "./kit.jsx";

const VARIANTS = [
  { id: "nyala", nama: "Flame (oranye)", swatch: ["#E8590C", "#F59E0B"], ket: "Identitas bawaan Nyala" },
  { id: "navy", nama: "Navy", swatch: ["#11267d", "#3e5bd6"], ket: "Identitas utama aplikasi" },
];

export default function ThemePanel({ currentUser }) {
  const [t, setT] = useState(() =>
    themeTokens(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light")
  );
  const [variant, setVariant] = useState("nyala");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState({});

  const boleh = currentUser?.is_admin || currentUser?.role === "helpdesk";
  const tema = useMemo(() => t, [t]);

  useEffect(() => {
    const m = new MutationObserver(() =>
      setT(themeTokens(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"))
    );
    m.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => m.disconnect();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.getUIDesign();
        setVariant(res?.variant || "nyala");
        setMeta({ updated_at: res?.updated_at, updated_by: res?.updated_by_name });
      } catch (e) {
        showError("Gagal memuat pengaturan tampilan: " + e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function simpan() {
    try {
      setBusy(true);
      await api.updateUIDesign({ design: "fresh", variant });
      showSuccess("Tema disimpan. Semua pengguna akan melihat tampilan ini pada muat berikutnya.");
      const res = await api.getUIDesign();
      setMeta({ updated_at: res?.updated_at, updated_by: res?.updated_by_name });
    } catch (e) {
      showError("Gagal menyimpan: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  function muatUlang() {
    window.location.href = window.location.pathname;
  }

  if (!boleh) {
    return (
      <div style={{ padding: 24, color: tema.text }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: tema.danger }}>
          <ShieldAlert size={18} />
          <b>Menu ini hanya untuk admin / helpdesk.</b>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: 20, overflowY: "auto", color: tema.text }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: tema.text }}>
        Tema &amp; Desain
      </h1>
      <p style={{ margin: "6px 0 18px", fontSize: 13, color: tema.textSecondary }}>
        Pengaturan ini berlaku untuk <b>seluruh pengguna</b> workspace, bukan hanya akun Anda.
      </p>

      {/* palet */}
      <TCard t={tema}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: `1px solid ${tema.border}` }}>
          <Palette size={15} color={tema.accent} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>Palet warna</span>
        </div>
        <div style={{ padding: 16, display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          {VARIANTS.map((v) => {
            const aktif = variant === v.id;
            return (
              <button
                key={v.id}
                onClick={() => setVariant(v.id)}
                style={{
                  textAlign: "left", cursor: "pointer", padding: 14, fontFamily: tema.font,
                  borderRadius: tema.radius.md,
                  border: `1px solid ${aktif ? tema.accent : tema.border}`,
                  background: aktif ? tema.accentSoft : tema.card,
                }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ display: "flex", overflow: "hidden", borderRadius: 999 }}>
                    {v.swatch.map((w) => (
                      <span key={w} style={{ width: 14, height: 26, background: w }} />
                    ))}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: aktif ? tema.accent : tema.text }}>{v.nama}</span>
                  {aktif && <Check size={14} color={tema.accent} style={{ marginLeft: "auto" }} />}
                </div>
                <p style={{ margin: "8px 0 0", fontSize: 11.5, color: tema.textSecondary }}>{v.ket}</p>
              </button>
            );
          })}
        </div>
      </TCard>

      {/* aksi */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
        <TButton t={tema} variant="primary" onClick={simpan} disabled={busy || loading}>
          Simpan untuk semua pengguna
        </TButton>
        <TButton t={tema} icon={<RefreshCw size={14} />} onClick={muatUlang}>
          Muat ulang halaman
        </TButton>
        <span style={{ fontSize: 11, color: tema.textMuted }}>
          {meta.updated_at
            ? `Terakhir diubah ${new Date(meta.updated_at).toLocaleString("id-ID")}${meta.updated_by ? ` oleh ${meta.updated_by}` : ""}`
            : "Belum pernah diubah"}
        </span>
      </div>
    </div>
  );
}
