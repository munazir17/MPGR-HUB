// app/stocks-earn/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { Coins, Wallet, Layers, Building2, Package, Percent } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatCard } from "@/components/ui/StatCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import type { DividendEvent } from "@/lib/stocks-earn/types";
import { isAaveCollateralCandidate } from "@/lib/stocks-earn/asset-compatibility";

interface CatalogItem {
  symbol: string;
  name: string;
  address: string;
  multiplier?: number;
}

export default function StocksEarnPage() {
  const { address, isConnected } = useAccount();
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dividends, setDividends] = useState<DividendEvent[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);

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
    const res = await fetch(`/api/stocks-earn/dividends?symbol=${symbol}`);
    if (res.ok) {
      const data = (await res.json()) as { events: DividendEvent[] };
      setDividends(data.events ?? []);
    } else {
      setDividends([]);
    }
  }

  const collateralCount = catalog.filter((a) =>
    isAaveCollateralCandidate(a.symbol),
  ).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-white">
          Stocks Earn
        </h1>
        <p className="mt-2 text-muted">
          Earn lending yield, borrow USDC against eligible tokenized stocks on
          Aave V4, and track issuer-reinvested dividends. All data is live.
        </p>
      </header>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Coins}
          label="Eligible collateral (Aave)"
          value={loading ? "—" : String(collateralCount)}
          loading={loading}
        />
        <StatCard
          icon={Layers}
          label="Catalog size"
          value={loading ? "—" : String(catalog.length)}
          loading={loading}
        />
        <StatCard
          icon={Wallet}
          label="Wallet"
          value={isConnected ? "Connected" : "Not connected"}
        />
        <StatCard icon={Building2} label="Protocol" value="Aave V4 + Morpho" />
      </div>

      <GlassCard className="mb-8 p-6">
        <h2 className="mb-4 text-lg font-medium text-white">Supported Assets</h2>
        {loading ? (
          <Skeleton className="h-32" />
        ) : catalog.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No assets loaded"
            description="Could not fetch the live Coinbase tokenized stocks catalog."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-muted">
                  <th className="py-2">Symbol</th>
                  <th>Name</th>
                  <th>Aave collateral</th>
                  <th>Borrowable</th>
                  <th></th>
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
                      <td>No (collateral-only)</td>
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

      {selectedSymbol && (
        <GlassCard className="p-6">
          <h2 className="mb-4 text-lg font-medium text-white">
            Dividend history — {selectedSymbol}
          </h2>
          <p className="mb-4 text-sm text-muted">
            Dividends are automatically reinvested by the issuer via the B20
            multiplier. No separate cash claim or second reinvestment is
            performed by this app.
          </p>
          {dividends.length === 0 ? (
            <EmptyState
              icon={Percent}
              title="No dividend events found"
              description="Or none applied yet."
            />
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

      <p className="mt-8 text-xs text-muted">
        Wallet: {address ?? "—"}. Collateral eligibility is a verified snapshot.
        Always confirm the live Aave reserve before supplying. Liquidation risk
        applies when health factor drops below 1.
      </p>
    </div>
  );
}
