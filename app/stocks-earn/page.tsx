import Link from "next/link";
import { ArrowUpRight, BarChart3, CircleDollarSign, ShieldCheck, Wallet } from "lucide-react";
import { b20EarnCompatibility } from "@/lib/earn/compatibility";
import "./earn.css";
import { MorphoDiscovery } from "./MorphoDiscovery";
import { DividendHistory } from "./DividendHistory";
import { WalletHoldings } from "./WalletHoldings";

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
          <p className="earn-lede">Compare lending opportunities and monitor your positions. Only registry-listed market candidates are shown; stock collateral actions stay disabled pending independent risk verification.</p></div>
        <div className="earn-status"><span className="status-dot"/> READ-ONLY MARKET STATUS <small>Onchain integrations are not yet enabled</small></div>
      </section>
      <section className="earn-metrics" aria-label="Portfolio overview">{metrics.map(({ label, value, icon: Icon }) => <article key={label}><Icon size={18}/><span>{label}</span><strong>{value}</strong></article>)}</section>
      <div id="portfolio" className="earn-wallet"><WalletHoldings /></div>
      <nav className="earn-tabs" aria-label="Stocks Earn sections"><a className="active" href="#overview">Overview</a><a href="#markets">Earn markets</a><a href="#borrow">Borrow</a><a href="#dividends">Dividends</a><a href="#compatibility">Compatibility</a></nav>
      <section className="earn-grid" id="overview">
        <article className="earn-card wide" id="markets"><div className="card-heading"><div><p className="earn-kicker">EARN</p><h2>Supply markets</h2></div><span className="pill muted-pill">Morpho registry lookup</span></div><div className="empty-state"><div className="empty-icon"><BarChart3 size={22}/></div><h3>Discover listed stock-collateral markets</h3><p>Market listing is not equivalent to safety review or MPGR transaction support. APY and liquidity stay blank until independently verified.</p></div><MorphoDiscovery /></article>
        <article className="earn-card" id="borrow"><p className="earn-kicker">BORROW</p><h2>Borrow against eligible assets</h2><div className="borrow-callout"><ShieldCheck size={19}/><p><b>Transactions unavailable</b><br/>Aave V4&apos;s Base Equities/MAG7 market is documented with seven B20 assets as collateral, but MPGR has not completed live reserve verification, risk monitoring, or wallet transaction integration.</p></div><p className="subtle">Health factor, LTV, liquidation threshold, and liquidity are unavailable until sourced from a verified market.</p></article>
        <article className="earn-card" id="dividends"><p className="earn-kicker">DIVIDENDS</p><h2>Issuer corporate actions</h2><p className="subtle">Coinbase documents dividend reinvestment via its B20 multiplier; it is not a cash payment or an MPGR reinvestment trade.</p><DividendHistory /></article>
      </section>
      <section className="earn-card compatibility" id="compatibility"><div className="card-heading"><div><p className="earn-kicker">ASSET COMPATIBILITY</p><h2>Coinbase tokenized stocks</h2></div><span className="pill safe-pill">Fail-closed policy</span></div><p className="subtle">Tradability is distinct from protocol support. Listed below are B20 assets known to the existing MPGR HUB trading catalog. Aave V4 Base documentation configures the seven named MAG7 assets as collateral; Morpho registry results are separately discoverable below. MPGR transaction actions remain disabled until live protocol, oracle, liquidity, policy, and risk checks are implemented.</p><div className="asset-table"><div className="asset-row asset-head"><span>Asset</span><span>Base trading</span><span>Aave V4 collateral</span><span>MPGR actions</span></div>{b20EarnCompatibility.map((asset) => <div className="asset-row" key={asset.symbol}><span className="asset-symbol"><i>{asset.symbol.slice(0,1)}</i>{asset.symbol}</span><span className="yes">Permissionless*</span><span className={asset.aaveV4CollateralConfigured ? "yes" : "no"}>{asset.aaveV4CollateralConfigured ? "Configured†" : "Not verified"}</span><span className="no">Disabled</span></div>)}</div><small className="footnote">* Existing catalog indicates permissionless secondary market trading. † Aave V4 Base Equities/MAG7 collateral configuration is documented for AAPLc, AMZNc, GOOGLc, METAc, MSFTc, NVDAc, TSLAc only; this registry does not check current onchain activation, wallet-specific legal eligibility, oracle freshness or parameter health, and MPGR actions remain disabled. See the <a href="https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV4Base.sol" target="_blank" rel="noreferrer">official Aave address book</a>.</small></section>
      <footer className="earn-footer">Lending position analytics and USD valuation are withheld until verified live sources and protocol adapters are implemented. The public registry and corporate-action endpoints above are read-only. Lending involves liquidation and smart-contract risk.</footer>
    </main>
  );
}
