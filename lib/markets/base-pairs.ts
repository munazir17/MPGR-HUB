// lib/markets/base-pairs.ts
//
// Typed single-source allowlist for the Base Stocks Agent live tape and
// every "is this official?" / prepare-swap decision on /agent.
//
// Per AGENTS.md rule 10 ("Keep Base chain ID, addresses, decimals, and
// ABIs in one typed configuration source") this file is import-safe from
// BOTH client components and server routes: no `server-only`, no fetches,
// no invented values.
//
// Source of truth for B20 stocks: Coinbase Tokenized Stocks API snapshot
// https://api.coinbase.com/v1/tokenized-stocks fetched 2026-12-14 (includes latest liquid batch, Base 8453).
// The older Base docs table is stale (10 rows only). Addresses are preserved
// exactly as supplied by Coinbase; identify tokens by address, never ticker.
//
// NOTE on decimals:
//   - Wrapped/stable entries carry decimals verified on Basescan
//     (cbBTC 8, cbETH 18, cbDOGE 8, cbXRP 6, cbLTC 8, cbADA 6, USDC 6).
//     They are display/reference metadata only — the tape never does
//     on-chain amount math with them.
//   - B20 stocks intentionally carry `decimals: null`. The B20 asset
//     variant has issuer-configurable decimals and this repo's trade
//     code refuses to guess them for real-funds paths
//     (lib/trade/tokenized-stock-swap.ts). Anything that needs a B20
//     decimals value must read it on-chain, exactly like the swap path.

import type { Address } from "viem";

import { CHAIN_ID } from "@/lib/chain/base";
import {
  B20_ORACLE_REGISTRY,
  COINBASE_B20_TOKENIZED_STOCKS,
} from "@/lib/trade/tokenized-stocks";
import { BASE_USDC, BASE_WETH } from "@/lib/trade/trade-config";

export type BasePairKind = "wrapped" | "stable" | "b20-stock";

export interface BasePairEntry {
  /** Display + lookup symbol, e.g. "cbBTC", "USDC", "AAPLc". */
  symbol: string;
  /** Official product name, e.g. "Coinbase Wrapped BTC". */
  name: string;
  kind: BasePairKind;
  /** Official Base Mainnet contract address. */
  address: Address;
  /**
   * Token decimals when officially documented, or null when the value
   * must be read on-chain before any amount math (all B20 stocks).
   */
  decimals: number | null;
  chainId: 8453;
  /**
   * Official underlying-company display name for B20 stocks, exactly as
   * published on Base's verified registry (base.org/stocks) — e.g.
   * "Strategy" for MSTRc (the company renamed from MicroStrategy) and
   * "SanDisk" for SNDKc. Undefined for wrapped/stable assets.
   */
  company?: string;
  /**
   * False for Coinbase-published B20 addresses that are announced but not
   * issued/live yet. All issued entries in the API catalog are live for the
   * allowlist; actual swaps still require an Aerodrome Slipstream quote.
   */
  live: boolean;
  /** Chainlink price feed proxy (Coinbase equity feeds for B20). */
  chainlinkFeed?: Address;
  /** True when this pair appears on the /agent live tape. */
  onTape: boolean;
  /** Tape segment: Coinbase wrapped/native first, then tokenized stocks. */
  segment?: "wrapped" | "stocks";
  /** Short human note shown in the pair sheet. */
  notes?: string;
}

export { B20_ORACLE_REGISTRY };

/**
 * Always-visible eligibility/disclaimer copy for the agent screen.
 * Copied from the product decision — do not soften or remove.
 */
export const BASE_STOCKS_DISCLAIMER =
  "Coinbase Tokenized Stocks are for eligible non-US persons in supported jurisdictions and represent a claim on underlying shares held in custody. Not financial advice. Always match the 0xb200 contract before you sign.";

/** Sources surfaced in the pair sheet ("verify against official list"). */
export const OFFICIAL_LIST_SOURCES = [
  // Base's own verified tokenized-stocks registry ("Match the contract
  // address before you buy. If a token is not on this list, Coinbase did
  // not issue it.").
  "https://base.org/stocks",
  "https://docs.base.org/base-chain/asset-issuance/tokenized-stocks-on-base",
  "https://docs.base.org/build-on-base/integrate-defi/list-tokenized-stocks",
  "https://www.coinbase.com/tokenize",
  "https://www.coinbase.com/campaigns/wrapped-assets",
  // Native USDC on Base (Circle's official contract-address table).
  "https://developers.circle.com/stablecoins/usdc-contract-addresses",
] as const;

/** Official underlying-company display names for the B20 catalog. */
const B20_OFFICIAL_COMPANY: Readonly<Record<string, string>> = Object.freeze({
  NVDAc: "NVIDIA", AAPLc: "Apple", GOOGLc: "Alphabet", METAc: "Meta",
  AMZNc: "Amazon", MSFTc: "Microsoft", TSLAc: "Tesla", MSTRc: "Strategy",
  SNDKc: "SanDisk", SPCXc: "SpaceX", COINc: "Coinbase", CRCLc: "Circle", INTCc: "Intel",
  AMDc: "Advanced Micro Devices, Inc.", ASTSc: "AST SpaceMobile, Inc.", AVGOc: "Broadcom Inc.",
  BEc: "Bloom Energy Corporation", CAKEc: "Cheesecake Factory Inc", DJTc: "Trump Media & Technology Group Corp.",
  DUOLc: "Duolingo, Inc.", GMEc: "GameStop Corp.", HIMSc: "Hims & Hers Health, Inc.", HTZc: "Hertz Global Holdings, Inc.",
  LLYc: "Eli Lilly & Co", MRNAc: "Moderna, Inc.", MRVLc: "Marvell Technology, Inc.", MUc: "Micron Technology Inc.",
  NFLXc: "Netflix Inc", NVAXc: "Novavax Inc", ORCLc: "Oracle Corporation", PFEc: "Pfizer Inc",
  PLTRc: "Palantir Technologies Inc.", PMc: "Philip Morris International Inc.", PTONc: "Peloton Interactive, Inc.",
  PYPLc: "PayPal Holdings, Inc.", QUBTc: "Quantum Computing Inc.", RBLXc: "Roblox Corporation", RDDTc: "Reddit, Inc.",
  SOUNc: "SoundHound AI, Inc.", TTWOc: "Take-Two Interactive Software, Inc.", WENc: "Wendy's Co",
  AEOc: "American Eagle Outfitters, Inc.", AMCc: "AMC Entertainment Holdings, Inc.", BIRDc: "Smartbird, Inc.",
  BMNRc: "BitMine Immersion Technologies, Inc.", BYNDc: "Beyond Meat, Inc.", CIFRc: "Cipher Digital Inc.",
  CLSKc: "CleanSpark, Inc.", CRWVc: "CoreWeave, Inc.", HUTc: "Hut 8 Corp.", KSSc: "Kohl's Corporation",
  LCIDc: "Lucid Group, Inc.", MARAc: "MARA Holdings, Inc.", OPENc: "Opendoor Technologies Inc.", RIOTc: "Riot Platforms, Inc.",
  USDEc: "StablecoinX Inc.", VVVc: "Valvoline Inc", WULFc: "TeraWulf Inc.", WWc: "WW International, Inc.", XYZc: "Block, Inc.",
  AALc: "American Airlines Group Inc.",
  ACHRc: "Archer Aviation Inc.",
  ADIc: "Analog Devices, Inc.",
  AFRMc: "Affirm Holdings, Inc.",
  AIc: "C3.ai, Inc.",
  ALABc: "Astera Labs, Inc.",
  AMATc: "Applied Materials, Inc.",
  AMGNc: "Amgen Inc.",
  AMKRc: "Amkor Technology, Inc.",
  ANFc: "Abercrombie & Fitch Co.",
  APLDc: "Applied Digital Corporation",
  AURc: "Aurora Innovation, Inc.",
  AXONc: "Axon Enterprise, Inc.",
  BALLc: "Ball Corporation",
  BAc: "The Boeing Company",
  BIIBc: "Biogen Inc.",
  BOOTc: "Boot Barn Holdings, Inc.",
  BROSc: "Dutch Bros Inc.",
  CAVAc: "CAVA Group, Inc.",
  CEGc: "Constellation Energy Corporation",
  CELHc: "Celsius Holdings, Inc.",
  CHWYc: "Chewy, Inc.",
  CIENc: "Ciena Corporation",
  CLFc: "Cleveland-Cliffs Inc.",
  CLOVc: "Clover Health Investments, Corp.",
  CMCSAc: "Comcast Corporation",
  COHRc: "Coherent Corp.",
  COMPc: "Compass, Inc.",
  COPc: "ConocoPhillips",
  CORZc: "Core Scientific, Inc.",
  CROXc: "Crocs, Inc.",
  CVNAc: "Carvana Co.",
  DASHc: "DoorDash, Inc.",
  DDOGc: "Datadog, Inc.",
  DELLc: "Dell Technologies Inc.",
  DNUTc: "Krispy Kreme, Inc.",
  EATc: "Brinker International, Inc.",
  ELFc: "e.l.f. Beauty, Inc.",
  EMRc: "Emerson Electric Co.",
  ENPHc: "Enphase Energy, Inc.",
  FIGRc: "Figure Technology Solutions, Inc.",
  FIGc: "Figma, Inc.",
  FIZZc: "National Beverage Corp.",
  FLNCc: "Fluence Energy, Inc.",
  FLYc: "Firefly Aerospace Inc.",
  FSLRc: "First Solar, Inc.",
  FUNc: "Six Flags Entertainment Corporation",
  Fc: "Ford Motor Company",
  GAPc: "The Gap, Inc.",
  GEc: "General Electric Company",
  GILDc: "Gilead Sciences, Inc.",
  GLWc: "Corning Incorporated",
  GLXYc: "Galaxy Digital Inc.",
  HOGc: "Harley-Davidson, Inc.",
  HPEc: "Hewlett Packard Enterprise Company",
  HPQc: "HP Inc.",
  HYMCc: "Hycroft Mining Holding Corporation",
  IBRXc: "ImmunityBio, Inc.",
  INFQc: "Infleqtion, Inc.",
  INTUc: "Intuit Inc.",
  IONQc: "IonQ, Inc.",
  ISRGc: "Intuitive Surgical, Inc.",
  ITc: "Gartner, Inc.",
  KLACc: "KLA Corporation",
  KODKc: "Eastman Kodak Company",
  KRMNc: "Karman Holdings Inc.",
  LUNRc: "Intuitive Machines, Inc.",
  LUVc: "Southwest Airlines Company",
  LYFTc: "Lyft, Inc.",
  MDBc: "MongoDB, Inc.",
  MNSTc: "Monster Beverage Corporation",
  NDSNc: "Nordson Corporation",
  NEMc: "Newmont Corporation",
  NTLAc: "Intellia Therapeutics, Inc.",
  NVTSc: "Navitas Semiconductor Corporation",
  OKLOc: "Oklo Inc.",
  OKTAc: "Okta, Inc.",
  ONc: "ON Semiconductor Corporation",
  OUSTc: "Ouster, Inc.",
  PATHc: "UiPath, Inc.",
  PLNTc: "Planet Fitness, Inc.",
  PLUGc: "Plug Power Inc.",
  PLc: "Planet Labs PBC",
  PRc: "Permian Resources Corporation",
  PUMPc: "ProPetro Holding Corp.",
  PURRc: "Hyperliquid Strategies Inc",
  PZZAc: "Papa John’s International, Inc.",
  QBTSc: "D-Wave Quantum Inc.",
  QNTc: "Quantinuum Inc.",
  QSc: "QuantumScape Corporation",
  QXOc: "QXO, Inc.",
  RDWc: "Redwire Corporation",
  REGNc: "Regeneron Pharmaceuticals, Inc.",
  RGTIc: "Rigetti Computing, Inc.",
  RKTc: "Rocket Companies, Inc.",
  ROKc: "Rockwell Automation, Inc.",
  RTXc: "RTX Corporation",
  RUMc: "RUM Group Inc.",
  RUNc: "Sunrun Inc.",
  RXRXc: "Recursion Pharmaceuticals, Inc.",
  SBETc: "Sharplink, Inc.",
  SBUXc: "Starbucks Corporation",
  SGc: "Sweetgreen, Inc.",
  SMCIc: "Super Micro Computer, Inc.",
  SMPLc: "The Simply Good Foods Company",
  SMRc: "NuScale Power Corporation",
  SNAPc: "Snap Inc.",
  SRPTc: "Sarepta Therapeutics, Inc.",
  STZc: "Constellation Brands, Inc.",
  SWBIc: "Smith & Wesson Brands, Inc.",
  TAPc: "Molson Coors Beverage Company",
  TEAMc: "Atlassian Corporation",
  TEMc: "Tempus AI, Inc.",
  TERc: "Teradyne, Inc.",
  TGTc: "Target Corporation",
  TKRc: "The Timken Company",
  TTDc: "The Trade Desk, Inc.",
  UAAc: "Under Armour, Inc.",
  ULTAc: "Ulta Beauty, Inc.",
  UPSTc: "Upstart Holdings, Inc.",
  Uc: "Unity Software Inc.",
  VKTXc: "Viking Therapeutics, Inc.",
  VOYGc: "Voyager Technologies, Inc.",
  VRTXc: "Vertex Pharmaceuticals Incorporated",
  WOLFc: "Wolfspeed, Inc.",
  WOOFc: "Petco Health and Wellness Company, Inc.",
  Wc: "Wayfair Inc.",
  YETIc: "YETI Holdings, Inc.",
  YUMc: "YUM! Brands, Inc.",
  ZBRAc: "Zebra Technologies Corporation",
  ZSc: "Zscaler, Inc.",
  ANTc: "Anthropic, PBC"
});

/** Coinbase-published B20 addresses that are announced but not live/issued. */
const B20_NOT_YET_LIVE: ReadonlySet<string> = new Set(["COINc", "CRCLc", "INTCc", "AEOc", "AMCc", "BIRDc", "BMNRc", "BYNDc", "CIFRc", "CLSKc", "CRWVc", "HUTc", "KSSc", "LCIDc", "MARAc", "OPENc", "RIOTc", "USDEc", "VVVc", "WULFc", "WWc", "XYZc"]);

/** True when a symbol/address is a Coinbase B20 stock that is not live yet. */
export function isNotYetLiveB20(symbol: string): boolean {
  return B20_NOT_YET_LIVE.has(symbol.trim());
}

// ---------------------------------------------------------------------------
// Segment A — Coinbase wrapped assets + native USDC on Base
// ---------------------------------------------------------------------------

const WRAPPED_AND_STABLE_ENTRIES: readonly BasePairEntry[] = [
  {
    symbol: "cbBTC",
    name: "Coinbase Wrapped BTC",
    kind: "wrapped",
    address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf",
    decimals: 8,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Backed 1:1 by BTC held in Coinbase custody.",
  },
  {
    symbol: "cbETH",
    name: "Coinbase Wrapped Staked ETH",
    kind: "wrapped",
    address: "0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22",
    decimals: 18,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Liquid staking token for ETH staked through Coinbase.",
  },
  {
    symbol: "USDC",
    name: "USD Coin",
    kind: "stable",
    // Native USDC on Base. There is no "cbUSDC" — never render that label.
    address: BASE_USDC as Address,
    decimals: 6,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Native USDC on Base — the quote asset for every B20 stock pool.",
  },
  {
    // Canonical Base wrapped native asset, already in the executor registry.
    // Reference pricing uses the existing DEX source; ETH remains distinct.
    symbol: "WETH", name: "Wrapped Ether", kind: "wrapped", address: BASE_WETH,
    decimals: 18, chainId: CHAIN_ID, live: true, onTape: true, segment: "wrapped",
    notes: "Canonical wrapped ETH on Base. Not native ETH; quotes and permissions are separate.",
  },
  // Official Coinbase-published Base addresses (coinbase.com/campaigns/
  // wrapped-assets). Included because the addresses are official, not
  // guessed. Decimals verified on Basescan.
  {
    symbol: "cbDOGE",
    name: "Coinbase Wrapped DOGE",
    kind: "wrapped",
    address: "0xcbD06E5A2B0C65597161de254AA074E489dEb510",
    decimals: 8,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Backed 1:1 by DOGE held in Coinbase custody.",
  },
  {
    symbol: "cbXRP",
    name: "Coinbase Wrapped XRP",
    kind: "wrapped",
    address: "0xcb585250f852C6c6bf90434AB21A00f02833a4af",
    decimals: 6,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Backed 1:1 by XRP held in Coinbase custody.",
  },
  {
    symbol: "cbLTC",
    name: "Coinbase Wrapped LTC",
    kind: "wrapped",
    address: "0xcb17C9Db87B595717C857a08468793f5bAb6445F",
    decimals: 8,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Backed 1:1 by LTC held in Coinbase custody.",
  },
  {
    symbol: "cbADA",
    name: "Coinbase Wrapped ADA",
    kind: "wrapped",
    address: "0xcbADA732173e39521CDBE8bf59a6Dc85A9fc7b8c",
    decimals: 6,
    chainId: CHAIN_ID,
    live: true,
    onTape: true,
    segment: "wrapped",
    notes: "Backed 1:1 by ADA held in Coinbase custody.",
  },
];

// ---------------------------------------------------------------------------
// Segment B — Coinbase Tokenized Stocks (B20)
// ---------------------------------------------------------------------------

/** Issued B20 stocks shown on the live tape, in stable product order. */
const TAPE_STOCK_TICKERS = [
  "NVDAc","AAPLc","GOOGLc","METAc","AMZNc","MSFTc","TSLAc","SPCXc","SNDKc","MSTRc",
  "AMDc","ASTSc","AVGOc","BEc","CAKEc","DJTc","DUOLc","GMEc","HIMSc","HTZc","LLYc","MRNAc","MRVLc","MUc","NFLXc","NVAXc","ORCLc","PFEc","PLTRc","PMc","PTONc","PYPLc","QUBTc","RBLXc","RDDTc","SOUNc","TTWOc","WENc",
  "AALc","ACHRc","ADIc","AFRMc","AIc","ALABc","AMATc","AMGNc","AMKRc","ANFc","APLDc","AURc","AXONc","BALLc","BAc","BIIBc","BOOTc","BROSc","CAVAc","CEGc","CELHc","CHWYc","CIENc","CLFc","CLOVc","CMCSAc","COHRc","COMPc","COPc","CORZc","CROXc","CVNAc","DASHc","DDOGc","DELLc","DNUTc","EATc","ELFc","EMRc","ENPHc","FIGRc","FIGc","FIZZc","FLNCc","FLYc","FSLRc","FUNc","Fc","GAPc","GEc","GILDc","GLWc","GLXYc","HOGc","HPEc","HPQc","HYMCc","IBRXc","INFQc","INTUc","IONQc","ISRGc","ITc","KLACc","KODKc","KRMNc","LUNRc","LUVc","LYFTc","MDBc","MNSTc","NDSNc","NEMc","NTLAc","NVTSc","OKLOc","OKTAc","ONc","OUSTc","PATHc","PLNTc","PLUGc","PLc","PRc","PUMPc","PURRc","PZZAc","QBTSc","QNTc","QSc","QXOc","RDWc","REGNc","RGTIc","RKTc","ROKc","RTXc","RUMc","RUNc","RXRXc","SBETc","SBUXc","SGc","SMCIc","SMPLc","SMRc","SNAPc","SRPTc","STZc","SWBIc","TAPc","TEAMc","TEMc","TERc","TGTc","TKRc","TTDc","UAAc","ULTAc","UPSTc","Uc","VKTXc","VOYGc","VRTXc","WOLFc","WOOFc","Wc","YETIc","YUMc","ZBRAc","ZSc","ANTc"
] as const;

const tapeStockIndex = new Map<string, number>(TAPE_STOCK_TICKERS.map((ticker, index) => [ticker, index]));

const B20_ENTRIES: readonly BasePairEntry[] = COINBASE_B20_TOKENIZED_STOCKS.map(
  (stock): BasePairEntry => {
    const tapePosition = tapeStockIndex.get(stock.ticker);
    const company = B20_OFFICIAL_COMPANY[stock.ticker];
    const notYetLive = B20_NOT_YET_LIVE.has(stock.ticker);
    return {
      symbol: stock.ticker,
      name: company ? company + " Tokenized Stock (Coinbase)" : stock.name,
      company,
      kind: "b20-stock",
      address: stock.address,
      decimals: null,
      chainId: CHAIN_ID,
      live: !notYetLive,
      chainlinkFeed: stock.chainlinkFeed,
      onTape: tapePosition !== undefined && !notYetLive,
      segment: "stocks",
      notes: notYetLive
        ? "Coinbase-published B20 address, announced-not-live. Do not trade or prepare a swap."
        : "Issued Coinbase Tokenized Stock (B20). Swap only when Aerodrome Slipstream quotes.",
    };
  },
).sort((a, b) => {
  const ai = tapeStockIndex.get(a.symbol) ?? Number.MAX_SAFE_INTEGER;
  const bi = tapeStockIndex.get(b.symbol) ?? Number.MAX_SAFE_INTEGER;
  return ai - bi || a.symbol.localeCompare(b.symbol);
});
// ---------------------------------------------------------------------------
// Registry + lookups
// ---------------------------------------------------------------------------

export const BASE_PAIRS: readonly BasePairEntry[] = Object.freeze([
  ...WRAPPED_AND_STABLE_ENTRIES,
  ...B20_ENTRIES,
]);

/** Tape segment A: Coinbase wrapped assets + native USDC, tape order. */
export const TAPE_WRAPPED_PAIRS: readonly BasePairEntry[] = Object.freeze(
  BASE_PAIRS.filter((pair) => pair.onTape && pair.segment === "wrapped"),
);

/** Tape segment B: Coinbase Tokenized Stocks, tape order. */
export const TAPE_STOCK_PAIRS: readonly BasePairEntry[] = Object.freeze(
  BASE_PAIRS.filter((pair) => pair.onTape && pair.segment === "stocks"),
);

const bySymbol = new Map<string, BasePairEntry>(
  BASE_PAIRS.map((pair) => [pair.symbol.toLowerCase(), pair]),
);

const byAddress = new Map<string, BasePairEntry>(
  BASE_PAIRS.map((pair) => [pair.address.toLowerCase(), pair]),
);

/** Case-insensitive symbol lookup. Also accepts a raw underlying ticker (AAPL → AAPLc). */
export function findBasePair(input: string): BasePairEntry | null {
  const needle = input.trim().toLowerCase();
  if (!needle) return null;
  const direct = bySymbol.get(needle);
  if (direct) return direct;
  if (/^0x[a-fA-F0-9]{40}$/.test(needle)) {
    return byAddress.get(needle) ?? null;
  }
  // Underlying ticker convenience (AAPL → AAPLc), B20 only.
  if (!needle.endsWith("c")) {
    return bySymbol.get(needle + "c") ?? null;
  }
  return null;
}

/** Address-only lookup (case-insensitive). */
export function findBasePairByAddress(address: string): BasePairEntry | null {
  return byAddress.get(address.trim().toLowerCase()) ?? null;
}

/**
 * True when the address is a live official Coinbase B20 stock on Base.
 * Used by prepare-swap and agent research paths.
 */
export function isOfficialLiveB20(address: string): boolean {
  const pair = findBasePairByAddress(address);
  return pair?.kind === "b20-stock" && pair.live === true;
}

export const B20_VERIFICATION_SOURCE = "base.org/stocks + Coinbase Tokenized Stocks API";

export function b20VerificationNote(pair: BasePairEntry) {
  return {
    symbol: pair.symbol,
    name: pair.name,
    company: pair.company ?? null,
    address: pair.address,
    chainId: pair.chainId,
    chainlinkFeed: pair.chainlinkFeed ?? null,
    registry: B20_ORACLE_REGISTRY,
    source: B20_VERIFICATION_SOURCE,
    reason:
      "Address matches Base's official verified Coinbase Tokenized Stocks registry (base.org/stocks) and the asset is live.",
  };
}

/** Basescan token page for the pair sheet's "view on explorer" link. */
export function basescanTokenUrl(address: string): string {
  return `https://basescan.org/token/${address}`;
}
