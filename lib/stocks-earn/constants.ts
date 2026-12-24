// lib/stocks-earn/constants.ts
// Official addresses verified from Base docs and Aave trackers (Dec 2026).
// Do not invent addresses. Update only after on-chain or official confirmation.

export const BASE_CHAIN_ID = 8453;

export const AAVE_V4_COINBASE_STOCKS_SPOKE =
  "0x17905Db0e4A3514467539956c084180616AE7B8D" as const;

export const AAVE_V4_COINBASE_STOCKS_HUB =
  "0xa4d5947Eb727A052bae69C593FfC84247EC9864E" as const;

export const USDC_BASE =
  "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;

// Known assets that Aave V4 Coinbase Stocks spoke has accepted as collateral
// (collateral-only; USDC is the only borrowable). This list is a snapshot.
// Live discovery must still query the spoke reserves() before enabling actions.
export const AAVE_CONFIRMED_COLLATERAL_SYMBOLS = [
  "AAPLc",
  "AMZNc",
  "GOOGLc",
  "METAc",
  "MSFTc",
  "NVDAc",
  "TSLAc",
  "SPCXc",
  "NFLXc",
  "ORCLc",
  "PLTRc",
  "AMDc",
  "NOWc",
  "MSTRc",
  "ANTc",
] as const;

export const COINBASE_TOKENIZED_STOCKS_API =
  "https://api.coinbase.com/v1/tokenized-stocks";

export const STOCKS_EARN_CACHE_TTL_SECONDS = 60;
