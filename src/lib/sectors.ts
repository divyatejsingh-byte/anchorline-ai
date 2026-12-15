import { opt } from "./env";

/**
 * Deterministic sector lookup used by the risk gate. Priority: static map (below) → Finnhub profile →
 * the sector claimed by the LLM. A ban on "Technology" also covers mega-cap internet/streaming names
 * that GICS files under Communication Services / Consumer Discretionary, because that is what a
 * human reading "avoid tech stocks" means.
 */

export const CANONICAL_SECTORS = [
  "Technology",
  "Communication Services",
  "Consumer Discretionary",
  "Consumer Staples",
  "Energy",
  "Financials",
  "Health Care",
  "Industrials",
  "Materials",
  "Real Estate",
  "Utilities",
] as const;

const RAW_MAP: Record<string, string> = {
  Technology:
    "AAPL MSFT NVDA AVGO ORCL CRM ADBE AMD INTC CSCO QCOM TXN IBM NOW INTU AMAT MU LRCX KLAC ADI PANW SNPS CDNS CRWD FTNT PLTR SHOP SNOW DDOG NET WDAY TEAM MRVL ON NXPI MCHP HPQ DELL SMCI ANET ARM ZS MDB OKTA GLW STX WDC HPE ACN TSM ASML",
  "Communication Services": "GOOGL GOOG META NFLX DIS CMCSA T VZ TMUS CHTR EA TTWO WBD SPOT PINS SNAP RBLX ROKU LYV",
  "Consumer Discretionary":
    "AMZN TSLA HD MCD NKE SBUX LOW BKNG TJX ABNB GM F ORLY AZO MAR HLT CMG LULU ROST DHI LEN RCL CCL DASH EBAY ETSY LVS YUM DRI EXPE DECK BBY",
  "Consumer Staples": "WMT COST PG KO PEP PM MO MDLZ CL TGT KR GIS KHC STZ HSY MNST EL SYY ADM KMB",
  Energy: "XOM CVX COP EOG SLB OXY MPC PSX VLO WMB KMI HAL BKR DVN FANG OKE",
  Financials: "BRK.B JPM V MA BAC WFC GS MS C AXP BLK SCHW SPGI PYPL COF USB PNC TFC BX KKR CB MMC AIG MET PRU COIN HOOD SOFI",
  "Health Care": "LLY UNH JNJ ABBV MRK TMO ABT AMGN DHR ISRG PFE BMY GILD VRTX REGN MDT CVS CI ELV HCA ZTS SYK BSX MRNA BIIB",
  Industrials: "GE CAT RTX HON UNP BA LMT DE UPS FDX MMM GD NOC ETN EMR WM CSX NSC LUV DAL UAL UBER PH ITW",
  Materials: "LIN SHW APD ECL FCX NEM NUE DOW DD MLM VMC CTVA",
  "Real Estate": "PLD AMT EQIX CCI PSA O SPG WELL DLR",
  Utilities: "NEE SO DUK D AEP SRE EXC XEL PCG",
};

const TECH_ADJACENT = new Set(["GOOGL", "GOOG", "META", "AMZN", "NFLX"]);

const SECTOR_BY_SYMBOL = new Map<string, string>();
for (const [sector, list] of Object.entries(RAW_MAP)) for (const s of list.split(/\s+/)) SECTOR_BY_SYMBOL.set(s, sector);

const ALIASES: [RegExp, string][] = [
  [/health|pharma|biotech|medical|drug|life ?science/i, "Health Care"],
  [/tech|software|semiconductor|chip|\bit\b|internet|cloud|ai\b/i, "Technology"],
  [/communicat|telecom|media|entertainment|streaming/i, "Communication Services"],
  [/discretionary|cyclical|retail|auto|apparel|restaurant|e-?commerce|travel|leisure/i, "Consumer Discretionary"],
  [/staple|defensive|food|beverage|grocery|household/i, "Consumer Staples"],
  [/energy|oil|gas|petrol/i, "Energy"],
  [/financ|bank|insur|broker|payment/i, "Financials"],
  [/industrial|aerospace|defen[cs]e|transport|airline|machinery/i, "Industrials"],
  [/material|mining|metal|chemical|steel/i, "Materials"],
  [/real ?estate|reit|property/i, "Real Estate"],
  [/utilit|power|electric/i, "Utilities"],
];

/** Map free text ("tech stocks", "healthcare") to a canonical sector name, or null. */
export function normalizeSector(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const exact = CANONICAL_SECTORS.find((s) => s.toLowerCase() === t.toLowerCase());
  if (exact) return exact;
  for (const [re, name] of ALIASES) if (re.test(t)) return name;
  return null;
}

const finnhubCache = new Map<string, string | null>();

async function finnhubSector(symbol: string): Promise<string | null> {
  const key = opt("FINNHUB_API_KEY");
  if (!key) return null;
  if (finnhubCache.has(symbol)) return finnhubCache.get(symbol) ?? null;
  try {
    const res = await fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}&token=${key}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { finnhubIndustry?: string };
    const s = j.finnhubIndustry ? normalizeSector(j.finnhubIndustry) : null;
    finnhubCache.set(symbol, s);
    return s;
  } catch {
    finnhubCache.set(symbol, null);
    return null;
  }
}

export interface SectorInfo {
  primary: string;
  /** All sector tags that a ban could match (primary + tech-adjacent). */
  tags: string[];
  origin: "static" | "finnhub" | "llm" | "unknown";
}

export async function resolveSector(symbol: string, llmSector?: string): Promise<SectorInfo> {
  const sym = symbol.toUpperCase();
  let primary = SECTOR_BY_SYMBOL.get(sym) ?? null;
  let origin: SectorInfo["origin"] = primary ? "static" : "unknown";
  if (!primary) {
    primary = await finnhubSector(sym);
    if (primary) origin = "finnhub";
  }
  if (!primary && llmSector) {
    primary = normalizeSector(llmSector);
    if (primary) origin = "llm";
  }
  const tags = new Set<string>();
  if (primary) tags.add(primary);
  if (TECH_ADJACENT.has(sym)) tags.add("Technology");
  return { primary: primary ?? "Unknown", tags: Array.from(tags), origin };
}
