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

/**
 * Admin PIN for the manual action buttons (Run Cycle, Run Monitor, Poll Email, Send Test Report).
 * Viewing stays open for evaluators; only actions are gated. Sent in the `x-admin-pin` header (never a URL).
 * Fails closed: with no admin PIN configured, actions are refused in live mode (allowed only in the sandbox).
 */
function adminSecrets(): string[] {
  return [opt("KARTHIK_ADMIN_PIN"), opt("DASHBOARD_PIN_MASTER")].filter((s): s is string => !!s);
}

export function adminPinRequired(): boolean {
  return !isSandbox();
}

const failures = new Map<string, { n: number; first: number }>();
const WINDOW_MS = 10 * 60_000;
const MAX_FAILS = 6;

function clientKey(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
}

export type AdminCheck = "ok" | "denied" | "throttled";

/** Verifies the admin PIN with a small per-IP lockout (best effort on serverless) against PIN guessing. */
export function checkAdmin(req: Request): AdminCheck {
  if (isSandbox()) return "ok"; // sandbox touches nothing real, so no PIN is needed (the panel has no PIN box)
  const secrets = adminSecrets();
  if (secrets.length === 0) return "denied"; // live mode fails closed: no admin PIN configured → no manual actions
  const key = clientKey(req);
  const rec = failures.get(key);
  if (rec && Date.now() - rec.first > WINDOW_MS) failures.delete(key);
  const cur = failures.get(key);
  if (cur && cur.n >= MAX_FAILS) return "throttled";
  const pin = req.headers.get("x-admin-pin") ?? "";
  if (pin && secrets.some((s) => safeEqual(pin, s))) {
    failures.delete(key);
    return "ok";
  }
  failures.set(key, { n: (cur?.n ?? 0) + 1, first: cur?.first ?? Date.now() });
  return "denied";
}

export function adminDeniedResponse(c: AdminCheck): NextResponse {
  return c === "throttled"
    ? NextResponse.json({ ok: false, summary: "Too many wrong PINs. Try again in 10 minutes." }, { status: 429 })
    : NextResponse.json({ ok: false, summary: "Admin PIN required." }, { status: 401 });
}
