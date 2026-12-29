// components/features/stocks-earn/StocksEarnMarkets.tsx
"use client";

import Link from "next/link";
import { ArrowDownToLine, Banknote, TrendingUp, ArrowUpFromLine } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { AAVE_MARKETS_SNAPSHOT, AAVE_TOTAL_SUPPLIED, AAVE_TOTAL_BORROWED } from "@/lib/stocks-earn/aave-markets";

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatApy(n: number | null): string {
  if (n === null) return "\u2014";
  return `${n.toFixed(2)}%`;
}

interface PersonalPosition {
  symbol: string;
  amount: string;
  valueUsd: number | null;
}

interface StocksEarnMarketsProps {
  onSupply?: (symbol: string) => void;
  onWithdraw?: (symbol: string) => void;
  personalPositions?: PersonalPosition[];
  positionsLoading?: boolean;
  isConnected?: boolean;
}

export function StocksEarnMarkets({
  onSupply,
  onWithdraw,
  personalPositions = [],
  positionsLoading = false,
  isConnected = false,
}: StocksEarnMarketsProps) {
  const personalBySymbol = new Map(personalPositions.map((position) => [position.symbol, position]));
  const stocks = AAVE_MARKETS_SNAPSHOT.filter((a) => a.isCollateral);
  const usdc = AAVE_MARKETS_SNAPSHOT.find((a) => a.symbol === "USDC");

  return (
    <section className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-primary">Powered by Aave V4</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white md:text-3xl">
            Supply Stocks. Borrow USDC.
          </h2>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Eligible Coinbase tokenized stocks on Base as collateral. Stocks are collateral-only. Only USDC is borrowable.
          </p>
        </div>
        {!onSupply && (
          <Link
            href="/stocks-earn"
            className="inline-flex items-items gap-1.5 rounded-full bg-primary/15 px-4 py-2 text-sm font-medium text-primary hover:bg-primary/25"
          >
            Open full market <TrendingUp className="h-4 w-4" />
          </Link>
        )}
      </div>

      {isConnected && (
        <GlassCard className="mb-6 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-semibold text-white">Your supplied stocks</h3>
            <span className="text-xs text-muted">Personal on-chain positions</span>
          </div>
          {positionsLoading ? (
            <p className="text-sm text-muted">Loading your Aave positions…</p>
          ) : personalPositions.length === 0 ? (
            <p className="text-sm text-muted">No supplied stock positions found for this wallet yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {personalPositions.map((position) => (
                <div key={position.symbol} className="rounded-lg border border-white/10 bg-white/5 p-3">
                  <p className="text-sm font-semibold text-white">{position.symbol}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-white">
                    {Number(position.amount).toLocaleString(undefined, { maximumFractionDigits: 6 })} {position.symbol}
                  </p>
                  <p className="text-xs text-muted">
                    {position.valueUsd === null ? "USD value unavailable" : `≈ ${position.valueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                  </p>
                  {onWithdraw && (
                    <button
                      type="button"
                      onClick={() => onWithdraw(position.symbol)}
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 py-1.5 text-xs font-medium text-primary hover:bg-white/5"
                    >
                      <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <GlassCard className="p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Market Total Supplied</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{formatUsd(AAVE_TOTAL_SUPPLIED)}</p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Market Total Borrowed</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{formatUsd(AAVE_TOTAL_BORROWED)}</p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Collateral Assets</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{stocks.length}</p>
        </GlassCard>
      </div>

      {usdc && (
        <GlassCard className="mb-6 p-5 md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/15 text-blue-400">
                <Banknote className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-white">{usdc.symbol}</p>
                <p className="text-sm text-muted">{usdc.name}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted">Supplied</p>
                <p className="font-medium tabular-nums text-white">{formatUsd(usdc.totalSuppliedUsd)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Supply APY</p>
                <p className="font-medium text-good">{formatApy(usdc.supplyApy)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Borrowed</p>
                <p className="font-medium tabular-nums text-white">{formatUsd(usdc.totalBorrowedUsd)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Borrow APY</p>
                <p className="font-medium text-amber-300">{formatApy(usdc.borrowApy)}</p>
              </div>
            </div>
          </div>
        </GlassCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {stocks.map((asset) => {
          const hasPosition = personalBySymbol.has(asset.symbol);
          return (
            <GlassCard key={asset.symbol} className="group p-4 transition-all hover:border-primary/30">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-white">{asset.symbol}</p>
                  <p className="text-xs text-muted line-clamp-1">{asset.name}</p>
                </div>
                <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-muted">Collateral</span>
              </div>

              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Supplied</span>
                  <span className="font-medium tabular-nums text-white">{formatUsd(asset.totalSuppliedUsd)}</span>
                </div>
                {hasPosition && (
                  <div className="flex justify-between">
                    <span className="text-muted">You supplied</span>
                    <span className="font-medium tabular-nums text-primary">
                      {Number(personalBySymbol.get(asset.symbol)?.amount ?? 0).toLocaleString(undefined, { maximumFractionDigits: 6 })} {asset.symbol}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted">Supply APY</span>
                  <span className="tabular-nums text-white">0.00%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Collateral Factor</span>
                  <span className="tabular-nums text-white">
                    {asset.collateralFactor ? `${(asset.collateralFactor * 100).toFixed(0)}%` : "\u2014"}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                {onSupply ? (
                  <button
                    type="button"
                    onClick={() => onSupply(asset.symbol)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary/15 py-2 text-xs font-medium text-primary hover:bg-primary/25"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" /> Supply
                  </button>
                ) : (
                  <Link
                    href="/stocks-earn"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary/15 py-2 text-xs font-medium text-primary hover:bg-primary/25"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" /> Supply
                  </Link>
                )}
                {hasPosition && onWithdraw ? (
                  <button
                    type="button"
                    onClick={() => onWithdraw(asset.symbol)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 py-2 text-xs font-medium text-primary hover:bg-white/5"
                  >
                    <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="flex flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg bg-white/5 py-2 text-xs text-muted/60"
                    title="Stocks are collateral-only. Borrow USDC from the Borrow tab."
                  >
                    <Banknote className="h-3.5 w-3.5" /> Borrow
                  </button>
                )}
              </div>
            </GlassCard>
          );
        })}
      </div>

      <p className="mt-6 text-center text-[11px] leading-relaxed text-muted/70">
        Powered by Aave V4 Equities Hub on Base. Data is a market snapshot. Stocks are collateral-only and cannot be borrowed.
        Not financial advice. Availability depends on your jurisdiction. Always confirm live status on-chain before supplying.
      </p>
    </section>
  );
}
