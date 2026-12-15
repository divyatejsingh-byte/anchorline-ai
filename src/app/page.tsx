import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

type SP = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const rawView = String(Array.isArray(sp.view) ? sp.view[0] : sp.view ?? "karthik").toLowerCase();
  const view = (["karthik", "family", "anand"].includes(rawView) ? rawView : "karthik") as "karthik" | "family" | "anand";
  const fam = Number(Array.isArray(sp.family) ? sp.family[0] : sp.family ?? 1);
  const family = Number.isFinite(fam) ? Math.min(14, Math.max(1, Math.floor(fam))) : 1;
  return <Dashboard initialView={view} initialFamily={family} />;
}
