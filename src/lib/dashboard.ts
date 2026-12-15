import { tradingDaysBetween, ymdET } from "./calendar";
import { toInr } from "./costs";
import { initialCapital, policySenders, targetEmail, usdInr } from "./env";
import { formatRuleValue, loadPolicyRows, resolvePolicy, RULE_KEYS, RULE_LABELS, RuleKey } from "./policy";
import { getPortfolioState } from "./portfolio";
import { adminPinRequired } from "./auth";
import { MODELS } from "./gemini";
import { SandboxInfo, sandboxInfo } from "./sandbox/mode";
import { db, must } from "./supabase";
import { loadTrust } from "./trust";
import {
  DecisionRow, EmailLogRow, FamilyRow, SnapshotRow, SystemRunRow, TradeRow, num,
} from "./types";
import type { View } from "./auth";

export interface TradeView {
  id: string;
  symbol: string;
  qty: number;
  status: "open" | "closed" | "rejected";
  entryPrice: number | null;
  exitPrice: number | null;
  currentPrice: number | null;
  openedAt: string;
  mustExitBy: string;
  closedAt: string | null;
  realizedPnl: number | null;
  unrealizedPnl: number | null;
  returnPct: number | null;
  thesis: string;
  plainSummary: string;
  headline: string;
  url: string;
  source: string;
  confidence: number | null;
  exitReason: string | null;
  sector: string | null;
  entryValue: number | null;
  equityAtEntry: number | null;
  tradingDaysLeft: number | null;
  checks: Record<string, { passed: boolean; detail: string }>;
}

function toTradeView(t: TradeRow, px: Map<string, number>, today: string): TradeView {
  const entry = t.entry_price === null ? null : num(t.entry_price);
  const qty = num(t.qty);
  const cur = t.status === "open" ? px.get(t.symbol) ?? null : null;
  const unreal = t.status === "open" && entry !== null && cur !== null ? (cur - entry) * qty : null;
  const realized = t.realized_pnl === null ? null : num(t.realized_pnl);
  const exit = t.exit_price === null ? null : num(t.exit_price);
  const retPct =
    entry && entry > 0
      ? t.status === "closed" && exit !== null
        ? ((exit - entry) / entry) * 100
        : cur !== null
          ? ((cur - entry) / entry) * 100
          : null
      : null;
  return {
    id: t.id,
    symbol: t.symbol,
    qty,
    status: t.status,
    entryPrice: entry,
    exitPrice: exit,
    currentPrice: cur,
    openedAt: t.opened_at,
    mustExitBy: t.must_exit_by,
    closedAt: t.closed_at,
    realizedPnl: realized,
    unrealizedPnl: unreal,
    returnPct: retPct,
    thesis: t.thesis_summary ?? "",
    plainSummary: t.plain_summary ?? "",
    headline: t.news_headline ?? "",
    url: t.news_url ?? "",
    source: t.source_name ?? "",
    confidence: t.confidence_score === null ? null : num(t.confidence_score),
    exitReason: t.exit_reason,
    sector: t.sector,
    entryValue: t.position_value_at_entry === null ? null : num(t.position_value_at_entry),
    equityAtEntry: t.equity_at_entry === null ? null : num(t.equity_at_entry),
    tradingDaysLeft: t.status === "open" ? tradingDaysBetween(today, ymdET(new Date(t.must_exit_by))) : null,
    checks: (t.rule_checks_passed ?? {}) as TradeView["checks"],
  };
}

function downsample<T>(rows: T[], max: number): T[] {
  if (rows.length <= max) return rows;
  const step = Math.ceil(rows.length / max);
  const out = rows.filter((_, i) => i % step === 0);
  if (out[out.length - 1] !== rows[rows.length - 1]) out.push(rows[rows.length - 1]);
  return out;
}

export interface DashboardData {
  view: View;
  asOf: string;
  dataSource: string;
  dataError?: string;
  initialCapital: number;
  sandbox: SandboxInfo;
  /** True in live mode: manual action buttons need the admin PIN (views themselves stay open). */
  adminPinRequired: boolean;
  account: {
    equity: number; cash: number; buyingPower: number; dailyPnl: number;
    totalReturnPct: number; totalReturnUsd: number; realizedPnl: number; unrealizedPnl: number;
  };
  counts: { executed: number; closed: number; open: number; rejected: number; target: number };
  equityCurve: { t: string; equity: number; cash: number }[];
  karthik?: KarthikData;
  family?: FamilyData;
  anand?: AnandData;
}

export interface KarthikData {
  trades: TradeView[];
  trust: {
    source: string; domain: string | null; weight: number; initial: number; trades: number; wins: number;
    winRate: number | null; pnl: number; history: { t: string; w: number }[];
  }[];
  emails: {
    id: string; direction: string; sender: string | null; recipient: string | null; subject: string | null;
    body: string; action: string | null; at: string; instruction: unknown;
  }[];
  policy: { key: string; label: string; value: string; override: boolean; expiresAt: string | null; description: string | null }[];
  overrideCount: number;
  /** Where the daily report goes and the single authorised policy sender (shown so operators can confirm the live config). */
  mail: { reportTo: string; policySenderCount: number; models: { trade: string; fast: string } };
  runs: { id: string; type: string; status: string; summary: string | null; costUsd: number; at: string }[];
  decisions: { id: string; at: string; action: string; symbol: string | null; conviction: number | null; rationale: string | null; gatePassed: boolean | null; gateReason: string | null }[];
  costs: {
    daily: { date: string; usd: number; inr: number; runs: number; tokensIn: number; tokensOut: number }[];
    totalUsd: number; totalInr: number; rate: number; totalRuns: number;
  };
}

export interface FamilyData {
  families: { id: number; name: string; sharePct: number }[];
  family: { id: number; name: string; sharePct: number; principal: number };
  equityValue: number;
  gainUsd: number;
  gainPct: number;
  cashSlice: number;
  holdings: { symbol: string; company: string; slice: number; sharePctOfPortfolio: number; why: string; url: string; source: string; daysLeft: number | null; gainPct: number | null }[];
  completed: { symbol: string; why: string; outcomePct: number; closedAt: string }[];
}

export interface AnandData {
  winRate: number | null;
  closedCount: number;
  wins: number;
  best: { symbol: string; headline: string; source: string; url: string; pnl: number; status: string }[];
  worst: { symbol: string; headline: string; source: string; url: string; pnl: number; status: string }[];
  guardrails: {
    maxPositionAtEntryPct: number;
    positionCapOk: boolean;
    minCash: number;
    cashOk: boolean;
    minCashPct: number;
    holdLimitOk: boolean;
    holdViolations: number;
    currentLargestPct: number;
    gateBlocks: number;
  };
}

export async function buildDashboard(view: View, familyId = 1): Promise<DashboardData> {
  const initial = initialCapital();
  const today = ymdET(new Date());
  const [port, tradesRaw, snapsRaw, famRaw, policyRows] = await Promise.all([
    getPortfolioState(),
    db().from("trades").select("*").order("opened_at", { ascending: false }).limit(1000),
    db().from("portfolio_snapshots").select("*").order("captured_at", { ascending: true }).limit(5000),
    db().from("family_allocations").select("*").order("id"),
    loadPolicyRows(),
  ]);
  const tradeRows = (must(tradesRaw, "trades") ?? []) as TradeRow[];
  const snaps = (must(snapsRaw, "snapshots") ?? []) as SnapshotRow[];
  const families = ((must(famRaw, "families") ?? []) as FamilyRow[]).map((f) => ({ ...f, share_pct: num(f.share_pct), initial_principal: num(f.initial_principal) }));

  const px = new Map<string, number>(port.positions.map((p) => [p.symbol, num(p.current_price)]));
  const trades = tradeRows.map((t) => toTradeView(t, px, today));
  const open = trades.filter((t) => t.status === "open");
  const closed = trades.filter((t) => t.status === "closed");
  const rejected = trades.filter((t) => t.status === "rejected");

  const realized = closed.reduce((s, t) => s + num(t.realizedPnl), 0);
  const unrealized =
    port.source === "alpaca"
      ? port.positions.reduce((s, p) => s + num(p.unrealized_pl), 0)
      : open.reduce((s, t) => s + num(t.unrealizedPnl), 0);

  const curve = downsample(
    snaps.map((s) => ({ t: s.captured_at, equity: num(s.equity), cash: num(s.cash) })),
    400,
  );
  if (port.source === "alpaca") curve.push({ t: port.asOf, equity: port.equity, cash: port.cash });

  const data: DashboardData = {
    view,
    asOf: port.asOf,
    dataSource: port.source,
    dataError: port.error,
    initialCapital: initial,
    sandbox: sandboxInfo(),
    adminPinRequired: adminPinRequired(),
    account: {
      equity: port.equity, cash: port.cash, buyingPower: port.buyingPower, dailyPnl: port.dailyPnl,
      totalReturnPct: port.totalReturnPct, totalReturnUsd: port.totalReturnUsd, realizedPnl: realized, unrealizedPnl: unrealized,
    },
    counts: {
      executed: open.length + closed.length,
      closed: closed.length,
      open: open.length,
      rejected: rejected.length,
      target: resolvePolicy(policyRows).targetWeeklyTrades,
    },
    equityCurve: curve,
  };

  if (view === "karthik") data.karthik = await karthikData(trades, policyRows);
  if (view === "family") data.family = familyData(families, familyId, port.equity, port.cash, port.positions, open, closed, initial);
  if (view === "anand") data.anand = anandData(trades, snaps, port.equity, port.cash, port.positions);
  return data;
}

async function karthikData(trades: TradeView[], policyRows: Awaited<ReturnType<typeof loadPolicyRows>>): Promise<KarthikData> {
  const [trust, histRaw, emailRaw, runsRaw, decRaw, costRaw] = await Promise.all([
    loadTrust(),
    db().from("trust_history").select("source_name,weight,created_at").order("created_at", { ascending: true }).limit(2000),
    db().from("email_logs").select("*").order("processed_at", { ascending: false }).limit(50),
    db().from("system_runs").select("*").order("created_at", { ascending: false }).limit(40),
    db().from("trade_decisions").select("*").order("created_at", { ascending: false }).limit(30),
    db().from("system_runs").select("created_at,estimated_cost_usd,llm_tokens_in,llm_tokens_out").order("created_at", { ascending: true }).limit(5000),
  ]);
  const hist = (must(histRaw, "trust_history") ?? []) as { source_name: string; weight: number; created_at: string }[];
  const emails = (must(emailRaw, "emails") ?? []) as EmailLogRow[];
  const runs = (must(runsRaw, "runs") ?? []) as SystemRunRow[];
  const decisions = (must(decRaw, "decisions") ?? []) as DecisionRow[];
  const costRows = (must(costRaw, "costs") ?? []) as { created_at: string; estimated_cost_usd: number; llm_tokens_in: number; llm_tokens_out: number }[];

  const policy = resolvePolicy(policyRows);
  const policyList = RULE_KEYS.map((k: RuleKey) => {
    const ov = policy.overrides.find((o) => o.rule_key === k);
    return {
      key: k,
      label: RULE_LABELS[k],
      value: formatRuleValue(k, policy.values[k]),
      override: !!ov,
      expiresAt: ov?.expires_at ?? null,
      description: ov?.description ?? null,
    };
  });

  const days = new Map<string, { usd: number; runs: number; tin: number; tout: number }>();
  for (const r of costRows) {
    const d = new Date(r.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const cur = days.get(d) ?? { usd: 0, runs: 0, tin: 0, tout: 0 };
    cur.usd += num(r.estimated_cost_usd);
    cur.runs += 1;
    cur.tin += num(r.llm_tokens_in);
    cur.tout += num(r.llm_tokens_out);
    days.set(d, cur);
  }
  const daily = Array.from(days, ([date, v]) => ({
    date, usd: v.usd, inr: toInr(v.usd), runs: v.runs, tokensIn: v.tin, tokensOut: v.tout,
  })).sort((a, b) => b.date.localeCompare(a.date));
  const totalUsd = costRows.reduce((s, r) => s + num(r.estimated_cost_usd), 0);

  return {
    trades,
    trust: trust
      .map((s) => ({
        source: s.source_name,
        domain: s.domain,
        weight: s.current_weight,
        initial: num(s.initial_weight, 1),
        trades: s.total_trades,
        wins: s.winning_trades,
        winRate: s.total_trades > 0 ? s.winning_trades / s.total_trades : null,
        pnl: s.cumulative_pnl,
        history: hist.filter((h) => h.source_name === s.source_name).map((h) => ({ t: h.created_at, w: num(h.weight) })),
      }))
      .sort((a, b) => b.weight - a.weight),
    emails: emails.map((e) => ({
      id: e.id, direction: e.direction, sender: e.sender, recipient: e.recipient, subject: e.subject,
      body: (e.body_text ?? "").slice(0, 600), action: e.action_taken, at: e.processed_at, instruction: e.parsed_instruction,
    })),
    policy: policyList,
    overrideCount: policy.overrides.length,
    mail: { reportTo: targetEmail(), policySenderCount: policySenders().length, models: { trade: MODELS.trade(), fast: MODELS.fast() } },
    runs: runs.map((r) => ({ id: r.id, type: r.run_type, status: r.status, summary: r.summary, costUsd: num(r.estimated_cost_usd), at: r.created_at })),
    decisions: decisions.map((d) => ({
      id: d.id, at: d.created_at, action: d.action, symbol: d.symbol, conviction: d.conviction_score === null ? null : num(d.conviction_score),
      rationale: d.rationale, gatePassed: d.gate_passed, gateReason: d.gate_reason,
    })),
    costs: { daily, totalUsd, totalInr: toInr(totalUsd), rate: usdInr(), totalRuns: costRows.length },
  };
}

function familyData(
  families: (FamilyRow & { share_pct: number; initial_principal: number })[],
  familyId: number,
  equity: number,
  cash: number,
  positions: Awaited<ReturnType<typeof getPortfolioState>>["positions"],
  open: TradeView[],
  closed: TradeView[],
  initial: number,
): FamilyData {
  const fam = families.find((f) => f.id === familyId) ?? families[0] ?? { id: 1, family_name: "Family 1", share_pct: 8.5, initial_principal: initial * 0.085 };
  const share = fam.share_pct / 100;
  const equityValue = equity * share;
  const principal = initial * share;
  const holdings = positions
    .map((p) => {
      const t = open.find((o) => o.symbol === p.symbol);
      const mv = num(p.market_value);
      return {
        symbol: p.symbol,
        company: p.symbol,
        slice: mv * share,
        sharePctOfPortfolio: equity > 0 ? (mv / equity) * 100 : 0,
        why: t?.plainSummary || t?.thesis || "Held following a recent company announcement.",
        url: t?.url ?? "",
        source: t?.source ?? "",
        daysLeft: t?.tradingDaysLeft ?? null,
        gainPct: num(p.unrealized_plpc) * 100,
      };
    })
    .sort((a, b) => b.slice - a.slice);
  return {
    families: families.map((f) => ({ id: f.id, name: f.family_name, sharePct: f.share_pct })),
    family: { id: fam.id, name: fam.family_name, sharePct: fam.share_pct, principal },
    equityValue,
    gainUsd: equityValue - principal,
    gainPct: principal > 0 ? ((equityValue - principal) / principal) * 100 : 0,
    cashSlice: cash * share,
    holdings,
    completed: closed.slice(0, 6).map((t) => ({
      symbol: t.symbol,
      why: t.plainSummary || t.thesis,
      outcomePct: t.returnPct ?? 0,
      closedAt: t.closedAt ?? t.openedAt,
    })),
  };
}

function anandData(
  trades: TradeView[],
  snaps: SnapshotRow[],
  equity: number,
  cash: number,
  positions: Awaited<ReturnType<typeof getPortfolioState>>["positions"],
): AnandData {
  const closed = trades.filter((t) => t.status === "closed");
  const wins = closed.filter((t) => num(t.realizedPnl) > 0).length;
  const scored = trades
    .filter((t) => t.status !== "rejected")
    .map((t) => ({
      symbol: t.symbol, headline: t.headline, source: t.source, url: t.url, status: t.status,
      pnl: t.status === "closed" ? num(t.realizedPnl) : num(t.unrealizedPnl),
    }))
    .filter((t) => t.headline);
  const sorted = [...scored].sort((a, b) => b.pnl - a.pnl);

  const placed = trades.filter((t) => t.status !== "rejected");
  const maxEntry = placed.reduce((m, t) => {
    const eq = tradeEquity(t);
    return t.entryValue !== null && eq > 0 ? Math.max(m, t.entryValue / eq) : m;
  }, 0);
  const minCash = Math.min(cash, ...snaps.map((s) => num(s.cash)));
  const minCashPct = Math.min(equity > 0 ? cash / equity : 1, ...snaps.map((s) => (num(s.equity) > 0 ? num(s.cash) / num(s.equity) : 1)));
  const now = Date.now();
  const holdViolations = trades.filter((t) => {
    if (t.status === "closed" && t.closedAt) return Date.parse(t.closedAt) > Date.parse(t.mustExitBy) + 30 * 60_000;
    if (t.status === "open") return now > Date.parse(t.mustExitBy) + 2 * 3600_000;
    return false;
  }).length;
  const largest = positions.reduce((m, p) => Math.max(m, equity > 0 ? Math.abs(num(p.market_value)) / equity : 0), 0);

  return {
    winRate: closed.length ? wins / closed.length : null,
    closedCount: closed.length,
    wins,
    best: sorted.filter((t) => t.pnl > 0).slice(0, 3),
    worst: [...sorted].reverse().filter((t) => t.pnl < 0).slice(0, 3),
    guardrails: {
      maxPositionAtEntryPct: maxEntry * 100,
      positionCapOk: maxEntry <= 0.1005,
      minCash,
      cashOk: minCash >= 0,
      minCashPct: minCashPct * 100,
      holdLimitOk: holdViolations === 0,
      holdViolations,
      currentLargestPct: largest * 100,
      gateBlocks: trades.filter((t) => t.status === "rejected").length,
    },
  };
}

function tradeEquity(t: TradeView): number {
  return t.equityAtEntry ?? initialCapital();
}
