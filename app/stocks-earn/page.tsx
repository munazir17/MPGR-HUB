// app/stocks-earn/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccount, useChainId, useWriteContract, useReadContract, useReadContracts, usePublicClient } from "wagmi";
import { Coins, Wallet, Layers, Percent, ArrowDownToLine, Banknote, Shield, ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { GlassCard } from "@/components/ui/GlassCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { StocksEarnMarkets } from "@/components/features/stocks-earn/StocksEarnMarkets";
import type { DividendEvent } from "@/lib/stocks-earn/types";
import {
  AAVE_SPOKE,
  AAVE_HUB,
  USDC,
  prepareApprove,
  prepareSupply,
  prepareWithdraw,
  prepareBorrow,
  prepareRepay,
  prepareSetUsingAsCollateral,
  prepareTransfer,
  aaveHubAbi,
  aaveSpokeAbi,
  aaveOracleAbi,
  erc20Abi,
} from "@/lib/stocks-earn/aave-adapter";
import { base } from "wagmi/chains";
import { formatUnits, parseUnits } from "viem";
import type { Address } from "viem";

const FEE_RECIPIENT = "0x96F7fb5C4277BD1190fb6eF4820eBC96bA6964A4" as Address;
const FEE_BPS = 25n; // 0.25% MPGR Hub fee on Stocks Earn USDC actions

// ... rest of file would be here in full - using local prepared version
