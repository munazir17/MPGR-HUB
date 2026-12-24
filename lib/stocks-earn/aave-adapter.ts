// lib/stocks-earn/aave-adapter.ts
// Minimal Aave V4 MAG7 Spoke helpers for Base.
// User always signs; we never hold keys. Prefer simulate before write.

import type { Address } from "viem";
import { AAVE_V4_COINBASE_STOCKS_SPOKE, AAVE_V4_COINBASE_STOCKS_HUB, USDC_BASE } from "./constants";

export const AAVE_SPOKE = AAVE_V4_COINBASE_STOCKS_SPOKE as Address;
export const AAVE_HUB = AAVE_V4_COINBASE_STOCKS_HUB as Address;
export const USDC = USDC_BASE as Address;

// Minimal ABI fragments verified against common Aave V4 Spoke patterns.
// Update if official ABI differs after on-chain confirmation.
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
    outputs: [],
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
    outputs: [{ type: "uint256" }],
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
    outputs: [],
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
      { name: "totalCollateralBase", type: "uint256" },
      { name: "totalDebtBase", type: "uint256" },
      { name: "availableBorrowsBase", type: "uint256" },
      { name: "currentLiquidationThreshold", type: "uint256" },
      { name: "ltv", type: "uint256" },
      { name: "healthFactor", type: "uint256" },
    ],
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
] as const;

export const aaveHubAbi = [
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

export function prepareApprove(token: Address, spender: Address, amount: bigint) {
  return {
    address: token,
    abi: erc20Abi,
    functionName: "approve" as const,
    args: [spender, amount] as const,
  };
}
