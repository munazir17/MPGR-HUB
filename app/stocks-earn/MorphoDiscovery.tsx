"use client";

import { useEffect, useState } from "react";

const stocks = ["AAPLc", "AMZNc", "GOOGLc", "METAc", "MSFTc", "NVDAc", "TSLAc", "SPCXc", "SNDKc", "MSTRc"] as const;
type Candidate = { marketId: string; loanToken: string; collateralToken: string; oracle: string; irm: string; lltvWad: string; status: string };
type Payload = { markets: Candidate[]; note: string };
type Result = { symbol: string; payload: Payload };
type Failure = { symbol: string; message: string };

export function MorphoDiscovery() {
  const [symbol, setSymbol] = useState<string>(stocks[0]);
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const loading = result?.symbol !== symbol && failure?.symbol !== symbol;
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/earn/morpho/markets?asset=${encodeURIComponent(symbol)}`, { signal: controller.signal })
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "Market discovery unavailable"); return body as Payload; })
      .then((payload) => setResult({ symbol, payload }))
      .catch((cause: unknown) => { if (!controller.signal.aborted) setFailure({ symbol, message: cause instanceof Error ? cause.message : "Market discovery unavailable" }); });
    return () => controller.abort();
  }, [symbol]);
  const current = result?.symbol === symbol ? result.payload : null;
  const error = failure?.symbol === symbol ? failure.message : null;

  return <div className="morpho-discovery"><div className="morpho-controls"><label htmlFor="earn-stock-select">Filter listed Morpho Blue markets by B20 collateral</label><select id="earn-stock-select" value={symbol} onChange={(event) => setSymbol(event.target.value)}>{stocks.map((asset) => <option key={asset}>{asset}</option>)}</select></div>
    {loading && <p className="subtle" role="status">Checking Morpho’s Base market registry…</p>}
    {error && <p className="morpho-error" role="alert">Live discovery unavailable: {error}. No market actions are available.</p>}
    {current && (current.markets.length ? <div className="morpho-list">{current.markets.map((market) => <article className="morpho-row" key={market.marketId}><div><strong>{symbol} / {market.loanToken.slice(0, 6)}…{market.loanToken.slice(-4)}</strong><small>Listed market · LLTV {(Number(market.lltvWad) / 1e16).toLocaleString(undefined, { maximumFractionDigits: 2 })}%</small></div><a href={`https://app.morpho.org/base/market/${market.marketId}`} target="_blank" rel="noreferrer">Inspect on Morpho ↗</a><span>Actions disabled</span></article>)}</div> : <div className="morpho-empty">No listed Morpho Blue market found for {symbol} as collateral on Base.</div>)}
    {current && <small className="footnote">{current.note} Morpho registry information is discovery data, not an endorsement or MPGR eligibility determination. APY, liquidity, oracle freshness, on-chain configuration, and token transfer policy are not verified here.</small>}
  </div>;
}
