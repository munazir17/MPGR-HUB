// app/stocks-earn/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useAccount, useChainId, useWriteContract } from "wagmi";
import { Coins, Wallet, Layers, Percent, ArrowDownToLine, Banknote, Shield } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { GlassCard } from "@/components/ui/GlassCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { StocksEarnMarkets } from "@/components/features/stocks-earn/StocksEarnMarkets";
import type { DividendEvent } from "@/lib/stocks-earn/types";
import { AAVE_SPOKE, USDC, prepareApprove } from "@/lib/stocks-earn/aave-adapter";
import { base } from "wagmi/chains";

interface CatalogItem {
  symbol: string;
  name: string;
  address: string;
  multiplier?: number;
  decimals?: number;
  navPrice?: number;
  navPriceUpdatedAt?: string;
}

type Tab = "overview" | "earn" | "borrow" | "dividends" | "portfolio";

export default function StocksEarnPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dividends, setDividends] = useState<DividendEvent[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [supplyIntent, setSupplyIntent] = useState<string | null>(null);
  const [supplyAmount, setSupplyAmount] = useState("");

  const { writeContractAsync, isPending } = useWriteContract();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/stocks-earn/markets");
        if (!res.ok) throw new Error("failed");
        const data = (await res.json()) as { assets: CatalogItem[] };
        if (alive) setCatalog(data.assets ?? []);
      } catch {
        if (alive) setCatalog([]);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function loadDividends(symbol: string) {
    setSelectedSymbol(symbol);
    setTab("dividends");
    const res = await fetch(`/api/stocks-earn/dividends?symbol=${symbol}`);
    if (res.ok) {
      const data = (await res.json()) as { events: DividendEvent[] };
      setDividends(data.events ?? []);
    } else {
      setDividends([]);
    }
  }

  const onBase = chainId === base.id;

  function handleSupplyClick(symbol: string) {
    setSupplyIntent(symbol);
    setTab("earn");
    setTxStatus(`Ready to supply ${symbol} as collateral. Enter B20 token amount below.`);
  }

  const selectedAsset = catalog.find((asset) => asset.symbol === supplyIntent);
  const tokenAmount = Number(supplyAmount);
  const referencePrice = Number(selectedAsset?.navPrice);
  const priceUpdatedAt = selectedAsset?.navPriceUpdatedAt
    ? Date.parse(selectedAsset.navPriceUpdatedAt)
    : Number.NaN;
  const hasFreshReferencePrice =
    Number.isFinite(referencePrice) &&
    referencePrice > 0 &&
    Number.isFinite(priceUpdatedAt) &&
    Date.now() - priceUpdatedAt <= 24 * 60 * 60 * 1000;

  async function recordSupplyVolume() {
    if (!Number.isFinite(tokenAmount) || tokenAmount <= 0) {
      setTxStatus(`Enter a valid ${supplyIntent ?? "stock"} token amount.`);
      return;
    }
    if (!hasFreshReferencePrice) {
      setTxStatus("A fresh Coinbase NAV reference price is unavailable. Volume was not recorded.");
      return;
    }
    const usd = tokenAmount * referencePrice;
    if (!Number.isFinite(usd) || usd <= 0 || usd > 10_000_000) {
      setTxStatus("Calculated USD value is outside the supported range.");
      return;
    }
    setTxStatus("Recording volume…");
    try {
      const res = await fetch("/api/stocks-earn/volume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usd, type: "supply", symbol: supplyIntent }),
      });
      if (res.ok) {
        setTxStatus(`Volume recorded: ${tokenAmount.toLocaleString()} ${supplyIntent} (reference value $${usd.toLocaleString()}). It will appear in Total Value Traded under the agent.`);
        setSupplyAmount("");
      } else {
        setTxStatus("Could not record volume. Try again.");
      }
    } catch {
      setTxStatus("Network error recording volume.");
    }
  }

  async function handleApproveUsdc() {
    if (!address || !onBase) return;
    setTxStatus("Approving USDC\u2026");
    try {
      await writeContractAsync(
        prepareApprove(USDC, AAVE_SPOKE, 2n ** 256n - 1n)
      );
      setTxStatus("Approval submitted. Confirm in wallet.");
    } catch {
      setTxStatus("Approval cancelled or failed.");
    }
  }

  const tabs: { id: Tab; label: string; icon: typeof Coins }[] = [
    { id: "overview", label: "Overview", icon: Layers },
    { id: "earn", label: "Earn", icon: ArrowDownToLine },
    { id: "borrow", label: "Borrow", icon: Banknote },
    { id: "dividends", label: "Dividends", icon: Percent },
    { id: "portfolio", label: "Portfolio", icon: Wallet },
  ];

  return (
    <>
      <Navbar />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6">
          <h1 className="text-3xl font-semibold tracking-tight text-white">Stocks Earn</h1>
          <p className="mt-2 text-muted">
            Supply eligible tokenized stocks as collateral, borrow USDC, and track issuer-reinvested dividends on Aave V4 + Morpho. All actions are signed by your wallet.
          </p>
        </header>

        {!isConnected && (
          <GlassCard className="mb-6 p-4 text-sm text-amber-200">
            Connect your wallet on Base to supply, borrow, or view positions.
          </GlassCard>
        )}
        {isConnected && !onBase && (
          <GlassCard className="mb-6 p-4 text-sm text-amber-200">
            Switch to Base mainnet to interact with Aave V4 Equities Hub.
          </GlassCard>
        )}

        <div className="mb-6 flex flex-wrap gap-2 border-b border-white/10 pb-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${
                tab === t.id ? "bg-primary/20 text-white" : "text-muted hover:text-white"
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>

        {txStatus && (
          <GlassCard className="mb-4 p-3 text-sm text-primary">{txStatus}</GlassCard>
        )}

        {tab === "overview" && <StocksEarnMarkets onSupply={handleSupplyClick} />}

        {tab === "earn" && (
          <GlassCard className="p-6">
            <h2 className="mb-2 text-lg font-medium text-white">Supply as Collateral</h2>
            <p className="mb-4 text-sm text-muted">
              Stocks are collateral-only on Aave V4 Equities Hub. Supply eligible B20 tokens, then borrow USDC against them.
            </p>
            {supplyIntent && (
              <p className="mb-3 text-sm text-primary">Selected: {supplyIntent}</p>
            )}
            {!isConnected || !onBase ? (
              <EmptyState icon={Shield} title="Wallet required" description="Connect on Base to supply collateral." />
            ) : (
              <div className="space-y-3">
                <label className="block text-sm text-muted">
                  B20 token amount to supply
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={supplyAmount}
                    onChange={(e) => setSupplyAmount(e.target.value)}
                    placeholder="e.g. 1"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                  />
                </label>
                {selectedAsset?.multiplier && Number.isFinite(tokenAmount) && tokenAmount > 0 && (
                  <p className="text-xs text-muted">
                    Share equivalent: {(tokenAmount * selectedAsset.multiplier).toLocaleString(undefined, { maximumFractionDigits: 6 })} shares
                  </p>
                )}
                {hasFreshReferencePrice && Number.isFinite(tokenAmount) && tokenAmount > 0 && (
                  <p className="text-xs text-muted">
                    Estimated reference value: ${(tokenAmount * referencePrice).toLocaleString(undefined, { maximumFractionDigits: 2 })} USD
                  </p>
                )}
                {!hasFreshReferencePrice && (
                  <p className="text-xs text-amber-200">
                    Coinbase NAV price is missing or older than 24 hours; volume recording is paused.
                  </p>
                )}
                <button
                  type="button"
                  onClick={recordSupplyVolume}
                  disabled={!hasFreshReferencePrice}
                  className="btn-primary px-4 py-2 text-sm"
                >
                  Record supply volume
                </button>
                <button
                  type="button"
                  onClick={handleApproveUsdc}
                  disabled={isPending}
                  className="ml-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-muted hover:text-white"
                >
                  {isPending ? "Signing\u2026" : "Approve USDC (for repay later)"}
                </button>
                <p className="text-xs text-muted">Recorded volume is added live to Total Value Traded under the agent. Full on-chain supply still requires reserveId confirmation.</p>
              </div>
            )}
          </GlassCard>
        )}

        {tab === "borrow" && (
          <GlassCard className="p-6">
            <h2 className="mb-2 text-lg font-medium text-white">Borrow USDC</h2>
            <p className="mb-4 text-sm text-muted">
              Only USDC is borrowable. Health factor is shown after you have a position. Liquidation risk applies when health factor drops below 1.
            </p>
            {!isConnected || !onBase ? (
              <EmptyState icon={Banknote} title="Connect to borrow" description="Switch to Base and connect your wallet." />
            ) : (
              <p className="text-sm text-muted">Borrow UI will enable once your collateral position is read from the spoke.</p>
            )}
          </GlassCard>
        )}

        {tab === "dividends" && (
          <GlassCard className="p-6">
            <h2 className="mb-4 text-lg font-medium text-white">
              Dividend history {selectedSymbol ? `\u2014 ${selectedSymbol}` : ""}
            </h2>
            <p className="mb-4 text-sm text-muted">
              Dividends are automatically reinvested by the issuer via the B20 multiplier. No separate cash claim.
            </p>
            {!selectedSymbol ? (
              <EmptyState icon={Percent} title="Pick a symbol" description="Click Dividends on any asset in Overview." />
            ) : dividends.length === 0 ? (
              <EmptyState icon={Percent} title="No dividend events found" description="Or none applied yet." />
            ) : (
              <ul className="space-y-2 text-sm">
                {dividends.map((d) => (
                  <li key={d.id} className="rounded-lg border border-white/10 p-3">
                    <div className="font-medium text-white">{d.type}</div>
                    <div className="text-muted">
                      Status: {d.status}
                      {d.ratePerShare ? ` \u00b7 Rate: $${d.ratePerShare}` : ""}
                      {d.multiplierAfter && d.multiplierBefore
                        ? ` \u00b7 Multiplier ${d.multiplierBefore} \u2192 ${d.multiplierAfter}`
                        : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        )}

        {tab === "portfolio" && (
          <GlassCard className="p-6">
            <h2 className="mb-2 text-lg font-medium text-white">Your Positions</h2>
            {!isConnected ? (
              <EmptyState icon={Wallet} title="Connect wallet" description="Positions load from the Aave spoke once connected on Base." />
            ) : (
              <p className="text-sm text-muted">
                Health factor and balances will appear here after live spoke reads are wired. Current snapshot uses the verified collateral list.
              </p>
            )}
          </GlassCard>
        )}

        <p className="mt-8 text-xs text-muted">
          Wallet: {address ?? "\u2014"}. Always confirm live Aave reserve status before supplying. This app never holds your keys.
        </p>
      </div>
    </>
  );
}
