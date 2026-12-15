import { runTradeCycle } from "@/jobs/tradeCycle";
import { cronHandler } from "@/lib/cronRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler((o) => runTradeCycle(o));
export { handler as GET, handler as POST };
