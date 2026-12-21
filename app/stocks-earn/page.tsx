import Link from "next/link";
import { ArrowUpRight, BarChart3, CircleDollarSign, ShieldCheck, Wallet } from "lucide-react";
import { b20EarnCompatibility } from "@/lib/earn/compatibility";
import "./earn.css";

export const metadata = { title: "Stocks Earn · MPGR HUB", description: "Verified lending markets and tokenized stock compatibility on Base." };

const metrics = [
  { label: "Your supplied", value: "Connect wallet", icon: Wallet },
  { label: "Your borrowed", value: "Connect wallet", icon: CircleDollarSign },
  { label: "Available markets", value: "Not verified", icon: BarChart3 },
  { label: "Collateral eligible", value: "None verified", icon: ShieldCheck },
];

export default function StocksEarnPage() {
  return (
    <main className="earn-shell">
      <header className="earn-header">
        <Link href="/" className="earn-brand">MPGR HUB <span> / STOCKS EARN</span></Link>
        <Link href="/agent" className="earn-link">Trade stocks <ArrowUpRight size={15} /></Link>
      </header>
      <section className="earn-hero">
        <div><p className="earn-kicker">BASE · LENDING & BORROWING</p><h1>Make your assets<br/><em>work harder.</em></h1>
          <p className="earn-lede">Compare lending opportunities and monitor your positions. Only verified live markets are shown; tokenized stock collateral is disabled unless the protocol explicitly supports it.</p></div>
        <div className="earn-status"><span className="status-dot"/> READ-ONLY MARKET STATUS <small>Onchain integrations are not yet enabled</small></div>
      </section>
      <section className="earn-metrics" aria-label="Portfolio overview">{metrics.map(({ label, value, icon: Icon }) => <article key={label}><Icon size={18}/><span>{label}</span><strong>{value}</strong></article>)}</section>
      <nav className="earn-tabs" aria-label="Stocks Earn sections"><a className="active" href="#overview">Overview</a><a href="#markets">Earn markets</a><a href="#borrow">Borrow</a><a href="#dividends">Dividends</a><a href="#compatibility">Compatibility</a></nav>
      <section className="earn-grid" id="overview">
        <article className="earn-card wide" id="markets"><div className="card-heading"><div><p className="earn-kicker">EARN</p><h2>Supply markets</h2></div><span className="pill muted-pill">No verified live data</span></div><div className="empty-state"><div className="empty-icon"><BarChart3 size={22}/></div><h3>Markets are being verified</h3><p>Supply APY and liquidity will appear only after querying and validating protocol market data. No estimated rates or placeholder yields are displayed.</p></div></article>
        <article className="earn-card" id="borrow"><p className="earn-kicker">BORROW</p><h2>Borrow against eligible assets</h2><div className="borrow-callout"><ShieldCheck size={19}/><p><b>Borrowing unavailable</b><br/>No collateral markets have been verified for this dashboard. Do not assume B20 stocks can be used as collateral.</p></div><p className="subtle">Health factor, LTV, liquidation threshold, and liquidity are unavailable until sourced from a verified market.</p></article>
        <article className="earn-card" id="dividends"><p className="earn-kicker">DIVIDENDS</p><h2>Dividend reinvestment</h2><p className="subtle">No verified issuer dividend entitlement or automatic reinvestment mechanism is configured. MPGR HUB does not infer dividend rights from token ownership.</p><span className="pill muted-pill">Tracking not enabled</span></article>
      </section>
      <section className="earn-card compatibility" id="compatibility"><div className="card-heading"><div><p className="earn-kicker">ASSET COMPATIBILITY</p><h2>Coinbase tokenized stocks</h2></div><span className="pill safe-pill">Fail-closed policy</span></div><p className="subtle">Tradability is distinct from protocol support. Listed below are B20 assets known to the existing MPGR HUB trading catalog. Lending and collateral remain disabled until verified individually against current Aave and Morpho Base configurations.</p><div className="asset-table"><div className="asset-row asset-head"><span>Asset</span><span>Base trading</span><span>Lending</span><span>Collateral</span></div>{b20EarnCompatibility.map((asset) => <div className="asset-row" key={asset.symbol}><span className="asset-symbol"><i>{asset.symbol.slice(0,1)}</i>{asset.symbol}</span><span className="yes">Permissionless*</span><span className="no">Unverified</span><span className="no">Not eligible</span></div>)}</div><small className="footnote">* Existing catalog indicates permissionless secondary market trading; this is not a protocol lending approval.</small></section>
      <footer className="earn-footer">Market data and position analytics are intentionally withheld until connected to verified sources. Lending involves liquidation and smart-contract risk.</footer>
    </main>
  );
}
