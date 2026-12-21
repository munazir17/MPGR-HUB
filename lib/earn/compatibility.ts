import { COINBASE_B20_TOKENIZED_STOCKS } from "@/lib/trade/tokenized-stocks";

/** Fail-closed compatibility: no B20 asset is treated as lendable until an on-chain market listing is verified. */
export type AssetCapability = {
  symbol: string;
  address: string;
  chainId: 8453;
  tradable: boolean;
  lendable: false;
  collateralEligible: false;
  status: "unsupported-unverified";
  reason: string;
};

export const b20EarnCompatibility: AssetCapability[] = COINBASE_B20_TOKENIZED_STOCKS.map((asset) => ({
  symbol: asset.symbol,
  address: asset.address,
  chainId: 8453,
  tradable: asset.secondaryMarket === "permissionless",
  lendable: false,
  collateralEligible: false,
  status: "unsupported-unverified",
  reason: "No Aave or Morpho Base market configuration has been verified for this B20 asset.",
}));

export function getEarnCompatibility(symbol: string): AssetCapability | undefined {
  return b20EarnCompatibility.find((asset) => asset.symbol.toLowerCase() === symbol.toLowerCase());
}
