import { runEmailSync } from "@/jobs/emailSync";
import { cronHandler } from "@/lib/cronRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = cronHandler((o) => runEmailSync(o));
export { handler as GET, handler as POST };
