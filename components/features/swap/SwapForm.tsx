"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, Settings2 } from "lucide-react";
import { useAccount } from "wagmi";
import { formatUnits } from "viem";
import { MANUAL_SWAP_TOKENS, type ManualSwapInput, type ManualSwapToken } from "@/lib/trade/manual-swap";
import { readableTokenAmount } from "@/lib/trade/trade-format";
import { assessSwapRisk } from "@/lib/swap/swap-risk";
import { parseSlippagePercent, slippagePercent, safeMaximum } from "@/lib/swap/swap-policy";
import { formatSwapUsd, useTokenUsdPrice } from "@/hooks/useTokenUsdPrice";
import { useSwapBalances, type SwapBalance } from "@/hooks/useSwapBalances";
import { useManualSwapQuote } from "@/hooks/useManualSwapQuote";
import { useSwapExecution } from "@/hooks/useSwapExecution";
import { SwapExecutionDialog } from "./SwapExecutionDialog";
import { SwapActivity } from "./SwapActivity";
import { SwapDetails } from "./SwapDetails";
import { SwapLiquidityInspection } from "./SwapLiquidityInspection";
import { TokenIcon } from "./TokenIcon";
import { TokenSelector } from "./TokenSelector";
import { SlippageSettings } from "./SlippageSettings";

const SETTINGS_KEY = "mpgr-swap-slippage-bps";

export function SwapForm() {
  const account = useAccount();
  const [input, setInput] = useState<ManualSwapInput>({ fromToken: MANUAL_SWAP_TOKENS.find(t => t.symbol === "USDC")!.address,
    toToken: MANUAL_SWAP_TOKENS.find(t => t.symbol === "ETH")!.address, amount: "", slippageBps: 100 });
  const [imports, setImports] = useState<ManualSwapToken[]>([]);
  const [selector, setSelector] = useState<"pay" | "receive" | null>(null);
  const [settings, setSettings] = useState(false);
  const tokens = useMemo(() => [...new Map([...MANUAL_SWAP_TOKENS, ...imports].map(t => [t.address.toLowerCase(), t])).values()], [imports]);
  const pay = tokens.find(t => t.address.toLowerCase() === input.fromToken.toLowerCase()) ?? MANUAL_SWAP_TOKENS[0];
  const receive = tokens.find(t => t.address.toLowerCase() === input.toToken.toLowerCase()) ?? MANUAL_SWAP_TOKENS[1];
  const { proposal, busy, error, quoteUpdated, refresh } = useManualSwapQuote(input, account.address);
  const trade = useSwapExecution(proposal, refresh);
  const balances = useSwapBalances(account.address, pay, receive, trade.snapshot.state);
  const payUsd = useTokenUsdPrice(pay.address, pay.symbol);
  const receiveUsd = useTokenUsdPrice(receive.address, receive.symbol);
  const [gas, setGas] = useState<bigint | null>(null);
  useEffect(() => {
    if (!account.address || pay.symbol !== "ETH") { setGas(null); return; }
    let cancelled = false;
    fetch("/api/swap/gas-estimate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fromToken: pay.address, toToken: receive.address, fromAmount: "1", taker: account.address }) })
      .then(r => r.ok ? r.json() as Promise<{ gas: string }> : null)
      .then(b => { if (!cancelled && b?.gas) try { setGas(BigInt(b.gas)); } catch { setGas(null); } })
      .catch(() => { if (!cancelled) setGas(null); });
    return () => { cancelled = true; };
  }, [account.address, pay.address, pay.symbol, receive.address]);
  // Pair-scoped probe of whether the sell side has a live quoted route. The result is
  // advisory only (never a reason to fabricate a quote or change the route) and is
  // discarded as soon as the pair changes so a previous pair can never colour the next.
  const sellSideKey = `${pay.address.toLowerCase()}|${receive.address.toLowerCase()}`;
  // The probe result is stored WITH the pair it describes, and the value actually
  // used below is taken from it only while the pair still matches. That makes a
  // stale result unrepresentable even for the render that precedes the effect clear.
  const [sellSideProbe, setSellSideProbe] = useState<{ key: string; value: boolean | null } | null>(null);
  const sellSideQuoted = sellSideProbe && sellSideProbe.key === sellSideKey ? sellSideProbe.value : null;
  useEffect(() => {
    let cancelled = false;
    const key = sellSideKey;
    fetch(`/api/swap/liquidity?sell=${pay.address}&buy=${receive.address}`)
      .then(r => r.ok ? r.json() as Promise<{ paths?: unknown[]; partial?: boolean }> : { paths: [] })
      .then(r => { if (!cancelled) setSellSideProbe({ key, value: !r.partial && r.paths.length > 0 ? true : null }); })
      .catch(() => { if (!cancelled) setSellSideProbe({ key, value: null }); });
    return () => { cancelled = true; };
  }, [sellSideKey, pay.address, receive.address]);
  const riskWarnings = useMemo(() => (proposal ? assessSwapRisk({ chainId: 8453, receiveAddress: receive.address, receiveVerified: receive.verified, receiveImported: !receive.verified, priceImpactBps: proposal.priceImpactBps ?? null, sellSideQuoted }) : []), [proposal, receive, sellSideQuoted]);
  const edit = (patch: Partial<ManualSwapInput>) => setInput(old => ({ ...old, ...patch }));
  const toggle = () => edit({ fromToken: input.toToken, toToken: input.fromToken, amount: "" });
  const choose = (token: ManualSwapToken) => {
    if (!tokens.some(t => t.address.toLowerCase() === token.address.toLowerCase())) setImports(old => [...old, token]);
    if (selector === "pay") edit({ fromToken: token.address, amount: "" });
    else if (selector === "receive") edit({ toToken: token.address });
    setSelector(null);
  };
  useEffect(() => {
    try { const stored = sessionStorage.getItem(SETTINGS_KEY); if (stored) { const value = parseSlippagePercent(stored); if (value !== null) setInput(old => ({ ...old, slippageBps: value })); } } catch { /* storage unavailable: keep documented default */ }
  }, []);
  const executionBusy = trade.isBusy || trade.snapshot.state === "REQUOTING";
  const parsedPay = useMemo(() => { try { return BigInt(input.amount.replace(/\./, "") + "0".repeat(Math.max(0, pay.decimals - (input.amount.split(".")[1]?.length ?? 0)))); } catch { return null; } }, [input.amount, pay.decimals]);
  const rate = proposal ? `1 ${pay.symbol} ≈ ${(Number(formatUnits(BigInt(proposal.toAmount), receive.decimals)) / Number(formatUnits(BigInt(proposal.fromAmount), pay.decimals))).toLocaleString("en-US", { maximumSignificantDigits: 6 })} ${receive.symbol}` : "";
  const notice = error ?? (trade.sessionExpired ? "Session expired. Reconnect your wallet and request a fresh quote." : null);
  const fresh = proposal && !busy && !executionBusy && !quoteUpdated;
  const extremeImpact = fresh && proposal != null && proposal.priceImpactBps != null && proposal.priceImpactBps >= 5000;
  const blocked = !account.isConnected || account.chainId !== 8453 || !fresh || extremeImpact || riskWarnings.some(w => w.level === "block");
  const insufficient = balances.pay.state === "ready" && parsedPay !== null && parsedPay > balances.pay.value;
  const applyPercent = (percent: number) => {
    if (balances.pay.state !== "ready" || executionBusy) return;
    if (pay.symbol === "ETH") {
      applyMax();
      return;
    }
    if (balances.pay.value < 400n) { setError("Balance is too small for a nonzero required fee. MAX was not applied."); return; }
    edit({ amount: readableTokenAmount(balances.pay.value.toString(), balances.pay.decimals, 6) }); return;
  };
  const applyMax = () => {
    if (balances.pay.state !== "ready" || executionBusy) return;
    if (pay.symbol === "ETH") {
      if (gas === null) { setError("Network fee estimate is unavailable. MAX was not applied."); return; }
      if (balances.pay.value <= 1n) throw new Error("Not enough ETH to reserve gas.");
      const value = safeMaximum(balances.pay.value, true, gas);
      if (!value || value < 400n) throw new Error("Not enough ETH after the buffered network-fee reserve.");
      edit({ amount: readableTokenAmount(value.toString(), balances.pay.decimals, 6) });
      return;
    }
    applyPercent(100);
  };
  const [error, setError] = useState<string | null>(null);
  const applyPercentSafe = (percent: number) => {
    setError(null);
    try { applyPercent(percent); } catch (e) { setError(e instanceof Error ? e.message : "MAX could not be applied."); }
  };
  const value = (balances.pay.value * BigInt(percent)) / 100n;
  if (value < 400n) {
    setError("Balance is too small for a nonzero required fee. MAX was not applied.");
    return;
  }
  edit({ amount: readableTokenAmount(value.toString(), balances.pay.decimals, 6) });
  const balanceText = (balance: SwapBalance) => balance.state === "ready" ? readableTokenAmount(balance.value.toString(), balance.decimals, 6)
    : balance.state === "loading" ? "…" : "—";
  const panel = (side: "pay" | "receive") => {
    const isPay = side === "pay";
    const token = isPay ? pay : receive;
    const balance = isPay ? balances.pay : balances.receive;
    const amountValue = isPay ? input.amount : (proposal && !busy ? readableTokenAmount(proposal.toAmount, receive.decimals, 6) : "");
    return <div className="rounded-3xl border border-white/10 bg-[#10151f] p-4">
      <div className="mb-3 flex items-center justify-between text-xs text-zinc-400"><span>{isPay ? "You pay" : "You receive"}</span>
        <span>Balance: {balanceText(balance)}</span></div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setSelector(side)} className="flex min-h-12 items-center gap-2 rounded-2xl bg-white/5 px-3 text-sm font-medium text-white hover:bg-white/10">
          <TokenIcon token={token} />
          <span>{token.symbol}</span>
          <span className="text-zinc-400">▾</span>
        </button>
        {isPay && <div className="flex gap-1">
          {[25, 50, 75, 100].map(p => <button key={p} type="button" onClick={() => applyPercentSafe(p)} disabled={balance.state !== "ready" || (balance.state === "ready" && balance.value < 400n) || busy || executionBusy} className="min-h-8 rounded-lg bg-white/5 px-2 text-xs text-zinc-300 hover:bg-white/10 disabled:opacity-40">{p === 100 ? "MAX" : `${p}%`}</button>)}
        </div>}
      </div>
      <input className="mt-3 w-full bg-transparent text-3xl font-semibold tabular-nums text-white outline-none placeholder:text-zinc-600" inputMode="decimal"
        value={amountValue} placeholder={isPay ? "0.00" : busy ? "Quoting…" : "—"}
        readOnly={!isPay} onChange={isPay ? e => edit({ amount: e.target.value }) : undefined} />
      {formatSwapUsd(amountValue, isPay ? payUsd : receiveUsd) && (
        <p className="text-xs font-medium text-zinc-300" data-testid={`${side}-usd`}>{formatSwapUsd(amountValue, isPay ? payUsd : receiveUsd)}</p>
      )}
    </div>;
  };
  return <>
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-lg font-semibold text-white">Swap</h2>
        <button type="button" aria-label="Slippage settings" onClick={() => setSettings(true)} className="flex min-h-11 items-center gap-2 rounded-full px-2 text-xs text-zinc-400 hover:bg-white/5"><span>{slippagePercent(input.slippageBps)}%</span><Settings2 size={17} /></button></div>
      {panel("pay")}
      <div className="relative z-[1] -my-6 flex h-0 justify-center"><button type="button" aria-label="Reverse swap direction" onClick={toggle} disabled={busy || executionBusy}
        className="relative -top-5 flex h-11 w-11 items-center justify-center rounded-2xl border-[5px] border-[#10151f] bg-[#253344] text-emerald-300 hover:bg-[#304257] disabled:opacity-40"><ArrowDownUp size={17} /></button></div>
      {panel("receive")}
      {notice && <p role="status" className="px-1 text-xs leading-relaxed text-zinc-400">{notice}</p>}
      {fresh && proposal && <div className="space-y-2 px-1 text-xs"><div className="flex flex-wrap justify-between gap-2"><span className="text-zinc-300">{rate}</span>
        <span className="text-zinc-400">Impact: {proposal.priceImpactBps == null ? "unavailable (no trusted reference price for this pair)" : `${(proposal.priceImpactBps / 100).toFixed(2)}%`}</span></div>
        {/[23]-hop/.test(proposal.providerLabel) && <p className="text-zinc-400">Routed through a liquid pool. The 0.25% Trading Fee is still taken in this swap.</p>}
        {proposal.provider === "public-router" && <p className="text-zinc-300">This route cannot collect the 0.25% Trading Fee, so it is not available.</p>}
        {proposal.needsPermit2Approval && <p className="text-zinc-400">Token approval may be required for this pay amount. Approval is not a swap.</p>}
        <p className="text-zinc-300">Minimum received: {readableTokenAmount(proposal.minToAmount, proposal.to.decimals, 6)} {proposal.to.symbol}</p>
        {proposal.risk.filter(r => r.severity !== "info" && !["executor-approval", "router-approval", "permit2-approval"].includes(r.id)).map(r => <p key={r.id} className="text-amber-200">{r.detail}</p>)}
      </div>}
      {input.slippageBps > 100 && <p className="px-1 text-xs text-amber-300">High slippage ({slippagePercent(input.slippageBps)}%). You accept a larger adverse price change.</p>}
      {fresh && proposal && riskWarnings.length > 0 && <div data-testid="swap-risk-warnings" className="space-y-1 rounded-2xl border border-amber-300/30 bg-amber-300/5 px-3 py-2">
        {riskWarnings.map(w => <p key={w.id} className={w.level === "block" ? "text-xs text-red-300" : "text-xs text-amber-200"}>{w.message}</p>)}
      </div>}
      {error && <p className="px-1 text-xs text-red-300">{error}</p>}
      <button type="button" disabled={blocked || insufficient || !proposal} onClick={() => proposal && trade.open(proposal)} className="min-h-14 w-full rounded-2xl bg-emerald-400 text-base font-semibold text-black disabled:opacity-40">
        {!account.isConnected ? "Connect wallet" : account.chainId !== 8453 ? "Switch to Base" : insufficient ? "Insufficient balance" : extremeImpact ? "Price impact too high" : riskWarnings.some(w => w.level === "block") ? "Review required" : "Review swap"}
      </button>
      <SwapActivity trade={trade} />
    </div>
    <SwapExecutionDialog trade={trade} />
    <SwapDetails />
    <SwapLiquidityInspection />
    {selector && <TokenSelector side={selector} selected={selector === "pay" ? pay.address : receive.address} onClose={() => setSelector(null)} onSelect={choose} />}
    {settings && <SlippageSettings value={input.slippageBps} onChange={bps => { edit({ slippageBps: bps }); try { sessionStorage.setItem(SETTINGS_KEY, slippagePercent(bps)); } catch { /* selected in-memory value still retained */ } }} onClose={() => setSettings(false)} />}
  </>;
}
