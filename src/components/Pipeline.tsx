"use client";

import { useState } from "react";

const STAGES = [
  {
    title: "Multi-Source News Ingest",
    short: "News in",
    body: "Alpaca's news feed and SEC EDGAR filings are pulled, with Finnhub and NewsAPI as optional extras. Articles are de-duplicated and each one keeps its source name and URL, so every later decision can be traced back to a link.",
    stat: "Sources + URLs kept",
  },
  {
    title: "Trust-Weighted Scoring",
    short: "Trust score",
    body: "Every news source carries a learned credibility weight between 0.20x and 2.00x. A headline from a source with a good track record counts for more than one from a source that has lost money before.",
    stat: "0.20x to 2.00x",
  },
  {
    title: "Gemini Structured Thesis",
    short: "AI thesis",
    body: "Google Gemini reads the weighted news and returns a structured JSON decision: BUY or NO_TRADE, ticker, conviction and a written rationale. The model only proposes. It cannot place an order.",
    stat: "Proposes only",
  },
  {
    title: "18-Check Deterministic Risk Gate",
    short: "Risk gate",
    body: "Plain code, no AI. Seventeen checks run before the order (size cap, cash buffer, duplicates, price floor, allowed tickers, daily trade cap, a verified news URL and more) and a post-fill size check runs after it. Every check is saved with the trade, pass or fail.",
    stat: "18 checks per trade",
  },
  {
    title: "Alpaca Paper Execution",
    short: "Paper order",
    body: "A trade that clears the gate is sent to the Alpaca paper-trading account as a market order, sized to at most 10% of equity. The fill price, quantity and the exact exit deadline are written to the ledger.",
    stat: "Paper money only",
  },
  {
    title: "Day-3 Auto-Exit & Source Learning",
    short: "Exit + learn",
    body: "Every position is sold by its third trading day, checked every 30 minutes. When a trade closes, its return nudges the news source's trust weight up or down, so the system learns which sources to believe.",
    stat: "Sold by Day 3",
  },
] as const;

export default function Pipeline() {
  const [i, setI] = useState(0);
  const s = STAGES[i];
  return (
    <div>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="tablist" aria-label="Execution pipeline stages">
        {STAGES.map((st, idx) => (
          <li key={st.title} className="relative">
            <button
              role="tab"
              aria-selected={i === idx}
              onClick={() => setI(idx)}
              className={`h-full w-full rounded-xl border px-3 py-3 text-left transition ${
                i === idx ? "border-gold/70 bg-gold/10" : "border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]"
              }`}
            >
              <span className={`num text-[11px] font-semibold ${i === idx ? "text-gold" : "text-slate-400"}`}>0{idx + 1}</span>
              <span className={`mt-1 block text-[13px] font-semibold leading-snug ${i === idx ? "text-white" : "text-slate-200"}`}>{st.short}</span>
            </button>
            {idx < STAGES.length - 1 && (
              <span aria-hidden className="absolute -right-2 top-1/2 z-10 hidden -translate-y-1/2 text-slate-500 lg:block">›</span>
            )}
          </li>
        ))}
      </ol>

      <div role="tabpanel" className="mt-4 grid gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-10">
        <div>
          <div className="num text-xs text-gold">Stage {i + 1} of {STAGES.length}</div>
          <h3 className="mt-1 font-display text-2xl font-semibold text-white sm:text-[1.65rem]">{s.title}</h3>
          <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-slate-300">{s.body}</p>
        </div>
        <div className="num rounded-xl border border-white/10 bg-ink-950/60 px-5 py-3 text-center text-sm font-semibold text-terminal-up">{s.stat}</div>
      </div>
    </div>
  );
}
