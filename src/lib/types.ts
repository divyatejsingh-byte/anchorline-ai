export interface TradeRow {
  id: string;
  alpaca_order_id: string | null;
  client_order_id: string | null;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
  entry_price: number | null;
  exit_price: number | null;
  status: "open" | "closed" | "rejected";
  opened_at: string;
  must_exit_by: string;
  closed_at: string | null;
  realized_pnl: number | null;
  thesis_summary: string | null;
  plain_summary: string | null;
  news_headline: string | null;
  news_url: string | null;
  source_name: string | null;
  confidence_score: number | null;
  rule_checks_passed: Record<string, unknown>;
  sector: string | null;
  target_allocation_pct: number | null;
  position_value_at_entry: number | null;
  equity_at_entry: number | null;
  exit_order_id: string | null;
  exit_reason: string | null;
  exit_attempts: number;
  trust_applied: boolean;
}

export interface SourceTrustRow {
  id: string;
  source_name: string;
  domain: string | null;
  initial_weight: number;
  current_weight: number;
  total_trades: number;
  winning_trades: number;
  cumulative_pnl: number;
  last_updated: string;
}

export interface PolicyRuleRow {
  id: string;
  rule_key: string;
  rule_value: unknown;
  description: string | null;
  source: "default" | "email_override";
  email_message_id: string | null;
  effective_from: string;
  expires_at: string | null;
  is_active: boolean;
}

export interface EmailLogRow {
  id: string;
  direction: "inbound" | "outbound";
  message_id: string | null;
  sender: string | null;
  recipient: string | null;
  subject: string | null;
  body_text: string | null;
  parsed_instruction: unknown;
  action_taken: string | null;
  processed_at: string;
}

export interface SystemRunRow {
  id: string;
  run_type: string;
  status: string;
  llm_tokens_in: number;
  llm_tokens_out: number;
  estimated_cost_usd: number;
  summary: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface FamilyRow {
  id: number;
  family_name: string;
  share_pct: number;
  initial_principal: number;
}

export interface SnapshotRow {
  id: string;
  captured_at: string;
  equity: number;
  cash: number;
  buying_power: number;
  daily_pnl: number;
  total_return_pct: number;
  long_market_value: number;
  max_position_pct: number;
}

export interface DecisionRow {
  id: string;
  created_at: string;
  action: "BUY" | "NO_TRADE";
  symbol: string | null;
  conviction_score: number | null;
  rationale: string | null;
  news_headline: string | null;
  news_url: string | null;
  source_name: string | null;
  gate_passed: boolean | null;
  gate_reason: string | null;
  market_view: string | null;
}

export interface Article {
  id: string;
  provider: "alpaca" | "finnhub" | "sec" | "newsapi";
  headline: string;
  summary: string;
  url: string;
  sourceName: string;
  domain: string;
  publishedAt: string;
  symbols: string[];
  score: number;
}

/** Coerce Postgres numeric strings returned by PostgREST into numbers. */
export function num(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
