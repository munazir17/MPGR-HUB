// app/api/stocks-earn/markets/route.ts
import { NextResponse } from "next/server";
import { COINBASE_TOKENIZED_STOCKS_API } from "@/lib/stocks-earn/constants";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(
      `${COINBASE_TOKENIZED_STOCKS_API}?page_size=100`,
      { next: { revalidate: 60 } },
    );
    if (!res.ok) {
      return NextResponse.json({ assets: [], error: "upstream" }, { status: 200 });
    }
    const data = (await res.json()) as {
      tokens?: { symbol: string; name: string; contract_address: string; multiplier?: number; decimals?: number; nav_price?: number; nav_price_updated_at?: string }[];
    };
    const assets = (data.tokens ?? []).map((t) => ({
      symbol: t.symbol,
      name: t.name,
      address: t.contract_address,
      multiplier: t.multiplier,
      decimals: t.decimals,
      navPrice: t.nav_price,
      navPriceUpdatedAt: t.nav_price_updated_at,
    }));
    return NextResponse.json({ assets });
  } catch {
    return NextResponse.json({ assets: [] });
  }
}
