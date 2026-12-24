import type { DividendInfo } from "./types";

/**
 * Official Coinbase B20 dividend mechanism (docs.base.org + Base blog):
 * Cash dividends are reinvested by the issuer into more underlying shares
 * (after withholding tax + Coinbase fee). This is reflected solely by
 * increasing the on-chain uiMultiplier. Raw token balances never change.
 * Holders do not receive cash. Do not implement a second reinvestment path.
 */
export function explainDividendMechanism(ticker: string): DividendInfo {
  return {
    ticker,
    multiplier: 1.0, // Replace with live uiMultiplier() call
    mechanism: "auto-reinvested-via-multiplier",
    explanation:
      "Cash dividends are automatically reinvested by the Coinbase issuer into additional underlying shares (net of withholding and fees). This raises the on-chain multiplier. Your raw token balance stays the same; your economic exposure grows. Chainlink total-return feeds already include the multiplier. No separate reinvestment transaction is required or supported.",
  };
}

export function getDividendDisplay(ticker: string, liveMultiplier?: number): DividendInfo {
  const base = explainDividendMechanism(ticker);
  if (liveMultiplier && liveMultiplier > 0) {
    base.multiplier = liveMultiplier;
  }
  return base;
}