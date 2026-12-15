"use client";

import type { DashboardData } from "@/lib/dashboard";
import { EquityChart } from "./charts";
import { pct, signedPct, signedUsd, toneClass, usd } from "./format";
import { Badge, Card, Empty, Kpi, SourceLink } from "./ui";

function Guard({ ok, title, detail }: { ok: boolean; title: string; detail: string }) {
  return (
    <li className="flex items-start gap-3 rounded-lg border border-slate-200 bg-paper p-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${ok ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`} aria-hidden>
        {ok ? "✓" : "!"}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">{title} <Badge tone={ok ? "ok" : "danger"} dot>{ok ? "CONFIRMED" : "ATTENTION"}</Badge></div>
        <div className="mt-0.5 text-xs leading-relaxed text-slate-600">{detail}</div>
      </div>
    </li>
  );
}

function CatalystList({ title, rows, empty }: { title: string; rows: NonNullable<DashboardData["anand"]>["best"]; empty: string }) {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((r, i) => (
            <li key={i} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900"><span className="font-display">{r.symbol}</span> <span className="text-xs font-normal text-slate-500">· {r.status === "open" ? "open" : "closed"} · {r.source}</span></div>
                <div className="line-clamp-2 text-xs"><SourceLink url={r.url}>{r.headline}</SourceLink></div>
              </div>
              <div className={`whitespace-nowrap text-sm font-semibold tabular-nums ${toneClass(r.pnl)}`}>{signedUsd(r.pnl)}</div>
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
      <section className="rounded-2xl border border-brass/30 bg-ink-900 p-5 text-white shadow-card sm:p-7">
        <div className="text-[11px] uppercase tracking-[0.22em] text-brass">Anchorline AI · pilot pool</div>
        <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <div className="text-sm text-slate-300">Current equity</div>
            <div className="font-display text-4xl font-semibold tabular-nums sm:text-5xl">{usd(acct.equity, 0)}</div>
            <div className="mt-1 text-sm tabular-nums text-slate-400">started at {usd(data.initialCapital, 0)}</div>
          </div>
          <div>
            <div className="text-sm text-slate-300">Overall return</div>
            <div className={`font-display text-3xl font-semibold tabular-nums sm:text-4xl ${up ? "text-emerald-300" : "text-red-300"}`}>
              <span aria-hidden className="mr-1 text-2xl">{up ? "▲" : "▼"}</span>{signedPct(acct.totalReturnPct)}
            </div>
            <div className="mt-1 text-sm tabular-nums text-slate-400">{signedUsd(acct.totalReturnUsd, 0)}</div>
          </div>
          <div>
            <div className="text-sm text-slate-300">Win rate</div>
            <div className="font-display text-3xl font-semibold tabular-nums sm:text-4xl">{a.winRate === null ? "—" : `${Math.round(a.winRate * 100)}%`}</div>
            <div className="mt-1 text-sm text-slate-400">{a.closedCount ? `${a.wins} of ${a.closedCount} closed trades` : "no closed trades yet"}</div>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Trades executed" value={`${data.counts.executed} / ${data.counts.target}`} sub="weekly target" />
        <Kpi label="Open positions" value={data.counts.open} sub={`${data.counts.closed} completed`} />
        <Kpi label="Today" value={signedUsd(acct.dailyPnl, 0)} tone={toneClass(acct.dailyPnl)} sub="day P&L" />
      </div>

      <Card title="Initial capital vs current equity">
        <EquityChart points={data.equityCurve} initial={data.initialCapital} />
      </Card>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        <CatalystList title="Best performing news catalysts" rows={a.best} empty="No profitable catalysts yet." />
        <CatalystList title="Worst performing news catalysts" rows={a.worst} empty="No losing catalysts — nothing to flag." />
      </div>

      <Card title="Risk guardrail status" subtitle="Computed from the full trade and cash history, not assumed.">
        <ul className="grid gap-3 md:grid-cols-2">
          <Guard
            ok={g.positionCapOk}
            title="No single stock above 10%"
            detail={`Largest position at purchase: ${pct(g.maxPositionAtEntryPct, 2)} of equity. Largest today: ${pct(g.currentLargestPct, 2)} (can drift with prices; exits are still mandatory).`}
          />
          <Guard
            ok={g.cashOk}
            title="Zero cash overdrafts"
            detail={`Lowest cash balance ever recorded: ${usd(g.minCash)} (${pct(g.minCashPct, 1)} of equity). Buffer rule: ≥ 5% always kept.`}
          />
          <Guard
            ok={g.holdLimitOk}
            title="3-trading-day exit honoured"
            detail={g.holdLimitOk ? "Every position was (or is scheduled to be) sold inside its 3-trading-day window." : `${g.holdViolations} position(s) exceeded the window — see Karthik's audit ledger.`}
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
