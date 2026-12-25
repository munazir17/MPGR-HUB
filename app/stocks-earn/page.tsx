// app/stocks-earn/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useAccount, useChainId, useWriteContract, useReadContract } from "wagmi";
import { Coins, Wallet, Layers, Percent, ArrowDownToLine, Banknote, Shield, ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { GlassCard } from "@/components/ui/GlassCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { StocksEarnMarkets } from "@/components/features/stocks-earn/StocksEarnMarkets";
import type { DividendEvent } from "@/lib/stocks-earn/types";
import {
  AAVE_SPOKE,
  AAVE_HUB,
  USDC,
  prepareApprove,
  prepareSupply,
  prepareWithdraw,
  prepareBorrow,
  aaveHubAbi,
  aaveSpokeAbi,
  erc20Abi,
} from "@/lib/stocks-earn/aave-adapter";
import { base } from "wagmi/chains";
import { formatUnits, parseUnits } from "viem";
import type { Address } from "viem";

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
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [borrowAmount, setBorrowAmount] = useState("");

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
    setTxStatus(null);
    setSupplyAmount("");
  }

  const selectedAsset = catalog.find((asset) => asset.symbol === supplyIntent);
  const tokenAddress = selectedAsset?.address as Address | undefined;
  const tokenDecimals = selectedAsset?.decimals ?? 18;

  const { data: balanceData } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!tokenAddress && !!address && onBase },
  });

  const balanceFormatted = balanceData ? formatUnits(balanceData as bigint, tokenDecimals) : "0";

  const { data: assetIdData } = useReadContract({
    address: AAVE_HUB,
    abi: aaveHubAbi,
    functionName: "getAssetId",
    args: tokenAddress ? [tokenAddress] : undefined,
    query: { enabled: !!tokenAddress && onBase },
  });

  const assetId = assetIdData as bigint | undefined;

  const { data: reserveIdData } = useReadContract({
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "getReserveId",
    args: assetId !== undefined ? [AAVE_HUB, assetId] : undefined,
    query: { enabled: assetId !== undefined && onBase },
  });

  const reserveId = reserveIdData as bigint | undefined;

  // User account data (health factor, collateral, debt)
  const { data: accountData } = useReadContract({
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "getUserAccountData",
    args: address ? [address] : undefined,
    query: { enabled: !!address && onBase },
  });

  const healthFactor = accountData ? Number(accountData[2]) / 1e18 : null;
  const activeCollateralCount = accountData ? Number(accountData[5]) : 0;
  const borrowCount = accountData ? Number(accountData[6]) : 0;

  async function handleSupply() {
    if (!address || !onBase || !tokenAddress || !supplyAmount || !reserveId) {
      setTxStatus("Missing data or not ready. Ensure wallet is connected on Base and amount is valid.");
      return;
    }
    const amountNum = Number(supplyAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setTxStatus("Enter a valid amount.");
      return;
    }
    const amount = parseUnits(supplyAmount, tokenDecimals);

    setTxStatus("Checking allowance and preparing supply…");

    try {
      await writeContractAsync(prepareApprove(tokenAddress, AAVE_SPOKE, 2n ** 256n - 1n));
      setTxStatus("Approval submitted. Confirm in wallet, then supply will proceed.");

      await writeContractAsync(prepareSupply(reserveId, amount, address));
      setTxStatus(`Supply of ${supplyAmount} ${supplyIntent} submitted. Confirm in your wallet.`);

      if (selectedAsset?.navPrice) {
        const usd = amountNum * selectedAsset.navPrice;
        if (usd > 0 && usd <= 10_000_000) {
          fetch("/api/stocks-earn/volume", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usd, type: "supply", symbol: supplyIntent }),
          }).catch(() => {});
        }
      }
      setSupplyAmount("");
    } catch (err) {
      setTxStatus("Transaction cancelled or failed. Please try again.");
    }
  }

  async function handleWithdraw() {
    if (!address || !onBase || !reserveId || !withdrawAmount) {
      setTxStatus("Missing data for withdraw.");
      return;
    }
    const amountNum = Number(withdrawAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setTxStatus("Enter a valid withdraw amount.");
      return;
    }
    const amount = parseUnits(withdrawAmount, tokenDecimals);
    setTxStatus("Preparing withdraw…");
    try {
      await writeContractAsync(prepareWithdraw(reserveId, amount, address));
      setTxStatus(`Withdraw of ${withdrawAmount} ${supplyIntent} submitted.`);
      setWithdrawAmount("");
    } catch {
      setTxStatus("Withdraw cancelled or failed.");
    }
  }

  async function handleBorrow() {
    if (!address || !onBase || !borrowAmount) {
      setTxStatus("Missing data for borrow.");
      return;
    }
    setTxStatus("Borrow UI ready. Resolve USDC reserveId and call prepareBorrow once wired.");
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
        <header className="mb-6 flex items-center gap-3">
          {tab !== "overview" && (
            <button
              type="button"
              onClick={() => setTab("overview")}
              className="rounded-lg p-1.5 text-muted hover:bg-white/10 hover:text-white"
              aria-label="Back to overview"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">Stocks Earn</h1>
            <p className="mt-2 text-muted">
              Supply eligible tokenized stocks as collateral and borrow USDC on Aave V4 Equities Hub. All actions are signed by your wallet.
            </p>
          </div>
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
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-medium text-white">Supply as Collateral</h2>
            </div>
            <p className="mb-4 text-sm text-muted">
              Stocks are collateral-only on Aave V4 Equities Hub. Approve and supply your B20 tokens to use them as collateral for USDC borrowing.
            </p>
            {supplyIntent && (
              <p className="mb-3 text-sm text-primary">Selected: {supplyIntent}</p>
            )}
            {!isConnected || !onBase ? (
              <EmptyState icon={Shield} title="Wallet required" description="Connect on Base to supply collateral." />
            ) : !selectedAsset ? (
              <EmptyState icon={ArrowDownToLine} title="Select an asset" description="Choose a stock from the Overview tab to supply." />
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
                  <p className="text-muted">Wallet balance</p>
                  <p className="mt-1 font-medium text-white">
                    {Number(balanceFormatted).toLocaleString(undefined, { maximumFractionDigits: 6 })} {supplyIntent}
                  </p>
                </div>
                <label className="block text-sm text-muted">
                  Amount to supply
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={supplyAmount}
                    onChange={(e) => setSupplyAmount(e.target.value)}
                    placeholder="0.0"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSupply}
                  disabled={isPending || !reserveId}
                  className="btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
                >
                  {isPending ? "Confirm in wallet…" : "Supply as Collateral"}
                </button>
                {!reserveId && (
                  <p className="text-xs text-amber-200">Resolving reserve on Aave… please wait.</p>
                )}
                <p className="text-xs text-muted">
                  You will approve the token then supply. Confirm both transactions in your wallet. This app never holds your keys.
                </p>
              </div>
            )}
          </GlassCard>
        )}

        {tab === "borrow" && (
          <GlassCard className="p-6">
            <h2 className="mb-2 text-lg font-medium text-white">Borrow USDC</h2>
            <p className="mb-4 text-sm text-muted">
              Only USDC is borrowable against your stock collateral.
            </p>
            {!isConnected || !onBase ? (
              <EmptyState icon={Banknote} title="Connect to borrow" description="Switch to Base and connect your wallet." />
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
                  <p className="text-muted">Health Factor</p>
                  <p className="mt-1 font-medium text-white">{healthFactor ? healthFactor.toFixed(2) : "—"}</p>
                  <p className="text-xs text-muted mt-1">Active collateral positions: {activeCollateralCount}</p>
                </div>
                <label className="block text-sm text-muted">
                  Amount of USDC to borrow
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={borrowAmount}
                    onChange={(e) => setBorrowAmount(e.target.value)}
                    placeholder="0.0"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleBorrow}
                  disabled={isPending}
                  className="btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
                >
                  {isPending ? "Confirm in wallet…" : "Borrow USDC"}
                </button>
                <p className="text-xs text-muted">
                  Borrowing is enabled once you have supplied collateral and the position is confirmed on-chain.
                </p>
              </div>
            )}
          </GlassCard>
        )}

        {tab === "dividends" && (
          <GlassCard className="p-6">
            <h2 className="mb-4 text-lg font-medium text-white">
              Dividend history {selectedSymbol ? `— ${selectedSymbol}` : ""}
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
                      {d.ratePerShare ? ` · Rate: $${d.ratePerShare}` : ""}
                      {d.multiplierAfter && d.multiplierBefore
                        ? ` · Multiplier ${d.multiplierBefore} → ${d.multiplierAfter}`
                        : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        )}

        {tab === "portfolio" && (
          <GlassCard className="p-6 space-y-4">
            <h2 className="mb-2 text-lg font-medium text-white">Your Positions</h2>
            {!isConnected || !onBase ? (
              <EmptyState icon={Wallet} title="Connect wallet" description="Positions load from the Aave spoke once connected on Base." />
            ) : !accountData ? (
              <p className="text-sm text-muted">Loading account data from Aave Spoke…</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted">Health Factor</p>
                    <p className={`text-xl font-semibold ${healthFactor && healthFactor < 1.2 ? "text-amber-300" : "text-good"}`}>
                      {healthFactor && Number.isFinite(healthFactor) ? healthFactor.toFixed(2) : "∞"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Collateral Positions</p>
                    <p className="text-xl font-semibold text-white">{activeCollateralCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Borrow Positions</p>
                    <p className="text-xl font-semibold text-white">{borrowCount}</p>
                  </div>
                </div>
                {activeCollateralCount === 0 ? (
                  <p className="text-sm text-muted">No collateral supplied yet. Use the Earn tab to supply tokenized stocks.</p>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-muted">Select an asset from Overview → Earn to withdraw from a position.</p>
                    {supplyIntent && reserveId && (
                      <div className="rounded-lg border border-white/10 bg-white/5 p-3">
                        <p className="text-sm text-primary mb-2">Withdraw {supplyIntent}</p>
                        <label className="block text-sm text-muted">
                          Amount to withdraw
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={withdrawAmount}
                            onChange={(e) => setWithdrawAmount(e.target.value)}
                            placeholder="0.0"
                            className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handleWithdraw}
                          disabled={isPending}
                          className="btn-primary mt-3 w-full px-4 py-2 text-sm disabled:opacity-50"
                        >
                          {isPending ? "Confirm…" : "Withdraw"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </GlassCard>
        )}

        <p className="mt-8 text-xs text-muted">
          Wallet: {address ?? "—"}. Always confirm live Aave reserve status before supplying. This app never holds your keys.
        </p>
      </div>
    </>
  );
}
