/**
 * One-command setup check:  npm run verify   (add `-- --send` to also send a test email)
 * Tests: env vars → Alpaca paper → Gemini → Supabase schema/seed → SMTP → IMAP.
 */
import { config } from "dotenv";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";

config({ path: ".env.local" });
config();

import { alpaca, referencePrice } from "../src/lib/alpaca";
import { alpacaConfig, emailConfig, opt } from "../src/lib/env";
import { geminiJson, MODELS } from "../src/lib/gemini";
import { sandboxInfo } from "../src/lib/sandbox/mode";
import { db } from "../src/lib/supabase";

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}
const results: Result[] = [];

async function check(name: string, fn: () => Promise<string>, required = true) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: `${detail} (${Date.now() - t0} ms)` });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    results.push({ name, ok: !required, detail: `${required ? "FAILED" : "optional"}: ${msg.slice(0, 220)}` });
  }
  const r = results[results.length - 1];
  console.log(`${r.ok ? "✔" : "✘"} ${r.name.padEnd(34)} ${r.detail}`);
}

async function main() {
  console.log("\nAnchorline AI — setup verification\n");
  const sb = sandboxInfo();
  if (sb.active) {
    console.log(`ℹ The app is currently in SANDBOX MODE (${sb.forced ? "FORCE_SANDBOX" : `missing: ${sb.missing.join(", ")}`}).`);
    console.log("  The checks below test your REAL services, so they are expected to fail until every key is set.\n");
  }

  await check("Environment variables", async () => {
    const required = [
      "ALPACA_API_KEY", "ALPACA_SECRET_KEY", "GEMINI_API_KEY", "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY", "EMAIL_USER", "EMAIL_APP_PASSWORD", "CRON_SECRET",
    ];
    const missing = required.filter((k) => !opt(k));
    if (missing.length) throw new Error(`missing ${missing.join(", ")}`);
    if (opt("CRON_SECRET").length < 16) throw new Error("CRON_SECRET should be at least 16 random characters");
    return `all ${required.length} required variables set; report target ${opt("TARGET_REPORT_EMAIL", "squad_1@pg27.mesaschool.co")}`;
  });

  await check("Alpaca paper account", async () => {
    const cfg = alpacaConfig(); // throws if the base URL is not the paper endpoint
    const a = await alpaca.account();
    if (a.trading_blocked || a.account_blocked) throw new Error("account is blocked from trading");
    return `${cfg.baseUrl} · status ${a.status} · equity $${Number(a.equity).toFixed(2)} · cash $${Number(a.cash).toFixed(2)}`;
  });

  await check("Alpaca market clock", async () => {
    const c = await alpaca.clock();
    return `market ${c.is_open ? "OPEN" : "closed"}; next open ${c.next_open}`;
  });

  await check("Alpaca market data (IEX)", async () => {
    const s = await alpaca.snapshots(["AAPL"]);
    const px = referencePrice(s.AAPL);
    if (!px) throw new Error("no AAPL price returned (check data subscription / feed)");
    return `AAPL reference price $${px.toFixed(2)}`;
  });

  await check("Alpaca news API", async () => {
    const n = await alpaca.news({ start: new Date(Date.now() - 24 * 3600_000).toISOString(), limit: 5 });
    return `${n.length} article(s) in the last 24h`;
  });

  await check(`Gemini (${MODELS.fast()})`, async () => {
    const r = await geminiJson<{ ok: boolean; word: string }>({
      model: MODELS.fast(),
      system: "Reply with JSON only.",
      prompt: 'Return {"ok": true, "word": "anchor"}.',
      schema: {
        type: "OBJECT",
        properties: { ok: { type: "BOOLEAN" }, word: { type: "STRING" } },
        required: ["ok", "word"],
      },
      thinkingBudget: 0,
      timeoutMs: 25_000,
    });
    return `structured output OK · ${r.usage.tokensIn} in / ${r.usage.tokensOut} out tokens`;
  });

  await check(`Gemini trade model (${MODELS.trade()})`, async () => {
    const r = await geminiJson<{ ok: boolean }>({
      model: MODELS.trade(),
      system: "Reply with JSON only.",
      prompt: 'Return {"ok": true}.',
      schema: { type: "OBJECT", properties: { ok: { type: "BOOLEAN" } }, required: ["ok"] },
      thinkingBudget: 128,
      timeoutMs: 40_000,
    });
    return `reachable · ${r.usage.model}`;
  }, false);

  await check("Supabase tables", async () => {
    const tables = [
      "portfolio_snapshots", "trades", "source_trust_scores", "trust_history", "policy_rules",
      "email_logs", "system_runs", "trade_decisions", "family_allocations",
    ];
    const counts: string[] = [];
    for (const t of tables) {
      const r = await db().from(t).select("*", { count: "exact", head: true });
      if (r.error) throw new Error(`${t}: ${r.error.message} — did you run supabase/migrations/001_init.sql?`);
      counts.push(`${t}=${r.count}`);
    }
    return counts.join(" ");
  });

  await check("Supabase seed data", async () => {
    const rules = await db().from("policy_rules").select("rule_key,rule_value").eq("source", "default");
    if (rules.error) throw new Error(rules.error.message);
    const want = ["max_position_pct", "max_hold_trading_days", "min_cash_buffer_pct", "min_confidence_threshold", "target_weekly_trades", "trading_paused", "excluded_sectors", "allowed_tickers_only"];
    const have = new Set((rules.data ?? []).map((r) => r.rule_key as string));
    const missing = want.filter((k) => !have.has(k));
    if (missing.length) throw new Error(`default rules missing: ${missing.join(", ")}`);
    const fam = await db().from("family_allocations").select("share_pct,initial_principal");
    if (fam.error) throw new Error(fam.error.message);
    const rows = fam.data ?? [];
    const sum = rows.reduce((s, f) => s + Number(f.share_pct), 0);
    if (rows.length !== 14 || Math.abs(sum - 100) > 0.0001) throw new Error(`expected 14 families summing to 100% (got ${rows.length} / ${sum}%)`);
    return `${have.size} default rules · 14 families = ${sum}% · principal $${rows.reduce((s, f) => s + Number(f.initial_principal), 0).toFixed(0)}`;
  });

  await check("Supabase RPC apply_policy_changes", async () => {
    const r = await db().rpc("apply_policy_changes", { p_changes: [], p_message_id: "verify-setup" });
    if (r.error) throw new Error(r.error.message);
    return "function installed (no-op call OK)";
  });

  await check("SMTP login", async () => {
    const cfg = emailConfig();
    const t = nodemailer.createTransport({ host: cfg.smtpHost, port: cfg.smtpPort, secure: cfg.smtpPort === 465, auth: { user: cfg.user, pass: cfg.pass } });
    await t.verify();
    if (process.argv.includes("--send")) {
      await t.sendMail({
        from: `"Anchorline AI" <${cfg.user}>`,
        to: cfg.target,
        subject: "Anchorline AI — setup verification",
        text: "This is a test message from scripts/verify-setup.ts. Email delivery works.",
      });
      return `${cfg.smtpHost}:${cfg.smtpPort} authenticated · test email sent to ${cfg.target}`;
    }
    return `${cfg.smtpHost}:${cfg.smtpPort} authenticated (use --send to deliver a test email)`;
  });

  await check("IMAP login", async () => {
    const cfg = emailConfig();
    const c = new ImapFlow({ host: cfg.imapHost, port: cfg.imapPort, secure: true, auth: { user: cfg.user, pass: cfg.pass }, logger: false });
    await c.connect();
    const lock = await c.getMailboxLock("INBOX");
    let unseen = 0;
    try {
      const f = await c.search({ seen: false }, { uid: true });
      unseen = f ? f.length : 0;
    } finally {
      lock.release();
    }
    await c.logout();
    return `${cfg.imapHost}:${cfg.imapPort} authenticated · ${unseen} unread in INBOX`;
  });

  await check("Optional: Finnhub news key", async () => {
    const key = opt("FINNHUB_API_KEY");
    if (!key) throw new Error("not set (adapter will be skipped)");
    const r = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${key}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return "OK";
  }, false);

  await check("Optional: NewsAPI key", async () => {
    const key = opt("NEWSAPI_KEY");
    if (!key) throw new Error("not set (adapter will be skipped)");
    const r = await fetch(`https://newsapi.org/v2/top-headlines?country=us&category=business&pageSize=1&apiKey=${key}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return "OK";
  }, false);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length === 0 ? "✅ All required checks passed." : `❌ ${failed.length} required check(s) failed.`}\n`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
