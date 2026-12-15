"use client";

import type { DashboardData } from "@/lib/dashboard";
import { Donut, EquityChart } from "./charts";
import { pct, signedPct, signedUsd, toneClass, usd } from "./format";
import { Badge, Card, Empty, Kpi, SourceLink } from "./ui";

function Pillar({ ok, title, value, detail }: { ok: boolean; title: string; value: string; detail: string }) {
  return (
    <li className={`rounded-xl border p-4 ${ok ? "border-emerald-400/30 bg-emerald-400/[0.06]" : "border-red-400/40 bg-red-400/[0.08]"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">{title}</span>
        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${ok ? "bg-terminal-up/20 text-terminal-up" : "bg-terminal-down/20 text-terminal-down"}`}>{ok ? "✓ CONFIRMED" : "! ATTENTION"}</span>
      </div>
      <div className="num mt-2 text-xl font-semibold text-white">{value}</div>
      <div className="mt-1 text-xs leading-relaxed text-slate-400">{detail}</div>
    </li>
  );
}

function Guard({ ok, title, detail }: { ok: boolean; title: string; detail: string }) {
  return (
    <li className="flex items-start gap-3 rounded-lg border border-slate-200 bg-paper p-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${ok ? "bg-emerald-100 text-gain" : "bg-red-100 text-loss"}`} aria-hidden>
        {ok ? "✓" : "!"}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">{title} <Badge tone={ok ? "ok" : "danger"} dot>{ok ? "CONFIRMED" : "ATTENTION"}</Badge></div>
        <div className="mt-0.5 text-xs leading-relaxed text-slate-600">{detail}</div>
      </div>
    </li>
  );
}

function CatalystCard({ title, rows, empty, good }: { title: string; rows: NonNullable<DashboardData["anand"]>["best"]; empty: string; good: boolean }) {
  return (
    <Card title={title} className={good ? "border-t-2 border-t-gain-bright" : "border-t-2 border-t-loss"}>
      {rows.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="divide-y divide-slate-200">
          {rows.map((r, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">
                  <span className="num rounded bg-ink-900 px-1.5 py-0.5 text-xs text-gold">{r.symbol}</span>
                  <span className="text-xs font-normal text-slate-500">{r.status === "open" ? "open" : "closed"} · {r.source}</span>
                </div>
                <div className="mt-1 line-clamp-2 text-xs"><SourceLink url={r.url}>{r.headline}</SourceLink></div>
              </div>
              <div className={`num whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${good ? "bg-emerald-50 text-gain" : "bg-red-50 text-loss"}`}>{signedUsd(r.pnl)}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function AnandView({ data }: { data: DashboardData }) {
  const a = data.anand!;
  const g = a.guardrails;
  const acct = data.account;
  const up = acct.totalReturnPct >= 0;
  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-ink-950 text-white shadow-lift">
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.4fr_1fr_auto] lg:items-center">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">Executive overview · pilot pool</div>
            <div className="mt-3 text-sm text-slate-400">Current portfolio equity</div>
            <div className="mt-1 text-[2.4rem] font-semibold leading-none tabular-nums sm:text-[3.2rem]">{usd(acct.equity, 0)}</div>
            <div className="mt-2 text-sm tabular-nums text-slate-400">started at {usd(data.initialCapital, 0)}</div>
          </div>
          <div>
            <div className="text-sm text-slate-400">Overall return</div>
            <div className={`mt-1 text-[2rem] font-semibold leading-none tabular-nums sm:text-[2.4rem] ${up ? "text-terminal-up" : "text-terminal-down"}`}>
              <span aria-hidden className="mr-1 text-xl">{up ? "▲" : "▼"}</span>{signedPct(acct.totalReturnPct)}
            </div>
            <div className="mt-2 text-sm tabular-nums text-slate-400">{signedUsd(acct.totalReturnUsd, 0)}</div>
          </div>
          <div className="flex items-center gap-4 lg:flex-col lg:gap-1">
            <Donut rate={a.winRate} />
            <div className="text-sm text-slate-400 lg:text-center">
              <div className="font-semibold text-slate-200">Win rate</div>
              <div>{a.closedCount ? `${a.wins} of ${a.closedCount} closed trades` : "no closed trades yet"}</div>
            </div>
          </div>
        </div>

        <ul className="grid gap-3 border-t border-white/10 bg-white/[0.02] p-4 sm:grid-cols-3 sm:p-5" aria-label="Guardrail compliance">
          <Pillar ok={g.positionCapOk} title="Max 10% single stock" value={`${pct(g.maxPositionAtEntryPct, 2)} largest`} detail="Largest position at purchase, as a share of equity." />
          <Pillar ok={g.cashOk} title="Cash never depleted" value={`${pct(g.minCashPct, 1)} lowest`} detail={`Lowest cash balance ever recorded: ${usd(g.minCash)}. Buffer rule is at least 5%.`} />
          <Pillar ok={g.holdLimitOk} title="3-day mandatory exit" value={g.holdLimitOk ? "0 breaches" : `${g.holdViolations} breach${g.holdViolations === 1 ? "" : "es"}`} detail="Every position sold, or scheduled to be sold, inside 3 trading days." />
        </ul>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Trades executed" value={`${data.counts.executed} / ${data.counts.target}`} sub="weekly target" />
        <Kpi label="Open positions" value={data.counts.open} sub={`${data.counts.closed} completed`} />
        <Kpi label="Today" value={signedUsd(acct.dailyPnl, 0)} tone={toneClass(acct.dailyPnl)} sub="day P&L" />
      </div>

      <Card title="Equity curve vs. initial capital" subtitle="Portfolio value against the $100,000 starting benchmark (dashed line).">
        <EquityChart points={data.equityCurve} initial={data.initialCapital} />
      </Card>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        <CatalystCard title="Best performing news catalysts" rows={a.best} empty="No profitable catalysts yet." good />
        <CatalystCard title="Worst performing news catalysts" rows={a.worst} empty="No losing catalysts. Nothing to flag." good={false} />
      </div>

      <Card title="Risk guardrail detail" subtitle="Computed from the full trade and cash history, not assumed.">
        <ul className="grid gap-3 md:grid-cols-2">
          <Guard
            ok={g.positionCapOk}
            title="No single stock above 10%"
            detail={`Largest position at purchase: ${pct(g.maxPositionAtEntryPct, 2)} of equity. Largest today: ${pct(g.currentLargestPct, 2)} (can drift with prices; exits are still mandatory).`}
          />
          <Guard
            ok={g.cashOk}
            title="Zero cash overdrafts"
            detail={`Lowest cash balance ever recorded: ${usd(g.minCash)} (${pct(g.minCashPct, 1)} of equity). Buffer rule: at least 5% always kept.`}
          />
          <Guard
            ok={g.holdLimitOk}
            title="3-trading-day exit honoured"
            detail={g.holdLimitOk ? "Every position was (or is scheduled to be) sold inside its 3-trading-day window." : `${g.holdViolations} position(s) exceeded the window. See Karthik's audit ledger.`}
          />
          <Guard
            ok
            title="Risk gate actively blocking"
            detail={`${g.gateBlocks} proposed trade(s) were rejected by the deterministic gate (size, cash, sector, duplicates, confidence).`}
          />
        </ul>
      </Card>
    </div>
  );
}
