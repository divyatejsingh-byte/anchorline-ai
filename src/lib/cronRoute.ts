import { after, NextResponse } from "next/server";
import { cronAuthError } from "./auth";
import { JobResult } from "./runs";

/**
 * Shared handler for every /api/cron/* route: auth → run job → JSON. Accepts GET (Vercel Cron) and POST.
 *
 * `?async=1` (used by external schedulers such as cron-job.org that give up on slow responses): after the auth
 * check the job is queued with `after()` and the response is an immediate 200 `{accepted:true}`; the job keeps
 * running on Vercel (up to the route's maxDuration) and its outcome is recorded in `system_runs` as usual.
 */
export function cronHandler(job: (opts: { force: boolean }) => Promise<JobResult>) {
  return async (req: Request): Promise<NextResponse> => {
    const denied = cronAuthError(req);
    if (denied) return denied;
    const params = new URL(req.url).searchParams;
    const force = params.get("force") === "1";

    if (params.get("async") === "1") {
      after(async () => {
        try {
          const r = await job({ force });
          console.log("cron(async) finished:", r.ok ? "ok" : "not ok", r.summary);
        } catch (e) {
          console.error("cron(async) failed:", e instanceof Error ? e.message : String(e));
        }
      });
      return NextResponse.json({ ok: true, accepted: true, async: true }, { status: 200 });
    }

    try {
      const r = await job({ force });
      return NextResponse.json(r, { status: r.ok ? 200 : 500 });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return NextResponse.json({ ok: false, summary: msg }, { status: 500 });
    }
  };
}
