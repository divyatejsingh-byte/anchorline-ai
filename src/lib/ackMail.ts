import { EffectivePolicy, formatRuleValue, RULE_KEYS, RULE_LABELS } from "./policy";

export type AckOutcome = "applied" | "partial" | "rejected" | "no_change" | "error";

export interface AckInput {
  /** Original subject of the email being answered. */
  subject: string;
  receivedAt: Date;
  /** One-sentence reading of what the sender asked for. */
  understood: string;
  /** Human-readable "Rule: old → new (until …)" lines that were applied. */
  applied: string[];
  /** Anything not applied, with the reason. */
  notes: string[];
  /** Policy in force AFTER this email was handled (null if it could not be loaded). */
  policy: EffectivePolicy | null;
  outcome: AckOutcome;
}

const HEADLINES: Record<AckOutcome, { title: string; detail: string; color: string }> = {
  applied: { title: "Applied", detail: "Your instruction was applied immediately and recorded in the audit log.", color: "#047857" },
  partial: { title: "Partly applied", detail: "Part of your instruction was applied immediately; the rest could not be applied (see notes).", color: "#b45309" },
  rejected: { title: "Not applied", detail: "I could not apply that instruction. The trading rules are unchanged.", color: "#b91c1c" },
  no_change: { title: "Received — no rule change", detail: "I read your email and found no change to the pilot's trading policy, so the rules are unchanged.", color: "#334155" },
  error: {
    title: "Received — could not process",
    detail: "I received your email but could not process it automatically just now. The trading rules are unchanged. Please resend it, or rephrase it as a single clear instruction.",
    color: "#b91c1c",
  },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function when(d: Date): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d) +
    " ET"
  );
}

interface RuleLine {
  label: string;
  value: string;
  origin: string;
  override: boolean;
}

function ruleLines(policy: EffectivePolicy): RuleLine[] {
  return RULE_KEYS.map((key) => {
    const ov = policy.overrides.find((o) => o.rule_key === key);
    return {
      label: RULE_LABELS[key],
      value: formatRuleValue(key, policy.values[key]),
      override: !!ov,
      origin: ov ? `changed by email${ov.expires_at ? ` · until ${when(new Date(ov.expires_at))}` : ""}` : "default",
    };
  });
}

export function renderAck(i: AckInput): { text: string; html: string } {
  const h = HEADLINES[i.outcome];
  const rules = i.policy ? ruleLines(i.policy) : [];

  // ── plain text ──
  const t: string[] = [];
  t.push(`ANCHORLINE AI — ${h.title.toUpperCase()}`, "", h.detail, "");
  t.push(`Your email: "${i.subject}" (received ${when(i.receivedAt)})`);
  if (i.understood) t.push(`What I understood: ${i.understood}`);
  if (i.applied.length) {
    t.push("", "APPLIED");
    for (const l of i.applied) t.push(`  • ${l}`);
  }
  if (i.notes.length) {
    t.push("", "NOT APPLIED / NOTES");
    for (const n of i.notes) t.push(`  • ${n}`);
  }
  if (rules.length) {
    t.push("", "RULES IN FORCE RIGHT NOW");
    for (const r of rules) t.push(`  ${r.override ? "*" : " "} ${r.label}: ${r.value}   [${r.origin}]`);
    t.push("", "  * = changed by email; reverts to the default when it expires.");
  }
  t.push("", "Reply to this email to change the rules again. Hard mandate limits (10% per position, 3-day exit, 5% cash) can be tightened but never loosened.", "", "— Anchorline AI (autonomous pilot desk · paper trading only)");
  const text = t.join("\n");

  // ── html ──
  const list = (items: string[]) => `<ul style="margin:6px 0 0 18px;padding:0">${items.map((x) => `<li style="margin:3px 0">${esc(x)}</li>`).join("")}</ul>`;
  const block = (title: string, body: string) =>
    `<div style="margin-top:18px"><div style="font-size:11px;letter-spacing:.08em;font-weight:700;color:#64748b;text-transform:uppercase">${title}</div>${body}</div>`;
  const ruleRows = rules
    .map(
      (r) =>
        `<tr style="${r.override ? "background:#fffbeb" : ""}"><td style="padding:5px 8px;border-bottom:1px solid #e2e8f0">${esc(r.label)}</td>` +
        `<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;font-weight:${r.override ? 700 : 400}">${esc(r.value)}</td>` +
        `<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:12px">${esc(r.origin)}</td></tr>`,
    )
    .join("");
  const html =
    `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:640px;margin:0 auto;color:#0f172a;font-size:14px;line-height:1.5">` +
    `<div style="background:#0b1220;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0"><div style="font-size:11px;letter-spacing:.1em;opacity:.7">ANCHORLINE AI</div>` +
    `<div style="font-size:19px;font-weight:700;margin-top:2px">Reply acknowledged</div></div>` +
    `<div style="border:1px solid #e2e8f0;border-top:0;padding:18px;border-radius:0 0 10px 10px">` +
    `<div style="font-size:16px;font-weight:700;color:${h.color}">${esc(h.title)}</div>` +
    `<div style="margin-top:4px">${esc(h.detail)}</div>` +
    block("Your email", `<div style="margin-top:4px">“${esc(i.subject)}” · received ${esc(when(i.receivedAt))}</div>` + (i.understood ? `<div style="margin-top:4px;color:#334155"><b>What I understood:</b> ${esc(i.understood)}</div>` : "")) +
    (i.applied.length ? block("Applied", list(i.applied)) : "") +
    (i.notes.length ? block("Not applied / notes", list(i.notes)) : "") +
    (rules.length
      ? block(
          "Rules in force right now",
          `<table style="border-collapse:collapse;width:100%;margin-top:6px;font-size:13px">${ruleRows}</table>` +
            `<div style="font-size:12px;color:#64748b;margin-top:6px">Highlighted rows were changed by email and revert to the default when they expire.</div>`,
        )
      : "") +
    `<div style="margin-top:18px;font-size:12px;color:#64748b">Reply to this email to change the rules again. Hard mandate limits (10% per position, 3-day exit, 5% cash) can be tightened but never loosened.</div>` +
    `<div style="margin-top:10px;font-size:12px;color:#94a3b8">— Anchorline AI (autonomous pilot desk · paper trading only)</div>` +
    `</div></div>`;

  return { text, html };
}
