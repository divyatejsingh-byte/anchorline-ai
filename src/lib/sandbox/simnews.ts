import type { AlpacaNewsItem } from "../alpaca";
import { getState, saveState } from "./store";
import { SIM_SOURCES, SIM_UNIVERSE } from "./universe";

/**
 * Synthetic news for the sandbox. Every article is obviously fake (sandbox.example domain) and its
 * figures are invented — it exists only to exercise the pipeline end to end.
 * "normal" mode: a mix of strong, weak, negative and neutral company stories (so the gate has work to do).
 * "quiet" mode: macro chatter and low-signal items only → the AI should return NO_TRADE.
 */

const STRONG: [string, string][] = [
  ["{n} beats quarterly estimates and raises full-year guidance", "{n} reported quarterly revenue growth ahead of consensus and lifted its full-year earnings outlook, citing stronger-than-expected demand and margin expansion. (sandbox-generated)"],
  ["{n} wins multi-year contract worth $1.2 billion", "{n} announced a multi-year contract award valued at roughly $1.2 billion, expected to add meaningfully to next year's revenue. (sandbox-generated)"],
  ["Analysts upgrade {n} to Buy on accelerating demand", "Several brokers upgraded {n} to Buy, pointing to accelerating order trends and upside to current estimates. (sandbox-generated)"],
  ["{n} announces $10 billion share repurchase program", "{n}'s board authorised a $10 billion buyback, one of the largest in its history, alongside a dividend increase. (sandbox-generated)"],
];
const WEAK: [string, string][] = [
  ["{n} announces strategic partnership to expand distribution", "{n} signed a non-exclusive partnership; financial terms were not disclosed. (sandbox-generated)"],
  ["{n} reaffirms full-year outlook at investor event", "{n} management reiterated, without changing, its previously issued guidance. (sandbox-generated)"],
];
const NEG: [string, string][] = [
  ["{n} cuts outlook as input costs rise", "{n} lowered its full-year profit forecast, citing higher input costs and softer demand. (sandbox-generated)"],
  ["{n} downgraded to Sell at major broker", "A major broker cut {n} to Sell, warning of slowing growth and a stretched valuation. (sandbox-generated)"],
];
const NEUTRAL: [string, string][] = [
  ["{n} to present at industry conference next week", "{n} executives will present at a sector conference; no new information is expected. (sandbox-generated)"],
];
const MACRO: [string, string][] = [
  ["Wall Street drifts ahead of Fed minutes as traders await data", "US equity indexes were little changed in quiet trade as investors waited for central-bank minutes and inflation data. (sandbox-generated)"],
  ["Oil steady as OPEC+ weighs output decision", "Crude prices held in a narrow range while producers discussed supply policy. (sandbox-generated)"],
  ["Treasury yields little changed; dollar flat", "Government bond yields and the dollar barely moved on thin volume. (sandbox-generated)"],
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function generateSimNews(now: Date): AlpacaNewsItem[] {
  const sim = getState().sim;
  const quiet = sim.newsMode === "quiet";
  const syms = shuffle(Object.keys(SIM_UNIVERSE));
  const out: AlpacaNewsItem[] = [];

  const add = (tpl: [string, string], sym: string | null, minutesAgo: number) => {
    const id = ++sim.newsSeq;
    const name = sym ? SIM_UNIVERSE[sym].name : "";
    const created = new Date(now.getTime() - minutesAgo * 60_000).toISOString();
    out.push({
      id,
      headline: tpl[0].replace("{n}", name),
      summary: tpl[1].replace(/\{n\}/g, name),
      author: "Sandbox Newswire",
      created_at: created,
      updated_at: created,
      url: `https://news.sandbox.example/stories/${id}`,
      symbols: sym ? [sym] : [],
      source: pick(SIM_SOURCES),
    });
  };

  if (quiet) {
    for (const m of MACRO) add(m, null, 20 + Math.floor(Math.random() * 120));
    add(pick(NEUTRAL), syms[0], 90);
    add(pick(NEUTRAL), syms[1], 150);
    add(pick(NEG), syms[2], 60);
  } else {
    syms.slice(0, 5).forEach((s, i) => add(STRONG[(i + Math.floor(Math.random() * 4)) % STRONG.length], s, 25 + i * 35));
    add(pick(WEAK), syms[5], 70);
    add(pick(NEG), syms[6], 45);
    add(pick(NEUTRAL), syms[7], 110);
    add(pick(MACRO), null, 30);
  }
  saveState();
  return out;
}
