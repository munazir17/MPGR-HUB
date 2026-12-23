// app/api/stocks-earn/morpho/route.ts
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(
      "https://api.morpho.org/v0/blue/markets?chain_id=8453&listed=true&limit=100",
      { next: { revalidate: 120 } },
    );
    if (!res.ok) {
      return NextResponse.json({ markets: [], error: "upstream" });
    }
    const data = await res.json();
    // Filter to markets that might involve B20 (collateral symbol ending in c)
    const markets = (data.data ?? data.markets ?? []).filter((m: any) => {
      const coll = m.collateral_token?.symbol ?? m.collateralToken?.symbol ?? "";
      return coll.endsWith("c") || coll.endsWith("C");
    });
    return NextResponse.json({ markets: markets.slice(0, 20) });
  } catch {
    return NextResponse.json({ markets: [] });
  }
}
