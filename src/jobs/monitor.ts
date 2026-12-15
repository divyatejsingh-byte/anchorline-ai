import { alpaca, AlpacaError, AlpacaOrder, AlpacaPosition, referencePrice, waitForFill } from "@/lib/alpaca";
import { computeMustExitBy, isTradingDay, ymdET } from "@/lib/calendar";
import { initialCapital } from "@/lib/env";
import { EffectivePolicy, HARD, loadPolicy } from "@/lib/policy";
import { finishRun, JobResult, RunType, startRun } from "@/lib/runs";
import { db, must } from "@/lib/supabase";
import { applyTradeOutcome } from "@/lib/trust";
import { TradeRow, num } from "@/lib/types";

/** Exit this many minutes before the final session close on day 3. */
const EXIT_LEAD_MINUTES = 45;

interface Tally {
  filled: number;
  rejected: number;
  closed: number;
  exitsSubmitted: number;
  reasons: string[];
  trustUpdates: number;
}

function parseTrade(r: Record<string, unknown>): TradeRow {
  const t = r as unknown as TradeRow;
  return {
    ...t,
    qty: num(t.qty),
    entry_price: t.entry_price === null ? null : num(t.entry_price),
    exit_price: t.exit_price === null ? null : num(t.exit_price),
    realized_pnl: t.realized_pnl === null ? null : num(t.realized_pnl),
    position_value_at_entry: t.position_value_at_entry === null ? null : num(t.position_value_at_entry),
  };
}

async function closeTrade(t: TradeRow, exitPrice: number, closedAt: string, reason: string, tally: Tally): Promise<void> {
  const entry = num(t.entry_price, exitPrice);
  const pnl = +((exitPrice - entry) * t.qty).toFixed(2);
  const upd = await db()
    .from("trades")
    .update({
      status: "closed",
      exit_price: exitPrice,
      closed_at: closedAt,
      realized_pnl: pnl,
      exit_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", t.id)
    .eq("status", "open")
    .select("*");
  if (upd.error) throw new Error(`close trade: ${upd.error.message}`);
  if (!upd.data || upd.data.length === 0) return; // already closed by an overlapping run
  tally.closed++;
  const closed = parseTrade(upd.data[0]);
  const trust = await applyTradeOutcome(closed); // Source Trust Learning Loop
  if (trust.applied) tally.trustUpdates++;
}

/** Resolve pending BUY orders: record fill price/qty or mark the trade rejected. */
async function syncBuys(open: TradeRow[], tally: Tally): Promise<void> {
  for (const t of open.filter((x) => x.entry_price === null && !x.exit_order_id)) {
    let order: AlpacaOrder | null = null;
    try {
      order = t.alpaca_order_id
        ? await alpaca.order(t.alpaca_order_id)
        : t.client_order_id
          ? await alpaca.orderByClientId(t.client_order_id)
          : null;
    } catch (e) {
      if (!(e instanceof AlpacaError && e.status === 404)) throw e;
    }
    if (!order) {
      if (Date.now() - Date.parse(t.opened_at) > 10 * 60_000) {
        await db().from("trades").update({ status: "rejected", exit_reason: "order_not_found_at_broker", updated_at: new Date().toISOString() }).eq("id", t.id);
        tally.rejected++;
      }
      continue;
    }
    const filledQty = num(order.filled_qty);
    if (order.status === "filled" || (["canceled", "expired", "rejected"].includes(order.status) && filledQty > 0)) {
      const px = num(order.filled_avg_price);
      await db()
        .from("trades")
        .update({
          alpaca_order_id: order.id,
          entry_price: px,
          qty: filledQty,
          position_value_at_entry: +(px * filledQty).toFixed(2),
          updated_at: new Date().toISOString(),
        })
        .eq("id", t.id);
      t.entry_price = px;
      t.qty = filledQty;
      tally.filled++;
    } else if (["canceled", "expired", "rejected"].includes(order.status)) {
      await db().from("trades").update({ status: "rejected", alpaca_order_id: order.id, exit_reason: `broker_${order.status}`, updated_at: new Date().toISOString() }).eq("id", t.id);
      tally.rejected++;
      t.status = "rejected";
    } else if (!t.alpaca_order_id) {
      await db().from("trades").update({ alpaca_order_id: order.id }).eq("id", t.id);
    }
  }
}

/** Resolve submitted SELL orders: close the trade on fill, or clear the failed order so we retry. */
async function syncExits(open: TradeRow[], tally: Tally): Promise<void> {
  for (const t of open.filter((x) => x.exit_order_id && x.status === "open")) {
    const order = await alpaca.order(t.exit_order_id as string);
    if (order.status === "filled" && order.filled_avg_price) {
      await closeTrade(t, num(order.filled_avg_price), order.filled_at ?? new Date().toISOString(), t.exit_reason ?? "exit", tally);
      t.status = "closed";
    } else if (["canceled", "expired", "rejected"].includes(order.status)) {
      await db().from("trades").update({ exit_order_id: null, updated_at: new Date().toISOString() }).eq("id", t.id);
      t.exit_order_id = null;
      tally.reasons.push(`${t.symbol}: exit order ${order.status} — will retry`);
    }
  }
}

async function submitExit(t: TradeRow, pos: AlpacaPosition, reason: string, marketOpen: boolean, tally: Tally): Promise<void> {
  const qty = Math.min(t.qty, num(pos.qty));
  const attempt = t.exit_attempts + 1;
  const clientOrderId = `exit-${t.id}-${attempt}`;
  let order: AlpacaOrder;
  try {
    order = await alpaca.submitMarketOrder({ symbol: t.symbol, qty, side: "sell", clientOrderId });
  } catch (e) {
    if (e instanceof AlpacaError && e.status === 422 && /client_order_id/i.test(e.message)) {
      order = await alpaca.orderByClientId(clientOrderId); // idempotent replay
    } else {
      throw e;
    }
  }
  await db()
    .from("trades")
    .update({ exit_order_id: order.id, exit_reason: reason, exit_attempts: attempt, updated_at: new Date().toISOString() })
    .eq("id", t.id);
  t.exit_order_id = order.id;
  t.exit_reason = reason;
  t.exit_attempts = attempt;
  tally.exitsSubmitted++;
  tally.reasons.push(`${t.symbol}: ${reason}`);
  if (marketOpen) {
    const o = await waitForFill(order.id, 4, 1200).catch(() => order);
    if (o.status === "filled" && o.filled_avg_price) {
      await closeTrade(t, num(o.filled_avg_price), o.filled_at ?? new Date().toISOString(), reason, tally);
      t.status = "closed";
    }
  }
}

async function enforceExits(
  open: TradeRow[],
  positions: AlpacaPosition[],
  policy: EffectivePolicy,
  marketOpen: boolean,
  tally: Tally,
): Promise<void> {
  const now = Date.now();
  const posBySymbol = new Map(positions.map((p) => [p.symbol, p]));

  for (const t of open.filter((x) => x.status === "open" && x.entry_price !== null && !x.exit_order_id)) {
    const pos = posBySymbol.get(t.symbol);
    if (!pos) {
      if (now - Date.parse(t.opened_at) < 20 * 60_000) continue; // give very fresh fills time to appear
      // Position vanished at the broker (e.g. closed manually) — reconcile rather than leave a ghost.
      const snap = await alpaca.snapshots([t.symbol]).catch(() => ({}));
      const px = referencePrice((snap as Record<string, never>)[t.symbol]) ?? num(t.entry_price);
      await closeTrade(t, px, new Date().toISOString(), "reconciled_position_missing_at_broker", tally);
      continue;
    }

    // Mandatory deadline — a policy email can only shorten the hold, never extend past +3 trading days.
    const policyDeadline = computeMustExitBy(new Date(t.opened_at), Math.min(HARD.maxHoldDays, policy.maxHoldTradingDays));
    const strict = Date.parse(t.must_exit_by);
    const deadline = Math.min(strict, policyDeadline.getTime());
    if (deadline < strict) {
      await db().from("trades").update({ must_exit_by: new Date(deadline).toISOString() }).eq("id", t.id);
      t.must_exit_by = new Date(deadline).toISOString();
    }

    let reason: string | null = null;
    if (now >= deadline - EXIT_LEAD_MINUTES * 60_000) {
      reason = now >= deadline ? "mandatory_exit: holding limit reached" : `mandatory_exit: within ${EXIT_LEAD_MINUTES} min of final-day close`;
    } else {
      const last = num(pos.current_price);
      const entry = num(t.entry_price);
      const ret = entry > 0 ? (last - entry) / entry : 0;
      if (policy.stopLossPct > 0 && ret <= -policy.stopLossPct) reason = `stop_loss: ${(ret * 100).toFixed(2)}% ≤ -${(policy.stopLossPct * 100).toFixed(1)}%`;
      else if (policy.takeProfitPct > 0 && ret >= policy.takeProfitPct) reason = `take_profit: +${(ret * 100).toFixed(2)}% ≥ ${(policy.takeProfitPct * 100).toFixed(1)}%`;
    }
    if (!reason) continue;
    try {
      await submitExit(t, pos, reason, marketOpen, tally);
    } catch (e) {
      tally.reasons.push(`${t.symbol}: exit submit failed — ${e instanceof Error ? e.message.slice(0, 120) : e}`);
    }
  }
}

export async function runMonitor(opts: { force?: boolean } = {}): Promise<JobResult> {
  const now = new Date();
  const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const eod = isTradingDay(ymdET(now)) && nowMin >= 20 * 60 + 15;
  const type: RunType = eod ? "eod_reconcile" : "intraday_monitor";
  const run = await startRun(type, { slotMinutes: 12, force: opts.force, dedupeGroup: ["intraday_monitor", "eod_reconcile"] });
  if (!run) return { ok: true, skipped: true, summary: "Skipped: monitor already ran in the last 12 minutes (idempotent scheduler)." };

  const tally: Tally = { filled: 0, rejected: 0, closed: 0, exitsSubmitted: 0, reasons: [], trustUpdates: 0 };
  try {
    const [policy, clock] = await Promise.all([loadPolicy(now), alpaca.clock().catch(() => null)]);
    const marketOpen = clock?.is_open ?? false;

    let open = ((must(await db().from("trades").select("*").eq("status", "open"), "load open trades") ?? []) as Record<string, unknown>[]).map(parseTrade);

    await syncBuys(open, tally);
    open = open.filter((t) => t.status === "open");
    await syncExits(open, tally);
    open = open.filter((t) => t.status === "open");
    // Positions are read AFTER order sync so fresh fills are visible to the enforcement step.
    const positions = await alpaca.positions();
    await enforceExits(open, positions, policy, marketOpen, tally);

    // Portfolio snapshot (re-read after any fills so the numbers are current)
    const acct = await alpaca.account();
    const livePositions = tally.closed > 0 || tally.exitsSubmitted > 0 ? await alpaca.positions() : positions;
    const equity = num(acct.equity);
    const maxPos = livePositions.reduce((m, p) => Math.max(m, Math.abs(num(p.market_value))), 0);
    const ins = await db().from("portfolio_snapshots").insert({
      equity,
      cash: num(acct.cash),
      buying_power: num(acct.buying_power),
      daily_pnl: +(equity - num(acct.last_equity, equity)).toFixed(2),
      total_return_pct: +(((equity - initialCapital()) / initialCapital()) * 100).toFixed(4),
      long_market_value: num(acct.long_market_value),
      max_position_pct: equity > 0 ? +(maxPos / equity).toFixed(4) : 0,
      run_id: run.id,
    });
    if (ins.error) throw new Error(`snapshot insert: ${ins.error.message}`);

    const summary =
      `Synced ${open.length} open position(s): ${tally.filled} fill(s) recorded, ${tally.closed} closed, ` +
      `${tally.exitsSubmitted} exit order(s) submitted, ${tally.trustUpdates} trust update(s). ` +
      `Equity $${equity.toFixed(2)}${marketOpen ? "" : " (market closed)"}.` +
      (tally.reasons.length ? ` ${tally.reasons.join("; ")}` : "");
    await finishRun(run, "success", summary, undefined, tally);
    return { ok: true, summary, runId: run.id, data: tally };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await finishRun(run, "error", `Monitor failed: ${msg}`, undefined, tally);
    return { ok: false, summary: `Monitor failed: ${msg}`, runId: run.id };
  }
}
