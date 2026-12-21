import "server-only";
import { getEarnCompatibility } from "./compatibility";

const API = "https://api.morpho.org/v0/blue/markets";
const addressPattern = /^0x[0-9a-fA-F]{40}$/;
const idPattern = /^0x[0-9a-fA-F]{64}$/;
export type MorphoMarketCandidate = {
  chainId: 8453;
  marketId: string;
  loanToken: string;
  collateralToken: string;
  oracle: string;
  irm: string;
  lltvWad: string;
  indexedAtBlock: string | null;
  status: "listed-unverified-for-use";
};

/** Public Morpho indexer discovery only. Never produces transaction calldata or approves an asset for MPGR use. */
export async function discoverMorphoMarketsForStock(symbol: string): Promise<MorphoMarketCandidate[]> {
  const asset = getEarnCompatibility(symbol);
  if (!asset || !asset.address) throw new Error("Unsupported stock symbol");
  const url = new URL(API);
  url.searchParams.set("chain_id", "8453");
  url.searchParams.set("collateral_token", asset.address.toLowerCase());
  url.searchParams.set("listed", "true");
  url.searchParams.set("limit", "1000");
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000), next: { revalidate: 60 } });
  if (!response.ok) throw new Error(`Morpho market index unavailable (${response.status})`);
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !Array.isArray((body as { data?: unknown }).data)) {
    throw new Error("Morpho market index returned an invalid response");
  }
  const rows = (body as { data: unknown[] }).data;
  return rows.flatMap((raw): MorphoMarketCandidate[] => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Record<string, unknown>;
    if (row.chain_id !== 8453 || typeof row.market_id !== "string" || !idPattern.test(row.market_id) ||
      typeof row.loan_token !== "string" || !addressPattern.test(row.loan_token) ||
      typeof row.collateral_token !== "string" || row.collateral_token.toLowerCase() !== asset.address.toLowerCase() ||
      typeof row.oracle_address !== "string" || !addressPattern.test(row.oracle_address) ||
      typeof row.irm_address !== "string" || !addressPattern.test(row.irm_address) ||
      typeof row.lltv_wad !== "string" || !/^\d+$/.test(row.lltv_wad)) return [];
    return [{ chainId: 8453, marketId: row.market_id, loanToken: row.loan_token, collateralToken: row.collateral_token,
      oracle: row.oracle_address, irm: row.irm_address, lltvWad: row.lltv_wad,
      indexedAtBlock: typeof row.creation_block_number === "string" ? row.creation_block_number : null,
      status: "listed-unverified-for-use" }];
  });
}
