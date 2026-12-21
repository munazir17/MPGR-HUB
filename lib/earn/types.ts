import type { Address } from "viem";

export type ProtocolId = "aave" | "morpho";

export interface AssetCompatibility {
  ticker: string;
  address: Address;
  tradable: boolean;
  aaveCollateral: boolean;
  morphoCollateral: boolean;
  notes: string;
}

export interface MarketOverview {
  protocol: ProtocolId;
  supplyApy: number | null;
  borrowApr: number | null;
  totalSuppliedUsd: number | null;
  availableLiquidityUsd: number | null;
  utilization: number | null;
}

export interface UserPosition {
  protocol: ProtocolId;
  supplied: { asset: string; amount: bigint; valueUsd: number }[];
  borrowed: { asset: string; amount: bigint; valueUsd: number }[];
  healthFactor: number | null;
  collateralValueUsd: number;
  debtValueUsd: number;
}

export interface DividendInfo {
  ticker: string;
  multiplier: number;
  mechanism: "auto-reinvested-via-multiplier";
  explanation: string;
  lastUpdate?: string;
}