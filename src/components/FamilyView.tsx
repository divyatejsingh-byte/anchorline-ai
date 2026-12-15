"use client";

import type { DashboardData } from "@/lib/dashboard";
import { istDate, pct, signedPct, signedUsd, usd } from "./format";
import { SourceLink } from "./ui";

export default function FamilyView({ data, onFamily }: { data: DashboardData; onFamily: (id: number) => void }) {
  const f = data.family!;
  const up = f.gainUsd >= 0;
  const mood =
    Math.abs(f.gainPct) < 0.05
      ? "Your family's capital is invested and steady."
      : up
        ? "Your family's capital is growing steadily."
        : "Markets move up and down — this is a short pilot, and every position is sold within 3 trading days.";

  return (
    <div className="mx-auto max-w-4xl space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Welcome</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{f.family.name}</h1>
        </div>
        <label className="text-xs text-slate-500">
          Viewing family
          <select
            value={f.family.id}
            onChange={(e) => onFamily(Number(e.target.value))}
            className="ml-2 max-w-[14rem] rounded-md border border-slate-300 bg-paper px-2 py-1 text-sm text-slate-800"
          >
            {f.families.map((x) => (
              <option key={x.id} value={x.id}>#{x.id} · {x.name}</option>
            ))}
          </select>
        </label>
      </div>

      <section className="rounded-2xl border border-brass/30 bg-gradient-to-br from-paper via-paper to-brass-soft/60 p-5 shadow-card sm:p-6">
        <p className="text-sm text-slate-600">
          Your family&apos;s share: <b className="tabular-nums text-slate-900">{pct(f.family.sharePct, 2)}</b> of the Anchorline Pilot Pool ={" "}
          <b className="tabular-nums text-slate-900">{usd(f.family.principal, 0)}</b> initial principal
        </p>
        <div className="mt-5 grid gap-5 sm:grid-cols-3">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Worth today</div>
            <div className="mt-1 font-display text-4xl font-semibold tabular-nums text-slate-900">{usd(f.equityValue)}</div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">{up ? "Gain" : "Change"} since start</div>
            <div className={`mt-1 font-display text-3xl font-semibold tabular-nums ${up ? "text-gain" : "text-loss"}`}>
              <span aria-hidden className="mr-1 text-xl">{up ? "▲" : "▼"}</span>{signedUsd(f.gainUsd)}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Return</div>
            <div className={`mt-1 font-display text-3xl font-semibold tabular-nums ${up ? "text-gain" : "text-loss"}`}>{signedPct(f.gainPct)}</div>
          </div>
        </div>
        <p className="mt-5 text-sm text-slate-700">{mood}</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-paper p-4 shadow-card sm:p-5">
        <h2 className="font-display text-lg font-semibold text-slate-900">What your money is invested in</h2>
        <p className="mt-1 text-sm text-slate-500">Your family&apos;s proportional slice of each company the pilot currently holds.</p>
        {f.holdings.length === 0 ? (
          <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
            Right now the pool is mostly in cash — about <b className="tabular-nums">{usd(f.cashSlice, 0)}</b> of your share is waiting for a good opportunity. That is normal; the system only buys when the news is genuinely compelling.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200/80">
            {f.holdings.map((h) => (
              <li key={h.symbol} className="py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-display text-xl font-semibold text-slate-900">{h.symbol}</div>
                  <div className="text-right">
                    <div className="text-lg font-semibold tabular-nums text-slate-900">{usd(h.slice)}</div>
                    <div className="text-xs tabular-nums text-slate-500">your slice · {pct(h.sharePctOfPortfolio, 1)} of the pool</div>
                  </div>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">{h.why}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  {h.url && <SourceLink url={h.url}>Read the news behind it{h.source ? ` (${h.source})` : ""}</SourceLink>}
                  {h.daysLeft !== null && (
                    <span className="rounded-full bg-brass-soft px-2 py-0.5 font-medium tabular-nums text-brass-deep">
                      ⏱ Planned sale within {h.daysLeft <= 0 ? "today" : `${h.daysLeft} trading day${h.daysLeft > 1 ? "s" : ""}`}
                    </span>
                  )}
                  {h.gainPct !== null && <span className={`tabular-nums ${h.gainPct >= 0 ? "text-gain" : "text-loss"}`}>So far {signedPct(h.gainPct, 1)}</span>}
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
          <h2 className="font-display text-lg font-semibold text-slate-900">Recently completed</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {f.completed.map((c, i) => (
              <li key={i} className="flex items-start justify-between gap-3">
                <div className="min-w-0"><b>{c.symbol}</b> <span className="text-slate-500">· sold {istDate(c.closedAt)}</span><div className="text-slate-600 wrap-anywhere">{c.why}</div></div>
                <div className={`whitespace-nowrap font-semibold tabular-nums ${c.outcomePct >= 0 ? "text-gain" : "text-loss"}`}>{c.outcomePct >= 0 ? "▲" : "▼"} {signedPct(c.outcomePct, 1)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl bg-slate-100 p-4 text-sm text-slate-700 sm:p-5">
        <h2 className="font-display font-semibold text-slate-900">How your money is protected</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>No single company ever receives more than 10% of the pool.</li>
          <li>Every position is automatically sold within 3 trading days — nothing is held long-term.</li>
          <li>At least 5% of the pool always stays in cash.</li>
          <li>The Investment Head can pause or tighten the rules at any time.</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">This is a paper-trading pilot using simulated money. Figures update automatically; last refreshed {istDate(data.asOf)}.</p>
      </section>
    </div>
  );
}
