import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { opt } from "./env";
import { isSandbox } from "./sandbox/mode";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Cron endpoints: require `Authorization: Bearer <CRON_SECRET>` (Vercel Cron and GitHub Actions both send it). */
export function cronAuthError(req: Request): NextResponse | null {
  const secret = opt("CRON_SECRET");
  if (!secret && isSandbox()) return null; // sandbox only: nothing real can be touched, so no secret is needed
  if (!secret) return NextResponse.json({ ok: false, error: "CRON_SECRET is not configured on the server" }, { status: 500 });
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || !safeEqual(token, secret)) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  return null;
}

export type View = "karthik" | "family" | "anand";

/**
 * Optional lightweight PINs. If no PIN is configured for a view it is open (demo mode, so evaluators can
 * switch personas freely). DASHBOARD_PIN_MASTER unlocks every view and the manual triggers.
 * PINs travel only in the `x-dashboard-pin` header — never in a URL.
 */
export function viewAllowed(view: View, pin: string | null): boolean {
  const master = opt("DASHBOARD_PIN_MASTER");
  const specific = opt(`DASHBOARD_PIN_${view.toUpperCase()}`);
  if (!master && !specific) return true;
  if (!pin) return false;
  return (!!master && safeEqual(pin, master)) || (!!specific && safeEqual(pin, specific));
}

export function pinRequired(view: View): boolean {
  return !!(opt("DASHBOARD_PIN_MASTER") || opt(`DASHBOARD_PIN_${view.toUpperCase()}`));
}
