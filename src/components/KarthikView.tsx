"use client";

import { useMemo, useState } from "react";
import type { DashboardData, TradeView } from "@/lib/dashboard";
import { DayPips, Sparkline, WeightBar } from "./charts";
import { EquityChart } from "./charts";
import { inr, istDateTime, pct, signedPct, signedUsd, timeAgo, toneClass, usd } from "./format";
import SimPanel from "./SimPanel";
import { Badge, Card, CountdownBadge, Empty, Kpi, SourceLink, TrustBadge, useNow } from "./ui";

type Filter = "all" | "open" | "closed" | "rejected";

const STATUS_TONE = { open: "info", closed: "ok", rejected: "danger" } as const;

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-slate-900">{children}</dd>
    </div>
  );
}

/**
 * One trade = one card. Mobile: single column (numbers, exit clock + trust, source link, rationale).
 * Desktop: numbers on the left, news source + AI rationale on the right. Nothing is hidden behind a horizontal scroll.
 */
function TradeCard({ t, now, trustWeight }: { t: TradeView; now: number; trustWeight: number | null }) {
  const [open, setOpen] = useState(false);
  const pnl = t.status === "closed" ? t.realizedPnl : t.unrealizedPnl;
  const checks = Object.entries(t.checks ?? {});
  const failed = checks.filter(([, c]) => !c.passed);
  const rationale = t.thesis || t.exitReason || "—";

  return (
    <article className="border-t border-slate-200/80 px-4 py-4 first:border-t-0 sm:px-5">
      <div className="lg:grid lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] lg:gap-8">
        {/* ── Left: identity, money, exit clock ─────────────────────────────── */}
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="font-display text-xl font-semibold leading-none tracking-tight text-slate-900">{t.symbol}</h3>
              <Badge tone={STATUS_TONE[t.status]} dot>{t.status}</Badge>
              {t.sector && <span className="text-[11px] text-slate-500">{t.sector}</span>}
            </div>
            <div className="shrink-0 text-right">
              <div className={`text-lg font-semibold leading-none tabular-nums ${toneClass(pnl)}`}>{pnl !== null ? signedUsd(pnl) : "—"}</div>
              {t.returnPct !== null && (
                <div className={`mt-1 text-xs font-medium tabular-nums ${toneClass(t.returnPct)}`}>
                  {t.returnPct > 0 ? "▲" : t.returnPct < 0 ? "▼" : "•"} {signedPct(t.returnPct)}
                </div>
              )}
            </div>
          </div>

          <dl className="mt-3 grid grid-cols-3 gap-3">
            <Stat label="Entry">{t.entryPrice !== null ? usd(t.entryPrice) : <span className="text-slate-400">{t.status === "rejected" ? "—" : "pending"}</span>}</Stat>
            <Stat label={t.status === "closed" ? "Exit" : "Last"}>
              {t.status === "closed" ? usd(t.exitPrice) : t.currentPrice !== null ? usd(t.currentPrice) : "—"}
            </Stat>
            <Stat label="Size">{t.entryValue !== null ? usd(t.entryValue, 0) : t.qty > 0 ? `${t.qty} sh` : "—"}</Stat>
          </dl>

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {t.status === "open" && (
              <>
                <CountdownBadge target={t.mustExitBy} now={now} />
                <DayPips daysLeft={t.tradingDaysLeft} />
              </>
            )}
            {t.status === "closed" && <Badge tone="neutral">sold {istDateTime(t.closedAt)}</Badge>}
            {t.status === "rejected" && <Badge tone="danger">blocked by risk gate</Badge>}
            <TrustBadge weight={trustWeight} source={t.source} />
            {t.confidence !== null && <Badge tone="neutral" title="Model conviction">conviction <span className="tabular-nums font-semibold">{Math.round(t.confidence * 100)}%</span></Badge>}
          </div>
          {t.status === "open" && <div className="mt-1.5 text-[11px] tabular-nums text-slate-500">Mandatory exit by {istDateTime(t.mustExitBy)}</div>}
        </div>

        {/* ── Right: source + rationale ─────────────────────────────────────── */}
        <div className="mt-3.5 min-w-0 lg:mt-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">News source</div>
          <div className="mt-0.5 text-sm leading-snug">
            <span className="font-medium text-slate-800">{t.source || "—"}</span>
            {t.headline && (
              <>
                <span className="text-slate-400"> · </span>
                <SourceLink url={t.url}>{t.headline}</SourceLink>
              </>
            )}
          </div>

          <div className="mt-3 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">AI rationale</div>
          <p className={`mt-0.5 whitespace-pre-line text-[13px] leading-relaxed text-slate-700 ${open ? "" : "line-clamp-4"}`}>{rationale}</p>

          {failed.length > 0 && t.status === "rejected" && (
            <p className="mt-1.5 text-xs text-loss">Blocked: {failed.map(([n, c]) => `${n.replace(/_/g, " ")} — ${c.detail}`).join("; ")}</p>
          )}

          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="mt-2 text-xs font-medium text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand"
          >
            {open ? "Show less" : "Full rationale & risk-gate checks"}
          </button>

          {open && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {t.exitReason && <p className="text-xs text-slate-600"><b className="font-semibold">Exit / reason:</b> {t.exitReason}</p>}
              <div className={`${t.exitReason ? "mt-3 " : ""}text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500`}>Deterministic risk-gate checks</div>
              <ul className="mt-1.5 grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
                {checks.length === 0 && <li className="text-slate-400">No checks recorded.</li>}
                {checks.map(([name, c]) => (
                  <li key={name} className="flex gap-2">
                    <span className={c.passed ? "text-gain" : "text-loss"} aria-label={c.passed ? "passed" : "failed"}>{c.passed ? "✔" : "✘"}</span>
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

function ManualControls({
  adminRequired, adminPin, onAdminPin, onRefresh,
}: { adminRequired: boolean; adminPin: string; onAdminPin: (p: string) => void; onRefresh: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pinInput, setPinInput] = useState("");
  const unlocked = !adminRequired || !!adminPin;

  const call = async (action: string, pinToUse: string) => {
    const res = await fetch("/api/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(pinToUse ? { "x-admin-pin": pinToUse } : {}) },
      body: JSON.stringify({ action }),
    });
    const j = (await res.json().catch(() => ({ ok: false, summary: `HTTP ${res.status}` }))) as { ok: boolean; summary: string };
    return { status: res.status, ...j };
  };

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("verify");
    setMsg(null);
    try {
      const r = await call("verify", pinInput.trim());
      if (r.ok) {
        onAdminPin(pinInput.trim());
        setPinInput("");
      } else setMsg({ ok: false, text: r.summary });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const trigger = async (action: string, label: string) => {
    setBusy(action);
    setMsg(null);
    try {
      const r = await call(action, adminPin);
      if (r.status === 401) onAdminPin(""); // wrong / expired PIN → lock again
      setMsg({ ok: r.ok, text: `${label}: ${r.summary}` });
      if (r.ok) onRefresh();
    } catch (e) {
      setMsg({ ok: false, text: `${label} failed: ${e instanceof Error ? e.message : e}` });
    } finally {
      setBusy(null);
    }
  };

  const actions: [string, string][] = [
    ["trade-cycle", "Run Cycle Now"],
    ["monitor", "Run Monitor"],
    ["email-sync", "Poll Email"],
    ["daily-report", "Send Test Report"],
  ];

  return (
    <Card
      title="Manual controls"
      subtitle="Operator actions — they bypass the scheduler window but never the risk gate. The dashboards themselves are open to view; only these buttons need the admin PIN."
      right={
        unlocked ? (
          <div className="flex flex-wrap items-center gap-2">
            {actions.map(([action, label]) => (
              <button
                key={action}
                disabled={busy !== null}
                onClick={() => trigger(action, label)}
                className="rounded-lg border border-slate-300 bg-paper px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
              >
                {busy === action ? "Running…" : label}
              </button>
            ))}
            {adminRequired && (
              <button onClick={() => onAdminPin("")} className="rounded-lg px-2 py-1.5 text-xs text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800">
                Lock
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={unlock} className="flex items-center gap-2">
            <span aria-hidden className="text-sm">🔒</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Admin PIN"
              aria-label="Admin PIN"
              className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center text-sm tracking-widest"
            />
            <button disabled={busy !== null || !pinInput.trim()} className="rounded-lg bg-ink-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
              {busy === "verify" ? "Checking…" : "Unlock controls"}
            </button>
          </form>
        )
      }
    >
      {msg ? (
        <p className={`text-sm ${msg.ok ? "text-gain" : "text-loss"}`}>{msg.text}</p>
      ) : (
        <p className="text-sm text-slate-500">
          {unlocked
            ? "Run Cycle Now fetches fresh news, asks Gemini for a thesis, applies the risk gate and places paper orders if a trade qualifies (can take up to a minute)."
            : "Locked. Enter the admin PIN to enable Run Cycle Now, Run Monitor, Poll Email and Send Test Report."}
        </p>
      )}
    </Card>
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
  const countFor = (f: Filter) => (f === "all" ? k.trades.length : k.trades.filter((t) => t.status === f).length);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi className="col-span-2 sm:col-span-1" label="Total portfolio value" value={usd(a.equity)} sub={<span className={toneClass(a.totalReturnUsd)}>{signedUsd(a.totalReturnUsd)} ({signedPct(a.totalReturnPct)})</span>} />
        <Kpi label="Available cash" value={usd(a.cash)} sub={`${pct((a.cash / Math.max(1, a.equity)) * 100, 1)} of equity · min 5%`} />
        <Kpi label="Realized P&L" value={signedUsd(a.realizedPnl)} tone={toneClass(a.realizedPnl)} sub={`${data.counts.closed} closed trade(s)`} />
        <Kpi label="Unrealized P&L" value={signedUsd(a.unrealizedPnl)} tone={toneClass(a.unrealizedPnl)} sub={`${data.counts.open} open position(s)`} />
        <Kpi
          label="Trades executed"
          value={<>{data.counts.executed} <span className="font-sans text-sm font-normal text-slate-500">/ {target} target</span></>}
          sub={`${data.counts.closed} round-trips · ${data.counts.rejected} blocked`}
        />
        <Kpi
          label="Active policy rules"
          value={
            <span className="flex flex-wrap items-center gap-2">
              {k.policy.length}
              <Badge tone={k.overrideCount > 0 ? "warn" : "ok"} dot title="Rules changed by email from squad_1">
                {k.overrideCount > 0 ? `${k.overrideCount} email override${k.overrideCount > 1 ? "s" : ""}` : "all default"}
              </Badge>
            </span>
          }
          sub="10% / position · 3-day exit · 5% cash"
        />
      </div>

      <Card title="Equity curve" subtitle="Portfolio value against the starting capital; one snapshot every 30 minutes in market hours.">
        <EquityChart points={data.equityCurve} initial={data.initialCapital} />
      </Card>

      {data.sandbox.active && <SimPanel pin={adminPin} onDone={onRefresh} missing={data.sandbox.missing} />}

      <ManualControls adminRequired={data.adminPinRequired} adminPin={adminPin} onAdminPin={onAdminPin} onRefresh={onRefresh} />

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
        <Card title="Source trust leaderboard" subtitle="Weights move after each closed trade: ±0.15·tanh(return%/2), clamped to 0.20–2.00. Tick = neutral 1.0." flush>
          {k.trust.length === 0 ? (
            <div className="p-4"><Empty>Sources appear after the first news ingestion.</Empty></div>
          ) : (
            <ul className="divide-y divide-slate-200/80">
              {k.trust.map((s, i) => (
                <li key={s.source} className="px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-3">
                    <span className="w-5 shrink-0 text-xs tabular-nums text-slate-400">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">{s.source}</div>
                      <div className="truncate text-[11px] text-slate-500">{s.domain}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <WeightBar weight={s.weight} />
                      <span className="w-9 text-right text-sm font-semibold tabular-nums">{s.weight.toFixed(2)}</span>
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

        <Card title="Active policy rules" subtitle="Defaults, plus anything changed by email (highlighted). Hard limits can be tightened by email but never loosened.">
          <ul className="divide-y divide-slate-200/80 text-sm">
            {k.policy.map((r) => (
              <li key={r.key} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 ${r.override ? "-mx-2 rounded-md bg-brass-soft/60 px-2" : ""}`}>
                <span className="text-slate-700">{r.label}</span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums text-slate-900">{r.value}</span>
                  {r.override ? <Badge tone="brass" title={r.description ?? ""}>EMAIL{r.expiresAt ? ` · until ${istDateTime(r.expiresAt)}` : ""}</Badge> : <span className="text-[11px] text-slate-400">default</span>}
                </span>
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
