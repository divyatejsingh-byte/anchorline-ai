import { NextResponse } from "next/server";
import { cronAuthError } from "./auth";
import { JobResult } from "./runs";

/** Shared handler for every /api/cron/* route: auth → run job → JSON. Accepts GET (Vercel Cron) and POST. */
export function cronHandler(job: (opts: { force: boolean }) => Promise<JobResult>) {
  return async (req: Request): Promise<NextResponse> => {
    const denied = cronAuthError(req);
    if (denied) return denied;
    const force = new URL(req.url).searchParams.get("force") === "1";
    try {
      const r = await job({ force });
      return NextResponse.json(r, { status: r.ok ? 200 : 500 });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return NextResponse.json({ ok: false, summary: msg }, { status: 500 });
    }
  };
}
