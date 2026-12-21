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
- Explicitly avoids sample APY, fabricated TVL, dividend estimates, and claims of MPGR reinvestment. The wallet panel reads connected-wallet raw B20 balances and token multiplier/decimals from Base through wagmi; it does not fake zero for failed reads or calculate USD values without verified prices.
- Morpho Base registry discovery is read-only and filters by catalog-validated collateral address; no transaction is produced and returned data is labeled candidate-only.
- Coinbase's official corporate-actions API supplies cash dividend terms and multiplier before/after fields; output is issuer event history, never wallet-specific entitlement.
- Focused regression tests cover the fail-closed policy.

## Integration / risk status (updated 2026-12-21)

- **Morpho Blue public discovery: implemented read-only.** `GET /api/earn/morpho/markets?asset=NVDAc` queries Morpho's official REST registry (`https://api.morpho.org/v0/blue/markets`) for Base chain 8453 and a catalog-validated collateral address, with `listed=true`. The handler validates market ID, chain, addresses, LLTV, and response structure. The UI shows registry-listed candidates and explicitly disables transactions. This is not an onchain risk review and does not provide APY/state/positions. Morpho's official docs enumerate `/v0/blue/markets`, market state, APY averages, user positions and liquidity endpoints: https://docs.morpho.org/api/.
- **Morpho transaction/position adapter: blocked.** Discovery alone does not verify oracle live/fresh price, market state, liquidity, token permission/policy compatibility, or user risk. No execution code is added. The Morpho Action API is described as requiring an API key; direct Blue calls need reviewed ABIs, calldata building and onchain simulation. The UI cannot supply/withdraw/borrow/repay.
- **Aave V4 Base Equities Hub verified as a protocol deployment, not integrated.** Aave governance deployment thread confirms the Base Equities Hub and MAG7 spoke: https://governance.aave.com/t/arfc-deploy-aave-v4-on-base/25427. Official address book source: https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV4Base.sol. Verified identifiers include Hub `0xa4d5947Eb727A052bae69C593FfC84247EC9864E`, MAG7 spoke `0x17905Db0e4A3514467539956c084180616AE7B8D`, and spoke oracle `0xaBaf048fD7675Ea34a84332371ffd5D55E322A47`. The deployment's initial design describes seven Coinbase stocks as collateral-only and USDC as the sole borrowable asset. No Aave interfaces/ABIs, asset registry, onchain reads, rate/position service, or wallet actions were implemented here; thus there are no Aave actions in MPGR HUB.
- **B20 stock collateral:** protocol-level Aave V4 configuration documents AAPLc, AMZNc, GOOGLc, METAc, MSFTc, NVDAc, TSLAc as equities in its Base hub; this does not certify all B20 tickers, user eligibility, current operation, liquidity, oracle freshness, or token transfer policy. The Morpho endpoint only reports registry-listed configurations and keeps actions disabled. MPGR has not enabled collateral workflows.
- **Dividends: issuer corporate-action history implemented read-only.** `GET /api/earn/dividends?ticker=NVDAc` calls the official Coinbase Tokenized Stocks corporate-actions API, paginates bounded list results and fetches detail records, validates them, and filters cash-dividend events. The dashboard displays issuer per-share terms and multiplier before/after only when supplied. B20 cash dividends are reinvested by the issuer into underlying shares and reflected through the multiplier, not paid as cash or separately reinvested by MPGR. API event history is issuer-level and is not a personal wallet entitlement. No duplicate/reinvestment transaction is made.
- **Wallet-level dividend/share exposure: not implemented.** Proper historical entitlement cannot be inferred from current wallet balance. User-specific exposure would require historical balance snapshots at the relevant effective/record time and applying the corresponding B20 multiplier; no such indexer/history source exists in this scope.
- **Oracle:** Base's official B20 documentation describes Chainlink total-return feeds, corporate-action pauses and staleness constraints: https://docs.base.org/build-on-base/integrate-defi/list-tokenized-stocks. Existing catalog feed references do not automatically confer MPGR-approved collateral.
- No smart contracts or transaction execution code changed. PaigerSwap fee/executor, Agent, MCP, stock swap routes, and portfolio services remain untouched.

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
