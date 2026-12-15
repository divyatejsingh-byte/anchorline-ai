import { alpaca, AlpacaPosition } from "./alpaca";
import { initialCapital } from "./env";
import { db } from "./supabase";
import { SnapshotRow, num } from "./types";

export interface PortfolioState {
  equity: number;
  cash: number;
  buyingPower: number;
  dailyPnl: number;
  totalReturnPct: number;
  totalReturnUsd: number;
  positions: AlpacaPosition[];
  source: "alpaca" | "snapshot" | "initial";
  asOf: string;
  error?: string;
}

/** Live account from Alpaca, degrading gracefully to the last stored snapshot, then to starting capital. */
export async function getPortfolioState(): Promise<PortfolioState> {
  const initial = initialCapital();
  try {
    const [a, positions] = await Promise.all([alpaca.account(), alpaca.positions()]);
    const equity = num(a.equity);
    return {
      equity,
      cash: num(a.cash),
      buyingPower: num(a.buying_power),
      dailyPnl: equity - num(a.last_equity, equity),
      totalReturnPct: ((equity - initial) / initial) * 100,
      totalReturnUsd: equity - initial,
      positions,
      source: "alpaca",
      asOf: new Date().toISOString(),
    };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const snap = await db().from("portfolio_snapshots").select("*").order("captured_at", { ascending: false }).limit(1);
    const s = (snap.data?.[0] ?? null) as SnapshotRow | null;
    if (s) {
      const equity = num(s.equity);
      return {
        equity,
        cash: num(s.cash),
        buyingPower: num(s.buying_power),
        dailyPnl: num(s.daily_pnl),
        totalReturnPct: ((equity - initial) / initial) * 100,
        totalReturnUsd: equity - initial,
        positions: [],
        source: "snapshot",
        asOf: s.captured_at,
        error,
      };
    }
    return {
      equity: initial, cash: initial, buyingPower: initial, dailyPnl: 0, totalReturnPct: 0, totalReturnUsd: 0,
      positions: [], source: "initial", asOf: new Date().toISOString(), error,
    };
  }
}
