import { SIM_UNIVERSE } from "./universe";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;

export interface SimOrder {
  id: string;
  client_order_id: string;
  symbol: string;
  side: "buy" | "sell";
  qty: string;
  filled_qty: string;
  filled_avg_price: string | null;
  status: string;
  submitted_at: string;
  filled_at: string | null;
}

export interface SimMail {
  uid: number;
  messageId: string;
  from: string;
  subject: string;
  text: string;
  date: string;
  seen: boolean;
  authFailed?: boolean;
}

export interface SimState {
  broker: {
    cash: number;
    positions: Record<string, { qty: number; avg: number }>;
    orders: SimOrder[];
    prices: Record<string, number>;
    lastEquity: number;
    lastEquityDate: string;
  };
  newsMode: "normal" | "quiet";
  newsSeq: number;
  mailSeq: number;
  inbox: SimMail[];
}

export interface LocalState {
  version: 1;
  createdAt: string;
  tables: Record<string, Row[]>;
  sim: SimState;
}

const RULES: [string, unknown, string][] = [
  ["max_position_pct", 0.1, "Maximum single-position size as a fraction of total equity (hard ceiling 10%)"],
  ["max_hold_trading_days", 3, "Mandatory exit after this many US trading days (hard ceiling 3)"],
  ["min_cash_buffer_pct", 0.05, "Minimum cash kept after any purchase, as a fraction of total equity"],
  ["min_confidence_threshold", 0.72, "Minimum AI conviction score (0-1) required to place a trade"],
  ["target_weekly_trades", 20, "Pilot pacing target: trades per week"],
  ["trading_paused", false, "Master kill-switch for opening new positions (exits still run)"],
  ["excluded_sectors", [], "Sectors the system must not buy"],
  ["allowed_tickers_only", [], "If non-empty, only these tickers may be bought"],
  ["excluded_tickers", [], "Tickers the system must not buy"],
  ["stop_loss_pct", 0, "Exit if a position is down this fraction from entry (0 = disabled)"],
  ["take_profit_pct", 0, "Exit if a position is up this fraction from entry (0 = disabled)"],
  ["max_trades_per_day", 6, "Upper bound on new positions opened per US trading day"],
];

const FAMILIES: [number, string, number][] = [
  [1, "The Coimbatore Textiles Trust", 8.5],
  [2, "The Chettinad Heritage Family", 9.0],
  [3, "Mehta Diamond Brothers Family", 7.5],
  [4, "Iyer-Narayan Family Office", 8.0],
  [5, "The Bhandari Logistics Family", 6.5],
  [6, "Reddy Pharma Legacy Trust", 7.0],
  [7, "Kapoor Hospitality Family", 6.0],
  [8, "The Sundaram Auto Components Family", 7.5],
  [9, "Nair Spices & Plantations Trust", 5.5],
  [10, "Agarwal Steel Family", 8.0],
  [11, "The Menon Shipping Family", 6.0],
  [12, "Pillai Healthcare Foundation", 5.0],
  [13, "Joshi Agro Family", 5.5],
  [14, "The Gupta Infrastructure Family", 10.0],
];

const SOURCES: [string, string][] = [
  ["SEC EDGAR", "sec.gov"], ["Reuters", "reuters.com"], ["Bloomberg", "bloomberg.com"],
  ["Wall Street Journal", "wsj.com"], ["CNBC", "cnbc.com"], ["MarketWatch", "marketwatch.com"],
  ["Benzinga", "benzinga.com"], ["Yahoo Finance", "finance.yahoo.com"], ["Seeking Alpha", "seekingalpha.com"],
  ["Barron's", "barrons.com"],
];

export function seedState(): LocalState {
  const now = new Date().toISOString();
  const uid = () => globalThis.crypto.randomUUID();
  const prices: Record<string, number> = {};
  for (const [s, u] of Object.entries(SIM_UNIVERSE)) prices[s] = u.price;

  return {
    version: 1,
    createdAt: now,
    tables: {
      portfolio_snapshots: [
        {
          id: uid(), captured_at: now, equity: 100000, cash: 100000, buying_power: 100000, daily_pnl: 0,
          total_return_pct: 0, long_market_value: 0, max_position_pct: 0, run_id: null,
        },
      ],
      trades: [],
      source_trust_scores: SOURCES.map(([source_name, domain]) => ({
        id: uid(), source_name, domain, initial_weight: 1, current_weight: 1, total_trades: 0,
        winning_trades: 0, cumulative_pnl: 0, last_updated: now,
      })),
      trust_history: [],
      policy_rules: RULES.map(([rule_key, rule_value, description]) => ({
        id: uid(), rule_key, rule_value, description, source: "default", email_message_id: null,
        effective_from: now, expires_at: null, is_active: true,
      })),
      email_logs: [],
      system_runs: [],
      trade_decisions: [],
      family_allocations: FAMILIES.map(([id, family_name, share_pct]) => ({
        id, family_name, share_pct, initial_principal: +((share_pct / 100) * 100000).toFixed(2),
      })),
    },
    sim: {
      broker: { cash: 100000, positions: {}, orders: [], prices, lastEquity: 100000, lastEquityDate: "" },
      newsMode: "normal",
      newsSeq: 1000,
      mailSeq: 1,
      inbox: [],
    },
  };
}
