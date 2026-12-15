"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardData } from "@/lib/dashboard";
import AnandView from "./AnandView";
import FamilyView from "./FamilyView";
import KarthikView from "./KarthikView";
import { istDateTime } from "./format";

type ViewId = "karthik" | "family" | "anand";

const VIEWS: { id: ViewId; label: string; role: string }[] = [
  { id: "karthik", label: "Karthik", role: "Investment Head" },
  { id: "family", label: "Client Family", role: "Family POC" },
  { id: "anand", label: "Mr. Anand", role: "Owner" },
];

const PIN_KEY = "anchorline_pin"; // optional per-view PIN (only if DASHBOARD_PIN_* is configured)
const ADMIN_KEY = "anchorline_admin_pin"; // admin PIN for manual actions (KARTHIK_ADMIN_PIN)

export default function Dashboard({ initialView, initialFamily }: { initialView: ViewId; initialFamily: number }) {
  const [view, setView] = useState<ViewId>(initialView);
  const [family, setFamily] = useState(initialFamily);
  const [pin, setPin] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [adminPin, setAdminPin] = useState("");
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  useEffect(() => {
    setPin(sessionStorage.getItem(PIN_KEY) ?? "");
    setAdminPin(sessionStorage.getItem(ADMIN_KEY) ?? "");
  }, []);

  const saveAdminPin = (p: string) => {
    if (p) sessionStorage.setItem(ADMIN_KEY, p);
    else sessionStorage.removeItem(ADMIN_KEY);
    setAdminPin(p);
  };

  const load = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?view=${view}&family=${family}`, {
        headers: pin ? { "x-dashboard-pin": pin } : {},
        cache: "no-store",
      });
      if (my !== seq.current) return;
      if (res.status === 401) {
        setLocked(true);
        setData(null);
        setError(null);
      } else {
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
        setLocked(false);
        setError(null);
        setData(j as DashboardData);
      }
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [view, family, pin]);

  useEffect(() => {
    setData(null);
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

  const go = (v: ViewId, fam = family) => {
    setView(v);
    setFamily(fam);
    const qs = new URLSearchParams({ view: v });
    if (v === "family") qs.set("family", String(fam));
    window.history.replaceState(null, "", `?${qs}`);
  };

  const unlock = (e: React.FormEvent) => {
    e.preventDefault();
    sessionStorage.setItem(PIN_KEY, pinInput);
    setPin(pinInput);
  };

  const status = error ? "bg-red-500" : loading ? "bg-amber-400" : "bg-emerald-400";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-brass/30 bg-ink-950 text-white shadow-[0_1px_0_rgba(0,0,0,0.4)]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-brass/60 bg-ink-800 font-display text-lg font-semibold text-brass" aria-hidden>
              A
            </div>
            <div>
              <div className="font-display text-[15px] font-semibold leading-tight tracking-wide">Anchorline Capital</div>
              <div className="text-[10.5px] uppercase leading-tight tracking-[0.16em] text-slate-400">AI pilot · paper trading</div>
            </div>
          </div>

          <div className="order-3 flex w-full items-center justify-between gap-3 text-[11px] text-slate-400 sm:order-2 sm:w-auto sm:justify-end">
            {data?.sandbox.active && (
              <span
                className="rounded-full border border-amber-400/60 bg-amber-400/15 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-amber-300"
                title={`Simulated Alpaca, Gemini, email and a local JSON store (data/local-state.json). ${data.sandbox.missing.length ? `Missing: ${data.sandbox.missing.join(", ")}` : "Forced by FORCE_SANDBOX"}`}
              >
                SANDBOX MODE (Awaiting API Keys)
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${status}`} aria-hidden />
              <span className="tabular-nums">{data ? `Updated ${istDateTime(data.asOf)}` : loading ? "Loading…" : "—"}</span>
            </span>
            <button onClick={load} className="rounded-md border border-white/15 px-2 py-1 text-slate-200 transition hover:bg-white/10">Refresh</button>
          </div>

          <nav aria-label="Role switcher" className="order-2 grid w-full grid-cols-3 gap-1 rounded-lg bg-ink-800 p-1 sm:order-3 sm:flex sm:w-auto">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => go(v.id)}
                aria-current={view === v.id ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-left transition ${view === v.id ? "bg-paper text-ink-950 shadow" : "text-slate-300 hover:bg-white/10"}`}
              >
                <div className="text-[13px] font-semibold leading-tight">{v.label}</div>
                <div className={`text-[10px] leading-tight ${view === v.id ? "text-slate-500" : "text-slate-400"}`}>{v.role}</div>
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-4 py-5 sm:px-6 sm:py-7">
        {locked && (
          <form onSubmit={unlock} className="mx-auto mt-16 max-w-sm rounded-xl border border-slate-200 bg-paper p-6 text-center shadow-card">
            <h2 className="font-display text-lg font-semibold text-slate-900">PIN required</h2>
            <p className="mt-1 text-sm text-slate-500">This view is protected. Enter the PIN you were given.</p>
            <input
              type="password"
              autoFocus
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="mt-4 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-center tracking-widest"
              aria-label="PIN"
            />
            {pin && <p className="mt-2 text-xs text-loss">That PIN did not work.</p>}
            <button className="mt-4 w-full rounded-lg bg-ink-900 py-2 text-sm font-semibold text-white">Unlock</button>
          </form>
        )}

        {error && (
          <div className="mx-auto max-w-2xl rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">
            <b>Could not load the dashboard.</b> {error}
            <div className="mt-1 text-xs text-red-700">Check the environment variables and that the Supabase migration has been applied (see README).</div>
          </div>
        )}

        {!locked && !error && !data && <div className="py-24 text-center text-sm text-slate-500">Loading live portfolio…</div>}

        {data && data.dataSource !== "alpaca" && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            Live Alpaca data unavailable — showing {data.dataSource === "snapshot" ? "the last stored snapshot" : "starting capital"}. {data.dataError}
          </div>
        )}

        {data && data.view === view && (
          <>
            {view === "karthik" && data.karthik && (
              <KarthikView data={data} adminPin={adminPin} onAdminPin={saveAdminPin} onRefresh={load} />
            )}
            {view === "family" && data.family && <FamilyView data={data} onFamily={(id) => go("family", id)} />}
            {view === "anand" && data.anand && <AnandView data={data} />}
          </>
        )}
      </main>

      <footer className="mx-auto max-w-[1320px] px-6 pb-8 text-center text-[11px] text-slate-500">
        Paper trading only — no real money. Times shown in IST. Auto-refreshes every 30 seconds.
      </footer>
    </div>
  );
}
