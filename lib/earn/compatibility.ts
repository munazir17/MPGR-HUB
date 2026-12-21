import { COINBASE_B20_TOKENIZED_STOCKS } from "@/lib/trade/tokenized-stocks";

/** Aave V4 Base Equities/MAG7 asset list, verified against the official address book and activation governance notice.
 * This records protocol configuration only; it does not enable MPGR transactions or attest current onchain state.
 */
export const AAVE_V4_BASE_STOCK_COLLATERALS = new Set(["AAPLc", "AMZNc", "GOOGLc", "METAc", "MSFTc", "NVDAc", "TSLAc"]);
export const AAVE_V4_BASE = {
  chainId: 8453,
  hub: "0xa4d5947Eb727A052bae69C593FfC84247EC9864E",
  mag7Spoke: "0x17905Db0e4A3514467539956c084180616AE7B8D",
  oracle: "0xaBaf048fD7675Ea34a84332371ffd5D55E322A47",
  source: "https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV4Base.sol",
} as const;

export type AssetCapability = {
  symbol: string;
  address: string;
  chainId: 8453;
  tradable: boolean;
  aaveV4CollateralConfigured: boolean;
  mpgrTransactionsEnabled: false;
  status: "protocol-configured-actions-disabled" | "unsupported-unverified";
  reason: string;
};

export const b20EarnCompatibility: AssetCapability[] = COINBASE_B20_TOKENIZED_STOCKS.map((asset) => {
  const configured = AAVE_V4_BASE_STOCK_COLLATERALS.has(asset.symbol);
  return {
    symbol: asset.symbol,
    address: asset.address,
    chainId: 8453,
    tradable: asset.secondaryMarket === "permissionless",
    aaveV4CollateralConfigured: configured,
    mpgrTransactionsEnabled: false,
    status: configured ? "protocol-configured-actions-disabled" : "unsupported-unverified",
    reason: configured
      ? "Listed in Aave V4 Base Equities/MAG7 documentation; MPGR has not verified live reserve configuration, price freshness, position risk, or transaction execution."
      : "No verified Aave V4 stock-collateral configuration or Morpho registry listing is asserted for this asset.",
  };
});

export function getEarnCompatibility(symbol: string): AssetCapability | undefined {
  return b20EarnCompatibility.find((asset) => asset.symbol.toLowerCase() === symbol.toLowerCase());
}
