import { NextResponse } from "next/server";
import { runEmailSync } from "@/jobs/emailSync";
import { runMonitor } from "@/jobs/monitor";
import { runTradeCycle } from "@/jobs/tradeCycle";
import { viewAllowed } from "@/lib/auth";
import { policySenders } from "@/lib/env";
import { isSandbox } from "@/lib/sandbox/mode";
import { getState, resetState, saveState } from "@/lib/sandbox/store";
import { db } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const lastRun = new Map<string, number>();

interface Body {
  action?: string;
  email?: { from?: string; subject?: string; body?: string; spoofed?: boolean };
}

/**
 * Sandbox simulation controls (Karthik view → "Simulation control panel").
 * Only exists in sandbox mode — returns 403 once real API keys are configured.
 */
export async function POST(req: Request) {
  if (!isSandbox()) {
    return NextResponse.json({ ok: false, summary: "Simulation is disabled: real API keys are configured." }, { status: 403 });
  }
  if (!viewAllowed("karthik", req.headers.get("x-dashboard-pin"))) {
    return NextResponse.json({ ok: false, summary: "PIN required" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as Body;
  const action = body.action ?? "";
  if (Date.now() - (lastRun.get(action) ?? 0) < 1500) {
    return NextResponse.json({ ok: false, summary: "Easy — one moment between runs." }, { status: 429 });
  }
  lastRun.set(action, Date.now());

  try {
    switch (action) {
      case "trade-cycle": {
        const r = await runTradeCycle({ force: true });
        return NextResponse.json(r);
      }

      case "quiet-day": {
        const sim = getState().sim;
        sim.newsMode = "quiet";
        saveState();
        try {
          const r = await runTradeCycle({ force: true });
          return NextResponse.json({ ...r, summary: `Quiet-day simulation → ${r.summary}` });
        } finally {
          const s = getState().sim;
          s.newsMode = "normal";
          saveState();
        }
      }

      case "exit-check": {
        // Fast-forward: pretend every open position has reached the last 30 minutes of its Day-3 session.
        const target = new Date(Date.now() + 30 * 60_000).toISOString();
        const open = await db().from("trades").select("id").eq("status", "open");
        const ids = ((open.data ?? []) as { id: string }[]).map((t) => t.id);
        if (ids.length === 0) {
          return NextResponse.json({ ok: true, summary: "No open positions to age. Run a trade cycle first, then try again." });
        }
        for (const id of ids) await db().from("trades").update({ must_exit_by: target }).eq("id", id);
        const r = await runMonitor({ force: true });
        return NextResponse.json({
          ...r,
          summary: `Aged ${ids.length} open position(s) to 30 min before their Day-3 close → ${r.summary}`,
        });
      }

      case "email": {
        const e = body.email ?? {};
        const spoofed = !!e.spoofed;
        const from = (spoofed ? "attacker@evil.example" : e.from || policySenders()[0]).toLowerCase();
        const text = (e.body ?? "").trim();
        if (!text) return NextResponse.json({ ok: false, summary: "Write an email body first." }, { status: 400 });
        const st = getState();
        const uid = st.sim.mailSeq++;
        st.sim.inbox.push({
          uid,
          messageId: `<sandbox-in-${Date.now()}-${uid}@sim.local>`,
          from,
          subject: (e.subject ?? "").trim() || "Pilot policy update",
          text,
          date: new Date().toISOString(),
          seen: false,
        });
        saveState();
        const r = await runEmailSync({ force: true });
        return NextResponse.json({ ...r, summary: `Email from ${from} delivered → ${r.summary}` });
      }

      case "reset": {
        resetState();
        return NextResponse.json({ ok: true, summary: "Sandbox data reset: fresh $100,000 account, default policy, empty ledger." });
      }

      default:
        return NextResponse.json({ ok: false, summary: "Unknown simulation action" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ ok: false, summary: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
