import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Live Desk — Anchorline Capital" };

type SP = Promise<{ [key: string]: string | string[] | undefined }>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** /dashboard?role=karthik|family|anand (legacy ?view= still accepted) and ?family=1..14. All three views are open to inspect. */
export default async function DashboardPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const raw = String(first(sp.role) ?? first(sp.view) ?? "karthik").toLowerCase();
  const view = (["karthik", "family", "anand"].includes(raw) ? raw : "karthik") as "karthik" | "family" | "anand";
  const fam = Number(first(sp.family) ?? 1);
  const family = Number.isFinite(fam) ? Math.min(14, Math.max(1, Math.floor(fam))) : 1;
  return <Dashboard initialView={view} initialFamily={family} />;
}
