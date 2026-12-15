import type { LlmUsage } from "../costs";
import { llmCostUsd } from "../costs";
import type { NewsCluster } from "../news";
import { SIM_UNIVERSE } from "./universe";

/**
 * Deterministic stand-ins for Gemini, used only in sandbox mode. They read the same inputs the real model
 * would and return the same structured shapes, so the real risk gate, policy engine and ledger code run
 * for real. They are keyword heuristics, not intelligence — never use their output as trading signal.
 */

export interface SimTradeDecision {
  action: "BUY" | "NO_TRADE";
  symbol: string;
  conviction_score: number;
  thesis_rationale: string;
  plain_english_summary: string;
  news_headline: string;
  news_url: string;
  source_name: string;
  target_allocation_pct: number;
  sector: string;
}

export interface SimTradeOutput {
  market_view: string;
  no_trade_reason: string;
  decisions: SimTradeDecision[];
}

const POS = /beats|raises|wins|upgrade|repurchase|buyback|record/i;
const WEAK = /partnership|reaffirms|expands?|announces/i;
const NEG = /cuts|downgrad|misses|probe|recall|lowers|warning/i;

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function usageFor(chars: number, outChars: number): LlmUsage {
  const model = "gemini-2.5-pro (sandbox simulation)";
  const tokensIn = Math.ceil(chars / 4);
  const tokensOut = Math.ceil(outChars / 4) + 600; // + simulated thinking tokens
  return { model, tokensIn, tokensOut, costUsd: llmCostUsd("gemini-2.5-pro", tokensIn, tokensOut) };
}

export function simulateTradeLlm(args: {
  clusters: NewsCluster[];
  held: Set<string>;
  maxIdeas: number;
}): { data: SimTradeOutput; usage: LlmUsage } {
  const ideas: SimTradeDecision[] = [];
  let charsIn = 800;
  let reviewed = 0;

  for (const c of args.clusters) {
    for (const a of c.articles) charsIn += a.headline.length + a.summary.length + a.url.length + 80;
    if (c.key === "MACRO") continue;
    const a = c.articles[0];
    if (!a || args.held.has(c.key)) continue;
    reviewed++;
    const info = SIM_UNIVERSE[c.key];
    const name = info?.name ?? c.key;
    let conviction = 0;
    if (NEG.test(a.headline)) conviction = 0;
    else if (POS.test(a.headline)) conviction = 0.74 + (hash(a.url) % 17) / 100; // 0.74–0.90
    else if (WEAK.test(a.headline)) conviction = 0.58 + (hash(a.url) % 11) / 100; // 0.58–0.68 → blocked by gate
    if (conviction === 0) continue;
    const allocation = Math.min(0.095, 0.03 + (conviction - 0.58) * 0.25);
    const strong = conviction >= 0.72;
    ideas.push({
      action: "BUY",
      symbol: c.key,
      conviction_score: +conviction.toFixed(2),
      thesis_rationale:
        `${name} (${c.key}) is a short-horizon buy on a specific, company-level catalyst: "${a.headline}" (${a.sourceName}). ` +
        `${a.summary.replace(/\s*\(sandbox-generated\)\s*$/, "")} ` +
        `Estimate revisions typically lag this kind of news by one to three sessions, which fits our holding window. ` +
        `${strong ? "Sized by conviction with the exit capped at three trading days." : "Edge is modest, so this idea is expected to fall below the conviction bar."} [SANDBOX SIMULATION]`,
      plain_english_summary: `${name} just reported news that analysts usually treat as positive, so the pilot holds it for a few days.`,
      news_headline: a.headline,
      news_url: a.url,
      source_name: a.sourceName,
      target_allocation_pct: +allocation.toFixed(3),
      sector: "Unknown",
    });
  }

  ideas.sort((x, y) => y.conviction_score - x.conviction_score);
  const chosen = ideas.slice(0, args.maxIdeas);
  const out: SimTradeOutput = {
    market_view: "Sandbox simulation: tape is mixed; relying on keyword-scored synthetic headlines.",
    no_trade_reason: "",
    decisions: chosen,
  };
  if (chosen.length === 0) {
    out.no_trade_reason =
      `Reviewed ${args.clusters.length} news cluster(s) (${reviewed} single-name). Headlines were macro commentary, neutral conference notices or negative company news — ` +
      `no verifiable, under-priced positive catalyst cleared the conviction bar. Standing aside is the disciplined call. [SANDBOX SIMULATION]`;
    out.decisions = [
      {
        action: "NO_TRADE", symbol: "", conviction_score: 0, thesis_rationale: out.no_trade_reason, plain_english_summary: "",
        news_headline: "", news_url: "", source_name: "", target_allocation_pct: 0, sector: "",
      },
    ];
  }
  return { data: out, usage: usageFor(charsIn, JSON.stringify(out).length) };
}

// ───────────────────────────── email parsing ─────────────────────────────

export interface SimParsedChange {
  rule_key: string;
  operation: "set" | "add" | "remove" | "reset";
  number_value: number | null;
  boolean_value: boolean | null;
  list_values: string[];
  duration: "until_changed" | "rest_of_today" | "rest_of_week";
  rationale: string;
}

export interface SimParsedEmail {
  is_policy_change: boolean;
  summary: string;
  changes: SimParsedChange[];
}

const SECTOR_WORDS: [RegExp, string][] = [
  [/\b(tech|technology|software|semiconductors?)\b/i, "Technology"],
  [/\b(energy|oil)\b/i, "Energy"],
  [/\b(financials?|banks?|banking)\b/i, "Financials"],
  [/\b(health ?care|pharma|biotech)\b/i, "Health Care"],
  [/\b(utilities)\b/i, "Utilities"],
  [/\b(industrials?)\b/i, "Industrials"],
  [/\b(materials)\b/i, "Materials"],
  [/\b(real estate|reits?)\b/i, "Real Estate"],
  [/\b(consumer discretionary|retail)\b/i, "Consumer Discretionary"],
  [/\b(consumer staples)\b/i, "Consumer Staples"],
  [/\b(communications?|telecom|media)\b/i, "Communication Services"],
];
const STOP = new Set(["THE", "ALL", "ANY", "FOR", "AND", "TECH", "STOCK", "STOCKS", "NOT", "BUY", "TODAY", "WEEK"]);

export function simulateEmailParse(subject: string, body: string): { data: SimParsedEmail; usage: LlmUsage } {
  const text = `${subject}\n${body}`;
  const t = text.toLowerCase();
  const changes: SimParsedChange[] = [];
  const duration: SimParsedChange["duration"] = /rest of (the )?week|this week|for the week/.test(t)
    ? "rest_of_week"
    : /\btoday\b|rest of (the )?day/.test(t)
      ? "rest_of_today"
      : "until_changed";
  const add = (c: Partial<SimParsedChange> & { rule_key: string }) =>
    changes.push({ operation: "set", number_value: null, boolean_value: null, list_values: [], duration: "until_changed", rationale: "", ...c });

  let m: RegExpExecArray | null;
  if ((m = /max(?:imum)?\s+position(?:\s+size)?[^0-9]*?(\d+(?:\.\d+)?)\s*%/.exec(t)))
    add({ rule_key: "max_position_pct", number_value: Number(m[1]) / 100, rationale: m[0] });
  if ((m = /(?:hold|holding)[^.\n]*?max(?:imum)?(?:\s+of)?\s*(\d+)\s*(?:trading\s+)?days?/.exec(t)))
    add({ rule_key: "max_hold_trading_days", number_value: Number(m[1]), rationale: m[0] });
  if ((m = /(?:keep|maintain|hold)\s+(?:at least\s+)?(\d+(?:\.\d+)?)\s*%\s*(?:in\s+)?cash/.exec(t)))
    add({ rule_key: "min_cash_buffer_pct", number_value: Number(m[1]) / 100, rationale: m[0] });
  if ((m = /(?:confidence|conviction)[^0-9]*?(0?\.\d+|\d{2})\s*%?/.exec(t)))
    add({ rule_key: "min_confidence_threshold", number_value: Number(m[1]) >= 1 ? Number(m[1]) / 100 : Number(m[1]), rationale: m[0] });
  if ((m = /stop[- ]?loss[^0-9]*?(\d+(?:\.\d+)?)\s*%/.exec(t)))
    add({ rule_key: "stop_loss_pct", number_value: Number(m[1]) / 100, rationale: m[0] });
  if ((m = /take[- ]?profit[^0-9]*?(\d+(?:\.\d+)?)\s*%/.exec(t)))
    add({ rule_key: "take_profit_pct", number_value: Number(m[1]) / 100, rationale: m[0] });

  if (/\b(resume|unpause|lift the pause|restart) trading\b|\btrading (can )?resume/.test(t)) {
    add({ rule_key: "trading_paused", operation: "reset", boolean_value: false, rationale: "resume trading" });
  } else if (/\b(pause|halt|stop|suspend) (all )?(new )?trading\b|\bpause\b.*\btrad/.test(t)) {
    add({ rule_key: "trading_paused", boolean_value: true, duration, rationale: "pause trading" });
  }

  const avoid = /\b(avoid|stay away from|exclude|ban|no more|don'?t (?:buy|trade)|do not (?:buy|trade))\b/.test(t);
  if (avoid) {
    const sectors = SECTOR_WORDS.filter(([re]) => re.test(t)).map(([, s]) => s);
    if (sectors.length) add({ rule_key: "excluded_sectors", operation: "add", list_values: sectors, duration, rationale: "avoid sectors" });
    const tickers = Array.from(text.matchAll(/(?:[Aa]void|[Ee]xclude|[Bb]an|[Bb]uy|[Tt]rade|[Nn]o)\s+\$?([A-Z]{2,5})\b/g))
      .map((x) => x[1])
      .filter((x) => !STOP.has(x));
    if (tickers.length) add({ rule_key: "excluded_tickers", operation: "add", list_values: Array.from(new Set(tickers)), duration, rationale: "avoid tickers" });
  }

  const data: SimParsedEmail = {
    is_policy_change: changes.length > 0,
    summary: changes.length
      ? `Sender requested ${changes.length} policy change(s): ${changes.map((c) => c.rule_key).join(", ")}. [SANDBOX PARSER]`
      : "No pilot-policy instruction detected. [SANDBOX PARSER]",
    changes,
  };
  return { data, usage: usageFor(text.length + 1500, JSON.stringify(data).length) };
}
