import "server-only";

// lib/trade/trade-price-impact.ts
//
// Price impact for a prepared swap, computed only from prices the app
// already trusts — never a modelled or assumed number.
//
// Primary reference: tape snapshot (DexScreener / Chainlink Coinbase equity
// feed, 5–15s cache). Fallback for non-tape tokens: same DexScreener
// highest-liquidity Base pair used by the swap USD display
// (hooks/useTokenUsdPrice). Still returns null when no reliable reference
// exists so the UI can explain "no trusted reference price" instead of
// inventing a number.

import { formatUnits } from "viem";

import { findBasePair } from "@/lib/markets/base-pairs";
import { getTapeSnapshot } from "@/lib/markets/tape";
import type { CdpSwapQuote } from "./trade-types";

interface LegAmounts {
  fromAmount: string;
  toAmount: string;
  fromDecimals: number;
  toDecimals: number;
}

function humanAmount(atomic: string, decimals: number): number | null {
  try {
    const value = Number(formatUnits(BigInt(atomic), decimals));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** USD price of an allowlisted asset from the current tape snapshot. */
function tapeUsdPrice(
  snapshot: Awaited<ReturnType<typeof getTapeSnapshot>> | null,
  address: string,
): number | null {
  if (!snapshot) return null;
  const target = address.toLowerCase();
  const wrapped = snapshot.wrapped.find((entry) => entry.address.toLowerCase() === target);
  if (wrapped && typeof wrapped.usd === "number" && wrapped.usd > 0) return wrapped.usd;
  const stock = snapshot.stocks.find((entry) => entry.address.toLowerCase() === target);
  if (stock) {
    const price = stock.usdDex ?? stock.usdFeed;
    if (typeof price === "number" && price > 0) return price;
  }
  return null;
}

/** Highest-liquidity Base pair price from DexScreener (same source as the swap USD display). */
async function dexScreenerUsdPrice(address: string): Promise<number | null> {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`);
    if (!res.ok) return null;
    const body = (await res.json()) as { pairs?: { chainId?: string; priceUsd?: string; liquidity?: { usd?: number } }[] };
    let best: { usd: number; liquidity: number } | null = null;
    for (const pair of body.pairs ?? []) {
      if (pair.chainId !== "base") continue;
      const usd = Number(pair.priceUsd);
      const liquidity = Number(pair.liquidity?.usd ?? 0);
      if (!Number.isFinite(usd) || usd <= 0) continue;
      if (!best || liquidity > best.liquidity) best = { usd, liquidity };
    }
    return best?.usd ?? null;
  } catch {
    return null;
  }
}

async function referenceUsdPrice(address: string): Promise<number | null> {
  if (findBasePair(address)) {
    const snapshot = await getTapeSnapshot().catch(() => null);
    const tape = tapeUsdPrice(snapshot, address);
    if (tape !== null) return tape;
  }
  return dexScreenerUsdPrice(address);
}

export async function estimateSwapPriceImpactBps(input: {
  fromAddress: string;
  toAddress: string;
  amounts: LegAmounts;
}): Promise<number | null> {
  const fromUsd = await referenceUsdPrice(input.fromAddress);
  const toUsd = await referenceUsdPrice(input.toAddress);
  if (fromUsd === null || toUsd === null) return null;

  const fromHuman = humanAmount(input.amounts.fromAmount, input.amounts.fromDecimals);
  const toHuman = humanAmount(input.amounts.toAmount, input.amounts.toDecimals);
  if (fromHuman === null || toHuman === null) return null;

  const mid = fromUsd / toUsd;
  if (!Number.isFinite(mid) || mid <= 0) return null;

  const execution = toHuman / fromHuman;
  if (!Number.isFinite(execution) || execution <= 0) return null;

  const impactBps = ((mid - execution) / mid) * 10_000;
  if (!Number.isFinite(impactBps)) return null;
  return Math.max(-100_000, Math.min(100_000, Math.round(impactBps)));
}

/** Convenience wrapper for a routed quote over the two token refs. */
export async function estimateQuotePriceImpactBps(input: {
  quote: Pick<CdpSwapQuote, "fromAmount" | "toAmount">;
  fromAddress: string;
  toAddress: string;
  fromDecimals: number;
  toDecimals: number;
}): Promise<number | null> {
  return estimateSwapPriceImpactBps({
    fromAddress: input.fromAddress,
    toAddress: input.toAddress,
    amounts: {
      fromAmount: input.quote.fromAmount,
      toAmount: input.quote.toAmount,
      fromDecimals: input.fromDecimals,
      toDecimals: input.toDecimals,
    },
  });
}
