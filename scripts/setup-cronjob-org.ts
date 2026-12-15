/**
 * Registers the Anchorline AI scheduler on cron-job.org so the pilot runs with no laptop involved.
 *
 *   npx tsx scripts/setup-cronjob-org.ts            create/update all jobs, then run the safe checks
 *   npx tsx scripts/setup-cronjob-org.ts --dry-run  print the plan only (no API calls)
 *   npx tsx scripts/setup-cronjob-org.ts --status   show each job's latest execution (HTTP status) from cron-job.org
 *
 * Reads APP_URL, CRON_SECRET and CRONJOB_ORG_API_KEY from .env.local (never printed).
 * Every job calls  GET <APP_URL>/api/cron/<job>?async=1  with  Authorization: Bearer <CRON_SECRET>.
 * `async=1` makes the route reply 200 immediately and finish the work in the background, so cron-job.org's
 * short request timeout never marks a slow trade cycle as failed. Runs are idempotent server-side, so this can
 * safely run alongside the GitHub Actions and Vercel schedulers.
 *
 * All times are UTC (US market open = 14:30 UTC; 19:30 IST = 14:00 UTC). Weekdays only for trading jobs.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const API = "https://api.cron-job.org";
const PREFIX = "Anchorline AI - ";
const MON_FRI = [1, 2, 3, 4, 5];
const ALL = [-1];

interface JobDef {
  title: string;
  path: "trade-cycle" | "daily-report" | "monitor" | "email-sync";
  hours: number[];
  minutes: number[];
  wdays: number[];
}

// cron-job.org schedules are an hours x minutes grid, so uneven trade-cycle slots need one job each.
const JOBS: JobDef[] = [
  ...[
    [13, 45],
    [15, 0],
    [16, 30],
    [18, 0],
    [19, 30],
  ].map(([h, m]): JobDef => ({ title: `trade-cycle ${pad(h)}:${pad(m)} UTC`, path: "trade-cycle", hours: [h], minutes: [m], wdays: MON_FRI })),
  { title: "daily-report 14:00 UTC (19:30 IST)", path: "daily-report", hours: [14], minutes: [0], wdays: MON_FRI },
  { title: "monitor every 30 min 14-20 UTC", path: "monitor", hours: [14, 15, 16, 17, 18, 19, 20], minutes: [0, 30], wdays: MON_FRI },
  { title: "email-sync every 15 min", path: "email-sync", hours: ALL, minutes: [7, 22, 37, 52], wdays: ALL },
];

function pad(n: number) {
  return String(n).padStart(2, "0");
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Remote {
  jobId: number;
  title: string;
  enabled?: boolean;
  nextExecution?: number;
}

async function api<T>(key: string, method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429) {
      const wait = 20_000 * (attempt + 1);
      console.log(`  rate limited by cron-job.org, waiting ${wait / 1000}s...`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      const text = (await res.text()).slice(0, 300);
      throw new Error(`${method} ${path} -> ${res.status} ${text}`);
    }
    return (await res.json()) as T;
  }
  throw new Error(`${method} ${path} kept hitting the rate limit`);
}

function payload(def: JobDef, appUrl: string, secret: string) {
  return {
    job: {
      title: PREFIX + def.title,
      url: `${appUrl}/api/cron/${def.path}?async=1`,
      enabled: true,
      saveResponses: true,
      requestMethod: 0, // GET
      requestTimeout: 30,
      redirectSuccess: false,
      schedule: {
        timezone: "UTC",
        expiresAt: 0,
        hours: def.hours,
        mdays: ALL,
        minutes: def.minutes,
        months: ALL,
        wdays: def.wdays,
      },
      extendedData: { headers: { Authorization: `Bearer ${secret}` }, body: "" },
      notification: { onFailure: true, onFailureCount: 2, onSuccess: false, onDisable: true },
    },
  };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const appUrl = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  const secret = (process.env.CRON_SECRET ?? "").trim();
  const key = (process.env.CRONJOB_ORG_API_KEY ?? "").trim();

  const missing = [!appUrl && "APP_URL", !secret && "CRON_SECRET", !key && !args.has("--dry-run") && "CRONJOB_ORG_API_KEY"].filter(Boolean);
  if (missing.length) {
    console.error(`Missing in .env.local: ${missing.join(", ")}`);
    process.exit(1);
  }
  if (!/^https:\/\//.test(appUrl)) {
    console.error("APP_URL must be the public https:// URL of the deployed app.");
    process.exit(1);
  }

  if (args.has("--dry-run")) {
    console.log(`Plan (${JOBS.length} jobs) against ${appUrl}:`);
    for (const d of JOBS) {
      console.log(` - ${PREFIX}${d.title}  ->  /api/cron/${d.path}?async=1  h=${d.hours.join(",")} m=${d.minutes.join(",")} wdays=${d.wdays.join(",")}`);
    }
    return;
  }

  const listed = await api<{ jobs: Remote[] }>(key, "GET", "/jobs");
  const mine = new Map(listed.jobs.filter((j) => j.title.startsWith(PREFIX)).map((j) => [j.title, j.jobId]));

  if (args.has("--status")) {
    for (const j of listed.jobs.filter((x) => x.title.startsWith(PREFIX))) {
      const id = j.jobId;
      const h = await api<{ history: { date: number; status: number; httpStatus: number }[]; predictions?: number[] }>(key, "GET", `/jobs/${id}/history`);
      const last = h.history[0];
      const next = h.predictions?.[0] ?? j.nextExecution;
      console.log(
        `${j.title.padEnd(58)} ${j.enabled ? "ENABLED " : "DISABLED"} next ${next ? new Date(next * 1000).toISOString().slice(0, 16) + "Z" : "n/a"}  ` +
          (last ? `last HTTP ${last.httpStatus} @ ${new Date(last.date * 1000).toISOString().slice(11, 16)}Z` : "no runs yet"),
      );
      await sleep(300);
    }
    return;
  }

  let created = 0;
  let updated = 0;
  for (const def of JOBS) {
    const body = payload(def, appUrl, secret);
    const existing = mine.get(body.job.title);
    if (existing) {
      await api(key, "PATCH", `/jobs/${existing}`, body);
      updated++;
      console.log(`updated  ${body.job.title}`);
      await sleep(1000);
    } else {
      await api<{ jobId: number }>(key, "PUT", "/jobs", body);
      created++;
      console.log(`created  ${body.job.title}`);
      await sleep(13_000); // PUT /jobs is limited to 5 per minute
    }
  }
  console.log(`\nDone: ${created} created, ${updated} updated.`);

  // Safe checks. We do NOT call trade-cycle or daily-report with the secret: that would place orders / email the squad.
  console.log("\nVerifying the endpoints:");
  let bad = 0;
  for (const path of ["trade-cycle", "daily-report", "monitor", "email-sync"] as const) {
    const noAuth = await fetch(`${appUrl}/api/cron/${path}?async=1`).then((r) => r.status);
    const ok = noAuth === 401;
    if (!ok) bad++;
    console.log(` ${ok ? "OK  " : "FAIL"} /api/cron/${path} rejects a missing secret (${noAuth}, expected 401)`);
  }
  for (const path of ["email-sync"] as const) {
    const t0 = Date.now();
    const r = await fetch(`${appUrl}/api/cron/${path}?async=1`, { headers: { Authorization: `Bearer ${secret}` } });
    const ok = r.status === 200;
    if (!ok) bad++;
    console.log(` ${ok ? "OK  " : "FAIL"} /api/cron/${path} with the Bearer secret -> ${r.status} in ${Date.now() - t0}ms (read-only mailbox poll)`);
  }
  console.log("\ntrade-cycle and daily-report are not called here on purpose. Their first scheduled executions will show HTTP 200 in:");
  console.log("  npx tsx scripts/setup-cronjob-org.ts --status");
  if (bad) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
