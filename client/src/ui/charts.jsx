/**
 * Grafik ringan untuk design system internal (SVG murni, tanpa pustaka chart).
 * Palet mengikuti token tema: primary #11267d, coral #e9943c, rose #b04557.
 */
import React from "react";
import { formatPersen } from "../lib/rupiah.js";

/** Area/line chart sederhana dengan gridline dan label bulan. */
export function AreaChart({ t, data = [], height = 210 }) {
  // Lebar mengikuti kontainer kartu (bukan angka tetap), tinggi tetap px,
  // supaya grafik tidak membesar melebihi kartunya.
  const wadahRef = React.useRef(null);
  const [lebar, setLebar] = React.useState(640);

  React.useEffect(() => {
    const el = wadahRef.current;
    if (!el) return undefined;
    const ukur = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setLebar(Math.max(240, w));
    };
    ukur();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", ukur);
      return () => window.removeEventListener("resize", ukur);
    }
    const ro = new ResizeObserver(ukur);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = lebar;
  const pad = { top: 16, right: 34, bottom: 26, left: 34 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const max = 100;

  if (!data.length) {
    return (
      <div ref={wadahRef} style={{ width: "100%", fontSize: 12, color: t.textMuted, padding: 12 }}>
        Belum ada riwayat progres.
      </div>
    );
  }

  const step = data.length > 1 ? w / (data.length - 1) : 0;
  const points = data.map((d, i) => ({
    x: pad.left + (data.length > 1 ? i * step : w / 2),
    y: pad.top + h - (Math.max(0, Math.min(max, d.value)) / max) * h,
    ...d,
  }));

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const area = `${line} L${points[points.length - 1].x},${pad.top + h} L${points[0].x},${pad.top + h} Z`;
  const gridY = [0, 25, 50, 75, 100];

  return (
    <div ref={wadahRef} style={{ width: "100%", height, overflow: "hidden" }}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: "block", maxHeight: height }}
        role="img"
        aria-label="Tren progres">
      <defs>
        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={t.accent} stopOpacity="0.22" />
          <stop offset="100%" stopColor={t.accent} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {gridY.map((g) => {
        const y = pad.top + h - (g / max) * h;
        return (
          <g key={g}>
            <line x1={pad.left} x2={pad.left + w} y1={y} y2={y} stroke={t.border} strokeWidth="1" />
            <text x={pad.left - 8} y={y + 3.5} textAnchor="end" fontSize="9.5" fill={t.textMuted}>
              {g}
            </text>
          </g>
        );
      })}

      <path d={area} fill="url(#areaFill)" />
      <path d={line} fill="none" stroke={t.accent} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />

      {points.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="4" fill={t.card} stroke={t.accent} strokeWidth="2" />
          <text x={p.x} y={height - 8} textAnchor="middle" fontSize="9.5" fill={t.textMuted}>
            {p.label}
          </text>
        </g>
      ))}
      </svg>
    </div>
  );
}


/** Bar horizontal untuk perbandingan (mis. progres per divisi). */
export function BarList({ t, items = [], max: maxProp, digit = 0 }) {
  const max = maxProp || Math.max(100, ...items.map((i) => i.value));
  if (!items.length) {
    return <div style={{ fontSize: 11.5, color: t.textMuted }}>Belum ada data</div>;
  }
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {items.map((it, i) => (
        <div key={i}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 11.5, color: t.textSecondary, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {it.label}
            </span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: t.text }}>{formatPersen(it.value, digit)}</span>
          </div>
          <div style={{ height: 7, borderRadius: 999, background: t.gray100, overflow: "hidden" }}>
            <div style={{
              height: "100%",
              width: `${Math.max(0, Math.min(100, (it.value / max) * 100))}%`,
              background: it.color || t.accent,
              borderRadius: 999,
            }} />
          </div>
        </div>
      ))}
    </div>
  );
}
