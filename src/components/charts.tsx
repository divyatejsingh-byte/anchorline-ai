"use client";

import { useMemo, useRef, useState } from "react";
import { istDateTime, usd } from "./format";

const LINE = "#1d4ed8"; // single-series accent
const BASE = "#64748b"; // baseline reference (recessive)

export interface CurvePoint {
  t: string;
  equity: number;
}

/**
 * Equity vs. initial capital. One series → no legend; the baseline and the end value are labelled
 * directly. Hover shows a crosshair + tooltip.
 */
export function EquityChart({ points, initial, height = 260 }: { points: CurvePoint[]; initial: number; height?: number }) {
  const W = 800;
  const H = height;
  const pad = { l: 64, r: 74, t: 16, b: 28 };
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const g = useMemo(() => {
    const pts = points.length ? points : [];
    const vals = [initial, ...pts.map((p) => p.equity)];
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi - lo < initial * 0.004) {
      lo -= initial * 0.004;
      hi += initial * 0.004;
    } else {
      const padv = (hi - lo) * 0.12;
      lo -= padv;
      hi += padv;
    }
    const t0 = pts.length ? Date.parse(pts[0].t) : Date.now();
    const t1 = pts.length > 1 ? Date.parse(pts[pts.length - 1].t) : t0 + 1;
    const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
    const xy = pts.map((p) => ({ x: pts.length > 1 ? x(Date.parse(p.t)) : (pad.l + W - pad.r) / 2, y: y(p.equity), p }));
    const ticks = [0, 1, 2, 3, 4].map((i) => lo + ((hi - lo) * i) / 4);
    return { xy, y, ticks, t0, t1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, initial, H]);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || g.xy.length === 0) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < g.xy.length; i++) if (Math.abs(g.xy[i].x - px) < Math.abs(g.xy[best].x - px)) best = i;
    setHover(best);
  };

  const last = g.xy[g.xy.length - 1];
  const hp = hover !== null ? g.xy[hover] : null;
  const path = g.xy.map((q, i) => `${i === 0 ? "M" : "L"}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");

  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Equity curve versus initial capital of ${usd(initial, 0)}`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {g.ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={g.y(v)} y2={g.y(v)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={pad.l - 8} y={g.y(v) + 4} textAnchor="end" fontSize={11} fill="#64748b">
              {usd(v, 0)}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={g.y(initial)} y2={g.y(initial)} stroke={BASE} strokeWidth={1.5} strokeDasharray="5 4" />
        <text x={W - pad.r + 6} y={g.y(initial) + 4} fontSize={11} fill="#475569">
          Start {usd(initial, 0)}
        </text>
        {g.xy.length > 1 && <path d={path} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {last && (
          <>
            <circle cx={last.x} cy={last.y} r={5} fill={LINE} stroke="#fff" strokeWidth={2} />
            <text x={Math.min(last.x + 10, W - pad.r + 6)} y={last.y - 10} fontSize={12} fontWeight={600} fill="#0f172a">
              {usd(last.p.equity, 0)}
            </text>
          </>
        )}
        {hp && (
          <>
            <line x1={hp.x} x2={hp.x} y1={pad.t} y2={H - pad.b} stroke="#94a3b8" strokeWidth={1} />
            <circle cx={hp.x} cy={hp.y} r={4} fill={LINE} stroke="#fff" strokeWidth={2} />
          </>
        )}
        {g.xy.length > 1 && (
          <>
            <text x={pad.l} y={H - 8} fontSize={11} fill="#64748b">{istDateTime(points[0].t)}</text>
            <text x={W - pad.r} y={H - 8} fontSize={11} textAnchor="end" fill="#64748b">{istDateTime(points[points.length - 1].t)}</text>
          </>
        )}
      </svg>
      {hp && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: `${(hp.x / W) * 100}%`, top: 0, transform: `translateX(${hp.x > W * 0.7 ? "-105%" : "8px"})` }}
        >
          <div className="font-semibold text-slate-900">{usd(hp.p.equity)}</div>
          <div className="text-slate-500">{istDateTime(hp.p.t)}</div>
          <div className={hp.p.equity >= initial ? "text-gain" : "text-loss"}>
            {hp.p.equity >= initial ? "+" : ""}
            {(((hp.p.equity - initial) / initial) * 100).toFixed(2)}% vs start
          </div>
        </div>
      )}
      {points.length <= 1 && (
        <p className="mt-1 text-center text-xs text-slate-500">The curve fills in as portfolio snapshots accumulate (every 30 minutes during market hours).</p>
      )}
    </div>
  );
}

export function Sparkline({ values, width = 96, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-xs text-slate-400">—</span>;
  const lo = Math.min(...values, 1);
  const hi = Math.max(...values, 1);
  const span = Math.max(0.05, hi - lo);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (width - 6) + 3).toFixed(1)},${(height - 3 - ((v - lo) / span) * (height - 6)).toFixed(1)}`);
  const lastY = pts[pts.length - 1].split(",");
  return (
    <svg width={width} height={height} role="img" aria-label={`Trust weight trend from ${values[0].toFixed(2)} to ${values[values.length - 1].toFixed(2)}`}>
      <polyline points={pts.join(" ")} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={Number(lastY[0])} cy={Number(lastY[1])} r={3} fill={LINE} stroke="#fff" strokeWidth={1.5} />
    </svg>
  );
}

/** Weight bar on the 0.2–2.0 scale with a tick at the neutral 1.0 mark. */
export function WeightBar({ weight }: { weight: number }) {
  const p = ((weight - 0.2) / 1.8) * 100;
  const mid = ((1 - 0.2) / 1.8) * 100;
  return (
    <div className="relative h-2 w-28 rounded-full bg-slate-100" title={`Weight ${weight.toFixed(2)} (range 0.20–2.00)`}>
      <div className="h-2 rounded-full" style={{ width: `${Math.max(2, Math.min(100, p))}%`, background: LINE }} />
      <div className="absolute -top-0.5 h-3 w-px bg-slate-500" style={{ left: `${mid}%` }} />
    </div>
  );
}
