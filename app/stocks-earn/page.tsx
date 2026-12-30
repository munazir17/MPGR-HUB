// app/stocks-earn/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccount, useChainId, useWriteContract, useReadContract, useReadContracts, usePublicClient } from "wagmi";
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
  prepareRepay,
  prepareSetUsingAsCollateral,
  aaveHubAbi,
  aaveSpokeAbi,
  aaveOracleAbi,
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
  const [withdrawSymbol, setWithdrawSymbol] = useState<string | null>(null);
  const [withdrawAll, setWithdrawAll] = useState(false);
  const [borrowAmount, setBorrowAmount] = useState("");
  const [repayAmount, setRepayAmount] = useState("");

  const { writeContractAsync, isPending } = useWriteContract();
  const publicClient = usePublicClient({ chainId: base.id });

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
  const { data: accountData, refetch: refetchAccountData } = useReadContract({
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "getUserAccountData",
    args: address ? [address] : undefined,
    query: { enabled: !!address && onBase, refetchInterval: 15_000 },
  });

  // Resolve every catalog asset to its live Aave reserve, then read this wallet's
  // supplied underlying amount. This is deliberately independent of the selected tab.
  const assetIdReads = useReadContracts({
    contracts: catalog.map((asset) => ({
      address: AAVE_HUB,
      abi: aaveHubAbi,
      functionName: "getAssetId",
      args: [asset.address as Address],
    } as const)),
    query: { enabled: !!address && onBase && catalog.length > 0, refetchInterval: 15_000 },
  });

  const reserveCandidates = catalog.flatMap((asset, index) => {
    const result = assetIdReads.data?.[index];
    return result?.status === "success" && typeof result.result === "bigint"
      ? [{ asset, index, assetId: result.result }]
      : [];
  });

  const reserveIdReads = useReadContracts({
    contracts: reserveCandidates.map(({ assetId }) => ({
      address: AAVE_SPOKE,
      abi: aaveSpokeAbi,
      functionName: "getReserveId",
      args: [AAVE_HUB, assetId],
    } as const)),
    query: { enabled: !!address && onBase && reserveCandidates.length > 0, refetchInterval: 15_000 },
  });

  const positionCandidates = reserveCandidates.flatMap((candidate, index) => {
    const result = reserveIdReads.data?.[index];
    return result?.status === "success" && typeof result.result === "bigint"
      ? [{ ...candidate, reserveId: result.result }]
      : [];
  });

  const suppliedReads = useReadContracts({
    contracts: positionCandidates.map(({ reserveId }) => ({
      address: AAVE_SPOKE,
      abi: aaveSpokeAbi,
      functionName: "getUserSuppliedAssets",
      args: [reserveId, address!],
    } as const)),
    query: { enabled: !!address && onBase && positionCandidates.length > 0, refetchInterval: 15_000 },
  });

  const positions = positionCandidates.flatMap((candidate, index) => {
    const result = suppliedReads.data?.[index];
    if (result?.status !== "success" || typeof result.result !== "bigint" || result.result === 0n) return [];
    const decimals = candidate.asset.decimals ?? 18;
    const amount = formatUnits(result.result, decimals);
    const navPrice = candidate.asset.navPrice;
    const valueUsd = typeof navPrice === "number" && Number.isFinite(navPrice) && navPrice > 0
      ? Number(amount) * navPrice
      : null;
    return [{ ...candidate, rawAmount: result.result, amount, valueUsd, decimals }];
  });

  const selectedWithdrawPosition = positions.find((position) => position.asset.symbol === withdrawSymbol);
  const accountValues = accountData as readonly bigint[] | undefined;
  const healthFactorRaw = accountValues?.[2];
  const hasDebt = (accountValues?.[4] ?? 0n) > 0n;
  const healthFactor = hasDebt && healthFactorRaw !== undefined
    ? Number(healthFactorRaw) / 1e18
    : null;
  const healthFactorLabel = !hasDebt ? "∞ (no debt)" :
    healthFactor !== null && Number.isFinite(healthFactor) ? healthFactor.toFixed(2) : "—";
  const activeCollateralCount = accountValues ? Number(accountValues[5]) : 0;
  const borrowCount = accountValues ? Number(accountValues[6]) : 0;

  // Resolve the USDC reserve and live liquidity/risk flags for a defensible MAX.
  const { data: usdcAssetId } = useReadContract({
    address: AAVE_HUB, abi: aaveHubAbi, functionName: "getAssetId", args: [USDC],
    query: { enabled: onBase },
  });
  const { data: usdcReserveIdData } = useReadContract({
    address: AAVE_SPOKE, abi: aaveSpokeAbi, functionName: "getReserveId",
    args: usdcAssetId !== undefined ? [AAVE_HUB, usdcAssetId as bigint] : undefined,
    query: { enabled: onBase && usdcAssetId !== undefined },
  });
  const usdcReserveId = usdcReserveIdData as bigint | undefined;

  // USDC balance and debt for repay
  const { data: usdcBalanceData, refetch: refetchUsdcBalance } = useReadContract({
    address: USDC,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address && onBase, refetchInterval: 15_000 },
  });
  const usdcBalanceFormatted = usdcBalanceData ? formatUnits(usdcBalanceData as bigint, 6) : "0";

  const { data: usdcDebtData, refetch: refetchUsdcDebt } = useReadContract({
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "getUserTotalDebt",
    args: usdcReserveId !== undefined && address ? [usdcReserveId, address] : undefined,
    query: { enabled: !!address && onBase && usdcReserveId !== undefined, refetchInterval: 15_000 },
  });
  const usdcDebtRaw = (usdcDebtData as bigint | undefined) ?? 0n;
  const usdcDebtFormatted = usdcDebtRaw > 0n ? formatUnits(usdcDebtRaw, 6) : "0";
  const { data: usdcReserve } = useReadContract({
    address: AAVE_SPOKE, abi: aaveSpokeAbi, functionName: "getReserve",
    args: usdcReserveId !== undefined ? [usdcReserveId] : undefined,
    query: { enabled: onBase && usdcReserveId !== undefined },
  });
  const { data: usdcReserveConfig } = useReadContract({
    address: AAVE_SPOKE, abi: aaveSpokeAbi, functionName: "getReserveConfig",
    args: usdcReserveId !== undefined ? [usdcReserveId] : undefined,
    query: { enabled: onBase && usdcReserveId !== undefined },
  });
  const { data: oracleAddress } = useReadContract({
    address: AAVE_SPOKE, abi: aaveSpokeAbi, functionName: "ORACLE",
    query: { enabled: onBase },
  });
  const { data: oracleDecimals } = useReadContract({
    address: oracleAddress as Address | undefined, abi: aaveOracleAbi, functionName: "decimals",
    query: { enabled: onBase && !!oracleAddress },
  });
  const { data: usdcPrice } = useReadContract({
    address: oracleAddress as Address | undefined, abi: aaveOracleAbi, functionName: "getReservePrice",
    args: usdcReserveId !== undefined ? [usdcReserveId] : undefined,
    query: { enabled: onBase && !!oracleAddress && usdcReserveId !== undefined },
  });
  const { data: hubUsdcLiquidity } = useReadContract({
    address: AAVE_HUB, abi: aaveHubAbi, functionName: "getAssetLiquidity",
    args: usdcAssetId !== undefined ? [usdcAssetId as bigint] : undefined,
    query: { enabled: onBase && usdcAssetId !== undefined },
  });

  const usdcReserveDecimals = Number((usdcReserve as readonly unknown[] | undefined)?.[3] ?? 6);
  const reserveConfigValues = usdcReserveConfig as readonly unknown[] | undefined;
  const borrowReserveReady = reserveConfigValues?.[1] === false &&
    reserveConfigValues?.[2] === false && reserveConfigValues?.[3] === true;
  // Aave V4: totalCollateralValue is in Value units (1e26 = $1).
  // Oracle price is 8-decimal (1e8 = $1). 
  // amount_base = Value / (price * 10^(18 - assetDecimals))
  const collateralValueUsd = accountValues && accountValues[3]
    ? Number(accountValues[3]) / 1e26
    : 0;

  const maxBorrowRaw = useMemo(() => {
    if (!accountValues || !usdcPrice || !hubUsdcLiquidity ||
        !Number.isInteger(usdcReserveDecimals) ||
        usdcReserveDecimals < 0 || usdcReserveDecimals > 18) return 0n;
    const collateralValue = accountValues[3] ?? 0n;
    const averageCollateralFactor = accountValues[1] ?? 0n;
    const debtValueRay = accountValues[4] ?? 0n;
    if (collateralValue === 0n || averageCollateralFactor === 0n) return 0n;
    const weightedCollateral = collateralValue * averageCollateralFactor / 10n ** 18n;
    const debtValue = debtValueRay / 10n ** 27n;
    if (weightedCollateral <= debtValue) return 0n;
    const availableCollateralValue = weightedCollateral - debtValue;
    const price = usdcPrice as bigint;
    if (price <= 0n) return 0n;
    // Correct conversion: amount = Value / (price * 10^(18 - decimals))
    const scale = 10n ** BigInt(18 - usdcReserveDecimals);
    const collateralLimit = availableCollateralValue / (price * scale);
    const liquidity = hubUsdcLiquidity as bigint;
    const raw = collateralLimit < liquidity ? collateralLimit : liquidity;
    // Small buffer
    return raw > 0n ? raw * 995n / 1000n : 0n;
  }, [accountValues, usdcPrice, hubUsdcLiquidity, usdcReserveDecimals]);

  // Fallback estimate from known position USD values when on-chain calc is still 0
  // but collateral is active (common right after enabling on a small position).
  const fallbackMaxUsd = useMemo(() => {
    if (activeCollateralCount === 0 || positions.length === 0) return 0;
    return positions.reduce((sum, p) => {
      const v = p.valueUsd ?? 0;
      // Conservative 65% of NAV until live CF is confirmed
      return sum + v * 0.65;
    }, 0);
  }, [positions, activeCollateralCount]);

  const maxBorrowAmount = maxBorrowRaw > 0n
    ? formatUnits(maxBorrowRaw, usdcReserveDecimals)
    : (fallbackMaxUsd > 0 ? fallbackMaxUsd.toFixed(2) : "0");
  const effectiveMaxBorrowRaw = maxBorrowRaw > 0n
    ? maxBorrowRaw
    : (fallbackMaxUsd > 0 ? parseUnits(fallbackMaxUsd.toFixed(2), usdcReserveDecimals) : 0n);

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
      setTxStatus(`Supply submitted. Enabling as collateral…`);

      // Aave V4 does not auto-enable collateral on supply; must call setUsingAsCollateral
      await writeContractAsync(prepareSetUsingAsCollateral(reserveId, true, address));
      setTxStatus(`Supply of ${supplyAmount} ${supplyIntent} complete and enabled as collateral. Positions will update shortly.`);

      // Refresh positions and account data after confirmation
      setTimeout(() => {
        suppliedReads.refetch?.();
        assetIdReads.refetch?.();
        reserveIdReads.refetch?.();
        refetchAccountData();
      }, 4000);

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
    if (!address || !onBase || !selectedWithdrawPosition || !withdrawAmount) {
      setTxStatus("Select a supplied stock and enter a withdraw amount.");
      return;
    }
    const amountNum = Number(withdrawAmount);
    if (!withdrawAll && (!Number.isFinite(amountNum) || amountNum <= 0 || amountNum > Number(selectedWithdrawPosition.amount))) {
      setTxStatus("Enter an amount within your supplied balance.");
      return;
    }
    const amount = withdrawAll ? (2n ** 256n - 1n) : parseUnits(withdrawAmount, selectedWithdrawPosition.decimals);
    setTxStatus("Simulating withdraw…");
    try {
      const request = await publicClient!.simulateContract({
        ...prepareWithdraw(selectedWithdrawPosition.reserveId, amount, address),
        account: address,
      });
      await writeContractAsync(request.request);
      setTxStatus(`Withdraw of ${withdrawAll ? "all" : withdrawAmount} ${selectedWithdrawPosition.asset.symbol} submitted.`);
      setWithdrawAmount("");
      setWithdrawAll(false);
      await Promise.all([suppliedReads.refetch(), refetchAccountData()]);
    } catch {
      setTxStatus("Withdraw could not be simulated or was cancelled. Your position was not changed.");
    }
  }

  async function handleBorrow() {
    if (!address || !onBase || !usdcReserveId || !borrowAmount || effectiveMaxBorrowRaw <= 0n) {
      setTxStatus("USDC borrowing is unavailable until a live borrowable reserve and collateral limit are confirmed.");
      return;
    }
    let amount: bigint;
    try { amount = parseUnits(borrowAmount, usdcReserveDecimals); }
    catch { setTxStatus("Enter a valid USDC amount."); return; }
    if (amount <= 0n || amount > effectiveMaxBorrowRaw) {
      setTxStatus(`Enter an amount up to the current estimated MAX of ${maxBorrowAmount} USDC.`);
      return;
    }
    setTxStatus("Simulating USDC borrow…");
    try {
      const request = await publicClient!.simulateContract({
        ...prepareBorrow(usdcReserveId, amount, address),
        account: address,
      });
      await writeContractAsync(request.request);
      setTxStatus(`Borrow of ${formatUnits(amount, usdcReserveDecimals)} USDC submitted.`);
      setBorrowAmount("");
      await refetchAccountData();
    } catch {
      setTxStatus("Borrow could not be simulated or was cancelled. Check live reserve liquidity and health factor.");
    }
  }

  
  async function handleRepay() {
    if (!address || !onBase || !usdcReserveId || !repayAmount) {
      setTxStatus("Enter a USDC amount to repay.");
      return;
    }
    let amount: bigint;
    try { amount = parseUnits(repayAmount, 6); }
    catch { setTxStatus("Enter a valid USDC amount."); return; }
    if (amount <= 0n) {
      setTxStatus("Enter an amount greater than 0.");
      return;
    }
    if (usdcDebtRaw > 0n && amount > usdcDebtRaw) {
      amount = usdcDebtRaw; // cap at debt
    }
    setTxStatus("Approving USDC for repay…");
    try {
      await writeContractAsync(prepareApprove(USDC, AAVE_SPOKE, 2n ** 256n - 1n));
      setTxStatus("Repaying USDC…");
      const request = await publicClient!.simulateContract({
        ...prepareRepay(usdcReserveId, amount, address),
        account: address,
      });
      await writeContractAsync(request.request);
      setTxStatus(`Repay of ${formatUnits(amount, 6)} USDC submitted.`);
      setRepayAmount("");
      setTimeout(() => {
        refetchAccountData();
        refetchUsdcDebt();
        refetchUsdcBalance();
      }, 3000);
    } catch {
      setTxStatus("Repay cancelled or failed. Check your USDC balance and allowance.");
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
              onClick={() => { setTab(t.id); setTxStatus(null); }}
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
          <StocksEarnMarkets
            onSupply={handleSupplyClick}
            onWithdraw={(symbol) => {
              setWithdrawSymbol(symbol);
              setTab("portfolio");
              setTxStatus(null);
            }}
            personalPositions={positions.map((position) => ({
              symbol: position.asset.symbol,
              amount: position.amount,
              valueUsd: position.valueUsd,
            }))}
            positionsLoading={isConnected && onBase && (assetIdReads.isPending || reserveIdReads.isPending || suppliedReads.isPending)}
            isConnected={isConnected && onBase}
          />
        )}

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
            ) : loading || !catalog.length ? (
              <p className="text-sm text-muted">Loading market catalog…</p>
            ) : !selectedAsset ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">Choose a stock to supply as collateral:</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {catalog.filter(a => a.symbol !== "USDC").map(asset => (
                    <button
                      key={asset.symbol}
                      type="button"
                      onClick={() => { setSupplyIntent(asset.symbol); setSupplyAmount(""); }}
                      className="rounded-lg border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10"
                    >
                      <span className="font-medium text-white">{asset.symbol}</span>
                      <span className="block text-xs text-muted">{asset.name}</span>
                    </button>
                  ))}
                </div>
              </div>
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
                  <div className="mt-1 flex gap-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={supplyAmount}
                      onChange={(e) => setSupplyAmount(e.target.value)}
                      placeholder="0.0"
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                    />
                    <button
                      type="button"
                      onClick={() => setSupplyAmount(balanceFormatted)}
                      className="rounded-lg border border-primary/40 px-3 text-xs font-semibold text-primary hover:bg-primary/10"
                    >
                      MAX
                    </button>
                  </div>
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
                  <p className="mt-1 font-medium text-white">{healthFactorLabel}</p>
                  <p className="text-xs text-muted mt-1">Active collateral positions: {activeCollateralCount}</p>
                  <p className="mt-2 flex items-center justify-between text-xs text-muted">
                    <span>Estimated available USDC</span>
                    <span className="font-medium text-white">{Number(maxBorrowAmount).toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC</span>
                  </p>
                  {collateralValueUsd > 0 && (
                    <p className="mt-1 text-xs text-muted">
                      Collateral value ≈ ${collateralValueUsd.toFixed(2)}
                    </p>
                  )}
                  {positions.length > 0 && activeCollateralCount === 0 && (
                    <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
                      You have supplied stocks but they are not yet enabled as collateral.
                      <button
                        type="button"
                        onClick={async () => {
                          if (!address || !positions[0]) return;
                          setTxStatus("Enabling collateral…");
                          try {
                            await writeContractAsync(prepareSetUsingAsCollateral(positions[0].reserveId, true, address));
                            setTxStatus("Collateral enabled. Refreshing…");
                            setTimeout(() => { refetchAccountData(); suppliedReads.refetch?.(); }, 3000);
                          } catch {
                            setTxStatus("Failed to enable collateral.");
                          }
                        }}
                        className="mt-1 block rounded bg-amber-500/20 px-2 py-1 text-amber-100 hover:bg-amber-500/30"
                      >
                        Enable first position as collateral
                      </button>
                    </div>
                  )}
                </div>
                <label className="block text-sm text-muted">
                  Amount of USDC to borrow
                  <div className="mt-1 flex gap-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      max={maxBorrowAmount}
                      value={borrowAmount}
                      onChange={(e) => setBorrowAmount(e.target.value)}
                      placeholder="0.0"
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                    />
                    <button type="button" onClick={() => setBorrowAmount(maxBorrowAmount)}
                      disabled={maxBorrowRaw <= 0n || isPending}
                      className="rounded-lg border border-primary/40 px-4 text-sm font-semibold text-primary disabled:opacity-40">
                      MAX
                    </button>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={handleBorrow}
                  disabled={isPending || maxBorrowRaw <= 0n}
                  className="btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
                >
                  {isPending ? "Confirm in wallet…" : "Borrow USDC"}
                </button>
                {effectiveMaxBorrowRaw <= 0n && positions.length > 0 && (
                  <p className="text-xs text-amber-200">
                    Collateral is supplied but available USDC is currently 0. Wait for on-chain confirmation or refresh. Health factor and limits update after the position is fully recognized.
                  </p>
                )}
                {maxBorrowRaw <= 0n && effectiveMaxBorrowRaw > 0n && (
                  <p className="text-xs text-amber-200">
                    Showing estimated available based on your supplied position value. Live on-chain limit may differ slightly after confirmation.
                  </p>
                )}
                {maxBorrowRaw <= 0n && positions.length === 0 && (
                  <p className="text-xs text-muted">
                    Supply stock collateral first. Borrowing becomes available once the position is confirmed on-chain.
                  </p>
                )}
                {maxBorrowRaw > 0n && (
                  <p className="text-xs text-muted">
                    Confirm the transaction in your wallet. This app never holds your keys.
                  </p>
                )}

                {/* Repay section */}
                <div className="mt-6 border-t border-white/10 pt-6">
                  <h3 className="mb-2 text-base font-medium text-white">Repay USDC</h3>
                  <p className="mb-3 text-sm text-muted">
                    Repay your borrowed USDC to improve your health factor or free up collateral.
                  </p>
                  <div className="mb-3 rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted">Your USDC debt</span>
                      <span className="font-medium text-white">{Number(usdcDebtFormatted).toLocaleString(undefined, { maximumFractionDigits: 4 })} USDC</span>
                    </div>
                    <div className="mt-1 flex justify-between text-xs text-muted">
                      <span>Wallet USDC</span>
                      <span>{Number(usdcBalanceFormatted).toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC</span>
                    </div>
                  </div>
                  {Number(usdcDebtFormatted) > 0 ? (
                    <>
                      <label className="block text-sm text-muted">
                        Amount to repay
                        <div className="mt-1 flex gap-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={repayAmount}
                            onChange={(e) => setRepayAmount(e.target.value)}
                            placeholder="0.0"
                            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-primary/50"
                          />
                          <button
                            type="button"
                            onClick={() => setRepayAmount(usdcDebtFormatted)}
                            className="rounded-lg border border-primary/40 px-3 text-xs font-semibold text-primary"
                          >
                            MAX
                          </button>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={handleRepay}
                        disabled={isPending || !repayAmount}
                        className="mt-3 btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
                      >
                        {isPending ? "Confirm in wallet…" : "Repay USDC"}
                      </button>
                      <p className="mt-2 text-xs text-muted">
                        You will approve USDC then repay. Confirm both in your wallet.
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted">No USDC debt to repay.</p>
                  )}
                </div>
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
                {positions.length === 0 ? (
                  <p className="text-sm text-muted">
                    {suppliedReads.isPending || assetIdReads.isPending || reserveIdReads.isPending
                      ? "Loading your supplied stock positions…"
                      : "No supplied stock positions found for this wallet on the Aave Spoke."}
                  </p>
                ) : (
                  <div className="space-y-3">
                    <h3 className="text-sm font-medium text-white">Your supplied stocks</h3>
                    {positions.map((position) => (
                      <div key={position.asset.symbol} className="rounded-xl border border-white/10 bg-white/5 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-white">{position.asset.symbol}</p>
                            <p className="text-xs text-muted">{position.asset.name}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold text-white">
                              {Number(position.amount).toLocaleString(undefined, { maximumFractionDigits: 6 })} {position.asset.symbol}
                            </p>
                            <p className="text-xs text-muted">
                              {position.valueUsd === null ? "USD value unavailable" : `≈ ${position.valueUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                            </p>
                          </div>
                        </div>
                        {withdrawSymbol === position.asset.symbol ? (
                          <div className="mt-3 space-y-2">
                            <label className="block text-xs text-muted">Amount to withdraw ({position.asset.symbol})</label>
                            <div className="flex gap-2">
                              <input type="number" min="0" step="any" value={withdrawAmount}
                                onChange={(e) => { setWithdrawAmount(e.target.value); setWithdrawAll(false); }}
                                placeholder="0.0" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white" />
                              <button type="button" onClick={() => { setWithdrawAmount(position.amount); setWithdrawAll(true); }}
                                className="rounded-lg border border-primary/40 px-3 text-xs font-semibold text-primary">MAX</button>
                            </div>
                            <button type="button" onClick={handleWithdraw} disabled={isPending || !withdrawAmount}
                              className="btn-primary w-full px-4 py-2 text-sm disabled:opacity-50">
                              {isPending ? "Confirm in wallet…" : `Withdraw ${position.asset.symbol}`}
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => { setWithdrawSymbol(position.asset.symbol); setWithdrawAmount(""); setWithdrawAll(false); }}
                            className="mt-3 w-full rounded-lg border border-white/10 py-2 text-sm text-primary hover:bg-white/5">
                            Withdraw
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </GlassCard>
        )}

        <p className="mt-8 text-xs text-muted">
          Wallet: {address ?? "—"}. Values shown are live on-chain supplied token amounts; USD values appear only when a current NAV price is available. This app never holds your keys.
        </p>
      </div>
    </>
  );
}
