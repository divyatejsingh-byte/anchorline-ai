import { db, must } from "./supabase";
import { SourceTrustRow, TradeRow, num } from "./types";

export const TRUST_MIN = 0.2;
export const TRUST_MAX = 2.0;

const ALIAS: Record<string, string> = {
  benzinga: "Benzinga",
  reuters: "Reuters",
  bloomberg: "Bloomberg",
  cnbc: "CNBC",
  marketwatch: "MarketWatch",
  "wall street journal": "Wall Street Journal",
  wsj: "Wall Street Journal",
  "yahoo": "Yahoo Finance",
  "yahoo finance": "Yahoo Finance",
  "seeking alpha": "Seeking Alpha",
  "sec edgar": "SEC EDGAR",
  sec: "SEC EDGAR",
  "business wire": "Business Wire",
  businesswire: "Business Wire",
  "pr newswire": "PR Newswire",
  prnewswire: "PR Newswire",
  globenewswire: "GlobeNewswire",
  "the motley fool": "The Motley Fool",
  "motley fool": "The Motley Fool",
  barrons: "Barron's",
  "barron's": "Barron's",
};

/** Normalise provider source strings so "benzinga" and "Benzinga" share one trust record. */
export function canonicalSource(name: string): string {
  const t = name.trim().replace(/\s+/g, " ");
  if (!t) return "Unknown";
  const hit = ALIAS[t.toLowerCase()];
  if (hit) return hit;
  return t.length <= 4 ? t.toUpperCase() : t.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function clampWeight(w: number): number {
  return Math.min(TRUST_MAX, Math.max(TRUST_MIN, w));
}

export async function loadTrust(): Promise<SourceTrustRow[]> {
  const rows = must(await db().from("source_trust_scores").select("*"), "load source_trust_scores");
  return ((rows ?? []) as SourceTrustRow[]).map((r) => ({
    ...r,
    initial_weight: num(r.initial_weight, 1),
    current_weight: num(r.current_weight, 1),
    cumulative_pnl: num(r.cumulative_pnl),
  }));
}

/** Map of canonical source name (lower-case) → current weight. */
export async function trustWeights(): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  for (const r of await loadTrust()) m.set(r.source_name.toLowerCase(), r.current_weight);
  return m;
}

/** Make sure every source seen in the news has a trust row (neutral weight 1.0 until it earns/loses trust). */
export async function ensureSources(sources: { name: string; domain: string }[]): Promise<void> {
  const unique = new Map<string, string>();
  for (const s of sources) if (!unique.has(s.name)) unique.set(s.name, s.domain);
  if (unique.size === 0) return;
  const rows = Array.from(unique, ([source_name, domain]) => ({ source_name, domain }));
  const res = await db().from("source_trust_scores").upsert(rows, { onConflict: "source_name", ignoreDuplicates: true });
  if (res.error) throw new Error(`Supabase ensureSources: ${res.error.message}`);
}

/**
 * Source Trust Learning Loop. Called exactly once per closed trade (guarded by trades.trust_applied).
 * delta = 0.15 · tanh(return% / 2): smooth, bounded, symmetric; weight stays within [0.2, 2.0].
 */
export async function applyTradeOutcome(trade: TradeRow): Promise<{ applied: boolean; weight?: number; delta?: number }> {
  if (!trade.source_name || trade.entry_price === null || trade.exit_price === null) return { applied: false };

  // Claim the trade atomically so retries / overlapping schedulers cannot double-count.
  const claim = await db().from("trades").update({ trust_applied: true }).eq("id", trade.id).eq("trust_applied", false).select("id");
  if (claim.error) throw new Error(`Supabase trust claim: ${claim.error.message}`);
  if (!claim.data || claim.data.length === 0) return { applied: false };

  const entry = num(trade.entry_price);
  const exit = num(trade.exit_price);
  const retPct = entry > 0 ? ((exit - entry) / entry) * 100 : 0;
  const pnl = num(trade.realized_pnl, (exit - entry) * num(trade.qty));
  const delta = 0.15 * Math.tanh(retPct / 2);

  const existing = await db().from("source_trust_scores").select("*").eq("source_name", trade.source_name).maybeSingle();
  if (existing.error) throw new Error(`Supabase trust read: ${existing.error.message}`);
  const row = existing.data as SourceTrustRow | null;
  const prev = row ? num(row.current_weight, 1) : 1;
  const next = clampWeight(prev + delta);
  const nextRow = {
    source_name: trade.source_name,
    current_weight: +next.toFixed(3),
    total_trades: (row?.total_trades ?? 0) + 1,
    winning_trades: (row?.winning_trades ?? 0) + (pnl > 0 ? 1 : 0),
    cumulative_pnl: +(num(row?.cumulative_pnl) + pnl).toFixed(2),
    last_updated: new Date().toISOString(),
  };
  const up = await db().from("source_trust_scores").upsert(nextRow, { onConflict: "source_name" });
  if (up.error) throw new Error(`Supabase trust write: ${up.error.message}`);

  await db().from("trust_history").insert({
    source_name: trade.source_name,
    weight: nextRow.current_weight,
    delta: +delta.toFixed(4),
    trade_id: trade.id,
    note: `${trade.symbol} closed ${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}% (${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)})`,
  });
  return { applied: true, weight: nextRow.current_weight, delta };
}
