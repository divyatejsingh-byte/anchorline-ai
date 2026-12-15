import { db } from "./supabase";
import { CostMeter } from "./costs";

export type RunType = "pre_market" | "intraday_monitor" | "eod_reconcile" | "email_poll" | "trade_cycle" | "daily_report";

export interface RunHandle {
  id: string;
}

/**
 * Idempotent run registration. Vercel Cron and GitHub Actions may both fire the same job; whichever
 * registers first within `slotMinutes` wins and the other returns `null` (→ HTTP 200 "skipped").
 * Combines a recency check with a UNIQUE dedupe_key so even simultaneous requests cannot both proceed.
 */
export async function startRun(
  type: RunType,
  opts: { slotMinutes: number; dedupeKey?: string; force?: boolean; dedupeGroup?: RunType[] },
): Promise<RunHandle | null> {
  const now = Date.now();
  if (!opts.force) {
    const since = new Date(now - opts.slotMinutes * 60_000).toISOString();
    const recent = await db()
      .from("system_runs")
      .select("id")
      .in("run_type", opts.dedupeGroup ?? [type])
      .in("status", ["running", "success"])
      .gte("created_at", since)
      .limit(1);
    if (recent.error) throw new Error(`Supabase run check: ${recent.error.message}`);
    if (recent.data && recent.data.length > 0) return null;
  }
  const dedupe_key = opts.force
    ? null
    : opts.dedupeKey ?? `${type}:${Math.floor(now / (opts.slotMinutes * 60_000))}`;
  const ins = await db().from("system_runs").insert({ run_type: type, status: "running", dedupe_key }).select("id").single();
  if (ins.error) {
    if (ins.error.code === "23505") return null; // another scheduler won the race
    throw new Error(`Supabase run insert: ${ins.error.message}`);
  }
  return { id: ins.data.id as string };
}

export async function finishRun(
  run: RunHandle,
  status: "success" | "error" | "skipped",
  summary: string,
  meter?: CostMeter,
  details?: unknown,
): Promise<void> {
  const res = await db()
    .from("system_runs")
    .update({
      status,
      summary: summary.slice(0, 1500),
      llm_tokens_in: meter?.tokensIn ?? 0,
      llm_tokens_out: meter?.tokensOut ?? 0,
      estimated_cost_usd: +(meter?.costUsd ?? 0).toFixed(6),
      details: details ?? null,
      finished_at: new Date().toISOString(),
    })
    .eq("id", run.id);
  if (res.error) console.error("finishRun failed", res.error.message);
}

export interface JobResult {
  ok: boolean;
  skipped?: boolean;
  summary: string;
  runId?: string;
  data?: unknown;
}
