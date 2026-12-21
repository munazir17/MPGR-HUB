"use client";

import { useState } from "react";
import { getAllCompatibleAssets } from "@/lib/earn/compatibility";
import { getDividendDisplay } from "@/lib/earn/dividend";

const TABS = ["Overview", "Earn", "Borrow", "Dividends", "Portfolio"] as const;

export default function StocksEarnPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const assets = getAllCompatibleAssets();
  const sampleDiv = getDividendDisplay("NVDAc");

  return (
    <main className="min-h-screen bg-background text-white p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">Stocks Earn</h1>
          <p className="text-primary-glow mt-2 text-sm md:text-base">
            Supply, borrow, and track positions on Aave V4 Equities Hub and Morpho Blue. 
            Lending yield is separate from stock price appreciation and the issuer’s automatic dividend reinvestment.
          </p>
        </header>

        <nav className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                tab === t
                  ? "bg-primary text-black"
                  : "bg-surface border border-border hover:bg-surface-2"
              }`}
            >
              {t}
            </button>
          ))}
        </nav>

        {tab === "Overview" && (
          <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card title="Protocols" value="Aave V4 + Morpho Blue" sub="Base mainnet only" />
            <Card title="Borrow Asset" value="USDC" sub="Collateral-only markets" />
            <Card title="Dividend Model" value="Auto-reinvested" sub="Via B20 multiplier" />
            <Card title="Assets Supported" value={String(assets.filter(a => a.aaveCollateral || a.morphoCollateral).length)} sub="Verified collateral only" />
            <Card title="Health Factor" value="—" sub="Connect wallet to view" />
            <Card title="Live Rates" value="Pending" sub="Wiring protocol data next" />
          </section>
        )}

        {tab === "Earn" && (
          <section>
            <h2 className="text-xl mb-4">Supply / Collateral Assets</h2>
            <div className="space-y-2">
              {assets.filter(a => a.aaveCollateral || a.morphoCollateral).map(a => (
                <div key={a.ticker} className="bg-surface border border-border rounded-lg p-4 flex justify-between items-center">
                  <div>
                    <span className="font-medium">{a.ticker}</span>
                    <span className="text-xs text-gray-400 ml-2">{a.notes}</span>
                  </div>
                  <div className="text-sm">
                    {a.aaveCollateral && <span className="text-primary mr-2">Aave</span>}
                    {a.morphoCollateral && <span className="text-gold">Morpho</span>}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500 mt-4">Supply APY and liquidity will load from verified protocol data. No fabricated rates.</p>
          </section>
        )}

        {tab === "Borrow" && (
          <section className="bg-surface border border-border rounded-lg p-6">
            <h2 className="text-xl mb-2">Borrow USDC</h2>
            <p className="text-sm text-gray-300">
              Deposit verified tokenized stocks as collateral on Aave Equities Hub or Morpho markets and borrow USDC. 
              Stocks themselves cannot be borrowed. Health factor, LTV, and liquidation threshold are protocol-specific and will be shown from live data.
            </p>
            <p className="text-xs text-amber-400 mt-4">Risk: Collateral can be liquidated if health factor falls. Eligible non-US jurisdictions only.</p>
          </section>
        )}

        {tab === "Dividends" && (
          <section className="bg-surface border border-border rounded-lg p-6">
            <h2 className="text-xl mb-4">Automatic Dividend Reinvestment</h2>
            <p className="text-sm leading-relaxed text-gray-200">{sampleDiv.explanation}</p>
            <div className="mt-4 p-4 bg-elevated rounded border border-border">
              <div className="text-xs text-gray-400">Example: {sampleDiv.ticker}</div>
              <div className="text-lg">Current multiplier: {sampleDiv.multiplier.toFixed(4)}x</div>
              <div className="text-xs text-gray-500 mt-1">Live multiplier from on-chain uiMultiplier() coming next.</div>
            </div>
            <p className="text-xs text-gray-500 mt-4">
              This is the official issuer mechanism. MPGR HUB does not re-process or double-count dividends.
            </p>
          </section>
        )}

        {tab === "Portfolio" && (
          <section className="text-center py-12 text-gray-400">
            Connect your wallet to view positions, supplied collateral, outstanding debt, and history.
            <br />
            <span className="text-xs">Uses existing wallet connection. No new signing flow.</span>
          </section>
        )}
      </div>
    </main>
  );
}

function Card({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div className="bg-surface border border-border rounded-xl p-5">
      <div className="text-xs text-gray-400 uppercase tracking-wide">{title}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
      <div className="text-xs text-gray-500 mt-1">{sub}</div>
    </div>
  );
}