import { afterEach, describe, expect, it, vi } from "vitest";
import { getCoinbaseDividendHistory } from "./dividends";

afterEach(() => vi.unstubAllGlobals());

describe("Coinbase B20 dividend data", () => {
  it("uses issuer corporate-action records and excludes non-dividend actions", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/corporate-actions")) {
        expect(url.searchParams.get("ticker")).toBe("NVDAc");
        return Response.json({ corporate_actions: [{ id: "action-1" }, { id: "action-2" }] });
      }
      if (url.pathname.endsWith("action-1")) return Response.json({ status: "CORPORATE_ACTION_STATUS_APPLIED", terms: { type: "CORPORATE_ACTION_TYPE_CASH_DIVIDEND", ex_date: "2026-01-01", payment_date: "2026-01-15", dividend_rate_per_share: "0.01" }, multiplier_before: 1, multiplier_after: 1.001 });
      return Response.json({ status: "CORPORATE_ACTION_STATUS_APPLIED", terms: { type: "CORPORATE_ACTION_TYPE_STOCK_SPLIT" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const history = await getCoinbaseDividendHistory("NVDAc");
    expect(history.events).toHaveLength(1);
    expect(history.historyComplete).toBe(true);
    expect(history.events[0]).toMatchObject({ status: "CORPORATE_ACTION_STATUS_APPLIED", terms: { dividend_rate_per_share: "0.01" }, multiplier_before: 1, multiplier_after: 1.001 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects unrecognized tickers without querying an upstream service", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    await expect(getCoinbaseDividendHistory("NOTREAL")).rejects.toThrow("Unsupported B20 ticker");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not accept malformed dividend values", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => new URL(String(input)).pathname.endsWith("/corporate-actions")
      ? Response.json({ corporate_actions: [{ id: "bad-value" }] })
      : Response.json({ terms: { type: "CORPORATE_ACTION_TYPE_CASH_DIVIDEND", dividend_rate_per_share: "NaN" } })));
    expect(await getCoinbaseDividendHistory("AAPLc")).toMatchObject({ events: [], historyComplete: true });
  });
});
