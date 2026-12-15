"use client";

import { useState } from "react";
import type { DashboardData, TradeView } from "@/lib/dashboard";
import { Sparkline, WeightBar } from "./charts";
import { inr, istDateTime, pct, signedPct, signedUsd, timeAgo, toneClass, usd } from "./format";
import SimPanel from "./SimPanel";
import { Badge, Card, CountdownBadge, Empty, Kpi, SourceLink, Th, useNow } from "./ui";

type Filter = "all" | "open" | "closed" | "rejected";

function TradeRow({ t, now }: { t: TradeView; now: number }) {
  const [open, setOpen] = useState(false);
  const pnl = t.status === "closed" ? t.realizedPnl : t.unrealizedPnl;
  const checks = Object.entries(t.checks ?? {});
  return (
    <>
      <tr className="cursor-pointer border-t border-slate-100 align-top hover:bg-slate-50" onClick={() => setOpen((o) => !o)}>
        <td className="px-3 py-2.5">
          <div className="font-semibold text-slate-900">{t.symbol}</div>
          <div className="text-xs text-slate-500">{t.qty > 0 ? `${t.qty} sh` : "—"}</div>
        </td>
        <td className="px-3 py-2.5">
          <Badge tone={t.status === "open" ? "info" : t.status === "closed" ? "ok" : "danger"}>{t.status}</Badge>
        </td>
        <td className="px-3 py-2.5 tabular-nums">{t.entryPrice !== null ? usd(t.entryPrice) : <span className="text-slate-400">{t.status === "rejected" ? "—" : "pending"}</span>}</td>
        <td className="px-3 py-2.5 tabular-nums">
          {t.status === "closed" ? usd(t.exitPrice) : t.currentPrice !== null ? <span className="text-slate-600" title="Last price">{usd(t.currentPrice)}*</span> : "—"}
        </td>
        <td className={`px-3 py-2.5 tabular-nums ${toneClass(pnl)}`}>
          {pnl !== null ? signedUsd(pnl) : "—"}
          {t.returnPct !== null && <div className="text-xs">{signedPct(t.returnPct)}</div>}
        </td>
        <td className="px-3 py-2.5">
          {t.status === "open" ? (
            <div className="space-y-1">
              <CountdownBadge target={t.mustExitBy} now={now} />
              <div className="text-[11px] text-slate-500">by {istDateTime(t.mustExitBy)}</div>
            </div>
          ) : t.status === "closed" ? (
            <div className="text-xs text-slate-500">{t.exitReason?.split(":")[0] ?? "closed"}<br />{istDateTime(t.closedAt)}</div>
          ) : (
            <span className="text-xs text-slate-400">blocked</span>
          )}
        </td>
        <td className="px-3 py-2.5 tabular-nums">{t.confidence !== null ? `${Math.round(t.confidence * 100)}%` : "—"}</td>
        <td className="max-w-[16rem] px-3 py-2.5">
          <div className="text-xs font-medium text-slate-700">{t.source || "—"}</div>
          <div className="line-clamp-2 text-xs">
            <SourceLink url={t.url}>{t.headline || "Source link"}</SourceLink>
          </div>
        </td>
        <td className="max-w-[22rem] px-3 py-2.5 text-xs text-slate-600">
          <div className="line-clamp-3">{t.thesis || t.exitReason || "—"}</div>
        </td>
      </tr>
      {open && (
        <tr className="bg-slate-50">
          <td colSpan={9} className="px-5 py-4 text-sm">
            <p className="whitespace-pre-line text-slate-700">{t.thesis}</p>
            {t.exitReason && <p className="mt-2 text-xs text-slate-500"><b>Exit / reason:</b> {t.exitReason}</p>}
            <div className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Deterministic risk-gate checks</div>
            <ul className="mt-1 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
              {checks.length === 0 && <li className="text-slate-400">No checks recorded.</li>}
              {checks.map(([name, c]) => (
                <li key={name} className="flex gap-2">
                  <span className={c.passed ? "text-gain" : "text-loss"}>{c.passed ? "✔" : "✘"}</span>
                  <span><b className="font-medium">{name.replace(/_/g, " ")}</b> — <span className="text-slate-500">{c.detail}</span></span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

export default function KarthikView({ data, pin, onRefresh }: { data: DashboardData; pin: string; onRefresh: () => void }) {
  const k = data.karthik!;
  const now = useNow();
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const trigger = async (action: string, label: string) => {
    setBusy(action);
    setMsg(null);
    try {
      const res = await fetch("/api/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(pin ? { "x-dashboard-pin": pin } : {}) },
        body: JSON.stringify({ action }),
      });
      const j = (await res.json()) as { ok: boolean; summary: string };
      setMsg({ ok: j.ok, text: `${label}: ${j.summary}` });
    } catch (e) {
      setMsg({ ok: false, text: `${label} failed: ${e instanceof Error ? e.message : e}` });
    } finally {
      setBusy(null);
    }
  };

  const trades = k.trades.filter((t) => filter === "all" || t.status === filter);
  const a = data.account;
  const target = data.counts.target;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total portfolio value" value={usd(a.equity)} sub={<span className={toneClass(a.totalReturnUsd)}>{signedUsd(a.totalReturnUsd)} ({signedPct(a.totalReturnPct)}) vs {usd(data.initialCapital, 0)}</span>} />
        <Kpi label="Available cash" value={usd(a.cash)} sub={`${pct((a.cash / Math.max(1, a.equity)) * 100, 1)} of equity · buffer ≥ 5%`} />
        <Kpi label="Realized P&L" value={signedUsd(a.realizedPnl)} tone={toneClass(a.realizedPnl)} sub={`${data.counts.closed} closed trade(s)`} />
        <Kpi label="Unrealized P&L" value={signedUsd(a.unrealizedPnl)} tone={toneClass(a.unrealizedPnl)} sub={`${data.counts.open} open position(s)`} />
        <Kpi
          label="Trades executed"
          value={<>{data.counts.executed} <span className="text-base font-normal text-slate-500">/ {target} target</span></>}
          sub={`${data.counts.closed} completed round-trips · ${data.counts.rejected} blocked by gate`}
        />
        <Kpi
          label="Active policy rules"
          value={
            <span className="flex items-center gap-2">
              {k.policy.length}
              <Badge tone={k.overrideCount > 0 ? "warn" : "ok"} title="Rules changed by email from squad_1">
                {k.overrideCount > 0 ? `${k.overrideCount} email override${k.overrideCount > 1 ? "s" : ""}` : "all default"}
              </Badge>
            </span>
          }
          sub="Hard limits: 10% / position · 3-day exit · 5% cash"
        />
      </div>

      {data.sandbox.active && <SimPanel pin={pin} onDone={onRefresh} missing={data.sandbox.missing} />}

      <Card
        title="Manual controls"
        subtitle="Live verification — manual runs bypass the scheduler window but never the risk gate."
        right={
          <div className="flex flex-wrap gap-2">
            {[
              ["trade-cycle", "Run Cycle Now"],
              ["monitor", "Run Monitor"],
              ["email-sync", "Poll Email"],
              ["daily-report", "Send Test Report"],
            ].map(([action, label]) => (
              <button
                key={action}
                disabled={busy !== null}
                onClick={() => trigger(action, label)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
              >
                {busy === action ? "Running…" : label}
              </button>
            ))}
          </div>
        }
      >
        {msg ? (
          <p className={`text-sm ${msg.ok ? "text-gain" : "text-loss"}`}>{msg.text}</p>
        ) : (
          <p className="text-sm text-slate-500">Run Cycle Now fetches fresh news, asks Gemini for a thesis, applies the risk gate and places paper orders if a trade qualifies (can take up to a minute).</p>
        )}
      </Card>

      <Card
        title="Audit ledger"
        subtitle="Every trade with its AI rationale, source and the exact risk checks it passed. Click a row to expand. *Last price for open positions."
        right={
          <div className="flex gap-1">
            {(["all", "open", "closed", "rejected"] as Filter[]).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${filter === f ? "bg-ink-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
                {f}
              </button>
            ))}
          </div>
        }
      >
        {trades.length === 0 ? (
          <Empty>No trades in this view yet. The first pre-market cycle runs at 13:45 UTC (7:15 PM IST).</Empty>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr>
                  <Th>Ticker</Th><Th>Status</Th><Th>Entry</Th><Th>Exit / last</Th><Th>P&amp;L</Th><Th>3-day exit</Th><Th>Conf.</Th><Th>Source &amp; story</Th><Th>AI rationale</Th>
                </tr>
              </thead>
              <tbody>{trades.map((t) => <TradeRow key={t.id} t={t} now={now} />)}</tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Source trust leaderboard" subtitle="Weights move after each closed trade: +/− 0.15·tanh(return%/2), clamped to 0.20–2.00. Tick = neutral 1.0.">
          {k.trust.length === 0 ? (
            <Empty>Sources appear after the first news ingestion.</Empty>
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead><tr><Th>#</Th><Th>Source</Th><Th>Weight</Th><Th>Trend</Th><Th>Trades</Th><Th>Win rate</Th><Th>P&amp;L</Th></tr></thead>
                <tbody>
                  {k.trust.map((s, i) => (
                    <tr key={s.source} className="border-t border-slate-100">
                      <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                      <td className="px-3 py-2"><div className="font-medium text-slate-800">{s.source}</div><div className="text-[11px] text-slate-400">{s.domain}</div></td>
                      <td className="px-3 py-2"><div className="flex items-center gap-2"><WeightBar weight={s.weight} /><span className="tabular-nums text-xs font-semibold">{s.weight.toFixed(2)}</span></div></td>
                      <td className="px-3 py-2"><Sparkline values={[s.initial, ...s.history.map((h) => h.w)]} /></td>
                      <td className="px-3 py-2 tabular-nums">{s.trades}</td>
                      <td className="px-3 py-2 tabular-nums">{s.winRate === null ? "—" : `${Math.round(s.winRate * 100)}%`}</td>
                      <td className={`px-3 py-2 tabular-nums ${toneClass(s.pnl)}`}>{s.trades ? signedUsd(s.pnl) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Active policy rules" subtitle="Defaults, plus anything changed by email (highlighted). Hard limits can be tightened by email but never loosened.">
          <ul className="divide-y divide-slate-100 text-sm">
            {k.policy.map((r) => (
              <li key={r.key} className={`flex items-center justify-between gap-3 py-2 ${r.override ? "-mx-2 rounded-md bg-blue-50 px-2" : ""}`}>
                <span className="text-slate-700">{r.label}</span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums text-slate-900">{r.value}</span>
                  {r.override ? <Badge tone="info" title={r.description ?? ""}>EMAIL{r.expiresAt ? ` · until ${istDateTime(r.expiresAt)}` : ""}</Badge> : <span className="text-[11px] text-slate-400">default</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Email & policy control log" subtitle="Inbound mail from squad_1@pg27.mesaschool.co, parsed rule changes, confirmations and outbound reports. Other senders are logged but can never change policy.">
        {k.emails.length === 0 ? (
          <Empty>No emails yet. Send an instruction from squad_1@pg27.mesaschool.co (e.g. “Reduce max position size to 5%”) — it is picked up within 15 minutes.</Empty>
        ) : (
          <ol className="relative space-y-4 border-l border-slate-200 pl-5">
            {k.emails.map((e) => (
              <li key={e.id} className="relative">
                <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${e.direction === "inbound" ? "bg-brand" : "bg-slate-400"}`} />
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Badge tone={e.direction === "inbound" ? "info" : "neutral"}>{e.direction === "inbound" ? "↓ inbound" : "↑ outbound"}</Badge>
                  <span>{e.direction === "inbound" ? e.sender : `to ${e.recipient}`}</span>
                  <span>· {istDateTime(e.at)} ({timeAgo(e.at)})</span>
                </div>
                <div className="mt-0.5 text-sm font-medium text-slate-800">{e.subject}</div>
                {e.action && (
                  <div className={`mt-0.5 text-xs ${e.action.startsWith("policy_updated") ? "font-medium text-blue-800" : "text-slate-600"}`}>
                    → {e.action}
                  </div>
                )}
                {e.direction === "inbound" && e.body && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{e.body}</p>}
              </li>
            ))}
          </ol>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Decision log" subtitle="Every BUY and NO_TRADE call with its reasoning and risk-gate outcome.">
          {k.decisions.length === 0 ? (
            <Empty>No decisions yet.</Empty>
          ) : (
            <ul className="space-y-3">
              {k.decisions.map((d) => (
                <li key={d.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={d.action === "BUY" ? (d.gatePassed ? "ok" : "danger") : "neutral"}>{d.action === "BUY" ? (d.gatePassed ? "BUY ✔" : "BUY blocked") : "NO_TRADE"}</Badge>
                    {d.symbol && <span className="font-semibold">{d.symbol}</span>}
                    {d.conviction !== null && <span className="text-xs text-slate-500">conviction {Math.round(d.conviction * 100)}%</span>}
                    <span className="text-xs text-slate-400">{istDateTime(d.at)}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-3 text-xs text-slate-600">{d.rationale}</p>
                  {d.gatePassed === false && d.gateReason && d.action === "BUY" && <p className="text-xs text-loss">Gate: {d.gateReason}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="System operating cost" subtitle={`LLM usage priced at Gemini list rates · ₹${k.costs.rate}/USD. Alpaca paper, Supabase and Vercel free tiers cost $0.`}>
          <div className="grid grid-cols-3 gap-3">
            <Kpi label="Cumulative" value={usd(k.costs.totalUsd, 4)} sub={inr(k.costs.totalInr)} />
            <Kpi label="Today (IST)" value={usd(k.costs.daily[0]?.usd ?? 0, 4)} sub={inr(k.costs.daily[0]?.inr ?? 0)} />
            <Kpi label="Runs logged" value={k.costs.totalRuns} sub="all job types" />
          </div>
          {k.costs.daily.length > 0 && (
            <table className="mt-4 min-w-full text-sm">
              <thead><tr><Th>Date (IST)</Th><Th>USD</Th><Th>INR</Th><Th>Runs</Th><Th>Tokens in / out</Th></tr></thead>
              <tbody>
                {k.costs.daily.slice(0, 7).map((d) => (
                  <tr key={d.date} className="border-t border-slate-100 tabular-nums">
                    <td className="px-3 py-1.5">{d.date}</td><td className="px-3 py-1.5">{usd(d.usd, 4)}</td><td className="px-3 py-1.5">{inr(d.inr)}</td>
                    <td className="px-3 py-1.5">{d.runs}</td><td className="px-3 py-1.5 text-xs text-slate-500">{d.tokensIn.toLocaleString()} / {d.tokensOut.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title="Recent system runs" subtitle="Scheduler heartbeat (monitor every 30 min, trade cycles, email poll, report).">
        <div className="-mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead><tr><Th>When</Th><Th>Type</Th><Th>Status</Th><Th>Cost</Th><Th>Summary</Th></tr></thead>
            <tbody>
              {k.runs.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap px-3 py-1.5 text-xs text-slate-500">{istDateTime(r.at)}</td>
                  <td className="px-3 py-1.5 text-xs font-medium">{r.type}</td>
                  <td className="px-3 py-1.5"><Badge tone={r.status === "success" ? "ok" : r.status === "error" ? "danger" : r.status === "skipped" ? "neutral" : "warn"}>{r.status}</Badge></td>
                  <td className="px-3 py-1.5 text-xs tabular-nums">{r.costUsd > 0 ? usd(r.costUsd, 4) : "—"}</td>
                  <td className="max-w-xl px-3 py-1.5 text-xs text-slate-600"><div className="line-clamp-2">{r.summary}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
