import { NextRequest, NextResponse } from "next/server";
import { getCoinbaseDividendHistory } from "@/lib/earn/dividends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const ticker = request.nextUrl.searchParams.get("ticker");
  if (!ticker || ticker.length > 12) return NextResponse.json({ error: "Provide a B20 ticker." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const { events, historyComplete } = await getCoinbaseDividendHistory(ticker);
    return NextResponse.json({ source: "Coinbase Tokenized Stocks corporate-actions API", ticker, events, historyComplete,
      accounting: "Issuer-reinvested dividends are reflected in the B20 multiplier; there is no cash claim or separate reinvestment transaction for holders." },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Dividend history unavailable";
    return NextResponse.json({ error: message }, { status: message === "Unsupported B20 ticker" ? 400 : 503, headers: { "Cache-Control": "no-store" } });
  }
}
