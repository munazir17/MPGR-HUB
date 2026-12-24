import { NextResponse } from "next/server";
import { getRedis } from "@/lib/api/redis";

const VOLUME_KEY = "mpgr:hub:lending-volume:usd";
const COUNT_KEY = "mpgr:hub:lending-volume:count";

/**
 * Records volume that flows through MPGR HUB Stocks Earn (supply / borrow).
 * Called by the client after a successful wallet-signed action.
 * Stored in Redis so /api/agent/stats can add it to Total Value Traded.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { usd?: number; type?: string };
    const usd = Number(body.usd);
    if (!Number.isFinite(usd) || usd <= 0 || usd > 10_000_000) {
      return NextResponse.json({ ok: false, error: "invalid usd" }, { status: 400 });
    }

    const redis = getRedis();
    if (!redis) {
      return NextResponse.json({ ok: false, error: "redis unavailable" }, { status: 503 });
    }

    const atomic = Math.round(usd * 1_000_000);
    await redis.incrby(VOLUME_KEY, atomic);
    await redis.incr(COUNT_KEY);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function GET() {
  try {
    const redis = getRedis();
    if (!redis) return NextResponse.json({ usd: 0, count: 0 });

    const [usdAtomic, count] = await Promise.all([
      redis.get(VOLUME_KEY),
      redis.get(COUNT_KEY),
    ]);

    const usd = Number(usdAtomic ?? 0) / 1_000_000;
    return NextResponse.json({ usd, count: Number(count ?? 0) });
  } catch {
    return NextResponse.json({ usd: 0, count: 0 });
  }
}
