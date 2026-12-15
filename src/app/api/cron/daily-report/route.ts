import { runDailyReport } from "@/jobs/dailyReport";
import { cronHandler } from "@/lib/cronRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = cronHandler((o) => runDailyReport(o));
export { handler as GET, handler as POST };
