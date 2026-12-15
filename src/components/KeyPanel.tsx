import { Badge } from "./ui";

/**
 * "Reading this dashboard" panel shown under every view: (sandbox only) the demo admin PIN, then a key to the
 * symbols and colours, then the paper-trading notice. The PIN line never renders on the live site.
 */
export default function KeyPanel({ sandbox }: { sandbox: boolean }) {
  return (
    <section aria-label="Key and notices" className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-paper shadow-card">
      {sandbox && (
        <div className="border-b border-slate-200 bg-brass-soft px-4 py-3 text-sm text-slate-800 sm:px-5">
          <span className="font-semibold">Karthik Admin PIN: </span>
          <span className="num rounded bg-ink-900 px-2 py-0.5 font-semibold tracking-widest text-gold">0000</span>
          <span className="ml-2 text-xs text-slate-600">Demo only. Sandbox mode needs no PIN at all, and no real systems are connected.</span>
        </div>
      )}

      <div className="px-4 py-4 sm:px-5">
        <h2 className="font-display text-base font-semibold text-slate-900">Key</h2>
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="flex items-center gap-2 font-medium text-slate-800"><Badge tone="ok">▲ Trust 1.14x</Badge></dt>
            <dd className="mt-1 text-slate-600">A news source&apos;s learned credibility, 0.20x to 2.00x. ▲ above neutral 1.00x, ▼ below it, ● unchanged.</dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 font-medium text-slate-800">
              <span className="flex w-28 gap-1" aria-hidden>
                <span className="h-1.5 flex-1 rounded-full bg-brass" />
                <span className="h-1.5 flex-1 rounded-full bg-brass-light" />
                <span className="h-1.5 flex-1 rounded-full bg-slate-200" />
              </span>
              Day 1 → 2 → 3
            </dt>
            <dd className="mt-1 text-slate-600">Every position is sold by Day 3 (trading days). Filled segments are days used.</dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 font-medium text-slate-800"><Badge tone="ok">✔ 18/18 Risk Checks Passed</Badge></dt>
            <dd className="mt-1 text-slate-600">The deterministic gate ran 18 checks before and after the order. Click it on a trade to see each one.</dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 font-medium text-slate-800"><span aria-hidden className="h-3 w-3 rounded-sm bg-gain-bright" /><span aria-hidden className="h-3 w-3 rounded-sm bg-loss" />Green / red</dt>
            <dd className="mt-1 text-slate-600">Green is a gain or a passed check. Crimson is a loss or a blocked check.</dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 font-medium text-slate-800"><Badge tone="brass">EMAIL OVERRIDE</Badge></dt>
            <dd className="mt-1 text-slate-600">A policy rule changed by email from the authorised sender. Amber outline, with its expiry time.</dd>
          </div>
          <div>
            <dt className="flex items-center gap-2 font-medium text-slate-800"><Badge tone="brass">conviction 88%</Badge></dt>
            <dd className="mt-1 text-slate-600">How strongly the AI model backed the trade idea. It only proposes; the risk gate decides.</dd>
          </div>
        </dl>
      </div>

      <p className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-800 sm:px-5">
        No real money is moved. This is a paper-trading pilot: every order goes to a simulated Alpaca paper account.
      </p>
    </section>
  );
}
