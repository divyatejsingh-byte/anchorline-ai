import { NextResponse } from "next/server";
import { viewAllowed } from "@/lib/auth";
import { runDailyReport } from "@/jobs/dailyReport";
import { runEmailSync } from "@/jobs/emailSync";
import { runMonitor } from "@/jobs/monitor";
import { runTradeCycle } from "@/jobs/tradeCycle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const lastRun = new Map<string, number>();
const COOLDOWN_MS = 30_000;

/**
 * Manual triggers for the Karthik view ("Run Cycle Now", "Send Test Report", …).
 * Requires the Karthik/master PIN when one is configured; always rate-limited per action.
 * Manual runs bypass the scheduler de-duplication window but NOT the risk gate.
 */
export async function POST(req: Request) {
  if (!viewAllowed("karthik", req.headers.get("x-dashboard-pin"))) {
    return NextResponse.json({ ok: false, summary: "PIN required" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  const action = body.action ?? "";
  const last = lastRun.get(action) ?? 0;
  if (Date.now() - last < COOLDOWN_MS) {
    return NextResponse.json({ ok: false, summary: "Please wait 30 seconds between manual runs." }, { status: 429 });
  }
  lastRun.set(action, Date.now());

  try {
    switch (action) {
      case "trade-cycle":
        return NextResponse.json(await runTradeCycle({ force: true }));
      case "monitor":
        return NextResponse.json(await runMonitor({ force: true }));
      case "email-sync":
        return NextResponse.json(await runEmailSync({ force: true }));
      case "daily-report":
        return NextResponse.json(await runDailyReport({ force: true, test: true }));
      default:
        return NextResponse.json({ ok: false, summary: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ ok: false, summary: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
