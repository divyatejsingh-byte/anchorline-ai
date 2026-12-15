import { redirect } from "next/navigation";
import Landing from "@/components/Landing";

export const dynamic = "force-dynamic";

type SP = Promise<{ [key: string]: string | string[] | undefined }>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * `/` is the public landing page. Older evaluator links such as `/?view=karthik`, `/?role=family` or `/?family=3`
 * keep working: they are forwarded to the dashboard with the same role and family.
 */
export default async function Home({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const role = first(sp.role) ?? first(sp.view);
  const family = first(sp.family);
  if (role || family) {
    const qs = new URLSearchParams();
    if (role) qs.set("role", role.toLowerCase());
    if (family) qs.set("family", family);
    redirect(`/dashboard?${qs.toString()}`);
  }
  return <Landing />;
}
