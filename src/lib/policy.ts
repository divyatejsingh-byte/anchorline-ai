import { db, must } from "./supabase";
import { PolicyRuleRow, num } from "./types";
import { normalizeSector } from "./sectors";

/** Non-negotiable mandate limits. Email overrides can tighten these, never loosen them. */
export const HARD = {
  maxPositionPct: 0.1,
  maxHoldDays: 3,
  minCashBufferPct: 0.05,
  minConfidenceFloor: 0.5,
  minConfidenceCeiling: 0.99,
} as const;

export const RULE_KEYS = [
  "max_position_pct",
  "max_hold_trading_days",
  "min_cash_buffer_pct",
  "min_confidence_threshold",
  "target_weekly_trades",
  "trading_paused",
  "excluded_sectors",
  "excluded_tickers",
  "allowed_tickers_only",
  "stop_loss_pct",
  "take_profit_pct",
  "max_trades_per_day",
] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export const RULE_LABELS: Record<RuleKey, string> = {
  max_position_pct: "Max position size",
  max_hold_trading_days: "Max holding period (trading days)",
  min_cash_buffer_pct: "Minimum cash buffer",
  min_confidence_threshold: "Minimum AI conviction",
  target_weekly_trades: "Weekly trade target",
  trading_paused: "Trading paused",
  excluded_sectors: "Excluded sectors",
  excluded_tickers: "Excluded tickers",
  allowed_tickers_only: "Allowed tickers only",
  stop_loss_pct: "Stop-loss",
  take_profit_pct: "Take-profit",
  max_trades_per_day: "Max new trades per day",
};

const PCT_KEYS = new Set<string>(["max_position_pct", "min_cash_buffer_pct", "stop_loss_pct", "take_profit_pct"]);
const LIST_KEYS = new Set<string>(["excluded_sectors", "excluded_tickers", "allowed_tickers_only"]);

export interface PolicyOverride {
  rule_key: string;
  value: unknown;
  description: string | null;
  email_message_id: string | null;
  effective_from: string;
  expires_at: string | null;
}

export interface EffectivePolicy {
  maxPositionPct: number;
  maxHoldTradingDays: number;
  minCashBufferPct: number;
  minConfidence: number;
  targetWeeklyTrades: number;
  tradingPaused: boolean;
  excludedSectors: string[];
  excludedTickers: string[];
  allowedTickersOnly: string[];
  stopLossPct: number;
  takeProfitPct: number;
  maxTradesPerDay: number;
  overrides: PolicyOverride[];
  /** Every effective rule as key → raw value (for display). */
  values: Record<string, unknown>;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

function asList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : [];
}

export function resolvePolicy(rows: PolicyRuleRow[], now = new Date()): EffectivePolicy {
  const live = rows.filter(
    (r) => r.is_active && new Date(r.effective_from) <= now && (!r.expires_at || new Date(r.expires_at) > now),
  );
  const values: Record<string, unknown> = {};
  const overrides: PolicyOverride[] = [];
  for (const key of RULE_KEYS) {
    const candidates = live.filter((r) => r.rule_key === key);
    const ov = candidates
      .filter((r) => r.source === "email_override")
      .sort((a, b) => +new Date(b.effective_from) - +new Date(a.effective_from))[0];
    const def = candidates.filter((r) => r.source === "default").sort((a, b) => +new Date(b.effective_from) - +new Date(a.effective_from))[0];
    const chosen = ov ?? def;
    if (chosen) values[key] = chosen.rule_value;
    if (ov) {
      overrides.push({
        rule_key: ov.rule_key,
        value: ov.rule_value,
        description: ov.description,
        email_message_id: ov.email_message_id,
        effective_from: ov.effective_from,
        expires_at: ov.expires_at,
      });
    }
  }

  const sectors = asList(values.excluded_sectors).map((s) => normalizeSector(s) ?? s);
  return {
    maxPositionPct: clamp(num(values.max_position_pct, HARD.maxPositionPct), 0.005, HARD.maxPositionPct),
    maxHoldTradingDays: clamp(Math.floor(num(values.max_hold_trading_days, HARD.maxHoldDays)), 1, HARD.maxHoldDays),
    minCashBufferPct: clamp(num(values.min_cash_buffer_pct, HARD.minCashBufferPct), HARD.minCashBufferPct, 0.9),
    minConfidence: clamp(num(values.min_confidence_threshold, 0.72), HARD.minConfidenceFloor, HARD.minConfidenceCeiling),
    targetWeeklyTrades: Math.max(0, Math.floor(num(values.target_weekly_trades, 20))),
    tradingPaused: values.trading_paused === true || values.trading_paused === "true",
    excludedSectors: Array.from(new Set(sectors)),
    excludedTickers: asList(values.excluded_tickers).map((s) => s.toUpperCase()),
    allowedTickersOnly: asList(values.allowed_tickers_only).map((s) => s.toUpperCase()),
    stopLossPct: clamp(num(values.stop_loss_pct, 0), 0, 0.9),
    takeProfitPct: clamp(num(values.take_profit_pct, 0), 0, 5),
    maxTradesPerDay: clamp(Math.floor(num(values.max_trades_per_day, 6)), 0, 20),
    overrides,
    values,
  };
}

export async function loadPolicyRows(): Promise<PolicyRuleRow[]> {
  const rows = must(await db().from("policy_rules").select("*").eq("is_active", true), "load policy_rules");
  return (rows ?? []) as PolicyRuleRow[];
}

export async function loadPolicy(now = new Date()): Promise<EffectivePolicy> {
  return resolvePolicy(await loadPolicyRows(), now);
}

export interface PolicyChange {
  rule_key: RuleKey;
  /** Final value to store (ignored when reset = true). */
  rule_value: unknown;
  description: string;
  expires_at: string | null;
  reset: boolean;
}

/** Atomically (single Postgres transaction) apply every change from one email. */
export async function applyPolicyChanges(changes: PolicyChange[], messageId: string): Promise<number> {
  if (changes.length === 0) return 0;
  const res = await db().rpc("apply_policy_changes", { p_changes: changes, p_message_id: messageId });
  return Number(must(res, "apply_policy_changes"));
}

export function isPctKey(k: string) {
  return PCT_KEYS.has(k);
}
export function isListKey(k: string) {
  return LIST_KEYS.has(k);
}

/** Human-readable rule value, e.g. 0.05 → "5%", ["Technology"] → "Technology". */
export function formatRuleValue(key: string, value: unknown): string {
  if (PCT_KEYS.has(key)) {
    const n = num(value);
    return n === 0 ? "disabled" : `${+(n * 100).toFixed(2)}%`;
  }
  if (LIST_KEYS.has(key)) {
    const l = asList(value);
    return l.length ? l.join(", ") : "none";
  }
  if (key === "min_confidence_threshold") return num(value).toFixed(2);
  if (typeof value === "boolean") return value ? "YES" : "no";
  return String(value);
}
