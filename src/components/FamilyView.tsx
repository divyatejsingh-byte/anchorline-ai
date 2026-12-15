"use client";

import type { DashboardData } from "@/lib/dashboard";
import { istDate, pct, signedPct, signedUsd, usd } from "./format";
import { SourceLink } from "./ui";

const SEG = ["#0F5132", "#B45309", "#141619", "#15803D", "#D97706", "#5C626D"];
const CASH = "#D5D0C3";

export default function FamilyView({ data, onFamily }: { data: DashboardData; onFamily: (id: number) => void }) {
  const f = data.family!;
  const up = f.gainUsd >= 0;
  const mood =
    Math.abs(f.gainPct) < 0.05
      ? "Your family's capital is invested and steady."
      : up
        ? "Your family's capital is growing steadily."
        : "Markets move up and down. This is a short pilot, and every position is sold within 3 trading days.";

  const total = Math.max(1, f.equityValue);
  const parts = [
    ...f.holdings.map((h, i) => ({ key: h.symbol, label: h.symbol, value: Math.max(0, h.slice), color: SEG[i % SEG.length] })),
    { key: "cash", label: "Cash", value: Math.max(0, f.cashSlice), color: CASH },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">Client family portal</p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-[2.2rem]">{f.family.name}</h1>
        </div>
        <label className="text-xs text-slate-500">
          <span className="block pb-1 font-semibold uppercase tracking-[0.1em]">Preview a family</span>
          <select
            value={f.family.id}
            onChange={(e) => onFamily(Number(e.target.value))}
            className="w-full max-w-[17rem] rounded-lg border border-slate-300 bg-paper px-3 py-2 text-sm text-slate-800 shadow-sm sm:w-auto"
          >
            {f.families.map((x) => (
              <option key={x.id} value={x.id}>#{x.id} · {x.name}</option>
            ))}
          </select>
        </label>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-paper shadow-lift">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-600 sm:px-6">
          Your share of the Anchorline pilot pool:{" "}
          <b className="tabular-nums text-slate-900">{pct(f.family.sharePct, 2)}</b> = <b className="tabular-nums text-slate-900">{usd(f.family.principal, 2)}</b> initial capital
        </div>
        <div className="grid gap-6 p-5 sm:grid-cols-3 sm:p-6">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Current market value</div>
            <div className="mt-1.5 text-[2rem] font-semibold leading-none tabular-nums text-slate-900 sm:text-[2.25rem]">{usd(f.equityValue)}</div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Net {up ? "gain" : "change"}</div>
            <div className={`mt-1.5 text-[1.6rem] font-semibold leading-none tabular-nums ${up ? "text-gain" : "text-loss"}`}>
              <span aria-hidden className="mr-1 text-lg">{up ? "▲" : "▼"}</span>{signedUsd(f.gainUsd)}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Net return</div>
            <div className={`mt-1.5 text-[1.6rem] font-semibold leading-none tabular-nums ${up ? "text-gain" : "text-loss"}`}>{signedPct(f.gainPct)}</div>
          </div>
        </div>
        <p className="border-t border-slate-200 px-5 py-3.5 text-sm text-slate-700 sm:px-6">{mood}</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-paper p-4 shadow-card sm:p-5">
        <h2 className="font-display text-xl font-semibold text-slate-900">What your money is invested in</h2>
        <p className="mt-1 text-sm text-slate-500">Your family&apos;s proportional slice of each company the pilot currently holds.</p>

        <div className="mt-4" role="img" aria-label="Breakdown of your family's slice by holding and cash">
          <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-200">
            {parts.filter((p) => p.value > 0).map((p) => (
              <span key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label} ${usd(p.value)}`} />
            ))}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {parts.filter((p) => p.value > 0).map((p) => (
              <li key={p.key} className="flex items-center gap-1.5">
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
                <span className="font-medium">{p.label}</span>
                <span className="tabular-nums text-slate-500">{usd(p.value, 0)} · {pct((p.value / total) * 100, 1)}</span>
              </li>
            ))}
          </ul>
        </div>

        {f.holdings.length === 0 ? (
          <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">
            Right now the pool is mostly in cash: about <b className="tabular-nums">{usd(f.cashSlice, 0)}</b> of your share is waiting for a good opportunity. That is normal. The system only buys when the news is genuinely compelling.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200">
            {f.holdings.map((h, i) => (
              <li key={h.symbol} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span aria-hidden className="h-6 w-1.5 rounded-full" style={{ background: SEG[i % SEG.length] }} />
                    <span className="num rounded-lg bg-ink-900 px-2.5 py-1 text-base font-semibold text-gold">{h.symbol}</span>
                    {h.gainPct !== null && (
                      <span className={`num rounded-full px-2.5 py-0.5 text-xs font-semibold ${h.gainPct >= 0 ? "bg-emerald-50 text-gain" : "bg-red-50 text-loss"}`}>
                        {h.gainPct >= 0 ? "▲" : "▼"} {signedPct(h.gainPct, 1)} so far
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-semibold tabular-nums text-slate-900">{usd(h.slice)}</div>
                    <div className="text-xs tabular-nums text-slate-500">your slice · {pct(h.sharePctOfPortfolio, 1)} of the pool</div>
                  </div>
                </div>
                <div className="mt-3 rounded-lg bg-slate-50 px-3.5 py-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-brass-deep">Why Anchorline holds this for your family</div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">{h.why}</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  {h.url && <SourceLink url={h.url}>Read the news behind it{h.source ? ` (${h.source})` : ""}</SourceLink>}
                  {h.daysLeft !== null && (
                    <span className="num rounded-full bg-brass-soft px-2 py-0.5 font-medium text-brass-deep">
                      ⏱ Planned sale within {h.daysLeft <= 0 ? "today" : `${h.daysLeft} trading day${h.daysLeft > 1 ? "s" : ""}`}
                    </span>
                  )}
                </div>
              </li>
            ))}
            <li className="flex items-center justify-between py-4 text-sm">
              <span className="text-slate-700">Cash set aside (your slice)</span>
              <span className="font-semibold tabular-nums">{usd(f.cashSlice)}</span>
            </li>
          </ul>
        )}
      </section>

      {f.completed.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-paper p-4 shadow-card sm:p-5">
          <h2 className="font-display text-xl font-semibold text-slate-900">Recently completed</h2>
          <ul className="mt-3 divide-y divide-slate-200 text-sm">
            {f.completed.map((c, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0"><b className="num">{c.symbol}</b> <span className="text-slate-500">· sold {istDate(c.closedAt)}</span><div className="mt-0.5 text-slate-600 wrap-anywhere">{c.why}</div></div>
                <div className={`num whitespace-nowrap font-semibold ${c.outcomePct >= 0 ? "text-gain" : "text-loss"}`}>{c.outcomePct >= 0 ? "▲" : "▼"} {signedPct(c.outcomePct, 1)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 sm:p-5">
        <h2 className="font-display text-lg font-semibold text-slate-900">How your money is protected</h2>
        <ul className="mt-2 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
          {[
            "No single company ever receives more than 10% of the pool.",
            "Every position is automatically sold within 3 trading days. Nothing is held long-term.",
            "At least 5% of the pool always stays in cash.",
            "The Investment Head can pause or tighten the rules at any time.",
          ].map((t) => (
            <li key={t} className="flex gap-2"><span aria-hidden className="text-gain-bright">✓</span>{t}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">This is a paper-trading pilot using simulated money. Figures update automatically; last refreshed {istDate(data.asOf)}.</p>
      </section>
    </div>
  );
}
