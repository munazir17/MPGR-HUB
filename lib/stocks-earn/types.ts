// lib/stocks-earn/types.ts
// Shared types for the Stocks Earn module. All financial values must come from
// real sources; never fabricate balances, APYs, or positions.

export type Protocol = "aave" | "morpho";

export interface AssetCompatibility {
  symbol: string;
  address: string;
  name: string;
  tradable: boolean;
  aaveCollateralEligible: boolean;
  aaveBorrowable: boolean;
  morphoMarketExists: boolean;
  dividendViaMultiplier: boolean;
  notes: string;
}

export interface MarketSummary {
  protocol: Protocol;
  asset: string;
  supplyApy: number | null;
  borrowApy: number | null;
  totalSupplied: string | null;
  totalBorrowed: string | null;
  utilization: number | null;
  canSupply: boolean;
  canBorrow: boolean;
  canUseAsCollateral: boolean;
  healthFactor?: number | null;
}

export interface UserPosition {
  protocol: Protocol;
  asset: string;
  supplied: string;
  borrowed: string;
  collateral: string;
  accruedInterest: string;
  healthFactor: number | null;
}

export interface DividendEvent {
  id: string;
  symbol: string;
  type: string;
  status: string;
  exDate?: string;
  paymentDate?: string;
  ratePerShare?: string;
  multiplierBefore?: number;
  multiplierAfter?: number;
}

export interface StocksEarnOverview {
  totalSuppliedUsd: number | null;
  totalBorrowedUsd: number | null;
  totalCollateralUsd: number | null;
  healthFactor: number | null;
  protocols: Protocol[];
  updatedAt: string;
}
