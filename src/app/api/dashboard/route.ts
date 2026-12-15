import { NextResponse } from "next/server";
import { pinRequired, View, viewAllowed } from "@/lib/auth";
import { buildDashboard } from "@/lib/dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const VIEWS: View[] = ["karthik", "family", "anand"];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = (url.searchParams.get("view") ?? "karthik").toLowerCase();
  const view = (VIEWS.includes(raw as View) ? raw : "karthik") as View;
  const family = Math.min(14, Math.max(1, Number(url.searchParams.get("family") ?? 1) || 1));
  const pin = req.headers.get("x-dashboard-pin");

  if (!viewAllowed(view, pin)) {
    return NextResponse.json({ locked: true, view, pinRequired: pinRequired(view) }, { status: 401 });
  }
  try {
    const data = await buildDashboard(view, family);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
