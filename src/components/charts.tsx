"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { istDateTime, signedPct, usd } from "./format";

const LINE = "#0F5132"; // single-series accent (forest emerald)
const BASE = "#B45309"; // starting-capital baseline (brass)
const GRID = "#E6E2D8";

export interface CurvePoint {
  t: string;
  equity: number;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(720);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    setW(Math.max(260, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);
  return [ref as React.RefObject<T>, w];
}

/**
 * Equity vs. initial capital. One series → no legend; the starting-capital baseline is labelled directly and
 * the current value + return sit in a header row (not on the plot, so nothing collides on a phone).
 * Renders at the container's real pixel width so text stays 11px on every screen. Hover/touch → crosshair + tooltip.
 */
export function EquityChart({ points, initial }: { points: CurvePoint[]; initial: number; height?: number }) {
  const [wrapRef, W] = useWidth<HTMLDivElement>();
  const small = W < 520;
  const H = small ? 210 : 260;
  const pad = { l: small ? 50 : 58, r: small ? 12 : 18, t: 14, b: 26 };
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");

  const g = useMemo(() => {
    const vals = [initial, ...points.map((p) => p.equity)];
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi - lo < initial * 0.004) {
      lo -= initial * 0.004;
      hi += initial * 0.004;
    } else {
      const padv = (hi - lo) * 0.14;
      lo -= padv;
      hi += padv;
    }
    const t0 = points.length ? Date.parse(points[0].t) : Date.now();
    const t1 = points.length > 1 ? Date.parse(points[points.length - 1].t) : t0 + 1;
    const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
    const xy = points.map((p) => ({ x: points.length > 1 ? x(Date.parse(p.t)) : (pad.l + W - pad.r) / 2, y: y(p.equity), p }));
    const ticks = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * i) / 3);
    return { xy, y, ticks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, initial, H, W]);

  const pickNearest = (clientX: number, rect: DOMRect) => {
    if (g.xy.length === 0) return;
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < g.xy.length; i++) if (Math.abs(g.xy[i].x - px) < Math.abs(g.xy[best].x - px)) best = i;
    setHover(best);
  };

  const last = g.xy[g.xy.length - 1];
  const hp = hover !== null ? g.xy[hover] : null;
  const path = g.xy.map((q, i) => `${i === 0 ? "M" : "L"}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");
  const baseY = g.y(initial);
  const area = g.xy.length > 1 ? `${path} L${last.x.toFixed(1)},${(H - pad.b).toFixed(1)} L${g.xy[0].x.toFixed(1)},${(H - pad.b).toFixed(1)} Z` : "";
  const cur = last?.p.equity ?? initial;
  const delta = cur - initial;
  const deltaPct = (delta / initial) * 100;

  return (
    <div ref={wrapRef} className="relative">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-2xl font-semibold tabular-nums text-slate-900">{usd(cur, 2)}</span>
        <span className={`text-sm font-medium tabular-nums ${delta >= 0 ? "text-gain" : "text-loss"}`}>
          {delta >= 0 ? "▲" : "▼"} {delta >= 0 ? "+" : "−"}{usd(Math.abs(delta), 2)} ({signedPct(deltaPct)})
        </span>
        <span className="text-xs text-slate-500">vs {usd(initial, 0)} starting capital</span>
      </div>
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className="num block max-w-full touch-pan-y select-none"
        role="img"
        aria-label={`Equity curve. Current ${usd(cur, 2)}, ${signedPct(deltaPct)} versus initial capital of ${usd(initial, 0)}`}
        onMouseMove={(e) => pickNearest(e.clientX, e.currentTarget.getBoundingClientRect())}
        onTouchMove={(e) => pickNearest(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}
        onTouchStart={(e) => pickNearest(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={`fill-${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={LINE} stopOpacity={0.16} />
            <stop offset="100%" stopColor={LINE} stopOpacity={0} />
          </linearGradient>
        </defs>
        {g.ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={g.y(v)} y2={g.y(v)} stroke={GRID} strokeWidth={1} />
            <text x={pad.l - 8} y={g.y(v) + 4} textAnchor="end" fontSize={11} fill="#5C626D" style={{ fontVariantNumeric: "tabular-nums" }}>
              {usd(v, 0)}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={baseY} y2={baseY} stroke={BASE} strokeWidth={1.25} strokeDasharray="5 4" />
        <text x={W - pad.r} y={baseY - 5} fontSize={10.5} textAnchor="end" fill="#8A3F06">
          Start {usd(initial, 0)}
        </text>
        {area && <path d={area} fill={`url(#fill-${gid})`} />}
        {g.xy.length > 1 && <path d={path} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {last && <circle cx={last.x} cy={last.y} r={5} fill={LINE} stroke="#FFFFFF" strokeWidth={2} />}
        {hp && (
          <>
            <line x1={hp.x} x2={hp.x} y1={pad.t} y2={H - pad.b} stroke="#9A9EA6" strokeWidth={1} />
            <circle cx={hp.x} cy={hp.y} r={4.5} fill={LINE} stroke="#FFFFFF" strokeWidth={2} />
          </>
        )}
        {g.xy.length > 1 && (
          <>
            <text x={pad.l} y={H - 7} fontSize={10.5} fill="#5C626D">{istDateTime(points[0].t)}</text>
            <text x={W - pad.r} y={H - 7} fontSize={10.5} textAnchor="end" fill="#5C626D">{istDateTime(points[points.length - 1].t)}</text>
          </>
        )}
      </svg>
      {hp && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-paper px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(Math.max(hp.x, 90), W - 90), top: 34, transform: "translateX(-50%)" }}
        >
          <div className="font-semibold tabular-nums text-slate-900">{usd(hp.p.equity)}</div>
          <div className="text-slate-500">{istDateTime(hp.p.t)}</div>
          <div className={`tabular-nums ${hp.p.equity >= initial ? "text-gain" : "text-loss"}`}>
            {signedPct(((hp.p.equity - initial) / initial) * 100)} vs start
          </div>
        </div>
      )}
      {points.length <= 1 && (
        <p className="mt-1 text-center text-xs text-slate-500">The curve fills in as portfolio snapshots accumulate (every 30 minutes during market hours).</p>
      )}
    </div>
  );
}

export function Sparkline({ values, width = 84, height = 26 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-xs text-slate-400">—</span>;
  const lo = Math.min(...values, 1);
  const hi = Math.max(...values, 1);
  const span = Math.max(0.05, hi - lo);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (width - 6) + 3).toFixed(1)},${(height - 3 - ((v - lo) / span) * (height - 6)).toFixed(1)}`);
  const lastY = pts[pts.length - 1].split(",");
  return (
    <svg width={width} height={height} role="img" aria-label={`Trust weight trend from ${values[0].toFixed(2)} to ${values[values.length - 1].toFixed(2)}`}>
      <polyline points={pts.join(" ")} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={Number(lastY[0])} cy={Number(lastY[1])} r={3} fill={LINE} stroke="#FFFFFF" strokeWidth={1.5} />
    </svg>
  );
}

/** Weight bar on the 0.2–2.0 scale with a tick at the neutral 1.0 mark. */
export function WeightBar({ weight }: { weight: number }) {
  const p = ((weight - 0.2) / 1.8) * 100;
  const mid = ((1 - 0.2) / 1.8) * 100;
  return (
    <div className="relative h-2 w-28 rounded-full bg-slate-200" title={`Weight ${weight.toFixed(2)} (range 0.20–2.00)`}>
      <div className="h-2 rounded-full" style={{ width: `${Math.max(2, Math.min(100, p))}%`, background: weightColor(weight) }} />
      <div className="absolute -top-0.5 h-3 w-px bg-slate-600" style={{ left: `${mid}%` }} />
    </div>
  );
}

/** Three pips for the mandatory 3-trading-day hold: filled = days elapsed. */
export function DayPips({ daysLeft, total = 3 }: { daysLeft: number | null; total?: number }) {
  if (daysLeft === null) return null;
  const elapsed = Math.max(0, Math.min(total, total - daysLeft));
  return (
    <span className="inline-flex items-center gap-1" role="img" aria-label={`Day ${Math.min(total, elapsed + 1)} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 w-5 rounded-full ${i < elapsed ? "bg-brass" : i === elapsed ? "bg-brass/50" : "bg-slate-200"}`} />
      ))}
    </span>
  );
}

/** Weight bar colouring: forest above neutral, crimson below. Used by the trust leaderboard. */
export function weightColor(w: number): string {
  return w > 1.02 ? "#15803D" : w < 0.98 ? "#B91C1C" : "#9A9EA6";
}

/** Tiny area-less line for KPI cards. Takes raw values; flat when there are fewer than two points. */
export function MiniLine({ values, width = 96, height = 30, color = LINE }: { values: number[]; width?: number; height?: number; color?: string }) {
  if (values.length < 2) {
    return (
      <svg width={width} height={height} aria-hidden>
        <line x1={2} x2={width - 2} y1={height / 2} y2={height / 2} stroke="#D5D0C3" strokeWidth={1.5} strokeDasharray="3 3" />
      </svg>
    );
  }
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(1e-9, hi - lo);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 6) + 3, height - 4 - ((v - lo) / span) * (height - 8)] as const);
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} aria-hidden>
      <polyline points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill={color} stroke="#FFFFFF" strokeWidth={1.2} />
    </svg>
  );
}

/** Horizontal gauge with a marker for a minimum buffer (e.g. cash must stay at or above 5%). */
export function BufferGauge({ valuePct, minPct, maxPct = 30 }: { valuePct: number; minPct: number; maxPct?: number }) {
  const pos = (v: number) => `${Math.max(0, Math.min(100, (v / maxPct) * 100))}%`;
  const ok = valuePct >= minPct;
  return (
    <div className="relative h-2 w-full rounded-full bg-slate-200" role="img" aria-label={`Cash ${valuePct.toFixed(1)}% of equity; minimum ${minPct}%`}>
      <div className={`h-2 rounded-full ${ok ? "bg-gain-bright" : "bg-loss"}`} style={{ width: pos(valuePct) }} />
      <div className="absolute -top-1 h-4 w-0.5 rounded bg-brass" style={{ left: pos(minPct) }} title={`Minimum ${minPct}%`} />
    </div>
  );
}

/** Segmented progress bar: `done` of `total` segments filled (pilot trade pacing). Total is clamped to 40 segments. */
export function SegmentBar({ done, total }: { done: number; total: number }) {
  const n = Math.max(1, Math.min(40, total));
  const filled = Math.max(0, Math.min(n, done));
  return (
    <div className="flex gap-[3px]" role="img" aria-label={`${done} of ${total} completed`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`h-2 flex-1 rounded-[2px] ${i < filled ? "bg-gain-bright" : "bg-slate-200"}`} />
      ))}
    </div>
  );
}

/** Day 1 → Day 2 → Day 3 mandatory-exit bar. `daysLeft` is trading days to the exit deadline (null = not open). */
export function ExitBar({ daysLeft, closed = false }: { daysLeft: number | null; closed?: boolean }) {
  const total = 3;
  const elapsed = closed ? total : daysLeft === null ? 0 : Math.max(0, Math.min(total, total - daysLeft));
  const current = closed ? total : Math.min(total, elapsed + 1);
  return (
    <div className="w-full" role="img" aria-label={closed ? "Exited" : `Day ${current} of ${total}, exit on day 3`}>
      <div className="grid grid-cols-3 gap-1">
        {[1, 2, 3].map((d) => {
          const state = closed || d < current ? "done" : d === current ? "now" : "todo";
          return (
            <div key={d}>
              <div className={`h-1.5 rounded-full ${state === "done" ? "bg-brass" : state === "now" ? "bg-brass-light animate-pulse" : "bg-slate-200"}`} />
              <div className={`num mt-1 text-[10px] ${state === "todo" ? "text-slate-400" : "font-semibold text-brass-deep"}`}>
                {d === 3 ? "Day 3 · auto-exit" : `Day ${d}`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Win-rate donut. `rate` is 0..1, or null when there are no closed trades yet. */
export function Donut({ rate, size = 112 }: { rate: number | null; size?: number }) {
  const r = (size - 14) / 2;
  const c = 2 * Math.PI * r;
  const pct = rate === null ? 0 : Math.max(0, Math.min(1, rate));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={rate === null ? "No closed trades yet" : `Win rate ${Math.round(pct * 100)} percent`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={9} />
      {rate !== null && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#10B981"
          strokeWidth={9}
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
      <text x="50%" y="50%" dy="0.35em" textAnchor="middle" fontSize={size * 0.22} fontWeight={600} fill="#FFFFFF" className="num">
        {rate === null ? "—" : `${Math.round(pct * 100)}%`}
      </text>
    </svg>
  );
}