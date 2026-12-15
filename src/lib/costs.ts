import { usdInr } from "./env";

/** USD per 1M tokens (Gemini API list prices; thinking tokens bill as output). */
const PRICING: Record<string, { in: number; out: number }> = {
  "gemini-2.5-pro": { in: 1.25, out: 10.0 },
  "gemini-2.5-flash": { in: 0.3, out: 2.5 },
  "gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
};

export function llmCostUsd(model: string, tokensIn: number, tokensOut: number): number {
  // Unknown (newer) models are estimated at the nearest known tier's list rate: Pro-class → 2.5 Pro, else 2.5 Flash.
  const key = Object.keys(PRICING).find((k) => model.startsWith(k)) ?? (model.includes("pro") ? "gemini-2.5-pro" : "gemini-2.5-flash");
  const p = PRICING[key];
  return (tokensIn * p.in + tokensOut * p.out) / 1_000_000;
}

export interface LlmUsage {
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

/** Accumulates token usage across every Gemini call made during a single run. */
export class CostMeter {
  tokensIn = 0;
  tokensOut = 0;
  costUsd = 0;
  models = new Set<string>();

  add(u: LlmUsage) {
    this.tokensIn += u.tokensIn;
    this.tokensOut += u.tokensOut;
    this.costUsd += u.costUsd;
    this.models.add(u.model);
  }
}

export function toInr(usd: number): number {
  return usd * usdInr();
}
