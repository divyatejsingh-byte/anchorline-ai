import { alpacaConfig } from "./env";
import { simAlpaca } from "./sandbox/broker";
import { isSandbox } from "./sandbox/mode";

export interface AlpacaAccount {
  id: string;
  status: string;
  equity: string;
  last_equity: string;
  cash: string;
  buying_power: string;
  long_market_value: string;
  portfolio_value: string;
  trading_blocked: boolean;
  account_blocked: boolean;
}

export interface AlpacaPosition {
  symbol: string;
  qty: string;
  avg_entry_price: string;
  market_value: string;
  cost_basis: string;
  unrealized_pl: string;
  unrealized_plpc: string;
  current_price: string;
}

export interface AlpacaOrder {
  id: string;
  client_order_id: string;
  symbol: string;
  side: "buy" | "sell";
  qty: string | null;
  filled_qty: string;
  filled_avg_price: string | null;
  status: string;
  submitted_at: string;
  filled_at: string | null;
}

export interface AlpacaClock {
  timestamp: string;
  is_open: boolean;
  next_open: string;
  next_close: string;
}

export interface AlpacaAsset {
  symbol: string;
  name: string;
  class: string;
  exchange: string;
  status: string;
  tradable: boolean;
}

export interface AlpacaSnapshot {
  latestTrade?: { p: number; t: string };
  latestQuote?: { ap: number; bp: number; t: string };
  dailyBar?: { c: number };
  prevDailyBar?: { c: number };
}

export interface AlpacaNewsItem {
  id: number;
  headline: string;
  summary: string;
  author: string;
  created_at: string;
  updated_at: string;
  url: string | null;
  symbols: string[];
  source: string;
}

export class AlpacaError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(base: "trade" | "data", path: string, init?: RequestInit, attempt = 0): Promise<T> {
  const cfg = alpacaConfig();
  const root = base === "trade" ? `${cfg.baseUrl}/v2` : cfg.dataUrl;
  const url = `${root}${path}`;
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "APCA-API-KEY-ID": cfg.key,
      "APCA-API-SECRET-KEY": cfg.secret,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 2) {
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    return call<T>(base, path, init, attempt + 1);
  }
  const text = await res.text();
  if (!res.ok) throw new AlpacaError(res.status, `Alpaca ${init?.method ?? "GET"} ${path} → ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

const realAlpaca = {
  account: () => call<AlpacaAccount>("trade", "/account"),
  clock: () => call<AlpacaClock>("trade", "/clock"),
  positions: () => call<AlpacaPosition[]>("trade", "/positions"),
  order: (id: string) => call<AlpacaOrder>("trade", `/orders/${id}`),
  orderByClientId: (cid: string) =>
    call<AlpacaOrder>("trade", `/orders:by_client_order_id?client_order_id=${encodeURIComponent(cid)}`),
  cancelOrder: (id: string) => call<unknown>("trade", `/orders/${id}`, { method: "DELETE" }),
  asset: (symbol: string) => call<AlpacaAsset>("trade", `/assets/${encodeURIComponent(symbol)}`),
  submitMarketOrder: (o: { symbol: string; qty: number; side: "buy" | "sell"; clientOrderId: string }) =>
    call<AlpacaOrder>("trade", "/orders", {
      method: "POST",
      body: JSON.stringify({
        symbol: o.symbol,
        qty: String(o.qty),
        side: o.side,
        type: "market",
        time_in_force: "day",
        client_order_id: o.clientOrderId,
      }),
    }),

  async snapshots(symbols: string[]): Promise<Record<string, AlpacaSnapshot>> {
    if (symbols.length === 0) return {};
    const cfg = alpacaConfig();
    const raw = await call<Record<string, AlpacaSnapshot> & { snapshots?: Record<string, AlpacaSnapshot> }>(
      "data",
      `/v2/stocks/snapshots?symbols=${encodeURIComponent(symbols.join(","))}&feed=${cfg.feed}`,
    );
    return raw.snapshots ?? raw;
  },

  async news(opts: { start: string; limit?: number }): Promise<AlpacaNewsItem[]> {
    const out: AlpacaNewsItem[] = [];
    let token: string | undefined;
    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({
        start: opts.start,
        limit: String(opts.limit ?? 50),
        sort: "desc",
        include_content: "false",
      });
      if (token) qs.set("page_token", token);
      const r = await call<{ news: AlpacaNewsItem[]; next_page_token?: string | null }>("data", `/v1beta1/news?${qs}`);
      out.push(...(r.news ?? []));
      token = r.next_page_token ?? undefined;
      if (!token) break;
    }
    return out;
  },
};

export type BrokerApi = typeof realAlpaca;

const pick = (): BrokerApi => (isSandbox() ? simAlpaca : realAlpaca);

/** Broker facade: the real Alpaca paper API, or the in-process simulator when running in sandbox mode. */
export const alpaca: BrokerApi = {
  account: () => pick().account(),
  clock: () => pick().clock(),
  positions: () => pick().positions(),
  order: (id) => pick().order(id),
  orderByClientId: (cid) => pick().orderByClientId(cid),
  cancelOrder: (id) => pick().cancelOrder(id),
  asset: (s) => pick().asset(s),
  submitMarketOrder: (o) => pick().submitMarketOrder(o),
  snapshots: (s) => pick().snapshots(s),
  news: (o) => pick().news(o),
};

/** Best estimate of a price to size an order against: ask, else last trade, else previous close. */
export function referencePrice(s: AlpacaSnapshot | undefined): number | null {
  if (!s) return null;
  const ask = s.latestQuote?.ap ?? 0;
  const last = s.latestTrade?.p ?? 0;
  const close = s.dailyBar?.c ?? s.prevDailyBar?.c ?? 0;
  const px = Math.max(ask, last) || close;
  return px > 0 ? px : null;
}

export async function waitForFill(orderId: string, tries = 4, delayMs = 1200): Promise<AlpacaOrder> {
  let o = await alpaca.order(orderId);
  for (let i = 0; i < tries && !["filled", "canceled", "rejected", "expired"].includes(o.status); i++) {
    await new Promise((r) => setTimeout(r, delayMs));
    o = await alpaca.order(orderId);
  }
  return o;
}
