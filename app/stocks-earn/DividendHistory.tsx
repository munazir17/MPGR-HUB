"use client";

import { useEffect, useState } from "react";
const tickers = ["AAPLc", "AMZNc", "GOOGLc", "METAc", "MSFTc", "NVDAc", "TSLAc", "SPCXc", "SNDKc", "MSTRc"] as const;
type Dividend = { id: string; status: string; terms?: { ex_date?: string; payment_date?: string; dividend_rate_per_share?: string }; multiplier_before?: number; multiplier_after?: number };
type History = { ticker: string; events: Dividend[]; historyComplete: boolean };
type Failure = { ticker: string; message: string };
export function DividendHistory() {
  const [ticker, setTicker] = useState<string>(tickers[0]);
  const [history, setHistory] = useState<History | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const loading = history?.ticker !== ticker && failure?.ticker !== ticker;
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/earn/dividends?ticker=${encodeURIComponent(ticker)}`, { signal: controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Dividend source unavailable"); return data as { events: Dividend[]; historyComplete: boolean }; })
      .then(data => setHistory({ ticker, events: data.events, historyComplete: data.historyComplete }))
      .catch((cause: unknown) => { if (!controller.signal.aborted) setFailure({ ticker, message: cause instanceof Error ? cause.message : "Dividend history unavailable" }); });
    return () => controller.abort();
  }, [ticker]);
  const current = history?.ticker === ticker ? history.events : null;
  const error = failure?.ticker === ticker ? failure.message : null;
  return <div className="morpho-discovery"><div className="morpho-controls"><label htmlFor="dividend-ticker">Issuer-recorded cash dividend actions</label><select id="dividend-ticker" value={ticker} onChange={event => setTicker(event.target.value)}>{tickers.map(item => <option key={item}>{item}</option>)}</select></div>
    {loading && <p className="subtle" role="status">Loading issuer corporate-action history…</p>}{error && <p className="morpho-error" role="alert">History unavailable: {error}. No estimated entitlement is shown.</p>}
    {current && (current.length ? current.map(event => <article className="morpho-row" key={event.id}><div><strong>{event.status === "CORPORATE_ACTION_STATUS_APPLIED" ? "Applied dividend reinvestment" : "Announced dividend"}</strong><small>Per-share dividend: ${event.terms?.dividend_rate_per_share ?? "—"} · Ex-date: {event.terms?.ex_date ?? "—"} · Payment date: {event.terms?.payment_date ?? "—"}</small></div><span>{event.multiplier_before !== undefined && event.multiplier_after !== undefined ? `Multiplier ${event.multiplier_before} → ${event.multiplier_after}` : "Multiplier not yet applied"}</span></article>) : <div className="morpho-empty">No issuer-recorded cash dividend actions for {ticker}.</div>)}
    {history?.ticker === ticker && !history.historyComplete && <p className="morpho-error" role="status">Showing a bounded recent history only; additional issuer pages were not fetched.</p>}
    <small className="footnote">Coinbase handles reinvestment into underlying exposure; holders do not receive a separate cash payment. This history is issuer-level, not a wallet entitlement or individualized dividend accounting. Your share-equivalent exposure changes as the onchain multiplier changes.</small>
  </div>;
}
