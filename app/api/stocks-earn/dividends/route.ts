// app/api/stocks-earn/dividends/route.ts
import { NextResponse } from "next/server";
import { fetchDividendEvents } from "@/lib/stocks-earn/dividend-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol");
  if (!symbol || !/^[A-Za-z0-9]{1,12}$/.test(symbol)) {
    return NextResponse.json({ events: [] }, { status: 400 });
  }
  const events = await fetchDividendEvents(symbol);
  return NextResponse.json({ events });
}
