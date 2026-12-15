import { randomUUID } from "node:crypto";
import { AlpacaError } from "../alpaca";
import type { AlpacaAccount, AlpacaAsset, AlpacaClock, AlpacaNewsItem, AlpacaOrder, AlpacaPosition, AlpacaSnapshot, BrokerApi } from "../alpaca";
import { ymdET } from "../calendar";
import { generateSimNews } from "./simnews";
import { getState, saveState } from "./store";
import { SIM_UNIVERSE } from "./universe";

/**
 * Simulated Alpaca paper broker. Market is "always open" in the sandbox, market orders fill instantly at
 * the simulated price (±5 bps slippage), cash and positions are tracked exactly, and prices random-walk
 * a little every time the engine checks the clock, so P&L moves between runs.
 */

const f2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
const broker = () => getState().sim.broker;

function equityOf(): number {
  const b = broker();
  return b.cash + Object.entries(b.positions).reduce((s, [sym, p]) => s + p.qty * (b.prices[sym] ?? p.avg), 0);
}

function tick(): void {
  const b = broker();
  for (const sym of Object.keys(b.prices)) {
    const drift = (Math.random() - 0.48) * 0.012; // slight upward bias so wins and losses both occur
    b.prices[sym] = Math.max(1, Math.round(b.prices[sym] * (1 + drift) * 100) / 100);
  }
  saveState();
}

function toOrder(o: ReturnType<typeof broker>["orders"][number]): AlpacaOrder {
  return { ...o };
}

export const simAlpaca: BrokerApi = {
  async account(): Promise<AlpacaAccount> {
    const b = broker();
    const equity = equityOf();
    const today = ymdET(new Date());
    if (b.lastEquityDate !== today) {
      b.lastEquity = b.lastEquityDate === "" ? 100000 : equity;
      b.lastEquityDate = today;
      saveState();
    }
    return {
      id: "sandbox-account",
      status: "ACTIVE",
      equity: f2(equity),
      last_equity: f2(b.lastEquity),
      cash: f2(b.cash),
      buying_power: f2(b.cash),
      long_market_value: f2(equity - b.cash),
      portfolio_value: f2(equity),
      trading_blocked: false,
      account_blocked: false,
    };
  },

  async clock(): Promise<AlpacaClock> {
    tick();
    const t = new Date();
    return {
      timestamp: t.toISOString(),
      is_open: true,
      next_open: new Date(t.getTime() + 86_400_000).toISOString(),
      next_close: new Date(t.getTime() + 6 * 3_600_000).toISOString(),
    };
  },

  async positions(): Promise<AlpacaPosition[]> {
    const b = broker();
    return Object.entries(b.positions)
      .filter(([, p]) => p.qty > 0)
      .map(([symbol, p]) => {
        const px = b.prices[symbol] ?? p.avg;
        const mv = px * p.qty;
        const cost = p.avg * p.qty;
        return {
          symbol,
          qty: String(p.qty),
          avg_entry_price: f2(p.avg),
          market_value: f2(mv),
          cost_basis: f2(cost),
          unrealized_pl: f2(mv - cost),
          unrealized_plpc: cost > 0 ? ((mv - cost) / cost).toFixed(6) : "0",
          current_price: f2(px),
        };
      });
  },

  async order(id: string): Promise<AlpacaOrder> {
    const o = broker().orders.find((x) => x.id === id);
    if (!o) throw new AlpacaError(404, `order ${id} not found`);
    return toOrder(o);
  },

  async orderByClientId(cid: string): Promise<AlpacaOrder> {
    const o = broker().orders.find((x) => x.client_order_id === cid);
    if (!o) throw new AlpacaError(404, `order with client_order_id ${cid} not found`);
    return toOrder(o);
  },

  async cancelOrder(): Promise<unknown> {
    return {};
  },

  async asset(symbol: string): Promise<AlpacaAsset> {
    const u = SIM_UNIVERSE[symbol.toUpperCase()];
    if (!u) throw new AlpacaError(404, `asset ${symbol} not found in the sandbox universe`);
    return { symbol: symbol.toUpperCase(), name: u.name, class: "us_equity", exchange: u.exchange, status: "active", tradable: true };
  },

  async submitMarketOrder(o): Promise<AlpacaOrder> {
    const b = broker();
    if (b.orders.some((x) => x.client_order_id === o.clientOrderId)) {
      throw new AlpacaError(422, "client_order_id must be unique");
    }
    const base = b.prices[o.symbol];
    const nowIso = new Date().toISOString();
    const order = {
      id: randomUUID(),
      client_order_id: o.clientOrderId,
      symbol: o.symbol,
      side: o.side,
      qty: String(o.qty),
      filled_qty: "0",
      filled_avg_price: null as string | null,
      status: "rejected",
      submitted_at: nowIso,
      filled_at: null as string | null,
    };
    if (base && o.qty > 0) {
      const px = Math.round(base * (o.side === "buy" ? 1.0005 : 0.9995) * 100) / 100;
      if (o.side === "buy" && px * o.qty <= b.cash) {
        const pos = b.positions[o.symbol] ?? { qty: 0, avg: 0 };
        pos.avg = (pos.avg * pos.qty + px * o.qty) / (pos.qty + o.qty);
        pos.qty += o.qty;
        b.positions[o.symbol] = pos;
        b.cash -= px * o.qty;
      } else if (o.side === "sell" && (b.positions[o.symbol]?.qty ?? 0) >= o.qty) {
        const pos = b.positions[o.symbol];
        pos.qty -= o.qty;
        b.cash += px * o.qty;
        if (pos.qty === 0) delete b.positions[o.symbol];
      } else {
        b.orders.push(order);
        saveState();
        return toOrder(order);
      }
      order.status = "filled";
      order.filled_qty = String(o.qty);
      order.filled_avg_price = px.toFixed(4);
      order.filled_at = nowIso;
    }
    b.orders.push(order);
    saveState();
    return toOrder(order);
  },

  async snapshots(symbols: string[]): Promise<Record<string, AlpacaSnapshot>> {
    const b = broker();
    const out: Record<string, AlpacaSnapshot> = {};
    for (const s of symbols) {
      const px = b.prices[s];
      if (!px) continue;
      out[s] = {
        latestTrade: { p: px, t: new Date().toISOString() },
        latestQuote: { ap: Math.round(px * 1.0004 * 100) / 100, bp: Math.round(px * 0.9996 * 100) / 100, t: new Date().toISOString() },
        dailyBar: { c: px },
        prevDailyBar: { c: SIM_UNIVERSE[s]?.price ?? px },
      };
    }
    return out;
  },

  async news(): Promise<AlpacaNewsItem[]> {
    return generateSimNews(new Date());
  },
};
