import { NextRequest, NextResponse } from "next/server";
import { discoverMorphoMarketsForStock } from "@/lib/earn/morpho";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get("asset");
  if (!symbol || symbol.length > 12) {
    return NextResponse.json({ error: "Provide a supported stock asset symbol." }, { status: 400, headers: noStore });
  }
  try {
    const markets = await discoverMorphoMarketsForStock(symbol);
    return NextResponse.json({ chainId: 8453, source: "Morpho public REST API", asOf: new Date().toISOString(),
      markets, transactionEnabled: false, note: "Registry-listed candidates only. MPGR has not independently verified oracle health, token policy compatibility, current liquidity, rates, or risk parameters; no transaction actions are enabled." },
      { headers: { ...noStore, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Market discovery unavailable";
    const status = message === "Unsupported stock symbol" ? 400 : 503;
    return NextResponse.json({ error: message }, { status, headers: noStore });
  }
}
