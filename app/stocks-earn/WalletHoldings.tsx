"use client";

import { useMemo } from "react";
import { useAccount, useReadContracts } from "wagmi";
import { formatUnits, type Address } from "viem";
import { COINBASE_B20_TOKENIZED_STOCKS } from "@/lib/trade/tokenized-stocks";

const tickers = ["NVDAc", "AAPLc", "GOOGLc", "METAc", "AMZNc", "MSFTc", "TSLAc", "SPCXc", "SNDKc", "MSTRc"] as const;
const assets = tickers.map((ticker) => COINBASE_B20_TOKENIZED_STOCKS.find((asset) => asset.ticker === ticker)).filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));
const balanceAbi = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "", type: "uint256" }] }] as const;
const decimalsAbi = [{ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint8" }] }] as const;
const multiplierAbi = [{ type: "function", name: "multiplier", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256" }] }] as const;

export function WalletHoldings() {
  const { address, chainId, isConnected } = useAccount();
  const contracts = useMemo(() => address && chainId === 8453 ? assets.flatMap((asset) => [
    { address: asset.address as Address, abi: balanceAbi, functionName: "balanceOf" as const, args: [address] as const },
    { address: asset.address as Address, abi: decimalsAbi, functionName: "decimals" as const },
    { address: asset.address as Address, abi: multiplierAbi, functionName: "multiplier" as const },
  ]) : [], [address, chainId]);
  const { data, isLoading, isError, refetch } = useReadContracts({ contracts, query: { enabled: contracts.length > 0, refetchInterval: 30_000 } });
  if (!isConnected) return <div className="earn-card"><p className="earn-kicker">YOUR WALLET</p><h2>Connect to view stock balances</h2><p className="subtle">This read-only view uses the connected wallet on Base. No addresses or balances are displayed before connection.</p></div>;
  if (chainId !== 8453) return <div className="earn-card"><p className="earn-kicker">YOUR WALLET</p><h2>Switch to Base</h2><p className="subtle">Stock balance reads are only made on Base (chain ID 8453).</p></div>;
  if (isLoading) return <div className="earn-card"><p className="earn-kicker">YOUR WALLET</p><h2>Loading onchain balances…</h2><p className="subtle" role="status">Reading B20 token balances and multipliers from Base.</p></div>;
  if (isError || !data) return <div className="earn-card"><p className="earn-kicker">YOUR WALLET</p><h2>Balances unavailable</h2><p className="subtle">Base RPC reads failed. No cached or estimated holdings are shown.</p><button className="earn-refresh" type="button" onClick={() => void refetch()}>Retry reads</button></div>;
  const rows = assets.map((asset, index) => {
    const balance = data[index * 3]; const decimals = data[index * 3 + 1]; const multiplier = data[index * 3 + 2];
    if (balance?.status !== "success" || decimals?.status !== "success" || multiplier?.status !== "success" || typeof balance.result !== "bigint" || typeof decimals.result !== "number" || typeof multiplier.result !== "bigint") return { symbol: asset.ticker, error: true as const };
    return { symbol: asset.ticker, raw: formatUnits(balance.result, decimals.result), shares: formatUnits(balance.result * multiplier.result / (10n ** 18n), decimals.result), error: false as const };
  });
  const valid = rows.filter((row) => !row.error);
  const nonzero = valid.filter((row) => row.error === false && BigInt(row.raw.replace(".", "").replace(/^0+/, "") || "0") > 0n);
  return <section className="earn-card" aria-label="Wallet B20 stock balances"><div className="card-heading"><div><p className="earn-kicker">YOUR WALLET · BASE</p><h2>Tokenized stock balances</h2></div><span className="pill muted-pill">Read-only onchain</span></div>
    <p className="subtle">Raw B20 units and multiplier-scaled share equivalents, read from token contracts. Share equivalents are exposure display only—not dividend record-date entitlement.</p>
    {rows.length === 0 && <p className="morpho-empty">No requested tickers were found in the existing catalog.</p>}
    <div className="asset-table"><div className="asset-row asset-head"><span>Asset</span><span>Raw tokens</span><span>Share equivalents</span><span>Read status</span></div>{rows.map((row) => <div className="asset-row" key={row.symbol}><span className="asset-symbol"><i>{row.symbol.slice(0,1)}</i>{row.symbol}</span>{row.error ? <><span>—</span><span>—</span><span className="no">Read failed</span></> : <><span>{row.raw}</span><span>{row.shares}</span><span className="yes">Live</span></>}</div>)}</div>
    {nonzero.length === 0 && valid.length > 0 && <p className="subtle">No non-zero balances among successfully read assets.</p>}
    <p className="footnote">Partial token read failures are shown per asset and are not treated as zero balances. No USD valuation is shown because no market price was read for this wallet view.</p>
  </section>;
}
