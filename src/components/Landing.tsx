import Link from "next/link";
import LiveTerminal from "./LiveTerminal";
import Pipeline from "./Pipeline";

function Crest({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={`flex items-center justify-center rounded-md border border-gold/60 bg-ink-800 font-display font-semibold text-gold ${size === "lg" ? "h-11 w-11 text-xl" : "h-9 w-9 text-lg"}`}
    >
      A
    </span>
  );
}

const GUARDRAILS = [
  { value: "$100,000", label: "Paper capital", note: "Alpaca US equities", tone: "text-slate-900" },
  { value: "≤ 10%", label: "Max single stock", note: "Code-enforced cap", tone: "text-loss" },
  { value: "≤ 3 days", label: "Mandatory exit", note: "NYSE trading calendar", tone: "text-loss" },
  { value: "≥ 5%", label: "Cash reserve", note: "Overdrafts blocked in code", tone: "text-gain" },
] as const;

const PERSONAS = [
  {
    href: "/dashboard?role=karthik",
    name: "Karthik",
    role: "Investment Head",
    blurb: "The full audit desk: every trade with its AI rationale and news link, the source trust leaderboard, email rule overrides and the daily API cost.",
    points: ["Trade ledger with exit clocks", "18 risk checks per trade", "Trust leaderboard and policy panel"],
    cta: "Enter Command Desk",
  },
  {
    href: "/dashboard?role=family",
    name: "Client Family",
    role: "Family point of contact · 14 families",
    blurb: "A calm, plain-English view of Family #1's 8.50% share ($8,500 of the pool): live valuation, what the pool holds and why.",
    points: ["8.50% share, $8,500 principal", "Holdings explained simply", "Switch between all 14 families"],
    cta: "View Family Portal",
  },
  {
    href: "/dashboard?role=anand",
    name: "Mr. Anand",
    role: "Owner",
    blurb: "The boardroom summary: equity curve against the $100,000 start, win rate, best and worst news catalysts and proof the guardrails held.",
    points: ["Equity curve vs. starting capital", "Best and worst catalysts", "Guardrail compliance, computed"],
    cta: "Open Executive Overview",
  },
] as const;

export default function Landing() {
  return (
    <div className="min-h-screen bg-ivory">
      {/* ── Top navigation ─────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink-950/95 text-white backdrop-blur">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3" aria-label="Anchorline Capital home">
            <Crest />
            <span className="font-display text-[15px] font-semibold uppercase tracking-[0.2em]">Anchorline Capital</span>
          </Link>
          <nav aria-label="Sections" className="hidden items-center gap-6 text-[13px] text-slate-300 lg:flex">
            <a href="#how" className="transition hover:text-white">How It Works</a>
            <a href="#guardrails" className="transition hover:text-white">Risk Guardrails</a>
            <a href="#personas" className="transition hover:text-white">Personas</a>
          </nav>
          <div className="flex items-center gap-3">
            <span className="num hidden items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.12em] text-slate-200 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-terminal-up animate-livepulse" aria-hidden />
              Live paper · NYSE · $100K pool
            </span>
            <Link href="/dashboard" className="whitespace-nowrap rounded-lg bg-gold px-3.5 py-2 text-[13px] font-semibold text-ink-950 transition hover:bg-gold-soft">
              Launch Live Desk →
            </Link>
          </div>
        </div>
      </header>

      {/* ── Hero ───────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-ink-950 text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.35]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)", backgroundSize: "56px 56px", maskImage: "radial-gradient(ellipse at 70% 30%, black, transparent 70%)", WebkitMaskImage: "radial-gradient(ellipse at 70% 30%, black, transparent 70%)" }} />
        <div className="relative mx-auto grid max-w-[1240px] gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-14 lg:py-24">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gold">Coimbatore private wealth · algorithmic US equities</p>
            <h1 className="mt-4 font-display text-[2.15rem] font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.35rem]">
              Autonomous, News-Driven US Equities Execution for Anchorline Capital
            </h1>
            <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed text-slate-300">
              A pilot managing a $100,000 paper pool on behalf of 14 Coimbatore families. It reads the news, proposes a trade with an AI thesis, and lets a deterministic risk gate decide.
              Every position is sold within three trading days, and the policy engine can be tightened by a plain email from the Investment Head.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/dashboard?role=karthik" className="rounded-lg bg-gold px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-gold-soft">Enter Command Desk</Link>
              <Link href="/dashboard?role=family" className="rounded-lg border border-white/25 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/50 hover:bg-white/[0.06]">View Family Portal</Link>
            </div>
            <p className="mt-5 text-xs text-slate-400">Paper trading only. No real money is invested. All three views are open to inspect, with no sign-in.</p>
          </div>
          <LiveTerminal />
        </div>
      </section>

      {/* ── Guardrails strip ───────────────────────────────────────────── */}
      <section id="guardrails" className="scroll-mt-16 border-b border-slate-200 bg-ivory">
        <div className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 sm:py-14">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brass">Hard guardrails</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-[2.1rem]">Four limits that live in code, not in a prompt</h2>
          </div>
          <dl className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {GUARDRAILS.map((g) => (
              <div key={g.label} className="rounded-xl border border-slate-200 bg-paper p-4 shadow-card sm:p-5">
                <dt className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-500">{g.label}</dt>
                <dd className={`num mt-2 text-[1.55rem] font-semibold leading-none sm:text-[2rem] ${g.tone}`}>{g.value}</dd>
                <dd className="mt-2 text-xs text-slate-500">{g.note}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Pipeline ───────────────────────────────────────────────────── */}
      <section id="how" className="scroll-mt-16 bg-ink-950 text-white">
        <div className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gold">How it works</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-[2.1rem]">From headline to exit in six stages</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-300">Select a stage to see what happens there. The AI proposes; plain code decides; every step is written to an audit ledger.</p>
          </div>
          <div className="mt-8"><Pipeline /></div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              ["Email-steerable policy", "Reply from the authorised address, for example “reduce max position to 5%”. The system confirms by email. Limits can be tightened, never loosened."],
              ["Daily pre-market report", "A report is emailed at 14:00 UTC (7:30 PM IST), ahead of the US open at 14:30 UTC, with the portfolio status and upcoming exits."],
              ["Always auditable", "Each trade stores its news link, the AI rationale and the outcome of every risk check, visible to all three roles."],
            ].map(([t, b]) => (
              <div key={t} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-sm font-semibold text-white">{t}</div>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Personas ───────────────────────────────────────────────────── */}
      <section id="personas" className="scroll-mt-16 bg-ivory">
        <div className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brass">Three views, one pool</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-[2.1rem]">Jump straight into your role</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-600">No login. Each card opens the live dashboard on that persona.</p>
          </div>
          <div className="mt-8 grid gap-4 lg:grid-cols-3 lg:gap-5">
            {PERSONAS.map((p) => (
              <Link key={p.name} href={p.href} className="group flex flex-col rounded-2xl border border-slate-200 bg-paper p-5 shadow-card transition hover:-translate-y-0.5 hover:border-brass/50 hover:shadow-lift sm:p-6">
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brass">{p.role}</div>
                <h3 className="mt-1 font-display text-2xl font-semibold text-slate-900">{p.name}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">{p.blurb}</p>
                <ul className="mt-4 space-y-1.5 text-[13px] text-slate-700">
                  {p.points.map((pt) => (
                    <li key={pt} className="flex gap-2"><span aria-hidden className="text-gain">✓</span>{pt}</li>
                  ))}
                </ul>
                <span className="mt-6 inline-flex items-center gap-1 pt-1 text-sm font-semibold text-slate-900">
                  {p.cta} <span aria-hidden className="transition group-hover:translate-x-1">→</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <footer className="border-t border-white/10 bg-ink-950 text-slate-400">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <Crest />
            <div>
              <div className="font-display text-sm font-semibold uppercase tracking-[0.2em] text-white">Anchorline Capital</div>
              <div className="text-xs">Autonomous US equities pilot · Evaluation window 14–18 Dec 2026</div>
            </div>
          </div>
          <p className="max-w-md text-xs leading-relaxed">Paper trading only. Nothing here is investment advice, and no real money is at risk. Times on the dashboard are shown in IST.</p>
        </div>
      </footer>
    </div>
  );
}
