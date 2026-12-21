import type { Address } from "viem";
import { COINBASE_B20_TOKENIZED_STOCKS } from "@/lib/trade/tokenized-stocks";
import type { AssetCompatibility } from "./types";

// Verified from official Aave announcements, governance ARFCs, Morpho posts, and Base docs (Dec 2026).
// Expandable: future on-chain discovery of reserves/markets will override these defaults.
const VERIFIED: Record<string, { aave: boolean; morpho: boolean; notes: string }> = {
  AAPLc: { aave: true, morpho: true, notes: "Core Mag-7; Aave + Morpho USDC markets" },
  AMZNc: { aave: true, morpho: false, notes: "Aave Equities Hub collateral" },
  GOOGLc: { aave: true, morpho: true, notes: "Aave + Morpho" },
  METAc: { aave: true, morpho: true, notes: "Aave + Morpho" },
  MSFTc: { aave: true, morpho: false, notes: "Aave Equities Hub" },
  NVDAc: { aave: true, morpho: true, notes: "Aave + Morpho" },
  TSLAc: { aave: true, morpho: false, notes: "Aave Equities Hub" },
  SPCXc: { aave: true, morpho: true, notes: "Aave + Morpho" },
  MSTRc: { aave: true, morpho: false, notes: "Added to Aave via later ARFC" },
  NFLXc: { aave: true, morpho: false, notes: "Aave expansion" },
  // Others default to false until verified
};

export function getAssetCompatibility(ticker: string): AssetCompatibility | null {
  const stock = COINBASE_B20_TOKENIZED_STOCKS.find(s => s.ticker === ticker || s.symbol === ticker);
  if (!stock) return null;
  const v = VERIFIED[stock.ticker] ?? { aave: false, morpho: false, notes: "Not yet verified as collateral. Do not assume support." };
  return {
    ticker: stock.ticker,
    address: stock.address as Address,
    tradable: true,
    aaveCollateral: v.aave,
    morphoCollateral: v.morpho,
    notes: v.notes,
  };
}

export function getAllCompatibleAssets(): AssetCompatibility[] {
  return COINBASE_B20_TOKENIZED_STOCKS.map(s => getAssetCompatibility(s.ticker)!).filter(Boolean);
}