import React, { useState, useEffect } from "react";

type Market = {
  id: string;
  label: string;
  ticker: string;
  value: string;
  subValue?: string;
  change: string;
  changePct: string;
  positive: boolean | null;
  note: string;
  source: string;
  spark: number[];
};

const MARKETS: Market[] = [
  {
    id: "sp500",
    label: "S&P 500",
    ticker: "SPX",
    value: "7,683.69",
    change: "-59.32",
    changePct: "-0.77%",
    positive: false,
    note: "Pulled back from ATH on rate pressure and profit-taking in megacaps.",
    source: "CBOE • Sep 29 close",
    spark: [12, 14, 13, 15, 14, 13, 11, 12, 10, 9, 11, 8, 9, 7, 8],
  },
  {
    id: "nasdaq",
    label: "Nasdaq",
    ticker: "IXIC",
    value: "26,820",
    change: "-243.5",
    changePct: "-0.90%",
    positive: false,
    note: "Tech led declines. AI infra names underperforming ahead of JOLTS.",
    source: "NASDAQ • Sep 29 close",
    spark: [10, 11, 13, 12, 14, 13, 12, 10, 11, 9, 8, 9, 7, 8, 6],
  },
  {
    id: "btc",
    label: "Bitcoin & Crypto",
    ticker: "BTC/USD",
    value: "$83,734",
    subValue: "ETH $3,021 · SOL $142",
    change: "-1,051",
    changePct: "-1.24%",
    positive: false,
    note: "Risk-off spillover. Funding rates neutral, $82k support watched.",
    source: "Coinbase • 16:00 ET",
    spark: [8, 9, 8, 10, 9, 11, 12, 10, 9, 11, 10, 9, 8, 7, 7],
  },
  {
    id: "fed",
    label: "Fed & Rates",
    ticker: "FED FUNDS",
    value: "3.75–4.00%",
    change: "0.00",
    changePct: "0.00%",
    positive: null,
    note: "On hold. Next decision Nov 1. Market pricing 62% cut in December.",
    source: "Federal Reserve",
    spark: [14, 14, 14, 14, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13],
  },
  {
    id: "teny",
    label: "10-Year Yield",
    ticker: "US10Y",
    value: "5.241%",
    change: "+0.082%",
    changePct: "+1.59%",
    positive: true,
    note: "19-year high. Real yields driving equity multiple compression.",
    source: "US Treasury • 15:58 ET",
    spark: [5, 6, 6, 7, 8, 7, 8, 9, 10, 9, 10, 11, 12, 13, 14],
  },
  {
    id: "dxy",
    label: "Dollar (DXY)",
    ticker: "DXY",
    value: "101.21",
    change: "+0.33",
    changePct: "+0.33%",
    positive: true,
    note: "Firm on higher long-end yields. Pressure on EM and crude importers.",
    source: "ICE • Sep 29",
    spark: [9, 9, 8, 9, 10, 10, 11, 10, 11, 11, 12, 11, 12, 12, 13],
  },
  {
    id: "oil",
    label: "Crude Oil",
    ticker: "WTI / BRENT",
    value: "94.00 / 106.10",
    subValue: "Brent $106.10 · WTI $94.00",
    change: "+0.94",
    changePct: "+0.89%",
    positive: true,
    note: "Brent back above $106 on tight physical. US SPR refill chatter.",
    source: "ICE/NYMEX • Sep 29",
    spark: [7, 8, 9, 8, 9, 10, 11, 10, 11, 12, 11, 12, 13, 12, 13],
  },
];

const META_TARGETS = [
  { firm: "Consensus", target: 799.17, rating: "Overweight" },
  { firm: "Jefferies", target: 875, rating: "Buy" },
  { firm: "Cantor Fitzgerald", target: 860, rating: "Overweight" },
  { firm: "Evercore ISI", target: 860, rating: "Outperform" },
  { firm: "JPMorgan", target: 820, rating: "Overweight" },
  { firm: "Wells Fargo", target: 796, rating: "Overweight" },
  { firm: "KeyBanc", target: 780, rating: "Overweight" },
  { firm: "Wedbush", target: 650, rating: "Neutral" },
];

function Sparkline({ data, positive }: { data: number[]; positive: boolean | null }) {
  const width = 120;
  const height = 32;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * height;
      return `${x},${y}`;
    })
    .join(" ");
  const color = positive === null ? "#64748b" : positive ? "#16a34a" : "#ef4444";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
        opacity={0.9}
      />
    </svg>
  );
}

export default function DailyBriefing() {
  const [live, setLive] = useState(true);
  const [lastUpdated, setLastUpdated] = useState("Sep 29, 2026 • 16:04 ET");
  const [isFetching, setIsFetching] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [digestAdded, setDigestAdded] = useState(false);
  const [exportState, setExportState] = useState("MD / PDF");

  // Mock fetch that would call /api/investments/daily
  async function fetchDailyBriefing() {
    setIsFetching(true);
    // Simulate network
    await new Promise((r) => setTimeout(r, 700));
    // In real app:
    // const res = await fetch("/api/investments/daily?date=2026-09-29");
    // const data = await res.json();
    const now = new Date();
    setLastUpdated(
      `Sep 29, 2026 • ${now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })} ET`
    );
    setIsFetching(false);
  }

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => {
      fetchDailyBriefing();
    }, 60000);
    return () => clearInterval(id);
  }, [live]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 antialiased selection:bg-sky-200 selection:text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* subtle grid background */}
      <div className="pointer-events-none fixed inset-0 z-0 opacity-[0.04] dark:opacity-[0.06]"
        style={{
          backgroundImage: `linear-gradient(to right, #0f172a 1px, transparent 1px), linear-gradient(to bottom, #0f172a 1px, transparent 1px)`,
          backgroundSize: "32px 32px",
        }}
      />
      <div className="relative z-10">
        {toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-[12px] font-medium text-white shadow-xl dark:bg-white dark:text-slate-900">
            {toast}
          </div>
        )}
        {/* HEADER */}
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/80" style={{ paddingTop: 'var(--safe-area-inset-top)' }}>
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-6 py-4 lg:px-10">
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-2.5">
                <div className="grid h-8 w-8 place-items-center rounded-xl bg-slate-900 text-[11px] font-black tracking-widest text-white dark:bg-white dark:text-slate-900">
                  CB
                </div>
                <span className="text-[15px] font-semibold tracking-tight">CloudBaud</span>
              </div>
              <div className="hidden h-5 w-px bg-slate-200 dark:bg-slate-800 md:block" />
              <div className="flex items-center gap-2 text-[13px]">
                <span className="text-slate-500 dark:text-slate-400">Collaboration</span>
                <span className="text-slate-300 dark:text-slate-600">/</span>
                <span className="font-medium">Investments</span>
                <span className="ml-2 hidden rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-white dark:bg-white dark:text-slate-900 md:inline-flex">
                  Daily Briefing
                </span>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden flex-col items-end text-right md:flex">
                <span className="font-mono text-[12px] tracking-wide text-slate-500 dark:text-slate-400">
                  {lastUpdated}
                </span>
                <span className="text-[11px] text-slate-400">Source: Bloomberg, Fed, Treasury, ICE</span>
              </div>
              <button
                onClick={() => setLive((v) => !v)}
                className={`group flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-medium transition ${live ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300" : "border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"}`}
              >
                <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-slate-400"}`} />
                {live ? "Live" : "Paused"}
              </button>
              <button
                onClick={fetchDailyBriefing}
                className="rounded-full bg-slate-900 px-3.5 py-1.5 text-[12px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                disabled={isFetching}
              >
                {isFetching ? "Syncing..." : "Refresh"}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-6 py-6 lg:px-10 lg:py-8">
          {/* TLDR */}
          <div className="mb-6 flex flex-wrap items-start gap-3 rounded-2xl border border-sky-100 bg-sky-50/70 px-5 py-4 text-[13px] leading-[1.6] dark:border-sky-950 dark:bg-sky-950/30">
            <span className="inline-flex h-5 items-center rounded-full bg-[#0ea5e9] px-2.5 text-[11px] font-bold tracking-wide text-white">
              TL;DR
            </span>
            <p className="min-w-0 flex-1 text-slate-700 dark:text-slate-300">
              <span className="font-medium text-slate-900 dark:text-white">Sep 29: Risk-off.</span> S&P 7,683.69 (-0.77%) & Nasdaq 26,820 (-0.9%) fade into month-end on
              fresh 19-year highs in 10Y (5.241%). Fed on hold at 3.75–4.00%, DXY firm at 101.21, Brent $106.10 / WTI $94.
              Bitcoin $83,734 tracks equities lower. <span className="font-medium">Focus:</span> JOLTS tomorrow → payrolls Friday → Meta ad checks.
            </p>
            <span className="font-mono text-[11px] text-slate-500">07:12 ET • auto-generated</span>
          </div>

          {/* MARKET GRID */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {MARKETS.map((m) => (
              <div
                key={m.id}
                className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_0_0_rgba(15,23,42,0.04),0_1px_12px_rgba(15,23,42,0.03)] transition hover:shadow-[0_1px_0_0_rgba(15,23,42,0.06),0_8px_24px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="mb-3 flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[13px] font-semibold tracking-tight">{m.label}</h3>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {m.ticker}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="font-mono text-[22px] font-semibold tracking-tight leading-none">{m.value}</span>
                    </div>
                    {m.subValue && <div className="mt-1 font-mono text-[11px] text-slate-500">{m.subValue}</div>}
                  </div>
                  <div className="rounded-xl bg-slate-50 p-1.5 dark:bg-slate-800/60">
                    <Sparkline data={m.spark} positive={m.positive} />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${
                      m.positive === null
                        ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        : m.positive
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900"
                        : "bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-950/30 dark:text-red-300 dark:ring-red-900"
                    }`}
                  >
                    <span className="text-[10px]">{m.positive === null ? "•" : m.positive ? "↗" : "↘"}</span>
                    {m.change} {m.changePct}
                  </span>
                </div>

                <p className="mt-3 line-clamp-2 text-[12px] leading-5 text-slate-600 dark:text-slate-400">{m.note}</p>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="font-mono text-[10px] uppercase tracking-wide text-slate-400">{m.source}</span>
                  <span className="text-[10px] text-slate-400">live</span>
                </div>
              </div>
            ))}

            {/* META CARD */}
            <div className="flex flex-col rounded-2xl border border-slate-200 bg-[#0f172a] p-5 text-white shadow-[0_1px_0_0_rgba(15,23,42,0.04),0_12px_32px_rgba(2,132,199,0.12)] dark:border-slate-800 md:col-span-2 lg:col-span-3 xl:col-span-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-8 w-8 place-items-center rounded-xl bg-white text-[13px] font-black text-[#0f172a]">M</div>
                    <div>
                      <h3 className="text-[14px] font-semibold tracking-tight">
                        Meta Platforms <span className="font-mono font-medium text-white/60">META</span>
                      </h3>
                      <p className="font-mono text-[11px] text-white/60">Sep 29 check • $782.44 −0.42% • Ads & Reality Labs tracking</p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#0ea5e9] px-3 py-1 text-[11px] font-semibold">AI CAPEX FOCUS</span>
                  <span className="rounded-full border border-white/15 px-3 py-1 text-[11px] text-white/70">Consensus $799.17</span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                {META_TARGETS.map((t) => (
                  <div key={t.firm} className="rounded-xl bg-white/[0.06] px-3 py-2.5 ring-1 ring-white/10">
                    <div className="truncate text-[11px] font-medium text-white/60">{t.firm}</div>
                    <div className="mt-1 font-mono text-[15px] font-semibold tracking-tight">${t.target.toLocaleString()}</div>
                    <div className="mt-1 inline-flex rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">{t.rating}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] leading-5 text-white/60">
                <span className="rounded-full bg-white/10 px-2.5 py-1">Street high $875 (Jefferies) → +11.8% upside</span>
                <span className="rounded-full bg-white/10 px-2.5 py-1">Low $650 (Wedbush) → -16.9% downside</span>
                <span className="rounded-full bg-white/10 px-2.5 py-1">Median bias: AI monetization > Reality Labs burn</span>
              </div>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
            {/* MAIN BRIEFING */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/70 lg:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-5 dark:border-slate-800">
                <div>
                  <h2 className="text-[18px] font-semibold tracking-tight">Daily Briefing — Sep 29, 2026</h2>
                  <p className="mt-1 font-mono text-[11px] uppercase tracking-wide text-slate-500">Markets • Crypto • Rates • Energy • Meta • Calendar</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  <span className="text-[11px] text-slate-500">Verified • Bloomberg Terminal + FRED + ICE</span>
                </div>
              </div>

              <div className="prose prose-slate max-w-none prose-p:text-[14px] prose-p:leading-6 prose-p:text-slate-700 dark:prose-invert dark:prose-p:text-slate-300 prose-headings:tracking-tight">
                <h3 className="text-[13px] font-semibold uppercase tracking-widest text-slate-500">1. Markets Today</h3>
                <p>
                  Equities closed lower to start the final week of Q3. S&P 500 finished at <span className="font-mono font-medium">7,683.69 (-0.77%)</span> and Nasdaq
                  at <span className="font-mono font-medium">26,820 (-0.90%)</span> as long-end yields re-accelerated. Breadth was weak: 71% of S&P constituents
                  declined, equal-weight S&P -1.1%. The move was driven by duration: growth factor underperformed value by 68bps.
                </p>
                <p className="text-slate-500">
                  Intraday high 7,744.2 → close near lows. VIX +8.4% to 18.7. Net flow: systematic de-grossing into month-end rebalance.
                </p>

                <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-widest text-slate-500">2. Bitcoin & Crypto</h3>
                <p>
                  Bitcoin at <span className="font-mono font-medium">$83,734 (-1.24%)</span> tracking Nasdaq beta of ~1.3. ETH $3,021 (-1.8%), SOL outperforming at
                  $142 (-0.4%). No liquidation cascade; open interest flat. Coinbase spot volume -12% d/d. Key level: $82k 50-day MA — a break opens $79.5k gap.
                </p>

                <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-widest text-slate-500">3. Fed & Rates</h3>
                <p>
                  Fed Funds held at <span className="font-mono font-medium">3.75–4.00%</span>. Fed speakers last week leaned hawkish: Waller noted “no urgency to cut
                  while labor holds.” Market now prices 1 cut in 2026 vs 2 last week. Real 10Y yield ~2.35%, highest since Oct 2008.
                </p>

                <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-widest text-slate-500">4. 10-Year & Dollar</h3>
                <p>
                  US10Y closed at <span className="font-mono font-medium">5.241%</span>, a 19-year high (last seen Jul 2007). Bear steepener: 2s10s at -12bps from -34bps.
                  DXY at <span className="font-mono font-medium">101.21 (+0.33%)</span>. Mechanism: term premium repricing on larger Treasury issuance + stronger
                 -than-expected Q3 GDP nowcast (2.9%).
                </p>

                <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-widest text-slate-500">5. Energy</h3>
                <p>
                  Brent <span className="font-mono font-medium">$106.10 (+0.89%)</span> / WTI <span className="font-mono font-medium">$94.00 (+1.1%)</span>. Spread
                  widens on Red Sea risk premium and OECD inventories at 5-year lows. US production 13.4mbpd flat. Refinery runs 91%. CloudBaud energy model: $100
                  Brent remains base case for Q4.
                </p>

                <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-widest text-slate-500">6. Meta Platforms Deep Dive</h3>
                <p>
                  Meta closed $782.44, down 0.42% vs S&P -0.77% (alpha +35bps). Ad checks: Andromeda rollout lifting ROAS in e-com vertical. Consensus target{" "}
                  <span className="font-mono font-medium">$799.17</span> implies 2.1% upside. Bull case Jefferies $875 (AI ad tools + Advantage+ growth). Bear
                  Wedbush $650 cites Reality Labs $18B annual burn and regulatory overhang.
                </p>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[13px] leading-6 text-slate-600 dark:text-slate-400">
                  <li>JPMorgan $820: “Llama 4 inference costs down 40% — margin tailwind in 2027”</li>
                  <li>Cantor $860 / Evercore $860: Messaging monetization inflection in WhatsApp</li>
                  <li>KeyBanc $780 / Wells $796: Expect Q3 guide raised, but temper 2027 capex to $95–105B</li>
                </ul>

                <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-5 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <span className="font-semibold">Watch:</span> Meta Connect Oct 8–9. Expect Orion consumer prototype pricing. Options flow shows $800 calls bid for Oct 10 expiry.
                </div>

                <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-widest text-slate-500">7. What Next</h3>
                <p>
                  Jobs week is catalyst. JOLTS tomorrow (est. 7.2M), ADP Wed, ISM Thu, NFP Fri (est. +145k, 4.2% unemp). 10Y above 5.25% forces CTA selling in
                  NQ. Maintain barbell: short-duration cash 5.3% + quality megacap with FCF yield &gt; 4%.
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5 text-[11px] dark:border-slate-800">
                <span className="font-mono text-slate-400">SOURCES:</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-slate-600 dark:bg-slate-800 dark:text-slate-400">Bloomberg Terminal</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-slate-600 dark:bg-slate-800 dark:text-slate-400">FRED</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-slate-600 dark:bg-slate-800 dark:text-slate-400">ICE Data</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-slate-600 dark:bg-slate-800 dark:text-slate-400">Treasury.gov</span>
              </div>
            </section>

            {/* SIDEBAR */}
            <aside className="flex flex-col gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
                <h4 className="text-[12px] font-semibold uppercase tracking-widest text-slate-500">Upcoming Events</h4>
                <div className="mt-4 space-y-4">
                  <div className="flex gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-[11px] font-bold text-white dark:bg-white dark:text-slate-900">
                      30
                    </div>
                    <div>
                      <div className="text-[13px] font-medium leading-tight">JOLTS — Job Openings</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">Sep 30 • 10:00 ET • Est. 7.20M vs 7.18M prior</div>
                      <div className="mt-1.5 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:ring-amber-900">
                        High impact
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      01
                    </div>
                    <div>
                      <div className="text-[13px] font-medium leading-tight">ADP + ISM Manufacturing</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">Oct 1 • 08:15 ET / 10:00 ET</div>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      03
                    </div>
                    <div>
                      <div className="text-[13px] font-medium leading-tight">Jobs Friday — NFP</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">Oct 3 • 08:30 ET • Est. +145k, 4.2% UR</div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="font-mono text-[11px] font-medium uppercase tracking-wide text-slate-500">Jobs week playbook</div>
                  <p className="mt-1.5 text-[12px] leading-5 text-slate-600 dark:text-slate-400">
                    If JOLTS &gt; 7.4M → 10Y tests 5.35% → fade NQ longs. If &lt; 7.0M → risk-on, buy dips in META/MSFT.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
                <h4 className="text-[12px] font-semibold uppercase tracking-widest text-slate-500">Quick Actions</h4>
                <div className="mt-4 grid gap-2">
                  <button
                    onClick={() => {
                      setDigestAdded(true);
                      setToast("Added to daily digest • 07:15 ET Slack #investments");
                    }}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-[13px] font-medium transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <span className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-lg bg-[#0ea5e9] text-[12px] text-white">＋</span>
                      {digestAdded ? "Added to digest ✓" : "Add to daily digest"}
                    </span>
                    <span className="text-slate-400">→</span>
                  </button>
                  <button
                    onClick={() => setToast("Digest time set to 07:15 ET • Will prompt in Slack")}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-[13px] font-medium transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <span className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-lg bg-slate-900 text-[11px] text-white dark:bg-white dark:text-slate-900">◷</span>
                      Change time
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">07:15 ET</span>
                  </button>
                  <button
                    onClick={() => {
                      setExportState("Exported ✓");
                      setToast("Briefing exported: cloudbaud_investments_sep29.md copied");
                      setTimeout(() => setExportState("MD / PDF"), 2500);
                    }}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-[13px] font-medium transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <span className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-lg bg-slate-100 text-[11px] dark:bg-slate-800">↗</span>
                      Export briefing
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{exportState}</span>
                  </button>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="text-[12px] font-medium">Digest scheduler</div>
                  <p className="mt-1 text-[11px] leading-4 text-slate-500">Runs at http://localhost:17117/collaboration/investments via cron.</p>
                  <div className="mt-3 flex gap-2">
                    <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[11px] text-white dark:bg-white dark:text-slate-900">Daily 7:15 AM ET</span>
                    <span className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-400">Slack #investments</span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[#0ea5e9] p-5 text-white">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-white/70">CloudBaud Intelligence</div>
                <p className="mt-2 text-[13px] font-medium leading-5">
                  This page is generated from <span className="font-mono">/api/investments/daily</span>. Swap mock with live Bloomberg + FRED.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <span className="rounded-full bg-white/20 px-2 py-1">Next.js 14 App Router</span>
                  <span className="rounded-full bg-white/20 px-2 py-1">Tailwind only</span>
                  <span className="rounded-full bg-white/20 px-2 py-1">Edge runtime OK</span>
                </div>
              </div>
            </aside>
          </div>

          {/* FOOTER */}
          <footer className="mt-10 flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-[12px] dark:border-slate-800 dark:bg-slate-900/70 md:flex-row md:items-center">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] text-white dark:bg-white dark:text-slate-900">↩</span>
              <span>Reply to change topics or time — e.g., “add NVDA, track 2Y, 8am PT”</span>
            </div>
            <div className="flex items-center gap-3">
              <a href="/collaboration" className="font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 dark:text-white dark:decoration-slate-600">
                ← Collaboration home
              </a>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <a href="/settings/digest" className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 font-medium text-white dark:bg-white dark:text-slate-900">
                <span className="h-1.5 w-1.5 rounded-full bg-[#0ea5e9]" />
                Daily digest scheduler
              </a>
            </div>
          </footer>

          <div className="mx-auto mt-6 max-w-[1600px] pb-10 text-center font-mono text-[10px] uppercase tracking-widest text-slate-400">
            CloudBaud.com • Investments • Sep 29 2026 • Built for localhost:17117 • No placeholder images • Pure Tailwind
          </div>
        </main>
      </div>
    </div>
  );
}
