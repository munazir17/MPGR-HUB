# Stocks Earn Architecture — MPGR HUB

## Audit Summary (2026-12-21)

### Existing Project
- Next.js 16 App Router, React 18, TypeScript strict, Tailwind, Wagmi/RainbowKit/Viem on Base mainnet.
- Tokenized stocks: full B20 catalog in `lib/trade/tokenized-stocks.ts` (sourced from Coinbase API).
- Wallet: SIWE sessions, user-controlled signing only. No private keys.
- Existing Earn: rewards, staking, token-lock, leaderboard (untouched).
- PaigerSwap 0.25% fee, Agent, MCP, games: protected.

### Protocol Reality
- **Aave V4 on Base**: Equities Hub / Mag-7 Spoke accepts multiple Coinbase B20 stocks as **collateral only** for borrowing USDC. Stocks themselves are not borrowable. Chainlink total-return feeds. Collateral factors and caps set by governance/LlamaRisk. More assets added over time via ARFC.
- **Morpho Blue on Base**: Isolated markets for select B20 (AAPLc, GOOGLc, NVDAc, METAc, SPCXc and others) vs USDC. Variable and fixed (Midnight). Curator-set LLTV. Morpho core: `0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb`.
- **Dividends**: Official B20 mechanism. Cash dividends are automatically reinvested by the issuer into more underlying shares after withholding + Coinbase fee. Reflected solely by increasing the on-chain `uiMultiplier` (ERC-8056). Raw `balanceOf` never changes. Holders do not receive cash. Chainlink total-return feeds already include the multiplier. **Do not implement a second reinvestment path.**

## Architecture

Modular under `lib/earn/` and `app/stocks-earn/`:

- `types.ts` — shared interfaces
- `compatibility.ts` — expandable AssetCompatibilityService (hardcoded verified matrix + future on-chain discovery)
- `dividend.ts` — DividendService (reads multiplier, explains auto-reinvestment, no fake yields)
- `adapters/` — AaveAdapter, MorphoAdapter (protocol-specific, shared interface)
- Dashboard reuses existing design system (dark Base-native, primary blue, gold accent).

All transactions remain user-authorized via existing wallet flow. No new databases. Upstash for optional caching only.

## Compatibility Matrix (verified as of Dec 2026)

| Asset | Tradable | Aave Collateral | Morpho Collateral | Notes |
|-------|----------|-----------------|-------------------|-------|
| AAPLc | Yes | Yes | Yes | Core |
| AMZNc | Yes | Yes | Partial | Aave yes |
| GOOGLc | Yes | Yes | Yes | |
| METAc | Yes | Yes | Yes | |
| MSFTc | Yes | Yes | - | Aave |
| NVDAc | Yes | Yes | Yes | |
| TSLAc | Yes | Yes | - | Aave |
| SPCXc | Yes | Yes | Yes | |
| MSTRc | Yes | Yes | - | Later Aave addition |
| Others | Yes | Check | Check | Expandable engine |

Unsupported assets are clearly marked. No unofficial markets created.

## Next Steps
1. Wire live Aave/Morpho APIs or on-chain reads for APY, utilization, health factor.
2. Position tracking via user address.
3. Transaction preparation (supply/borrow/repay) with simulation.
4. Corporate actions API for dividend history display.
5. Tests + production build.

Never fabricate rates or positions.