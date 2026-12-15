import { alpaca } from "./alpaca";
import { opt } from "./env";
import { isSandbox } from "./sandbox/mode";
import { canonicalSource, ensureSources, trustWeights } from "./trust";
import { Article } from "./types";

/** Maximum article age accepted by the pipeline. */
export const MAX_NEWS_AGE_HOURS = 18;

export interface ProviderStatus {
  provider: string;
  ok: boolean;
  count: number;
  error?: string;
}

export interface NewsCluster {
  key: string; // ticker, or "MACRO" for market-wide / unmapped stories
  score: number;
  articles: Article[];
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function validUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".");
  } catch {
    return false;
  }
}

// ───────────────────────────── adapters ─────────────────────────────

async function fromAlpaca(since: Date): Promise<Article[]> {
  const items = await alpaca.news({ start: since.toISOString(), limit: 50 });
  return items
    .filter((n) => validUrl(n.url))
    .map((n) => ({
      id: `alpaca:${n.id}`,
      provider: "alpaca" as const,
      headline: n.headline,
      summary: n.summary ?? "",
      url: n.url as string,
      sourceName: canonicalSource(n.source || domainOf(n.url as string)),
      domain: domainOf(n.url as string),
      publishedAt: n.created_at,
      symbols: (n.symbols ?? []).filter((s) => /^[A-Z.]{1,6}$/.test(s)),
      score: 0,
    }));
}

async function fromFinnhub(): Promise<Article[]> {
  const key = opt("FINNHUB_API_KEY");
  if (!key) throw new Error("FINNHUB_API_KEY not set (skipped)");
  const out: Article[] = [];
  for (const category of ["general", "merger"]) {
    const res = await fetch(`https://finnhub.io/api/v1/news?category=${category}&token=${key}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Finnhub ${category} → ${res.status}`);
    const items = (await res.json()) as {
      id: number;
      headline: string;
      summary: string;
      url: string;
      source: string;
      datetime: number;
      related: string;
    }[];
    for (const n of items) {
      if (!validUrl(n.url)) continue;
      out.push({
        id: `finnhub:${n.id}`,
        provider: "finnhub",
        headline: n.headline,
        summary: n.summary ?? "",
        url: n.url,
        sourceName: canonicalSource(n.source || domainOf(n.url)),
        domain: domainOf(n.url),
        publishedAt: new Date(n.datetime * 1000).toISOString(),
        symbols: (n.related ?? "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Z.]{1,6}$/.test(s)),
        score: 0,
      });
    }
  }
  return out;
}

let cikMap: Map<number, string> | null = null;

async function loadCikMap(ua: string): Promise<Map<number, string>> {
  if (cikMap) return cikMap;
  const res = await fetch("https://www.sec.gov/files/company_tickers.json", {
    headers: { "User-Agent": ua },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`SEC tickers → ${res.status}`);
  const j = (await res.json()) as Record<string, { cik_str: number; ticker: string }>;
  const m = new Map<number, string>();
  for (const v of Object.values(j)) if (!m.has(v.cik_str)) m.set(v.cik_str, v.ticker);
  cikMap = m;
  return m;
}

const SEC_ITEMS: Record<string, string> = {
  "1.01": "Entry into a material agreement",
  "1.02": "Termination of a material agreement",
  "2.01": "Completion of acquisition or disposition",
  "2.02": "Results of operations (earnings)",
  "2.05": "Restructuring costs",
  "5.02": "Executive / director change",
  "7.01": "Regulation FD disclosure",
  "8.01": "Other material events",
};

async function fromSec(): Promise<Article[]> {
  const ua = opt("SEC_USER_AGENT", "Anchorline AI research bot contact@example.com");
  const res = await fetch(
    "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&count=60&output=atom",
    { headers: { "User-Agent": ua, Accept: "application/atom+xml" }, cache: "no-store", signal: AbortSignal.timeout(12_000) },
  );
  if (!res.ok) throw new Error(`SEC EDGAR → ${res.status}`);
  const xml = await res.text();
  const map = await loadCikMap(ua).catch(() => new Map<number, string>());
  const out: Article[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(e)?.[1]?.trim() ?? "";
    const link = /<link[^>]*href="([^"]+)"/.exec(e)?.[1] ?? "";
    const updated = /<updated>([\s\S]*?)<\/updated>/.exec(e)?.[1]?.trim() ?? "";
    const summaryRaw = /<summary[^>]*>([\s\S]*?)<\/summary>/.exec(e)?.[1] ?? "";
    const cikMatch = /\((\d{7,10})\)/.exec(title);
    const ticker = cikMatch ? map.get(Number(cikMatch[1])) : undefined;
    if (!ticker || !validUrl(link) || !updated) continue; // only filings we can map to a listed ticker
    const items = Array.from(summaryRaw.matchAll(/Item (\d\.\d{2})/g)).map((x) => x[1]);
    const itemText = items.map((i) => SEC_ITEMS[i] ?? `Item ${i}`).join("; ");
    const company = title.replace(/^8-K\/?A?\s*-\s*/, "").replace(/\s*\(\d+\).*$/, "").trim();
    out.push({
      id: `sec:${link}`,
      provider: "sec",
      headline: `${company} (${ticker}) files 8-K${itemText ? `: ${itemText}` : ""}`,
      summary: itemText || "SEC Form 8-K current report",
      url: link,
      sourceName: "SEC EDGAR",
      domain: "sec.gov",
      publishedAt: new Date(updated).toISOString(),
      symbols: [ticker],
      score: 0,
    });
  }
  return out;
}

async function fromNewsApi(): Promise<Article[]> {
  const key = opt("NEWSAPI_KEY");
  if (!key) throw new Error("NEWSAPI_KEY not set (skipped)");
  const res = await fetch(`https://newsapi.org/v2/top-headlines?country=us&category=business&pageSize=50&apiKey=${key}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`NewsAPI → ${res.status}`);
  const j = (await res.json()) as {
    articles: { source: { name: string }; title: string; description: string | null; url: string; publishedAt: string }[];
  };
  return (j.articles ?? [])
    .filter((a) => validUrl(a.url) && a.title && a.title !== "[Removed]")
    .map((a, i) => ({
      id: `newsapi:${i}:${a.url}`,
      provider: "newsapi" as const,
      headline: a.title,
      summary: a.description ?? "",
      url: a.url,
      sourceName: canonicalSource(a.source?.name || domainOf(a.url)),
      domain: domainOf(a.url),
      publishedAt: a.publishedAt,
      symbols: [],
      score: 0,
    }));
}

// ───────────────────────────── pipeline ─────────────────────────────

function normHeadline(h: string) {
  return h.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 90);
}

export interface NewsBundle {
  articles: Article[];
  clusters: NewsCluster[];
  providers: ProviderStatus[];
  dropped: { stale: number; noUrl: number; duplicate: number };
}

/**
 * Multi-source ingestion with graceful fallbacks: every adapter runs independently, failures are
 * recorded (not thrown), stale (>18h) and URL-less articles are dropped, duplicates collapsed, and the
 * survivors scored by recency × learned source trust.
 */
export async function gatherNews(now = new Date()): Promise<NewsBundle> {
  const since = new Date(now.getTime() - MAX_NEWS_AGE_HOURS * 3600_000);
  const adapters: [string, () => Promise<Article[]>][] = isSandbox()
    ? [["Sandbox news simulator", () => fromAlpaca(since)]]
    : [
        ["Alpaca News", () => fromAlpaca(since)],
        ["Finnhub", fromFinnhub],
        ["SEC EDGAR 8-K", fromSec],
        ["NewsAPI", fromNewsApi],
      ];
  const settled = await Promise.allSettled(adapters.map(([, fn]) => fn()));
  const providers: ProviderStatus[] = [];
  const raw: Article[] = [];
  settled.forEach((r, i) => {
    const name = adapters[i][0];
    if (r.status === "fulfilled") {
      providers.push({ provider: name, ok: true, count: r.value.length });
      raw.push(...r.value);
    } else {
      providers.push({ provider: name, ok: false, count: 0, error: String(r.reason?.message ?? r.reason).slice(0, 160) });
    }
  });

  const dropped = { stale: 0, noUrl: 0, duplicate: 0 };
  const seen = new Set<string>();
  const kept: Article[] = [];
  for (const a of raw) {
    if (!validUrl(a.url)) {
      dropped.noUrl++;
      continue;
    }
    const ts = Date.parse(a.publishedAt);
    if (!Number.isFinite(ts) || now.getTime() - ts > MAX_NEWS_AGE_HOURS * 3600_000 || ts > now.getTime() + 15 * 60_000) {
      dropped.stale++;
      continue;
    }
    const hk = normHeadline(a.headline);
    if (hk.length < 12 || seen.has(hk) || seen.has(a.url)) {
      dropped.duplicate++;
      continue;
    }
    seen.add(hk);
    seen.add(a.url);
    kept.push(a);
  }

  await ensureSources(kept.map((a) => ({ name: a.sourceName, domain: a.domain })));
  const weights = await trustWeights();
  for (const a of kept) {
    const ageH = (now.getTime() - Date.parse(a.publishedAt)) / 3600_000;
    const trust = weights.get(a.sourceName.toLowerCase()) ?? 1;
    const mapped = a.symbols.length > 0 && a.symbols.length <= 3 ? 1.25 : 1;
    a.score = +(trust * Math.exp(-ageH / 8) * mapped).toFixed(4);
  }
  kept.sort((x, y) => y.score - x.score);

  // Cluster by primary ticker; roundups and unmapped stories fall into MACRO.
  const byKey = new Map<string, NewsCluster>();
  for (const a of kept.slice(0, 80)) {
    const key = a.symbols.length > 0 && a.symbols.length <= 3 ? a.symbols[0] : "MACRO";
    const c = byKey.get(key) ?? { key, score: 0, articles: [] };
    if (c.articles.length < 4) {
      c.articles.push(a);
      c.score += a.score / (1 + 0.35 * (c.articles.length - 1));
    }
    byKey.set(key, c);
  }
  const clusters = Array.from(byKey.values()).sort((a, b) => b.score - a.score).slice(0, 14);
  return { articles: kept, clusters, providers, dropped };
}
