// app/stocks-earn/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useAccount, useChainId, useWriteContract } from "wagmi";
import { Coins, Wallet, Layers, Building2, Package, Percent, ArrowDownToLine, Banknote, Shield } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatCard } from "@/components/ui/StatCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import type { DividendEvent } from "@/lib/stocks-earn/types";
import { isAaveCollateralCandidate } from "@/lib/stocks-earn/asset-compatibility";
import { AAVE_SPOKE, USDC, prepareApprove } from "@/lib/stocks-earn/aave-adapter";
import { base } from "wagmi/chains";

interface CatalogItem {
  symbol: string;
  name: string;
  address: string;
  multiplier?: number;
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

  const collateralCount = catalog.filter((a) => isAaveCollateralCandidate(a.symbol)).length;
  const onBase = chainId === base.id;

  async function handleApproveUsdc() {
    if (!address || !onBase) return;
    setTxStatus("Approving USDC…");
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

      {tab === "overview" && (
        <>
          <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={Coins} label="Eligible collateral (Aave)" value={loading ? "—" : String(collateralCount)} loading={loading} />
            <StatCard icon={Layers} label="Catalog size" value={loading ? "—" : String(catalog.length)} loading={loading} />
            <StatCard icon={Wallet} label="Wallet" value={isConnected ? "Connected" : "Not connected"} />
            <StatCard icon={Building2} label="Protocol" value="Aave V4 + Morpho" />
          </div>
          <GlassCard className="p-6">
            <h2 className="mb-4 text-lg font-medium text-white">Supported Assets</h2>
            {loading ? (
              <Skeleton className="h-32" />
            ) : catalog.length === 0 ? (
              <EmptyState icon={Package} title="No assets loaded" description="Could not fetch the live Coinbase tokenized stocks catalog." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-muted">
                      <th className="py-2">Symbol</th>
                      <th>Name</th>
                      <th>Aave collateral</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catalog.slice(0, 40).map((asset) => {
                      const eligible = isAaveCollateralCandidate(asset.symbol);
                      return (
                        <tr key={asset.address} className="border-b border-white/5">
                          <td className="py-3 font-medium text-white">{asset.symbol}</td>
                          <td className="text-muted">{asset.name}</td>
                          <td>{eligible ? "Yes" : "No"}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => loadDividends(asset.symbol)}
                              className="text-primary hover:underline"
                            >
                              Dividends
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>
        </>
      )}

      {tab === "earn" && (
        <GlassCard className="p-6">
          <h2 className="mb-2 text-lg font-medium text-white">Supply as Collateral</h2>
          <p className="mb-4 text-sm text-muted">
            Stocks are collateral-only on Aave V4 Equities Hub. Supply eligible B20 tokens, then borrow USDC against them.
          </p>
          {!isConnected || !onBase ? (
            <EmptyState icon={Shield} title="Wallet required" description="Connect on Base to supply collateral." />
          ) : (
            <div className="space-y-3">
              <p className="text-sm">Select an eligible asset from Overview, then approve and supply.</p>
              <button
                type="button"
                onClick={handleApproveUsdc}
                disabled={isPending}
                className="btn-primary px-4 py-2 text-sm"
              >
                {isPending ? "Signing…" : "Approve USDC (for repay later)"}
              </button>
              <p className="text-xs text-muted">Full supply flow requires live reserveId from the spoke. Actions stay disabled until confirmed on-chain.</p>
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
        Wallet: {address ?? "—"}. Always confirm live Aave reserve status before supplying. This app never holds your keys.
      </p>
    </div>
  );
}
