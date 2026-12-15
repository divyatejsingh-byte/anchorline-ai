"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardData } from "@/lib/dashboard";
import AnandView from "./AnandView";
import FamilyView from "./FamilyView";
import KarthikView from "./KarthikView";
import KeyPanel from "./KeyPanel";
import OperatorDrawer from "./OperatorDrawer";
import Link from "next/link";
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
  const [drawer, setDrawer] = useState(false);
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
    const qs = new URLSearchParams({ role: v });
    if (v === "family") qs.set("family", String(fam));
    window.history.replaceState(null, "", `?${qs}`);
  };

  const unlock = (e: React.FormEvent) => {
    e.preventDefault();
    sessionStorage.setItem(PIN_KEY, pinInput);
    setPin(pinInput);
  };

  const status = error ? "bg-terminal-down" : loading ? "bg-gold" : "bg-terminal-up";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-ink-950 text-white shadow-[0_1px_0_rgba(0,0,0,0.4)]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3" aria-label="Anchorline Capital home">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-gold/60 bg-ink-800 font-display text-lg font-semibold text-gold" aria-hidden>A</span>
            <span>
              <span className="block font-display text-[14px] font-semibold uppercase leading-tight tracking-[0.2em]">Anchorline Capital</span>
              <span className="num mt-0.5 flex items-center gap-1.5 text-[10px] font-medium uppercase leading-tight tracking-[0.14em] text-slate-300">
                <span className="relative flex h-1.5 w-1.5" aria-hidden>
                  <span className={`absolute inline-flex h-full w-full rounded-full ${status} animate-livepulse`} />
                  <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${status}`} />
                </span>
                Live paper · NYSE
              </span>
            </span>
          </Link>

          <nav aria-label="Role switcher" className="order-3 grid w-full grid-cols-3 gap-1 rounded-full border border-white/10 bg-white/[0.05] p-1 md:order-2 md:flex md:w-auto">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => go(v.id)}
                aria-current={view === v.id ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 text-center transition md:px-4 ${view === v.id ? "bg-gold text-ink-950 shadow" : "text-slate-300 hover:bg-white/10"}`}
              >
                <span className="block text-[13px] font-semibold leading-tight">{v.label}</span>
                <span className={`block text-[10px] leading-tight ${view === v.id ? "text-ink-800" : "text-slate-400"}`}>{v.role}</span>
              </button>
            ))}
          </nav>

          <div className="order-2 flex items-center gap-2 text-[11px] text-slate-300 md:order-3">
            {data?.sandbox.active && (
              <span
                className="hidden rounded-full border border-gold/60 bg-gold/15 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-gold sm:inline"
                title={`Simulated Alpaca, Gemini, email and a local JSON store (data/local-state.json). ${data.sandbox.missing.length ? `Missing: ${data.sandbox.missing.join(", ")}` : "Forced by FORCE_SANDBOX"}`}
              >
                SANDBOX MODE
              </span>
            )}
            <span className="num hidden lg:inline">{data ? `Updated ${istDateTime(data.asOf)}` : loading ? "Loading…" : "—"}</span>
            <button onClick={load} className="rounded-md border border-white/15 px-2.5 py-1.5 text-slate-100 transition hover:bg-white/10">Refresh</button>
            <button onClick={() => setDrawer(true)} className="inline-flex items-center gap-1.5 rounded-md border border-gold/50 bg-gold/10 px-2.5 py-1.5 font-medium text-gold transition hover:bg-gold/20">
              <span aria-hidden>🔒</span> Operator Controls
            </button>
          </div>
        </div>
      </header>

      <OperatorDrawer open={drawer} onClose={() => setDrawer(false)} adminRequired={data?.adminPinRequired ?? true} adminPin={adminPin} onAdminPin={saveAdminPin} onRefresh={load} />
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

      {data && (
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
          <KeyPanel sandbox={data.sandbox.active} />
        </div>
      )}

      <footer className="mx-auto max-w-[1320px] px-6 pb-8 pt-6 text-center text-[11px] text-slate-500">
        Paper trading only — no real money. Times shown in IST. Auto-refreshes every 30 seconds.
      </footer>
    </div>
  );
}
