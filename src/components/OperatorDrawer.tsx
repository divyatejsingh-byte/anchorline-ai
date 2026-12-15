"use client";

import { useEffect, useState } from "react";

const ACTIONS: { action: string; label: string; hint: string }[] = [
  { action: "trade-cycle", label: "Run Cycle Now", hint: "Fetch news, ask Gemini, apply the risk gate and place paper orders if a trade qualifies." },
  { action: "monitor", label: "Run Monitor", hint: "Check open positions against their 3-day exit deadline." },
  { action: "email-sync", label: "Poll Email", hint: "Read new instructions from the authorised sender." },
  { action: "daily-report", label: "Send Test Report", hint: "Send the daily report email now." },
];

/**
 * Operator Controls drawer. Same calls and PIN handling as before (POST /api/trigger with the x-admin-pin header);
 * only the presentation moved out of the reading canvas. The dashboards stay open to view; only these actions need the PIN.
 */
export default function OperatorDrawer({
  open, onClose, adminRequired, adminPin, onAdminPin, onRefresh,
}: { open: boolean; onClose: () => void; adminRequired: boolean; adminPin: string; onAdminPin: (p: string) => void; onRefresh: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pinInput, setPinInput] = useState("");
  const unlocked = !adminRequired || !!adminPin;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const call = async (action: string, pinToUse: string) => {
    const res = await fetch("/api/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(pinToUse ? { "x-admin-pin": pinToUse } : {}) },
      body: JSON.stringify({ action }),
    });
    const j = (await res.json().catch(() => ({ ok: false, summary: `HTTP ${res.status}` }))) as { ok: boolean; summary: string };
    return { status: res.status, ...j };
  };

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("verify");
    setMsg(null);
    try {
      const r = await call("verify", pinInput.trim());
      if (r.ok) {
        onAdminPin(pinInput.trim());
        setPinInput("");
      } else setMsg({ ok: false, text: r.summary });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const trigger = async (action: string, label: string) => {
    setBusy(action);
    setMsg(null);
    try {
      const r = await call(action, adminPin);
      if (r.status === 401) onAdminPin(""); // wrong / expired PIN → lock again
      setMsg({ ok: r.ok, text: `${label}: ${r.summary}` });
      if (r.ok) onRefresh();
    } catch (e) {
      setMsg({ ok: false, text: `${label} failed: ${e instanceof Error ? e.message : e}` });
    } finally {
      setBusy(null);
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Operator controls">
      <button aria-label="Close operator controls" className="absolute inset-0 bg-ink-950/55 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-paper shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-brass">PIN protected</div>
            <h2 className="font-display text-xl font-semibold text-slate-900">Operator controls</h2>
          </div>
          <button onClick={onClose} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">Close</button>
        </div>

        <div className="space-y-5 px-5 py-5">
          <p className="text-sm leading-relaxed text-slate-600">
            Manual actions bypass the scheduler window but never the risk gate. Scheduled runs are unaffected, and the three dashboards stay open to view.
          </p>

          {!unlocked ? (
            <form onSubmit={unlock} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-slate-500" htmlFor="admin-pin">Admin PIN</label>
              <input
                id="admin-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="num mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-center text-lg tracking-[0.4em]"
              />
              <button disabled={busy !== null || !pinInput.trim()} className="mt-3 w-full rounded-lg bg-ink-900 py-2.5 text-sm font-semibold text-white transition hover:bg-ink-800 disabled:opacity-50">
                {busy === "verify" ? "Checking…" : "Unlock controls"}
              </button>
            </form>
          ) : (
            <ul className="space-y-2.5">
              {ACTIONS.map((a) => (
                <li key={a.action} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-slate-900">{a.label}</div>
                    <button
                      disabled={busy !== null}
                      onClick={() => trigger(a.action, a.label)}
                      className="shrink-0 rounded-lg border border-slate-300 bg-paper px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      {busy === a.action ? "Running…" : "Run"}
                    </button>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{a.hint}</p>
                </li>
              ))}
              {adminRequired && (
                <li>
                  <button onClick={() => onAdminPin("")} className="text-xs text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800">
                    Lock controls
                  </button>
                </li>
              )}
            </ul>
          )}

          {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-gain" : "bg-red-50 text-loss"}`}>{msg.text}</p>}
        </div>
      </aside>
    </div>
  );
}
