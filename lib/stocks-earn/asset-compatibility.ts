// lib/stocks-earn/asset-compatibility.ts
// Expandable compatibility engine. Prefer live protocol queries over static lists.
// Static list is only a known-good snapshot; UI must still verify on-chain.

import { AAVE_CONFIRMED_COLLATERAL_SYMBOLS } from "./constants";
import type { AssetCompatibility } from "./types";

const AAVE_SET = new Set(AAVE_CONFIRMED_COLLATERAL_SYMBOLS);

export function buildCompatibility(
  symbol: string,
  address: string,
  name: string,
): AssetCompatibility {
  const aaveCollateral = AAVE_SET.has(symbol as any);
  return {
    symbol,
    address,
    name,
    tradable: true, // secondary market is permissionless for B20
    aaveCollateralEligible: aaveCollateral,
    aaveBorrowable: false, // stocks are collateral-only on the Equities Hub
    morphoMarketExists: false, // must be confirmed via Morpho registry; default false
    dividendViaMultiplier: true, // B20 issuer reinvests via multiplier
    notes: aaveCollateral
      ? "Confirmed Aave V4 collateral (collateral-only). Verify live reserve before deposit."
      : "Not in known Aave collateral set. Do not enable deposit as collateral until live verification.",
  };
}

export function isAaveCollateralCandidate(symbol: string): boolean {
  return AAVE_SET.has(symbol as any);
}
