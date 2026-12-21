import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverMorphoMarketsForStock } from "./morpho";

afterEach(() => vi.unstubAllGlobals());
const market = { chain_id: 8453, market_id: `0x${"a".repeat(64)}`, loan_token: `0x${"1".repeat(40)}`, collateral_token: "0xb20000000000000000000078ee7ce2fE4908108C", oracle_address: `0x${"2".repeat(40)}`, irm_address: `0x${"3".repeat(40)}`, lltv_wad: "860000000000000000", creation_block_number: "100" };

describe("Morpho public market discovery", () => {
  it("queries only the trusted Base registry for a catalog asset and validates returned config", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      expect(url.origin + url.pathname).toBe("https://api.morpho.org/v0/blue/markets");
      expect(url.searchParams.get("chain_id")).toBe("8453");
      expect(url.searchParams.get("listed")).toBe("true");
      expect(url.searchParams.get("collateral_token")).toBe(market.collateral_token.toLowerCase());
      return Response.json({ data: [market, { ...market, chain_id: 1 }, { ...market, market_id: "bad" }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await discoverMorphoMarketsForStock("NVDAc");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ chainId: 8453, marketId: market.market_id, lltvWad: market.lltv_wad, status: "listed-unverified-for-use" });
  });

  it("rejects unknown assets before any network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(discoverMorphoMarketsForStock("FAKE")).rejects.toThrow("Unsupported stock symbol");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed on upstream errors or malformed data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: "not-an-array" })));
    await expect(discoverMorphoMarketsForStock("NVDAc")).rejects.toThrow("invalid response");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));
    await expect(discoverMorphoMarketsForStock("NVDAc")).rejects.toThrow("503");
  });
});
