"use client";

import { useState } from "react";
import { Badge, Card } from "./ui";

const PRESETS: { label: string; subject: string; body: string }[] = [
  { label: "Reduce max position to 5%", subject: "Pilot policy update", body: "Reduce max position size to 5%." },
  { label: "Avoid tech this week", subject: "Policy: sector restriction", body: "Avoid tech stocks for the rest of the week." },
  { label: "Hold max 2 days", subject: "Holding period change", body: "Hold positions for max 2 days instead of 3." },
  { label: "Pause trading today", subject: "Pause", body: "Pause trading today." },
  { label: "Resume trading", subject: "Resume", body: "Resume trading." },
  { label: "Only high conviction (0.85)", subject: "Conviction bar", body: "Only take high-conviction trades — minimum conviction 0.85." },
  { label: "Ask a question (no change)", subject: "Quick question", body: "Thanks for the update — how is the pilot doing so far?" },
];

interface Entry {
  at: string;
  action: string;
  ok: boolean;
  text: string;
}

export default function SimPanel({ pin, onDone, missing }: { pin: string; onDone: () => void; missing: string[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [subject, setSubject] = useState(PRESETS[0].subject);
  const [body, setBody] = useState(PRESETS[0].body);
  const [spoof, setSpoof] = useState(false);

  const run = async (action: string, label: string, email?: { subject: string; body: string; spoofed: boolean }) => {
    setBusy(action);
    try {
      const res = await fetch("/api/sim", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(pin ? { "x-dashboard-pin": pin } : {}) },
        body: JSON.stringify({ action, email }),
      });
      const j = (await res.json()) as { ok: boolean; summary: string };
      setLog((l) => [{ at: new Date().toLocaleTimeString("en-IN"), action: label, ok: j.ok, text: j.summary }, ...l].slice(0, 12));
    } catch (e) {
      setLog((l) => [{ at: new Date().toLocaleTimeString("en-IN"), action: label, ok: false, text: e instanceof Error ? e.message : String(e) }, ...l]);
    } finally {
      setBusy(null);
      onDone();
    }
  };

  const btn = "rounded-lg border px-3 py-2 text-left text-xs font-semibold shadow-sm transition disabled:opacity-50";

  return (
    <Card
      title="Simulation control panel"
      subtitle="Sandbox only — simulated broker, AI and email. Everything below runs the real risk gate, policy engine, exit logic and ledger."
      right={<Badge tone="warn">SANDBOX</Badge>}
      className="border-amber-300 bg-amber-50/40"
    >
      <p className="mb-3 text-xs text-slate-600">
        Running without: <b>{missing.length ? missing.join(", ") : "FORCE_SANDBOX=true"}</b>. Add the keys to <code>.env.local</code> and restart to go live — this panel disappears automatically.
      </p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <button disabled={busy !== null} onClick={() => run("trade-cycle", "Trade cycle")} className={`${btn} border-blue-200 bg-white text-blue-900 hover:bg-blue-50`}>
          {busy === "trade-cycle" ? "Running…" : "▶ Run a trade cycle"}
          <span className="mt-0.5 block font-normal text-slate-500">Fresh simulated news → AI thesis → risk gate → paper fills</span>
        </button>
        <button disabled={busy !== null} onClick={() => run("quiet-day", "Quiet day")} className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
          {busy === "quiet-day" ? "Running…" : "🌙 Simulate a quiet day"}
          <span className="mt-0.5 block font-normal text-slate-500">Only macro chatter &amp; weak news → logged NO_TRADE</span>
        </button>
        <button disabled={busy !== null} onClick={() => run("exit-check", "3-day exit check")} className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
          {busy === "exit-check" ? "Running…" : "⏱ Trigger 3-day exit check"}
          <span className="mt-0.5 block font-normal text-slate-500">Fast-forwards open positions to Day 3, runs the monitor, sells &amp; updates source trust</span>
        </button>
        <button
          disabled={busy !== null}
          onClick={() => {
            if (confirm("Reset all sandbox data (trades, emails, policy overrides, account)?")) run("reset", "Reset sandbox");
          }}
          className={`${btn} border-red-200 bg-white text-red-800 hover:bg-red-50`}
        >
          {busy === "reset" ? "Resetting…" : "↺ Reset sandbox data"}
          <span className="mt-0.5 block font-normal text-slate-500">Back to $100,000, default rules, empty ledger</span>
        </button>
      </div>

      <div className="mt-5 rounded-lg border border-slate-200 bg-white p-4">
        <div className="text-sm font-semibold text-slate-800">Incoming email simulator</div>
        <p className="text-xs text-slate-500">Delivers a message to the simulated inbox, then runs the real email-sync: sender check → parse → validate → atomic policy update → audit log → confirmation reply.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => { setSubject(p.subject); setBody(p.body); }}
              className="rounded-full border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
            >
              {p.label}
            </button>
          ))}
        </div>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-label="Email subject"
          className="mt-3 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Subject"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Email body"
          rows={3}
          className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          placeholder="Write the instruction as Karthik would…"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={spoof} onChange={(e) => setSpoof(e.target.checked)} />
            Send from an <b>unauthorised</b> address instead (should be logged, never change rules)
          </label>
          <button
            disabled={busy !== null || !body.trim()}
            onClick={() => run("email", spoof ? "Email (unauthorised sender)" : "Email from squad_1", { subject, body, spoofed: spoof })}
            className="rounded-lg bg-ink-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy === "email" ? "Processing…" : `✉ Deliver from ${spoof ? "attacker@evil.example" : "squad_1@pg27.mesaschool.co"}`}
          </button>
        </div>
      </div>

      {log.length > 0 && (
        <ul className="mt-4 space-y-1.5 text-xs">
          {log.map((l, i) => (
            <li key={i} className={`rounded-md border px-3 py-2 ${l.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
              <span className="font-semibold">{l.action}</span> <span className="text-slate-500">· {l.at}</span>
              <div>{l.text}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
