// lib/stocks-earn/dividend-service.ts
// Dividend detection via official Coinbase Tokenized Stocks API.
// Reinvestment is already performed by the issuer through the B20 multiplier.
// This service only reads and reports; it never claims a second reinvestment.

import { COINBASE_TOKENIZED_STOCKS_API } from "./constants";
import type { DividendEvent } from "./types";

interface CorporateActionResponse {
  id: string;
  status?: string;
  multiplier_before?: number;
  multiplier_after?: number;
  terms?: {
    type?: string;
    ex_date?: string;
    payment_date?: string;
    dividend_rate_per_share?: string;
  };
}

export async function fetchDividendEvents(
  ticker: string,
): Promise<DividendEvent[]> {
  try {
    const listRes = await fetch(
      `${COINBASE_TOKENIZED_STOCKS_API}/corporate-actions?ticker=${encodeURIComponent(ticker)}&page_size=50`,
    );
    if (!listRes.ok) return [];
    const list = (await listRes.json()) as {
      corporate_actions?: { id: string }[];
    };
    const ids = list.corporate_actions?.map((a) => a.id) ?? [];
    if (ids.length === 0) return [];

    const details = await Promise.all(
      ids.slice(0, 20).map(async (id) => {
        const r = await fetch(
          `${COINBASE_TOKENIZED_STOCKS_API}/corporate-actions/${id}`,
        );
        if (!r.ok) return null;
        return (await r.json()) as CorporateActionResponse;
      }),
    );

    return details
      .filter((d): d is CorporateActionResponse => !!d)
      .filter((d) => d.terms?.type?.includes("DIVIDEND") || d.terms?.type?.includes("CASH"))
      .map((d) => ({
        id: d.id,
        symbol: ticker,
        type: d.terms?.type ?? "UNKNOWN",
        status: d.status ?? "UNKNOWN",
        exDate: d.terms?.ex_date,
        paymentDate: d.terms?.payment_date,
        ratePerShare: d.terms?.dividend_rate_per_share,
        multiplierBefore: d.multiplier_before,
        multiplierAfter: d.multiplier_after,
      }));
  } catch {
    return [];
  }
}
