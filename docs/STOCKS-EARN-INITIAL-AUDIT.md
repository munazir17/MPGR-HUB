# Stocks Earn — initial audit and implementation boundary

## Repository audit (2026-12-21)

- Next.js 16 App Router; React 18; TypeScript; wagmi/RainbowKit and viem on Base (8453).
- Existing wallet/provider lifecycle is in `components/providers.tsx`, `lib/wagmi.ts`; do not introduce another wallet.
- Existing tokenized-stock trading is under `lib/trade/tokenized-stocks.ts`, order/quote API routes under `app/api/trade/stocks/`, and Agent stock context under `lib/agent-stocks-config.ts`. Existing B20 source-of-truth comments point to Coinbase's tokenized-stock catalog and Base documentation; B20s are ERC-20-compatible extensions; primary issuance/redemption is AP-only and secondary trading is a swap. Existing trading must remain unaffected.
- MCP (`app/api/mcp`, `lib/mcp`) is intentionally kept separate; no new autonomous transaction capability added.
- Redis/KV (`@upstash/redis`) exists, but no need to add persistence or jobs before a real event source and idempotent ingestion design are proven.
- Existing package already includes viem; no dependency added.

## Delivered in this change

- New responsive, dark Stocks Earn landing page at `/stocks-earn`, using the current B20 catalog and clearly separating secondary trading from lending/collateral support.
- `lib/earn/compatibility.ts` is a fail-closed compatibility boundary: existing catalog entries are marked lendable/collateral-ineligible until protocol market configuration is verified. It never enables a transaction.
- Explicitly avoids sample APY, fabricated balances/TVL, dividend estimates, and claims of reinvestment. The page warns that lending is unverified rather than inferring support.
- Focused regression tests cover the fail-closed policy.

## Integration / risk status

- Aave Base market discovery, rates, account positions, and supply/withdraw/borrow/repay: **not integrated**. This change has no Aave contract addresses or transaction ABI and cannot prepare/broadcast lending calls.
- Morpho market/vault discovery, positions, supply/withdraw/borrow/repay: **not integrated**. No deployment assumptions are hardcoded.
- Tokenized stocks: they remain tradable according to the pre-existing trading catalog; **none is designated lending-supported or collateral-eligible** by this implementation. Compatibility listed in UI is unknown/unverified, not a claim no future market can support them. Transfer restrictions and jurisdiction-specific eligibility require issuer and legal review beyond this repo's catalog.
- Dividends: **no verified entitlement/distribution/reinvestment source or official reinvestment integration** was identified in the checked-in app. No dividend capture or reinvestment claims/workflows are implemented. Requires issuer documentation/API/contract and user-authorized trading flow.
- Oracle: the existing B20 catalog carries Chainlink feed references for several stocks and a Coinbase B20 oracle registry constant; these are used by existing stock trading logic. This does not mean those feeds are lending-protocol collateral oracles.
- No smart contracts or transaction execution code changed. PaigerSwap fee/executor, Agent, MCP, stock swap routes, and portfolio services were not modified.

## Verification

- `npm ci`: passed; npm reports 95 dependency audit findings (14 low, 39 moderate, 41 high, 1 critical) in the existing dependency tree; not remediated in this scoped feature.
- `npm run typecheck`: passed.
- Focused Vitest: `lib/earn/compatibility.test.ts`, 2 tests passed.
- Targeted ESLint on changed TS/TSX files: passed.
- Full `npm test -- --reporter=dot`: started but exceeded the 180-second command window; no final suite result.
- `npm run build`: blocked by existing `next/font/google` requesting Google Fonts, unreachable in this sandbox. No product-code compilation error was reported before the external font fetch failure.
- No mainnet transactions or read-only contract checks were executed. The supplied tool network constraints do not include protocol API/RPC hosts.

## Production readiness

This is an honest first UI/compatibility slice, **not** the requested production lending ecosystem. There are no market data environment variables required by this slice. Before enabling actions: verify current Aave/Morpho Base deployments from their official registries, dynamically discover market configuration, independently validate token/oracle/risk parameters, build read-only market/account adapters, then wallet-signed transactions with simulation and receipt verification. Dividend tracking additionally requires authoritative issuer event/accounting data and verified user entitlement. No deployment or PR should represent these integrations as complete.
