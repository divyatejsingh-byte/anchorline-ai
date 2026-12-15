"use client";

import { useMemo, useState } from "react";
import type { DashboardData, TradeView } from "@/lib/dashboard";
import { BufferGauge, EquityChart, ExitBar, MiniLine, SegmentBar, Sparkline, WeightBar } from "./charts";
import { inr, istDateTime, pct, signedPct, signedUsd, timeAgo, toneClass, usd } from "./format";
import SimPanel from "./SimPanel";
import { Badge, Card, CountdownBadge, DomainBadge, Empty, Kpi, SourceLink, TrustBadge, useNow } from "./ui";

type Filter = "all" | "open" | "closed" | "rejected";

const STATUS_TONE = { open: "info", closed: "ok", rejected: "danger" } as const;

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-paper px-3 py-2">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-slate-900">{children}</dd>
    </div>
  );
}

/**
 * One trade = one card. Left: ticker, P&L pill, prices and the Day 1 → 2 → 3 exit bar. Right: news source, trust weight,
 * the AI thesis as a quote and a collapsible risk-gate checklist. Single column on mobile, nothing hidden behind horizontal scroll.
 */
function TradeCard({ t, now, trustWeight }: { t: TradeView; now: number; trustWeight: number | null }) {
  const [open, setOpen] = useState(false);
  const pnl = t.status === "closed" ? t.realizedPnl : t.unrealizedPnl;
  const checks = Object.entries(t.checks ?? {});
  const passedCount = checks.filter(([, c]) => c.passed).length;
  const failed = checks.filter(([, c]) => !c.passed);
  const allPassed = checks.length > 0 && failed.length === 0;
  const rationale = t.thesis || t.exitReason || "—";
  const pillTone = pnl === null || pnl === 0 ? "bg-slate-100 text-slate-700" : pnl > 0 ? "bg-emerald-50 text-gain ring-1 ring-inset ring-emerald-200" : "bg-red-50 text-loss ring-1 ring-inset ring-red-200";

  return (
    <article className="border-t border-slate-200 px-4 py-5 first:border-t-0 sm:px-5">
      <div className="lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-8">
        {/* Left: identity, money, exit clock */}
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
              <h3 className="num rounded-lg bg-ink-900 px-2.5 py-1 text-lg font-semibold leading-none tracking-wide text-gold">{t.symbol}</h3>
              <Badge tone={STATUS_TONE[t.status]} dot>{t.status}</Badge>
              {t.sector && <span className="text-[11px] text-slate-500">{t.sector}</span>}
            </div>
            <div className={`num shrink-0 rounded-full px-3 py-1 text-right text-sm font-semibold ${pillTone}`}>
              {pnl !== null ? signedUsd(pnl) : "—"}
              {t.returnPct !== null && <span className="ml-1.5 text-xs font-medium opacity-90">{signedPct(t.returnPct)}</span>}
            </div>
          </div>

          <dl className="mt-3.5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200">
            <Stat label="Entry">{t.entryPrice !== null ? usd(t.entryPrice) : <span className="text-slate-400">{t.status === "rejected" ? "—" : "pending"}</span>}</Stat>
            <Stat label={t.status === "closed" ? "Exit" : "Last"}>{t.status === "closed" ? usd(t.exitPrice) : t.currentPrice !== null ? usd(t.currentPrice) : "—"}</Stat>
            <Stat label="Size">{t.entryValue !== null ? usd(t.entryValue, 0) : t.qty > 0 ? `${t.qty} sh` : "—"}</Stat>
          </dl>

          <div className="mt-4">
            {t.status === "open" && (
              <>
                <ExitBar daysLeft={t.tradingDaysLeft} />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CountdownBadge target={t.mustExitBy} now={now} />
                  <span className="num text-[11px] text-slate-500">exit by {istDateTime(t.mustExitBy)}</span>
                </div>
              </>
            )}
            {t.status === "closed" && (
              <>
                <ExitBar daysLeft={null} closed />
                <div className="num mt-2 text-[11px] text-slate-500">sold {istDateTime(t.closedAt)}</div>
              </>
            )}
            {t.status === "rejected" && <Badge tone="danger">blocked by risk gate</Badge>}
          </div>
        </div>

        {/* Right: source, thesis, risk checks */}
        <div className="mt-4 min-w-0 lg:mt-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <DomainBadge url={t.url} name={t.source} />
            <TrustBadge weight={trustWeight} source={t.source} />
            {t.confidence !== null && (
              <Badge tone="brass" title="Model conviction">conviction <span className="tabular-nums font-semibold">{Math.round(t.confidence * 100)}%</span></Badge>
            )}
          </div>
          {t.headline && (
            <div className="mt-2 text-sm font-medium leading-snug text-slate-900">
              <SourceLink url={t.url}>{t.headline}</SourceLink>
            </div>
          )}

          <blockquote className="mt-3 rounded-r-lg border-l-[3px] border-brass bg-slate-50 px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brass-deep">AI investment thesis</div>
            <p className={`mt-1 whitespace-pre-line font-display text-[14.5px] leading-relaxed text-slate-800 ${open ? "" : "line-clamp-4"}`}>{rationale}</p>
          </blockquote>

          {failed.length > 0 && t.status === "rejected" && (
            <p className="mt-2 text-xs text-loss">Blocked: {failed.map(([n, c]) => `${n.replace(/_/g, " ")} — ${c.detail}`).join("; ")}</p>
          )}

          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition ${
              checks.length === 0 ? "bg-slate-100 text-slate-600 ring-slate-200" : allPassed ? "bg-emerald-50 text-gain ring-emerald-200 hover:bg-emerald-100" : "bg-red-50 text-loss ring-red-200 hover:bg-red-100"
            }`}
          >
            <span aria-hidden>{checks.length === 0 ? "•" : allPassed ? "✔" : "✘"}</span>
            <span className="tabular-nums">{checks.length === 0 ? "No checks recorded" : `${passedCount}/${checks.length} Risk Checks Passed`}</span>
            <span aria-hidden className={`transition ${open ? "rotate-180" : ""}`}>▾</span>
          </button>

          {open && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {t.exitReason && <p className="text-xs text-slate-600"><b className="font-semibold">Exit / reason:</b> {t.exitReason}</p>}
              <div className={`${t.exitReason ? "mt-3 " : ""}text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500`}>Deterministic risk-gate checks</div>
              <ul className="mt-1.5 grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
                {checks.length === 0 && <li className="text-slate-400">No checks recorded.</li>}
                {checks.map(([name, c]) => (
                  <li key={name} className="flex gap-2">
                    <span className={c.passed ? "text-gain-bright" : "text-loss"} aria-label={c.passed ? "passed" : "failed"}>{c.passed ? "✔" : "✘"}</span>
                    <span className="min-w-0 wrap-anywhere"><b className="font-medium capitalize">{name.replace(/_/g, " ")}</b> — <span className="text-slate-500">{c.detail}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
export default function KarthikView({
  data, adminPin, onAdminPin, onRefresh,
}: { data: DashboardData; adminPin: string; onAdminPin: (p: string) => void; onRefresh: () => void }) {
  const k = data.karthik!;
  const now = useNow();
  const [filter, setFilter] = useState<Filter>("all");

  const trustBySource = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of k.trust) m.set(s.source.toLowerCase(), s.weight);
    return m;
  }, [k.trust]);

  const trades = k.trades.filter((t) => filter === "all" || t.status === filter);
  const a = data.account;
  const target = data.counts.target;
  const cashPct = (a.cash / Math.max(1, a.equity)) * 100;
  const countFor = (f: Filter) => (f === "all" ? k.trades.length : k.trades.filter((t) => t.status === f).length);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Total portfolio equity"
          value={usd(a.equity)}
          sub={<span className={toneClass(a.totalReturnUsd)}>{signedUsd(a.totalReturnUsd)} ({signedPct(a.totalReturnPct)}) vs {usd(data.initialCapital, 0)}</span>}
          visual={<MiniLine values={data.equityCurve.slice(-40).map((p) => p.equity)} />}
        />
        <Kpi
          label="Cash reserve"
          value={usd(a.cash)}
          sub={`${pct(cashPct, 1)} of equity · buffer ≥ 5%`}
          foot={<BufferGauge valuePct={cashPct} minPct={5} />}
        />
        <Kpi
          label="Pilot trade pacing"
          value={<>{data.counts.executed}<span className="text-sm font-normal text-slate-500"> / {target} executed</span></>}
          sub={`${data.counts.closed} round-trips · ${data.counts.open} open · ${data.counts.rejected} blocked`}
          foot={<SegmentBar done={data.counts.executed} total={target} />}
        />
        <Kpi
          label="Daily AI operating cost"
          value={usd(k.costs.daily[0]?.usd ?? 0, 4)}
          sub={`${inr(k.costs.daily[0]?.inr ?? 0)} today (IST) · ${usd(k.costs.totalUsd, 4)} cumulative`}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi label="Realized P&L" value={signedUsd(a.realizedPnl)} tone={toneClass(a.realizedPnl)} sub={`${data.counts.closed} closed`} />
        <Kpi label="Unrealized P&L" value={signedUsd(a.unrealizedPnl)} tone={toneClass(a.unrealizedPnl)} sub={`${data.counts.open} open`} />
        <Kpi
          label="Policy rules"
          value={k.policy.length}
          sub={
            <Badge tone={k.overrideCount > 0 ? "brass" : "ok"} dot title="Rules changed by email from the authorised sender">
              {k.overrideCount > 0 ? `${k.overrideCount} email override${k.overrideCount > 1 ? "s" : ""}` : "all default"}
            </Badge>
          }
        />
      </div>
      <Card title="Equity curve" subtitle="Portfolio value against the starting capital; one snapshot every 30 minutes in market hours.">
        <EquityChart points={data.equityCurve} initial={data.initialCapital} />
      </Card>

      {data.sandbox.active && <SimPanel pin={adminPin} onDone={onRefresh} missing={data.sandbox.missing} />}

      <Card
        title="Audit ledger"
        subtitle="Every trade with its news source, AI rationale, 3-day exit clock, source-trust weight and the exact risk checks it passed."
        flush
        right={
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter trades">
            {(["all", "open", "closed", "rejected"] as Filter[]).map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${filter === f ? "bg-ink-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {f} <span className="tabular-nums opacity-70">{countFor(f)}</span>
              </button>
            ))}
          </div>
        }
      >
        {trades.length === 0 ? (
          <div className="p-4 sm:p-5">
            <Empty>No trades in this view yet. The first pre-market cycle runs at 13:45 UTC (7:15 PM IST).</Empty>
          </div>
        ) : (
          <div>{trades.map((t) => <TradeCard key={t.id} t={t} now={now} trustWeight={trustBySource.get(t.source.toLowerCase()) ?? null} />)}</div>
        )}
      </Card>

      <div className="grid gap-5 sm:gap-6 xl:grid-cols-2">
        <Card title="Source trust leaderboard" subtitle="Weights move after each closed trade: ±0.15·tanh(return%/2), clamped to 0.20x–2.00x. Tick = neutral 1.00x." flush>
          {k.trust.length === 0 ? (
            <div className="p-4"><Empty>Sources appear after the first news ingestion.</Empty></div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {k.trust.map((s, i) => (
                <li key={s.source} className="px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-3">
                    <span className="num w-5 shrink-0 text-xs text-slate-400">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-900">{s.source}</div>
                      <div className="truncate text-[11px] text-slate-500">{s.domain}</div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <WeightBar weight={s.weight} />
                      <span className="w-12 text-right text-sm font-semibold tabular-nums">{s.weight.toFixed(2)}x</span>
                    </div>
                    <div className="hidden sm:block"><Sparkline values={[s.initial, ...s.history.map((h) => h.w)]} /></div>
                  </div>
                  <div className="ml-8 mt-1 flex gap-4 text-[11px] tabular-nums text-slate-500">
                    <span>{s.trades} trade{s.trades === 1 ? "" : "s"}</span>
                    <span>win {s.winRate === null ? "—" : `${Math.round(s.winRate * 100)}%`}</span>
                    <span className={toneClass(s.trades ? s.pnl : 0)}>{s.trades ? signedUsd(s.pnl) : "—"}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Active policy rules" subtitle="Defaults, plus anything changed by email (amber, with expiry). Hard limits can be tightened by email but never loosened.">
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {k.policy.map((r) => (
              <li
                key={r.key}
                className={`rounded-lg border px-3 py-2.5 ${r.override ? "border-brass-light bg-brass-soft shadow-[0_0_0_3px_rgba(217,119,6,0.14)]" : "border-slate-200 bg-paper"}`}
              >
                <div className="text-[11px] leading-snug text-slate-500">{r.label}</div>
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold tabular-nums text-slate-900">{r.value}</span>
                  {r.override ? <Badge tone="brass" title={r.description ?? ""}>EMAIL OVERRIDE</Badge> : <span className="text-[10.5px] uppercase tracking-wide text-slate-400">default</span>}
                </div>
                {r.override && r.expiresAt && <div className="num mt-1 text-[10.5px] text-brass-deep">until {istDateTime(r.expiresAt)}</div>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card
        title="Email & policy control log"
        subtitle="Inbound mail from the authorised sender, parsed rule changes, confirmations and outbound reports. Other senders are logged but can never change policy."
        right={
          <div className="text-right text-[11px] leading-snug text-slate-500">
            <div>Daily report → <span className="font-medium text-slate-800 wrap-anywhere">{k.mail.reportTo}</span></div>
            <div>Policy changes accepted from {k.mail.policySenderCount} sender{k.mail.policySenderCount === 1 ? "" : "s"}</div>
          </div>
        }
      >
        {k.emails.length === 0 ? (
          <Empty>No emails yet. Send an instruction from squad_1@pg27.mesaschool.co (e.g. “Reduce max position size to 5%”) — it is picked up within 15 minutes.</Empty>
        ) : (
          <ol className="relative space-y-4 border-l border-slate-300 pl-5">
            {k.emails.map((e) => (
              <li key={e.id} className="relative">
                <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-paper ${e.direction === "inbound" ? "bg-brand" : "bg-slate-400"}`} />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <Badge tone={e.direction === "inbound" ? "info" : "neutral"}>{e.direction === "inbound" ? "↓ inbound" : "↑ outbound"}</Badge>
                  <span className="wrap-anywhere">{e.direction === "inbound" ? e.sender : `to ${e.recipient}`}</span>
                  <span className="tabular-nums">· {istDateTime(e.at)} ({timeAgo(e.at)})</span>
                </div>
                <div className="mt-0.5 text-sm font-medium text-slate-800 wrap-anywhere">{e.subject}</div>
                {e.action && (
                  <div className={`mt-0.5 text-xs wrap-anywhere ${e.action.startsWith("policy_updated") ? "font-medium text-brass-deep" : "text-slate-600"}`}>
                    → {e.action}
                  </div>
                )}
                {e.direction === "inbound" && e.body && <p className="mt-1 line-clamp-2 text-xs text-slate-500 wrap-anywhere">{e.body}</p>}
              </li>
            ))}
          </ol>
        )}
      </Card>

      <div className="grid gap-5 sm:gap-6 xl:grid-cols-2">
        <Card title="Decision log" subtitle="Every BUY and NO_TRADE call with its reasoning and risk-gate outcome.">
          {k.decisions.length === 0 ? (
            <Empty>No decisions yet.</Empty>
          ) : (
            <ul className="space-y-3.5">
              {k.decisions.map((d) => (
                <li key={d.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge tone={d.action === "BUY" ? (d.gatePassed ? "ok" : "danger") : "neutral"} dot>{d.action === "BUY" ? (d.gatePassed ? "BUY ✔" : "BUY blocked") : "NO_TRADE"}</Badge>
                    {d.symbol && <span className="font-display font-semibold">{d.symbol}</span>}
                    {d.conviction !== null && <span className="text-xs tabular-nums text-slate-500">conviction {Math.round(d.conviction * 100)}%</span>}
                    <span className="text-xs tabular-nums text-slate-400">{istDateTime(d.at)}</span>
                  </div>
                  <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-600">{d.rationale}</p>
                  {d.gatePassed === false && d.gateReason && d.action === "BUY" && <p className="text-xs text-loss">Gate: {d.gateReason}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="System operating cost" subtitle={`Models in use: ${k.mail.models.trade} (trade) · ${k.mail.models.fast} (fast). LLM usage priced at Gemini list rates · ₹${k.costs.rate}/USD. Alpaca paper, Supabase and Vercel free tiers cost $0.`}>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Kpi label="Cumulative" value={usd(k.costs.totalUsd, 4)} sub={inr(k.costs.totalInr)} />
            <Kpi label="Today (IST)" value={usd(k.costs.daily[0]?.usd ?? 0, 4)} sub={inr(k.costs.daily[0]?.inr ?? 0)} />
            <Kpi label="Runs logged" value={k.costs.totalRuns} sub="all job types" />
          </div>
          {k.costs.daily.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-200/80 text-sm tabular-nums">
              {k.costs.daily.slice(0, 7).map((d) => (
                <li key={d.date} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5">
                  <span className="text-slate-700">{d.date}</span>
                  <span className="flex flex-wrap gap-x-4 text-xs text-slate-500">
                    <span className="font-medium text-slate-800">{usd(d.usd, 4)}</span>
                    <span>{inr(d.inr)}</span>
                    <span>{d.runs} runs</span>
                    <span>{d.tokensIn.toLocaleString("en-US")} / {d.tokensOut.toLocaleString("en-US")} tok</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Recent system runs" subtitle="Scheduler heartbeat (monitor every 30 min, trade cycles, email poll, report)." flush>
        <ul className="divide-y divide-slate-200/80">
          {k.runs.map((r) => (
            <li key={r.id} className="px-4 py-2.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Badge tone={r.status === "success" ? "ok" : r.status === "error" ? "danger" : r.status === "skipped" ? "neutral" : "warn"} dot>{r.status}</Badge>
                <span className="text-xs font-semibold text-slate-800">{r.type}</span>
                <span className="text-xs tabular-nums text-slate-500">{istDateTime(r.at)}</span>
                {r.costUsd > 0 && <span className="text-xs tabular-nums text-slate-500">{usd(r.costUsd, 4)}</span>}
              </div>
              {r.summary && <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 wrap-anywhere">{r.summary}</p>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
