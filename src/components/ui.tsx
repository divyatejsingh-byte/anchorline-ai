"use client";

import { ReactNode, useEffect, useState } from "react";
import { countdown } from "./format";

export function Card({
  title, subtitle, right, children, className = "", flush = false,
}: { title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-paper shadow-card ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-slate-200/80 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="font-display text-[15px] font-semibold tracking-tight text-slate-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-500">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      <div className={flush ? "" : "p-4 sm:p-5"}>{children}</div>
    </section>
  );
}

export function Kpi({
  label, value, sub, tone, className = "", visual, foot,
}: { label: string; value: ReactNode; sub?: ReactNode; tone?: string; className?: string; visual?: ReactNode; foot?: ReactNode }) {
  return (
    <div className={`flex flex-col rounded-xl border border-slate-200 bg-paper px-4 py-3.5 shadow-card ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</div>
          <div className={`mt-1 text-[1.5rem] font-semibold leading-tight tabular-nums ${tone ?? "text-slate-900"}`}>{value}</div>
        </div>
        {visual && <div className="shrink-0 pt-1">{visual}</div>}
      </div>
      {sub && <div className="mt-1 text-xs tabular-nums text-slate-500">{sub}</div>}
      {foot && <div className="mt-3">{foot}</div>}
    </div>
  );
}
const BADGE: Record<string, string> = {
  ok: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  warn: "bg-amber-50 text-amber-900 ring-amber-200",
  danger: "bg-red-50 text-red-900 ring-red-200",
  info: "bg-sky-50 text-sky-900 ring-sky-200",
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
  brass: "bg-brass-soft text-brass-deep ring-amber-300/60",
};
const DOT: Record<string, string> = {
  ok: "bg-emerald-600",
  warn: "bg-amber-500",
  danger: "bg-red-600",
  info: "bg-sky-600",
  neutral: "bg-slate-400",
  brass: "bg-brass",
};

/** Subtle status pill: a coloured dot + label, so state never relies on colour alone. */
export function Badge({
  children, tone = "neutral", title, dot = false,
}: { children: ReactNode; tone?: keyof typeof BADGE; title?: string; dot?: boolean }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ring-1 ring-inset ${BADGE[tone]}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} aria-hidden />}
      {children}
    </span>
  );
}

export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function CountdownBadge({ target, now }: { target: string; now: number }) {
  const c = countdown(target, now);
  return <Badge tone={c.tone} dot>⏱ <span className="tabular-nums">{c.label}</span></Badge>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <th className={`whitespace-nowrap px-3 py-2 text-left text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500 ${className}`}>{children}</th>;
}

export function SourceLink({ url, children }: { url: string; children: ReactNode }) {
  if (!url) return <span className="wrap-anywhere text-slate-600">{children}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="wrap-anywhere text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand"
    >
      {children}
      <span aria-hidden className="ml-0.5 text-[0.8em] no-underline">↗</span>
    </a>
  );
}

/** Source-trust weight on the 0.20–2.00 scale: ▲ above neutral, ▼ below, ● neutral. */
export function TrustBadge({ weight, source }: { weight: number | null; source?: string }) {
  if (weight === null) return <Badge tone="neutral" title={`No trust record yet for ${source ?? "this source"}`}>Trust —</Badge>;
  const d = weight - 1;
  const tone = d > 0.02 ? "ok" : d < -0.02 ? "danger" : "neutral";
  const glyph = d > 0.02 ? "▲" : d < -0.02 ? "▼" : "●";
  return (
    <Badge tone={tone} title={`Source-trust weight ${weight.toFixed(2)} (range 0.20–2.00, neutral 1.00)`}>
      <span aria-hidden>{glyph}</span> Trust <span className="tabular-nums font-semibold">{weight.toFixed(2)}x</span>
    </Badge>
  );
}

/** Domain chip for a news source: first letter in a badge plus the host name (no third-party favicon requests). */
export function DomainBadge({ url, name }: { url: string; name: string }) {
  let host = "";
  try {
    host = url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  const initial = (name || host || "?").trim().charAt(0).toUpperCase();
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 py-0.5 pl-0.5 pr-2 text-[11px] text-slate-600">
      <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-ink-900 text-[10px] font-bold text-gold">{initial}</span>
      <span className="truncate">{host || name || "source"}</span>
    </span>
  );
}