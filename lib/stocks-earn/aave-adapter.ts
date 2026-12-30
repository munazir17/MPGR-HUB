// lib/stocks-earn/aave-adapter.ts
// Minimal Aave V4 MAG7 Spoke helpers for Base.
// User always signs; we never hold keys. Prefer simulate before write.

import type { Address } from "viem";
import {
  AAVE_V4_COINBASE_STOCKS_SPOKE,
  AAVE_V4_COINBASE_STOCKS_HUB,
  USDC_BASE,
  STOCKS_EARN_FEE_WRAPPER,
} from "./constants";

export const AAVE_SPOKE = AAVE_V4_COINBASE_STOCKS_SPOKE as Address;
export const AAVE_HUB = AAVE_V4_COINBASE_STOCKS_HUB as Address;
export const USDC = USDC_BASE as Address;
export const FEE_WRAPPER = STOCKS_EARN_FEE_WRAPPER as Address;

export const feeWrapperAbi = [
  {
    name: "borrowWithFee",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    name: "repayWithFee",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    name: "quoteFee",
    type: "function",
    stateMutability: "pure",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [{ name: "fee", type: "uint256" }],
  },
  {
    name: "FEE_BPS",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint16" }],
  },
] as const;

// ... (rest of existing aaveSpokeAbi, aaveOracleAbi, aaveHubAbi, erc20Abi stay the same)

export const aaveSpokeAbi = [
  {
    name: "supply",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "onBehalfOf", type: "address" },
    ],
    outputs: [{ type: "uint256" }, { type: "uint256" }],
  },
  {
    name: "withdraw",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "to", type: "address" },
    ],
    outputs: [{ type: "uint256" }, { type: "uint256" }],
  },
  {
    name: "borrow",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "onBehalfOf", type: "address" },
    ],
    outputs: [{ type: "uint256" }, { type: "uint256" }],
  },
  {
    name: "repay",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "onBehalfOf", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getUserAccountData",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "user", type: "address" }],
    outputs: [
      { name: "riskPremium", type: "uint256" },
      { name: "avgCollateralFactor", type: "uint256" },
      { name: "healthFactor", type: "uint256" },
      { name: "totalCollateralValue", type: "uint256" },
      { name: "totalDebtValueRay", type: "uint256" },
      { name: "activeCollateralCount", type: "uint256" },
      { name: "borrowCount", type: "uint256" },
    ],
  },
  {
    name: "getUserSuppliedAssets",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "user", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getReserveCount",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getReserve",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "reserveId", type: "uint256" }],
    outputs: [{
      name: "reserve",
      type: "tuple",
      components: [
        { name: "underlying", type: "address" },
        { name: "hub", type: "address" },
        { name: "assetId", type: "uint16" },
        { name: "decimals", type: "uint8" },
        { name: "collateralRisk", type: "uint24" },
        { name: "flags", type: "uint8" },
        { name: "dynamicConfigKey", type: "uint32" },
      ],
    }],
  },
  {
    name: "getReserveConfig",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "reserveId", type: "uint256" }],
    outputs: [{
      name: "config",
      type: "tuple",
      components: [
        { name: "collateralRisk", type: "uint24" },
        { name: "paused", type: "bool" },
        { name: "frozen", type: "bool" },
        { name: "borrowable", type: "bool" },
        { name: "receiveSharesEnabled", type: "bool" },
      ],
    }],
  },
  {
    name: "getReserveSuppliedAssets",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "reserveId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getReserveTotalDebt",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "reserveId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "ORACLE",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    name: "getReserveId",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "hub", type: "address" },
      { name: "assetId", type: "uint256" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "setUsingAsCollateral",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "usingAsCollateral", type: "bool" },
      { name: "onBehalfOf", type: "address" },
    ],
    outputs: [],
  },
  {
    name: "getUserTotalDebt",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "reserveId", type: "uint256" },
      { name: "user", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
] as const;

export const aaveOracleAbi = [
  { name: "decimals", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  {
    name: "getReservePrice",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "reserveId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

export const aaveHubAbi = [
  {
    name: "getAssetLiquidity",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "assetId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "getAssetId",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "asset", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

export const erc20Abi = [
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
] as const;

export function prepareSupply(reserveId: bigint, amount: bigint, user: Address) {
  return {
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "supply" as const,
    args: [reserveId, amount, user] as const,
  };
}

export function prepareBorrow(reserveId: bigint, amount: bigint, user: Address) {
  return {
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "borrow" as const,
    args: [reserveId, amount, user] as const,
  };
}

export function prepareBorrowWithFee(reserveId: bigint, amount: bigint) {
  return {
    address: FEE_WRAPPER,
    abi: feeWrapperAbi,
    functionName: "borrowWithFee" as const,
    args: [reserveId, amount] as const,
  };
}

export function prepareWithdraw(reserveId: bigint, amount: bigint, to: Address) {
  return {
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "withdraw" as const,
    args: [reserveId, amount, to] as const,
  };
}

export function prepareApprove(token: Address, spender: Address, amount: bigint) {
  return {
    address: token,
    abi: erc20Abi,
    functionName: "approve" as const,
    args: [spender, amount] as const,
  };
}

export function prepareSetUsingAsCollateral(reserveId: bigint, usingAsCollateral: boolean, user: Address) {
  return {
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "setUsingAsCollateral" as const,
    args: [reserveId, usingAsCollateral, user] as const,
  };
}

export function prepareRepay(reserveId: bigint, amount: bigint, user: Address) {
  return {
    address: AAVE_SPOKE,
    abi: aaveSpokeAbi,
    functionName: "repay" as const,
    args: [reserveId, amount, user] as const,
  };
}

export function prepareRepayWithFee(reserveId: bigint, amount: bigint) {
  return {
    address: FEE_WRAPPER,
    abi: feeWrapperAbi,
    functionName: "repayWithFee" as const,
    args: [reserveId, amount] as const,
  };
}
