/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { localStatePath } from "./mode";
import { LocalState, Row, seedState } from "./seed";

/**
 * Local JSON state store (data/local-state.json) + a small Supabase-compatible query builder, so the
 * real engine code (`db().from("trades").select()...`) runs unchanged in sandbox mode.
 * Supported: select/insert/update/upsert/delete, eq/neq/in/gt/gte/lt/lte/or, order, limit,
 * single/maybeSingle, count/head, rpc("apply_policy_changes"), and the table unique constraints.
 */

interface Cache {
  state: LocalState;
  mtime: number;
  warned: boolean;
}
const g = globalThis as unknown as { __anchorlineLocal?: Cache };

function mtimeOf(file: string): number {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

export function saveState(): void {
  const c = g.__anchorlineLocal;
  if (!c) return;
  const file = localStatePath();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(c.state, null, 2));
    fs.renameSync(tmp, file);
    c.mtime = mtimeOf(file);
  } catch (e) {
    if (!c.warned) {
      c.warned = true;
      console.warn(`[sandbox] could not persist ${file}: ${e instanceof Error ? e.message : e} (continuing in memory)`);
    }
  }
}

export function getState(): LocalState {
  const file = localStatePath();
  const c = g.__anchorlineLocal;
  if (c && mtimeOf(file) <= c.mtime + 1) return c.state;
  let state: LocalState | null = null;
  try {
    state = JSON.parse(fs.readFileSync(file, "utf8")) as LocalState;
    if (!state || state.version !== 1 || !state.tables || !state.sim) state = null;
  } catch {
    state = null;
  }
  const fresh = !state;
  g.__anchorlineLocal = { state: state ?? seedState(), mtime: 0, warned: c?.warned ?? false };
  if (fresh) saveState();
  else g.__anchorlineLocal.mtime = mtimeOf(file);
  return g.__anchorlineLocal.state;
}

export function resetState(): void {
  const c = g.__anchorlineLocal;
  g.__anchorlineLocal = { state: seedState(), mtime: 0, warned: c?.warned ?? false };
  saveState();
}

// ───────────────────────────── table definitions ─────────────────────────────

const now = () => new Date().toISOString();
const id = () => randomUUID();

interface TableDef {
  defaults: () => Row;
  uniques: { cols: string[]; when?: (r: Row) => boolean; name: string }[];
}

const notNull = (c: string) => (r: Row) => r[c] !== null && r[c] !== undefined;

const TABLES: Record<string, TableDef> = {
  portfolio_snapshots: {
    defaults: () => ({ id: id(), captured_at: now(), daily_pnl: 0, total_return_pct: 0, long_market_value: 0, max_position_pct: 0, run_id: null }),
    uniques: [],
  },
  trades: {
    defaults: () => ({
      id: id(), alpaca_order_id: null, client_order_id: null, side: "buy", qty: 0, entry_price: null, exit_price: null,
      opened_at: now(), closed_at: null, realized_pnl: null, thesis_summary: null, plain_summary: null, news_headline: null,
      news_url: null, source_name: null, confidence_score: null, rule_checks_passed: {}, sector: null,
      target_allocation_pct: null, position_value_at_entry: null, equity_at_entry: null, exit_order_id: null,
      exit_reason: null, exit_attempts: 0, trust_applied: false, run_id: null, created_at: now(), updated_at: now(),
    }),
    uniques: [
      { cols: ["alpaca_order_id"], when: notNull("alpaca_order_id"), name: "trades_alpaca_order_id_key" },
      { cols: ["client_order_id"], when: notNull("client_order_id"), name: "trades_client_order_id_key" },
    ],
  },
  source_trust_scores: {
    defaults: () => ({ id: id(), domain: null, initial_weight: 1, current_weight: 1, total_trades: 0, winning_trades: 0, cumulative_pnl: 0, last_updated: now() }),
    uniques: [{ cols: ["source_name"], name: "source_trust_scores_source_name_key" }],
  },
  trust_history: {
    defaults: () => ({ id: id(), delta: 0, trade_id: null, note: null, created_at: now() }),
    uniques: [],
  },
  policy_rules: {
    defaults: () => ({ id: id(), description: null, source: "default", email_message_id: null, effective_from: now(), expires_at: null, is_active: true }),
    uniques: [{ cols: ["rule_key"], when: (r) => r.source === "default", name: "uq_policy_default_key" }],
  },
  email_logs: {
    defaults: () => ({ id: id(), message_id: null, sender: null, recipient: null, subject: null, body_text: null, parsed_instruction: null, action_taken: null, processed_at: now() }),
    uniques: [{ cols: ["message_id"], when: (r) => r.direction === "inbound" && notNull("message_id")(r), name: "uq_email_inbound_msg" }],
  },
  system_runs: {
    defaults: () => ({
      id: id(), status: "running", llm_tokens_in: 0, llm_tokens_out: 0, estimated_cost_usd: 0, summary: null, details: null,
      dedupe_key: null, created_at: now(), finished_at: null,
    }),
    uniques: [{ cols: ["dedupe_key"], when: notNull("dedupe_key"), name: "system_runs_dedupe_key_key" }],
  },
  trade_decisions: {
    defaults: () => ({
      id: id(), run_id: null, created_at: now(), symbol: null, conviction_score: null, rationale: null, news_headline: null,
      news_url: null, source_name: null, gate_passed: null, gate_reason: null, checks: null, market_view: null,
    }),
    uniques: [],
  },
  family_allocations: {
    defaults: () => ({}),
    uniques: [{ cols: ["id"], name: "family_allocations_pkey" }],
  },
};

// ───────────────────────────── query builder ─────────────────────────────

interface Result {
  data: any;
  error: { message: string; code?: string } | null;
  count?: number | null;
}

function cmp(a: any, b: any): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function coerce(raw: string): any {
  if (raw === "null") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return raw;
}

function predicate(col: string, op: string, v: any): (r: Row) => boolean {
  switch (op) {
    case "eq": return (r) => r[col] === v;
    case "neq": return (r) => r[col] !== v;
    case "gt": return (r) => r[col] != null && cmp(r[col], v) > 0;
    case "gte": return (r) => r[col] != null && cmp(r[col], v) >= 0;
    case "lt": return (r) => r[col] != null && cmp(r[col], v) < 0;
    case "lte": return (r) => r[col] != null && cmp(r[col], v) <= 0;
    case "is": return (r) => (r[col] ?? null) === v;
    default: throw new Error(`unsupported operator ${op}`);
  }
}

class Query implements PromiseLike<Result> {
  private mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private lim: number | undefined;
  private payload: any;
  private opts: any;
  private returning = false;
  private head = false;
  private wantCount = false;
  private shape: "many" | "single" | "maybe" = "many";

  constructor(private table: string) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.mode === "select") {
      this.head = !!opts?.head;
      this.wantCount = !!opts?.count;
    } else this.returning = true;
    return this;
  }
  insert(p: any) { this.mode = "insert"; this.payload = p; return this; }
  update(p: any) { this.mode = "update"; this.payload = p; return this; }
  upsert(p: any, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) { this.mode = "upsert"; this.payload = p; this.opts = opts; return this; }
  delete() { this.mode = "delete"; return this; }

  eq(c: string, v: any) { this.filters.push(predicate(c, "eq", v)); return this; }
  neq(c: string, v: any) { this.filters.push(predicate(c, "neq", v)); return this; }
  gt(c: string, v: any) { this.filters.push(predicate(c, "gt", v)); return this; }
  gte(c: string, v: any) { this.filters.push(predicate(c, "gte", v)); return this; }
  lt(c: string, v: any) { this.filters.push(predicate(c, "lt", v)); return this; }
  lte(c: string, v: any) { this.filters.push(predicate(c, "lte", v)); return this; }
  in(c: string, vals: any[]) { this.filters.push((r) => vals.includes(r[c])); return this; }
  or(expr: string) {
    const parts = expr.split(",").map((p) => {
      const [col, op, ...rest] = p.split(".");
      return predicate(col, op, coerce(rest.join(".")));
    });
    this.filters.push((r) => parts.some((f) => f(r)));
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) { this.orders.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.shape = "single"; return this; }
  maybeSingle() { this.shape = "maybe"; return this; }

  then<T1 = Result, T2 = never>(
    onfulfilled?: ((value: Result) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: any) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve().then(() => this.exec()).then(onfulfilled, onrejected);
  }

  private fail(message: string, code?: string): Result {
    return { data: null, error: { message, code }, count: null };
  }

  private shapeResult(rows: Row[], count?: number): Result {
    const out = rows.map((r) => structuredClone(r));
    if (this.shape === "single") {
      if (out.length !== 1) return this.fail(`JSON object requested, multiple (or no) rows returned (${out.length})`, "PGRST116");
      return { data: out[0], error: null, count };
    }
    if (this.shape === "maybe") {
      if (out.length > 1) return this.fail("multiple rows returned for maybeSingle()", "PGRST116");
      return { data: out[0] ?? null, error: null, count };
    }
    return { data: out, error: null, count };
  }

  private conflict(def: TableDef, rows: Row[], row: Row, ignore?: Row): string | null {
    for (const u of def.uniques) {
      if (u.when && !u.when(row)) continue;
      const dup = rows.find((r) => r !== ignore && (!u.when || u.when(r)) && u.cols.every((c) => r[c] === row[c]));
      if (dup) return u.name;
    }
    return null;
  }

  private exec(): Result {
    try {
      const def = TABLES[this.table];
      if (!def) return this.fail(`relation "${this.table}" does not exist`, "42P01");
      const st = getState();
      const rows = (st.tables[this.table] ??= []);
      const matches = () => rows.filter((r) => this.filters.every((f) => f(r)));

      if (this.mode === "select") {
        let out = matches();
        if (this.orders.length) {
          out = [...out].sort((a, b) => {
            for (const o of this.orders) {
              const av = a[o.col] ?? null;
              const bv = b[o.col] ?? null;
              if (av === bv) continue;
              if (av === null) return o.asc ? 1 : -1;
              if (bv === null) return o.asc ? -1 : 1;
              const c = cmp(av, bv);
              if (c !== 0) return o.asc ? c : -c;
            }
            return 0;
          });
        }
        const total = out.length;
        if (this.lim !== undefined) out = out.slice(0, this.lim);
        if (this.head) return { data: null, error: null, count: total };
        return this.shapeResult(out, this.wantCount ? total : undefined);
      }

      if (this.mode === "insert" || this.mode === "upsert") {
        const input: Row[] = Array.isArray(this.payload) ? this.payload : [this.payload];
        const written: Row[] = [];
        for (const raw of input) {
          const row: Row = { ...def.defaults(), ...raw };
          if (this.table === "family_allocations" && row.initial_principal === undefined) {
            row.initial_principal = +((row.share_pct / 100) * 100000).toFixed(2);
          }
          if (this.mode === "upsert") {
            const key: string = this.opts?.onConflict ?? "id";
            const existing = rows.find((r) => r[key] === row[key]);
            if (existing) {
              if (!this.opts?.ignoreDuplicates) {
                Object.assign(existing, raw);
                written.push(existing);
              }
              continue;
            }
          }
          const dup = this.conflict(def, rows, row);
          if (dup) {
            return this.fail(`duplicate key value violates unique constraint "${dup}"`, "23505");
          }
          rows.push(row);
          written.push(row);
        }
        saveState();
        return this.returning ? this.shapeResult(written) : { data: null, error: null };
      }

      if (this.mode === "update") {
        const hit = matches();
        for (const r of hit) {
          const next = { ...r, ...this.payload };
          const dup = this.conflict(def, rows, next, r);
          if (dup) return this.fail(`duplicate key value violates unique constraint "${dup}"`, "23505");
          Object.assign(r, this.payload);
        }
        saveState();
        return this.returning ? this.shapeResult(hit) : { data: null, error: null };
      }

      // delete
      const hit = matches();
      st.tables[this.table] = rows.filter((r) => !hit.includes(r));
      saveState();
      return this.returning ? this.shapeResult(hit) : { data: null, error: null };
    } catch (e) {
      return this.fail(e instanceof Error ? e.message : String(e));
    }
  }
}

/** Mirror of the SQL function apply_policy_changes(): all changes applied in one synchronous step. */
function applyPolicyChanges(args: { p_changes: any[]; p_message_id: string }): Result {
  const st = getState();
  const rows = (st.tables.policy_rules ??= []);
  let n = 0;
  for (const c of args.p_changes ?? []) {
    for (const r of rows) if (r.rule_key === c.rule_key && r.source === "email_override" && r.is_active) r.is_active = false;
    if (!c.reset) {
      rows.push({
        id: id(), rule_key: c.rule_key, rule_value: c.rule_value, description: c.description ?? null, source: "email_override",
        email_message_id: args.p_message_id, effective_from: now(), expires_at: c.expires_at || null, is_active: true,
      });
    }
    n++;
  }
  saveState();
  return { data: n, error: null };
}

export function localClient(): any {
  return {
    from: (table: string) => new Query(table),
    rpc: (name: string, args: any): PromiseLike<Result> => {
      if (name === "apply_policy_changes") return Promise.resolve(applyPolicyChanges(args));
      return Promise.resolve({ data: null, error: { message: `function ${name} does not exist`, code: "42883" } });
    },
  };
}
