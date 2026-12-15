"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DashboardData } from "@/lib/dashboard";
import { istDateTime, signedPct, signedUsd, usd } from "./format";

/**
 * Mini terminal for the landing page. Reads the same public /api/dashboard summary the dashboard uses and shows only
 * aggregate numbers, headlines and source weights. No emails or operator data are rendered here.
 */
export default function LiveTerminal() {
  const [d, setD] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/dashboard?view=karthik", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as DashboardData;
        if (alive) {
          setD(j);
          setFailed(false);
        }
      } catch {
        if (alive) setFailed(true);
      }
    };
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const k = d?.karthik;
  const up = (d?.account.totalReturnUsd ?? 0) >= 0;
  const trustBySource = new Map((k?.trust ?? []).map((s) => [s.source.toLowerCase(), s.weight]));

  type Tick = { key: string; label: string; value: string; tone: "up" | "down" | "flat" };
  const ticks: Tick[] = [];
  for (const t of (k?.trades ?? []).filter((x) => x.status !== "rejected").slice(0, 8)) {
    const w = trustBySource.get(t.source.toLowerCase());
    const r = t.returnPct;
    ticks.push({
      key: `t-${t.id}`,
      label: `${t.symbol} · ${t.source || "news"}${w !== undefined ? ` · ${w.toFixed(2)}x` : ""}`,
      value: r === null ? "open" : signedPct(r),
      tone: r === null || r === 0 ? "flat" : r > 0 ? "up" : "down",
    });
  }
  for (const s of (k?.trust ?? []).slice(0, 10)) {
    const delta = s.weight - 1;
    ticks.push({
      key: `s-${s.source}`,
      label: `TRUST · ${s.source}`,
      value: `${s.weight.toFixed(2)}x`,
      tone: delta > 0.02 ? "up" : delta < -0.02 ? "down" : "flat",
    });
  }
  const toneCls = { up: "text-terminal-up", down: "text-terminal-down", flat: "text-slate-300" } as const;

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-ink-800/70 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.7)] backdrop-blur">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-300">
          <span className="relative flex h-2 w-2">
            <span className={`absolute inline-flex h-full w-full rounded-full ${failed ? "bg-terminal-down" : "bg-terminal-up"} animate-livepulse`} />
            <span className={`relative inline-flex h-2 w-2 rounded-full ${failed ? "bg-terminal-down" : "bg-terminal-up"}`} />
          </span>
          Anchorline pilot pool
        </div>
        <span className="num text-[11px] text-slate-400">{d ? istDateTime(d.asOf) : failed ? "feed unavailable" : "connecting…"}</span>
      </div>

      <div className="px-4 pb-4 pt-5 sm:px-5">
        <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">Portfolio equity</div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="num text-[2rem] font-semibold leading-none text-white sm:text-[2.4rem]">{d ? usd(d.account.equity) : "$—"}</span>
          {d && (
            <span className={`num text-sm font-medium ${up ? "text-terminal-up" : "text-terminal-down"}`}>
              {up ? "▲" : "▼"} {signedUsd(d.account.totalReturnUsd)} ({signedPct(d.account.totalReturnPct)})
            </span>
          )}
        </div>
        <div className="num mt-1 text-xs text-slate-400">vs {usd(d?.initialCapital ?? 100000, 0)} starting capital</div>

        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
          {[
            ["Active positions", d ? String(d.counts.open) : "—"],
            ["Completed trades", d ? `${d.counts.closed} / ${d.counts.target}` : "—"],
            ["Policy rules live", k ? String(k.policy.length) : "—"],
            ["Email overrides", k ? String(k.overrideCount) : "—"],
          ].map(([label, value]) => (
            <div key={label} className="bg-ink-900/90 px-3.5 py-3">
              <dt className="text-[10.5px] uppercase tracking-[0.12em] text-slate-400">{label}</dt>
              <dd className="num mt-0.5 text-lg font-semibold text-white">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="tape mt-5 overflow-hidden rounded-lg border border-white/10 bg-ink-950/70 py-2" aria-label="Recent news catalysts and source trust weights">
          {ticks.length === 0 ? (
            <div className="px-3 text-xs text-slate-400">{failed ? "Live feed unavailable." : "The first catalysts appear after the 13:45 UTC cycle. Source trust weights are shown here as they move."}</div>
          ) : (
            <div className="tape-track flex w-max animate-ticker gap-8 whitespace-nowrap px-3">
              {[...ticks, ...ticks].map((t, i) => (
                <span key={`${t.key}-${i}`} className="num text-xs text-slate-300">
                  {t.label} <span className={toneCls[t.tone]}>{t.value}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <Link href="/dashboard?role=karthik" className="mt-4 flex items-center justify-between rounded-lg border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-sm font-semibold text-gold transition hover:bg-gold/20">
          Open the full audit ledger <span aria-hidden>→</span>
        </Link>
      </div>
    </div>
  );
}
