# Anchorline AI

Autonomous, news-driven **US-equities paper-trading pilot** for Anchorline Capital, with a three-persona live dashboard
(Karthik · Client Family · Mr. Anand).

**Stack:** Next.js 15 (App Router, TypeScript, Tailwind) · Supabase Postgres · Google Gemini (`gemini-2.5-pro` / `gemini-2.5-flash`) ·
Alpaca **Paper** Trading + Market Data · Gmail IMAP/SMTP (or Resend for outbound) · GitHub Actions + Vercel Cron.

> Paper trading only. The app refuses to run if `ALPACA_BASE_URL` is not `https://paper-api.alpaca.markets`.

---

## Try it first: Sandbox / Dry-Run mode (no keys needed)

```powershell
npm install
npm run dev        # http://localhost:3000  — no .env needed
```

If **any** of `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`, `GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `EMAIL_USER`, `EMAIL_APP_PASSWORD` is empty or missing
(or `FORCE_SANDBOX=true`), the whole app switches to sandbox mode — all-or-nothing on purpose, so a half-real setup can never place paper orders it fails to record:

* **State** lives in `data/local-state.json` (git-ignored; `os.tmpdir()` on serverless hosts) behind a Supabase-compatible query layer — the real engine code runs unchanged.
* **Simulated adapters:** Alpaca (instant fills, drifting prices, $100k account), news (synthetic, clearly fake `sandbox.example` URLs), Gemini (keyword heuristics that return the same structured outputs) and email (an in-memory inbox; outbound mail is only written to the log).
* The header shows **`SANDBOX MODE (Awaiting API Keys)`**, and Karthik's view gets a **Simulation control panel**: run a trade cycle · simulate a quiet day · trigger the 3-day mandatory-exit check · deliver an email from `squad_1@pg27.mesaschool.co` (or from an unauthorised address) · reset.
* Add your real keys to `.env.local` and restart → sandbox switches off by itself and the panel disappears (`/api/sim` then returns 403). `data/local-state.json` is never migrated to Supabase.
* Headless check of the full flow: `npx tsx scripts/sandbox-smoke.ts`.

Sandbox P&L, news and AI output are fabricated for testing the plumbing — they are not market data or trading signal.

---

## How it works

```
GitHub Actions (primary)  ─┐
Vercel Cron (backup)      ─┴─►  /api/cron/*  (Bearer CRON_SECRET, idempotent)
                                 ├─ monitor      every 30 min, 14:00–20:30 UTC Mon–Fri
                                 ├─ trade-cycle  13:45 (pre-market) · 15:00 · 16:30 · 18:00 · 19:30 UTC
                                 ├─ email-sync   every 15 min (hourly off-hours)
                                 └─ daily-report 14:00 UTC = 19:30 IST
```

| Job | What it does |
|---|---|
| **monitor** | Syncs fills with Alpaca, enforces the **mandatory exit** (NYSE-calendar +3 trading days, or within 45 min of the close on day 3), stop-loss/take-profit if set by email, snapshots equity, and runs the **Source Trust Learning Loop** on every closed trade (`Δ = 0.15·tanh(return%/2)`, clamped 0.2–2.0, applied exactly once per trade). |
| **trade-cycle** | Ingests news (Alpaca News + Finnhub + SEC 8-K feed + NewsAPI, each optional with graceful fallback), drops items >18 h old or without a valid URL, weights by source trust, sends the top clusters + portfolio + policy to Gemini with a JSON `responseSchema`, then runs every proposal through the **deterministic risk gate** before any order is placed. Logs `BUY` / `NO_TRADE` reasoning and token cost. |
| **email-sync** | Polls IMAP. Only mail **from `squad_1@pg27.mesaschool.co`** (and passing SPF/DKIM/DMARC when the header is present) is sent to Gemini; any policy change is validated/clamped in code, applied in **one Postgres transaction** (`apply_policy_changes`), audited in `email_logs`, and confirmed by reply. All other mail is logged only. |
| **daily-report** | HTML + plain-text pre-market email: equity/cash/return vs $100,000, 24 h trades with source links and rationale, an explicit "Quiet Day — No Trades Executed" explanation, active rules (email overrides flagged), top/bottom trusted sources. |

### Risk gate (code, never bypassed by the LLM)
Trading not paused · conviction ≥ threshold · cited URL is one of the ingested fresh articles and matches the ticker · ticker allow/deny lists ·
sector ban (static GICS map → Finnhub → LLM; a *Technology* ban also covers GOOGL/META/AMZN/NFLX) · daily trade cap · no duplicate/pending position ·
asset tradable on a major exchange · price ≥ $5 · **position ≤ min(10 %, policy %) × equity** · **cash after ≥ max(5 %, policy %) × equity** (pending orders reserve cash) ·
≥ 1 share. Orders are sized with a price buffer (0.3 % open / 3 % pre-market) so slippage cannot breach the cap. Every check and its detail is stored in `trades.rule_checks_passed`.
Blocked ideas are kept as `rejected` rows so the ledger shows the gate working.

**Hard limits** (email can tighten, never loosen): 10 % per position · 3 trading days · 5 % cash floor.

### Pacing toward ≥ 20 trades/week
The pacing target (`target_weekly_trades` ÷ trading days left, clamped to 4–6/day) is passed to Gemini as *guidance only* and as the number of ideas to look for;
it never lowers the conviction threshold. If nothing qualifies, a `NO_TRADE` with reasoning is logged and surfaced in the report.
"Trades executed X / 20" counts opened (filled) trades; completed round-trips are shown beside it. Positions opened late in the week (e.g. Thu/Fri) legitimately close after Friday because of the 3-trading-day hold.

### Email instructions it understands
"Reduce max position size to 5%" · "Avoid tech stocks for the rest of the week" (auto-expires Friday close) · "Hold positions for max 2 days instead of 3" ·
"Pause trading today" (auto-expires at the close) · "Only high-conviction trades, 0.85" · "Keep 10% cash" · "Stop loss at 4%" · "Don't buy TSLA" · "Resume trading".

---

## Deploy: step by step

### 1. Supabase
1. Create a project at <https://supabase.com>.
2. **SQL Editor → New query →** paste `supabase/migrations/001_init.sql` → **Run** (safe to re-run). It creates all tables, the atomic policy function, seeds the 8+ default rules, 14 families (sum = 100 %), and source-trust rows.
3. **Project Settings → API:** copy the *Project URL* (`NEXT_PUBLIC_SUPABASE_URL`) and the **service_role** key (`SUPABASE_SERVICE_ROLE_KEY`). The service key is server-only; RLS is enabled with no policies so the public anon key can read nothing.

### 2. Alpaca (paper)
<https://app.alpaca.markets> → switch to **Paper** → generate API keys → `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`. Set the paper account balance to **$100,000**.

### 3. Gemini
<https://aistudio.google.com/apikey> → `GEMINI_API_KEY`. If `gemini-2.5-pro` is unavailable on your plan, the engine automatically falls back to `gemini-2.5-flash`.

### 4. Email (Gmail example)
1. Use a dedicated Gmail account (this is `EMAIL_USER`) with **2-Step Verification** on → Google Account → Security → **App passwords** → create one → `EMAIL_APP_PASSWORD`.
2. Gmail → Settings → **Forwarding and POP/IMAP** → enable IMAP.
3. Have `squad_1@pg27.mesaschool.co` send instructions to that Gmail address; reports are delivered to `TARGET_REPORT_EMAIL=squad_1@pg27.mesaschool.co`.
   (Prefer Resend for outbound? set `RESEND_API_KEY` + `RESEND_FROM`; inbound stays IMAP.)

### 5. Configure locally and verify
```powershell
npm install
copy .env.example .env.local      # fill in every value
npm run verify                    # checks Alpaca, Gemini, Supabase, SMTP, IMAP in one go
npm run verify -- --send          # also sends a test email to TARGET_REPORT_EMAIL
npm run dev                       # http://localhost:3000
```
Generate a `CRON_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### 6. Vercel
1. Push this folder to a GitHub repo (`.env*` is git-ignored — never commit secrets) and **Import** it in Vercel (framework: Next.js).
2. **Settings → Environment Variables:** add everything from `.env.example` (Production). Secrets stay server-side; only `NEXT_PUBLIC_SUPABASE_URL` is exposed to the browser.
3. Deploy. `vercel.json` ships two **Hobby-safe once-a-day** crons (pre-market trade cycle 13:45 UTC and daily report 14:00 UTC). Vercel automatically sends `Authorization: Bearer $CRON_SECRET`.
   Hobby fires within the scheduled *hour*, which is why GitHub Actions is the primary scheduler. On **Pro**, copy `vercel.pro.example.json` over `vercel.json` for the full minute-level schedule.
4. `trade-cycle` uses `maxDuration = 300`, which needs Fluid Compute (default for new Vercel projects). If your plan caps functions at 60 s, set `GEMINI_TRADE_MODEL=gemini-2.5-flash`.

### 7. GitHub Actions scheduler (free, reliable minute-level cron)
Repo → **Settings → Secrets and variables → Actions →** add `APP_URL` (e.g. `https://anchorline-ai.vercel.app`) and `CRON_SECRET` (same value as Vercel).
`.github/workflows/scheduler.yml` then calls the endpoints on the schedule above. Test immediately: **Actions → Anchorline scheduler → Run workflow →** pick `monitor`.
Notes: GitHub may delay scheduled runs by a few minutes under load, scheduled workflows are auto-disabled after 60 days of repo inactivity, and a private repo's free quota is 2,000 minutes/month (this schedule uses roughly 1,600).
Duplicate triggers (GitHub + Vercel) are harmless: each run registers in `system_runs` with a unique dedupe key and the loser returns `skipped`.

### 8. Verify end-to-end
```powershell
curl -H "Authorization: Bearer $env:CRON_SECRET" https://YOUR-APP.vercel.app/api/cron/monitor
```
Then open the dashboard and use **Karthik → Manual controls** (*Run Cycle Now*, *Send Test Report*, *Poll Email*).

---

## Dashboard

`/?view=karthik` · `/?view=family&family=1` · `/?view=anand` — top-bar role switcher keeps the URL in sync and auto-refreshes every 30 s.

* **Karthik** — KPIs, expandable audit ledger (rationale, source link, 3-day countdown badge, every risk check), source-trust leaderboard with trend, active/overridden policy rules, email timeline, decision log, run log, LLM cost in USD & ₹, manual triggers.
* **Client Family** — plain-English, calm: share of the pool (Family 1 = 8.50 % = $8,500), worth today, gain/loss, proportional slice of each holding with why it is held. No costs or logs.
* **Mr. Anand** — equity vs. $100k chart, return, win rate, best/worst catalysts, and computed guardrail status (max position at entry ≤ 10 %, no cash overdraft, 3-day exits honoured).

**Access:** by default all views are open (demo mode so reviewers can switch freely). To lock them set `DASHBOARD_PIN_KARTHIK`, `DASHBOARD_PIN_ANAND`, `DASHBOARD_PIN_FAMILY` and/or `DASHBOARD_PIN_MASTER`;
the PIN is sent in a request header, never in the URL.

**Admin PIN (manual actions):** the three persona views are open to view, but the manual buttons (Run Cycle Now, Run Monitor, Poll Email, Send Test Report) can place paper trades and send email, so in live mode they require `KARTHIK_ADMIN_PIN` (sent in the `x-admin-pin` header, wrong guesses are rate-limited per IP). If it is not set, live mode refuses manual actions entirely. Sandbox mode needs no PIN. Cron endpoints are separate and only accept `CRON_SECRET`.

---

## Repo map
```
supabase/migrations/001_init.sql   schema, atomic policy RPC, seeds
src/lib/        calendar (NYSE days) · alpaca · gemini · news · policy · sectors · trust · portfolio · dashboard · mailer
src/jobs/       tradeCycle · monitor · emailSync · dailyReport
src/app/api/    cron/{monitor,trade-cycle,email-sync,daily-report} · dashboard · trigger
src/components/ Dashboard, KarthikView, FamilyView, AnandView, charts
scripts/verify-setup.ts            one-command connectivity check
.github/workflows/scheduler.yml    primary scheduler    vercel.json  backup crons
```

## Known limitations
* Holiday calendar is built in for 2026–2027 (extend `src/lib/calendar.ts` for later years).
* Free Alpaca paper accounts use the IEX feed; quotes can be thinner than the consolidated tape.
* Orders queued before the open fill at the opening print; sizing includes a 3 % buffer for that gap.
* LLM cost is an estimate from reported token counts at Gemini list prices; adjust `USD_INR_RATE` as needed.
