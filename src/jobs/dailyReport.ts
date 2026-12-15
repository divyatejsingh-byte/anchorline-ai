import { ymdET } from "@/lib/calendar";
import { initialCapital, targetEmail } from "@/lib/env";
import { escapeHtml, sendMail } from "@/lib/mailer";
import { formatRuleValue, loadPolicy, RULE_LABELS, RuleKey } from "@/lib/policy";
import { getPortfolioState } from "@/lib/portfolio";
import { finishRun, JobResult, startRun } from "@/lib/runs";
import { db, must } from "@/lib/supabase";
import { loadTrust } from "@/lib/trust";
import { DecisionRow, TradeRow, num } from "@/lib/types";

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (n: number) => `${n >= 0 ? "+" : "-"}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

export async function buildReport(opts: { test?: boolean } = {}) {
  const now = new Date();
  const since = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const port = await getPortfolioState();
  const policy = await loadPolicy(now);

  const trades = ((must(
    await db().from("trades").select("*").neq("status", "rejected").or(`opened_at.gte.${since},closed_at.gte.${since}`).order("opened_at", { ascending: false }),
    "report trades",
  ) ?? []) as TradeRow[]).map((t) => ({ ...t, qty: num(t.qty), entry_price: t.entry_price === null ? null : num(t.entry_price), exit_price: t.exit_price === null ? null : num(t.exit_price), realized_pnl: t.realized_pnl === null ? null : num(t.realized_pnl) }));

  const decisions = ((must(
    await db().from("trade_decisions").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(40),
    "report decisions",
  ) ?? []) as DecisionRow[]);

  const trust = (await loadTrust()).sort((a, b) => b.current_weight - a.current_weight);
  const top = trust.slice(0, 3);
  const bottom = trust.length > 3 ? trust.slice(-3).reverse() : [];

  const opened = trades.filter((t) => Date.parse(t.opened_at) >= Date.parse(since));
  const closed = trades.filter((t) => t.closed_at && Date.parse(t.closed_at) >= Date.parse(since));
  const quiet = opened.length === 0;

  const noTradeReasons = Array.from(
    new Set(
      decisions
        .filter((d) => d.action === "NO_TRADE" || d.gate_passed === false)
        .map((d) => (d.rationale ?? d.gate_reason ?? "").trim())
        .filter(Boolean),
    ),
  ).slice(0, 3);
  const quietReason = noTradeReasons.length
    ? noTradeReasons.join(" • ")
    : "No cycle produced a story that cleared the minimum conviction threshold and every risk-gate check in the last 24 hours.";

  const overrides = policy.overrides;

  const ruleRows = (Object.keys(RULE_LABELS) as RuleKey[]).map((k) => {
    const ov = overrides.find((o) => o.rule_key === k);
    return { key: k, label: RULE_LABELS[k], value: formatRuleValue(k, policy.values[k]), override: !!ov, expires: ov?.expires_at ?? null };
  });

  const subject = `${opts.test ? "[TEST] " : ""}Anchorline AI — Pre-market report ${ymdET(now)}: equity ${usd(port.equity)} (${pct(port.totalReturnPct)})`;

  // ───────── plain text ─────────
  const L: string[] = [];
  L.push(`ANCHORLINE AI — PRE-MARKET REPORT (${ymdET(now)})${opts.test ? " [TEST SEND]" : ""}`, "");
  L.push("1. PORTFOLIO", `   Equity:  ${usd(port.equity)}`, `   Cash:    ${usd(port.cash)}`, `   Return vs ${usd(initialCapital())}: ${signed(port.totalReturnUsd)} (${pct(port.totalReturnPct)})`, `   Day P&L: ${signed(port.dailyPnl)}`, "");
  L.push("2. TRADES IN THE LAST 24 HOURS");
  if (quiet && closed.length === 0) {
    L.push("   QUIET DAY — NO TRADES EXECUTED", `   Why: ${quietReason}`);
  } else {
    if (quiet) L.push("   Quiet Day — No New Trades Executed (exits only).", `   Why: ${quietReason}`);
    for (const t of opened) {
      L.push(`   BUY ${t.qty} ${t.symbol}${t.entry_price ? ` @ ${usd(t.entry_price)}` : " (pending fill)"} — conviction ${(num(t.confidence_score) * 100).toFixed(0)}%`);
      L.push(`      Why: ${t.thesis_summary ?? ""}`, `      Source: ${t.source_name ?? ""} — ${t.news_headline ?? ""}`, `      ${t.news_url ?? ""}`);
    }
    for (const t of closed) {
      L.push(`   SOLD ${t.qty} ${t.symbol} @ ${usd(num(t.exit_price))} — realized ${signed(num(t.realized_pnl))} (${t.exit_reason ?? "exit"})`);
      if (t.news_url) L.push(`      Original catalyst: ${t.news_headline ?? ""} ${t.news_url}`);
    }
  }
  L.push("", "3. ACTIVE POLICY RULES");
  for (const r of ruleRows) L.push(`   ${r.override ? "★ EMAIL OVERRIDE" : "  default"}  ${r.label}: ${r.value}${r.expires ? ` (expires ${r.expires.slice(0, 16).replace("T", " ")} UTC)` : ""}`);
  L.push("", "4. SOURCE TRUST");
  L.push("   Most trusted:  " + (top.map((s) => `${s.source_name} ${s.current_weight.toFixed(2)}`).join(", ") || "n/a"));
  L.push("   Least trusted: " + (bottom.map((s) => `${s.source_name} ${s.current_weight.toFixed(2)}`).join(", ") || "n/a"));
  L.push("", "— Anchorline AI · paper trading only · replies from squad_1 can change policy");
  const text = L.join("\n");

  // ───────── HTML ─────────
  const card = "background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin:0 0 14px 0;";
  const h2 = "margin:0 0 10px 0;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#475569;";
  const tradeHtml = (t: (typeof trades)[number], kind: "buy" | "sell") =>
    `<div style="padding:10px 0;border-top:1px solid #f1f5f9">
      <div style="font-weight:600;color:#0f172a">${kind === "buy" ? "BUY" : "SOLD"} ${t.qty} ${escapeHtml(t.symbol)}
        ${kind === "buy" ? (t.entry_price ? `@ ${usd(t.entry_price)}` : "(pending fill)") : `@ ${usd(num(t.exit_price))} · <span style="color:${num(t.realized_pnl) >= 0 ? "#0f766e" : "#b91c1c"}">${signed(num(t.realized_pnl))}</span>`}
        ${kind === "buy" ? `<span style="font-weight:400;color:#64748b"> · conviction ${(num(t.confidence_score) * 100).toFixed(0)}%</span>` : `<span style="font-weight:400;color:#64748b"> · ${escapeHtml(t.exit_reason ?? "exit")}</span>`}
      </div>
      ${kind === "buy" ? `<div style="color:#334155;font-size:13px;margin-top:4px">${escapeHtml(t.thesis_summary ?? "")}</div>` : ""}
      ${t.news_url ? `<div style="font-size:12px;margin-top:4px"><a href="${escapeHtml(t.news_url)}" style="color:#1d4ed8">${escapeHtml(t.source_name ?? "source")}: ${escapeHtml(t.news_headline ?? t.news_url)}</a></div>` : ""}
    </div>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:680px;margin:0 auto;padding:20px">
    <div style="background:#0b1220;color:#fff;border-radius:10px;padding:18px 20px;margin-bottom:14px">
      <div style="font-size:12px;letter-spacing:.12em;color:#93c5fd">ANCHORLINE CAPITAL · ANCHORLINE AI</div>
      <div style="font-size:20px;font-weight:700;margin-top:4px">Pre-market report — ${ymdET(now)}${opts.test ? " (test send)" : ""}</div>
    </div>
    <div style="${card}"><div style="${h2}">1 · Portfolio</div>
      <table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px"><tr>
        <td><div style="color:#64748b;font-size:12px">Equity</div><div style="font-size:20px;font-weight:700">${usd(port.equity)}</div></td>
        <td><div style="color:#64748b;font-size:12px">Cash</div><div style="font-size:20px;font-weight:700">${usd(port.cash)}</div></td>
        <td><div style="color:#64748b;font-size:12px">Return vs ${usd(initialCapital())}</div><div style="font-size:20px;font-weight:700;color:${port.totalReturnUsd >= 0 ? "#0f766e" : "#b91c1c"}">${signed(port.totalReturnUsd)} (${pct(port.totalReturnPct)})</div></td>
      </tr></table>
    </div>
    <div style="${card}"><div style="${h2}">2 · Trades in the last 24 hours</div>
      ${
        quiet && closed.length === 0
          ? `<div style="padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;color:#78350f"><b>Quiet Day — No Trades Executed.</b><br><span style="font-size:13px">${escapeHtml(quietReason)}</span></div>`
          : (quiet ? `<div style="padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;color:#78350f;margin-bottom:8px"><b>Quiet Day — No New Trades Executed</b> (exits only).<br><span style="font-size:13px">${escapeHtml(quietReason)}</span></div>` : "") +
            opened.map((t) => tradeHtml(t, "buy")).join("") +
            closed.map((t) => tradeHtml(t, "sell")).join("")
      }
    </div>
    <div style="${card}"><div style="${h2}">3 · Active policy rules</div>
      <table width="100%" cellpadding="6" cellspacing="0" style="font-size:13px;border-collapse:collapse">
        ${ruleRows
          .map(
            (r) => `<tr style="${r.override ? "background:#eff6ff" : ""}border-top:1px solid #f1f5f9"><td style="color:#334155">${escapeHtml(r.label)}</td><td style="font-weight:600">${escapeHtml(r.value)}</td><td style="text-align:right;font-size:11px;color:${r.override ? "#1d4ed8" : "#94a3b8"}">${r.override ? "EMAIL OVERRIDE" : "default"}${r.expires ? ` · until ${r.expires.slice(5, 16).replace("T", " ")} UTC` : ""}</td></tr>`,
          )
          .join("")}
      </table>
    </div>
    <div style="${card}"><div style="${h2}">4 · News-source trust</div>
      <div style="font-size:13px;color:#334155"><b>Most trusted:</b> ${top.map((s) => `${escapeHtml(s.source_name)} (${s.current_weight.toFixed(2)})`).join(", ") || "n/a"}</div>
      <div style="font-size:13px;color:#334155;margin-top:4px"><b>Least trusted:</b> ${bottom.map((s) => `${escapeHtml(s.source_name)} (${s.current_weight.toFixed(2)})`).join(", ") || "n/a"}</div>
    </div>
    <div style="font-size:11px;color:#94a3b8;text-align:center;padding:6px">Paper trading only · Reply to this email from squad_1 to change policy (e.g. “Reduce max position size to 5%”).</div>
  </div></body></html>`;

  return { subject, text, html, stats: { opened: opened.length, closed: closed.length, equity: port.equity } };
}

export async function runDailyReport(opts: { force?: boolean; test?: boolean } = {}): Promise<JobResult> {
  const today = ymdET(new Date());
  const run = await startRun("daily_report", {
    slotMinutes: 12 * 60,
    dedupeKey: `daily_report:${today}`,
    force: opts.force,
  });
  if (!run) return { ok: true, skipped: true, summary: `Skipped: today's (${today}) report was already sent.` };
  try {
    const r = await buildReport({ test: opts.test });
    await sendMail({
      to: targetEmail(),
      subject: r.subject,
      text: r.text,
      html: r.html,
      actionTaken: opts.test ? "test_report_sent" : "daily_report_sent",
    });
    const summary = `Report sent to ${targetEmail()}: equity $${r.stats.equity.toFixed(2)}, ${r.stats.opened} opened / ${r.stats.closed} closed in 24h.`;
    await finishRun(run, "success", summary);
    return { ok: true, summary, runId: run.id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await finishRun(run, "error", `Report failed: ${msg}`);
    return { ok: false, summary: `Report failed: ${msg}`, runId: run.id };
  }
}
