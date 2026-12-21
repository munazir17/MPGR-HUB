import "server-only";
import { COINBASE_B20_TOKENIZED_STOCKS } from "@/lib/trade/tokenized-stocks";

const ROOT = "https://api.coinbase.com/v1/tokenized-stocks/corporate-actions";
const allowedTickers = new Set(COINBASE_B20_TOKENIZED_STOCKS.map((asset) => asset.ticker));
type ListedAction = { id?: unknown };
type Page = { corporate_actions?: ListedAction[]; next_page_token?: string };
type Action = { id: string; status: string; description?: string; terms?: { type?: string; ex_date?: string; payment_date?: string; dividend_rate_per_share?: string }; multiplier_before?: number; multiplier_after?: number; applied_at?: string };
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

async function getJson<T>(url: URL): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000), next: { revalidate: 300 } });
  if (!response.ok) throw new Error(`Coinbase corporate-action service unavailable (${response.status})`);
  return await response.json() as T;
}

/** Official issuer events: no current holdings are used to infer past entitlement. */
export async function getCoinbaseDividendHistory(ticker: string): Promise<{ events: Action[]; historyComplete: boolean }> {
  if (!allowedTickers.has(ticker)) throw new Error("Unsupported B20 ticker");
  let token: string | undefined;
  const ids: string[] = [];
  for (let pageNo = 0; pageNo < 3; pageNo += 1) {
    const url = new URL(ROOT);
    url.searchParams.set("ticker", ticker);
    url.searchParams.set("page_size", "100");
    if (token) url.searchParams.set("page_token", token);
    const page = await getJson<Page>(url);
    if (!Array.isArray(page.corporate_actions)) throw new Error("Coinbase corporate-action response invalid");
    for (const item of page.corporate_actions) if (typeof item.id === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(item.id)) ids.push(item.id);
    token = typeof page.next_page_token === "string" && page.next_page_token ? page.next_page_token : undefined;
    if (!token) break;
  }
  const actions: Action[] = [];
  for (let offset = 0; offset < ids.length; offset += 4) {
    const batch = await Promise.all(ids.slice(offset, offset + 4).map(async (id) => {
      const item = await getJson<unknown>(new URL(`${ROOT}/${encodeURIComponent(id)}`));
      if (!isObject(item) || !isObject(item.terms)) return null;
      const terms = item.terms;
      if (terms.type !== "CORPORATE_ACTION_TYPE_CASH_DIVIDEND") return null;
      const perShare = terms.dividend_rate_per_share;
      if (typeof perShare !== "string" || !/^\d+(\.\d+)?$/.test(perShare)) return null;
      return { id, status: typeof item.status === "string" ? item.status : "UNKNOWN", description: typeof item.description === "string" ? item.description : undefined,
        terms: { type: "CASH_DIVIDEND", ex_date: typeof terms.ex_date === "string" ? terms.ex_date : undefined,
          payment_date: typeof terms.payment_date === "string" ? terms.payment_date : undefined, dividend_rate_per_share: perShare },
        multiplier_before: typeof item.multiplier_before === "number" ? item.multiplier_before : undefined,
        multiplier_after: typeof item.multiplier_after === "number" ? item.multiplier_after : undefined,
        applied_at: typeof item.applied_at === "string" ? item.applied_at : undefined } satisfies Action;
    }));
    actions.push(...batch.filter((action) => action !== null));
  }
  return { events: actions, historyComplete: token === undefined };
}
