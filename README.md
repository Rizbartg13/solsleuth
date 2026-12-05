# SolSleuth

SolSleuth is an evidence-linked Solana token due-diligence agent built for the Long Tail Hackathon AI Agents track. It accepts a mint address or token name/symbol search, validates Solana addresses, fetches CoinGecko Onchain data server-side, and returns `SAFE`, `CAUTION`, `AVOID`, or `ABSTAIN` when required evidence is insufficient.

> **Status:** Public repository at <https://github.com/Rizbartg13/solsleuth> with a live deployment at <https://solsleuth-xi.vercel.app>. Screenshots below are real captures from the hosted app (4 Dec 2026): BONK screened **SAFE**, and the negative control returned **ABSTAIN** as designed. No live CoinGecko responses or evaluated benchmark labels are claimed here — expected labels remain pre-run hypotheses.

## What it does

- Solana mint input validation using base58 decoding and a 32-byte public-key check; no wallet connection, signing, or transaction submission.
- CoinGecko search for names/symbols, followed by explicit mint selection when several results match. CoinGecko-listed candidates are visibly labeled and ranked ahead of unlisted lookalikes; listing is not a security endorsement.
- Server-only CoinGecko Onchain requests for token data, token info/holder distribution, token pools, and daily OHLCV from age-eligible pools returned for the analyzed mint (checking included base/quote addresses when available); known CoinGecko counterparties are preferred over newly created or unlisted pools.
- Four transparent outcomes. Missing required evidence produces an explicit `ABSTAIN`, never a fabricated zero or inferred risk score.
- A provenance record for every metric: endpoint, parameters, fetch timestamp, response status, JSON path, and the raw response body.
- A browser-local watchlist with manual rechecks. Alerts are emitted only for changed, sourced values; unchanged or unavailable values do not trigger change alerts.
- A public 10-token evaluation set plus a separate valid-address negative control for testing abstention.

## Run locally

Requires Node.js 22 or newer and a CoinGecko Pro key with Onchain API access.

```sh
npm install
cp .env.example .env.local
# Add COINGECKO_API_KEY to .env.local; never commit the real value.
npm run dev
```

Open `http://localhost:3000`. `COINGECKO_API_KEY` is read only by server routes and sent to CoinGecko in the `x-cg-pro-api-key` header. It is never returned to the browser. The application shows a clear configuration error if the key is absent.

Run the offline unit tests with `npm test`; build with `npm run build`.

## How Coingecko API is used

All market requests are made server-side to `https://pro-api.coingecko.com/api/v3` and are uncached. The official Pro authentication header is `x-cg-pro-api-key`.

- `GET /onchain/search/pools?query=…&network=solana&include=base_token,quote_token,dex` — name/symbol candidates and returned pool context.
- `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` — token attributes, including USD price and CoinGecko's token-wide `total_reserve_in_usd` when returned.
- `GET /onchain/networks/solana/tokens/{mint}/info` — token metadata and beta holder fields, including holder count and distribution when available.
- `GET /onchain/networks/solana/tokens/{mint}/pools?page=1&sort=h24_volume_usd_liquidity_desc&include=base_token,quote_token,dex` — first page of pools; SolSleuth independently sorts returned records by reserve instead of assuming response order.
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/day?aggregate=1&limit=9&currency=usd&token={mint}&include_empty_intervals=true` — daily candles for a seven-day change. The best-ranked matching pool at least seven days old is requested first; up to two fallback pools are requested in parallel only if its history is insufficient. At least 8 valid candles spanning 6+ days are still required.

Holder information is beta and may be unavailable. Top-holders enumeration is not required. Pool-page counts/aggregates are explicitly labeled as limited to the returned page. The app does not call the Analyst+-only dedicated top-holders endpoint. A CoinGecko error or plan restriction is shown in the evidence and may lead to abstention.

Official docs: [Authentication](https://docs.coingecko.com/reference/authentication-pro), [Token data](https://docs.coingecko.com/reference/token-data-contract-address), [Token info](https://docs.coingecko.com/reference/token-info-contract-address), [Token pools](https://docs.coingecko.com/reference/top-pools-contract-address), [Pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address), and [Search pools](https://docs.coingecko.com/reference/search-pools).

## How Solana is used

SolSleuth screens Solana mint addresses. It validates Base58 decoding and the 32-byte address length before making requests; this is format validation, not a direct RPC check that an account currently exists. Token, pool, holder, and candle evidence is fetched from CoinGecko Onchain on the `solana` network. This is the app's Solana onchain-data scope for track eligibility. SolSleuth does not connect a wallet, sign a message, or submit a transaction.

## Verdict rules

See [`docs/verdict-rules.md`](docs/verdict-rules.md) for exact v1.2 thresholds, required fields, abstention semantics, and limitations. AVOID reflects severe liquidity/concentration/honeypot evidence or compounded low-liquidity, low-holder, sharp-move stress; CAUTION reflects material market, concentration, holder, or volatility evidence; SAFE means none of those market thresholds was crossed. Unknown honeypot and verification flags are not treated as positive risk evidence, and mint/freeze authority values remain visible as provider-reported facts rather than automatic penalties. Required evidence and ABSTAIN rules are unchanged.

## Evaluation set

[`data/evaluation-set.json`](data/evaluation-set.json) contains ten public Solana mint candidates, expected review hypotheses, rationale, and an extra valid-address negative control that should abstain when it does not resolve to token data. Labels remain hypotheses rather than fixed live outputs because token liquidity and holder data change. The UI fetches one case at a time and does not retain a scored run; record each mint, timestamp, verdict, missing fields, and source evidence before treating the benchmark as scored. A delisted or incomplete case must return ABSTAIN when required data is missing.

## Repository and deployment

Public repository: <https://github.com/Rizbartg13/solsleuth>. Live deployment: <https://solsleuth-xi.vercel.app> (Vercel, auto-deploys on push). The repository's Dockerfile builds the app and runs Next.js on `0.0.0.0` at `$PORT` (default 8080) for other deployments. Set `COINGECKO_API_KEY` as a server-side environment variable. Do not use a `NEXT_PUBLIC_` prefix; API routes execute server-side and the key must not be exposed to browser code.

## Images

Real screenshots from the hosted app, captured 4 Dec 2026 (BONK mint `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, verdict **SAFE**; negative control mint `11111111111111111111111111111112`, verdict **ABSTAIN**). Two more captures live in [`docs/screenshots/`](docs/screenshots/) without being embedded here: `04-watchlist.png` (watchlist after recheck — no sourced metric changes, zero alerts) and `05-evaluation.png` (public evaluation set — ten token cases with expected labels).

![Search results for BONK — six same-name candidates, exact mint must be chosen](docs/screenshots/01-search.png)

![BONK screening outcome SAFE with coverage notes](docs/screenshots/02-verdict.png)

![Provenance — expanded CoinGecko TOKEN endpoint raw response](docs/screenshots/03-raw-response.png)

![Negative control — ABSTAIN, required fields unavailable, no zero filled in](docs/screenshots/06-abstain.png)

## Demo

[`DEMO-SCRIPT.md`](DEMO-SCRIPT.md) is a timed script designed for a 2:45 walkthrough. Demo video: `solsleuth-demo-16x9-v4.2.mp4` (2:34, 1280×720, H.264 + AAC) — a true-30fps screen recording of the live app being used (Xvfb + x11grab), narration verbatim from the script, subtitles in a dedicated letterbox strip, animated opening push-in, slow motion drifts on every hold, animated end card; attached to the hackathon submission. v4.2 fixes two defects the v4.1 crosscheck proved: all app footage is now rendered with a uniform 2:1 transform (v4.1 stretched it horizontally ×1.25 — the brand-mark logo measured 36×28px; in v4.2 it measures 36×36px square and the verdict badge is circular), and the S6 "Watchlist 1" is now a genuine re-recorded take (Bonk really added to the watchlist in-session) instead of the pixel transplant v4.1 used; narration, audio, subtitles, segment durations, and the S6 table are unchanged. Re-validation (Gemini 3 Flash, criteria X2/X3/X4/X5/X8/X9): 6/6 PASS. One marginal frame-diff window remains (110–112s, diff 0.97 vs the 1.0 line — the settled tail of the S4 drift, not a freeze; direct grabs at the S4→S5 cut measure 11.27). CoinGecko attribution is also shown in the app footer: **Powered by CoinGecko API**.

## Limitations and safety

SolSleuth is a data triage tool, not investment advice, a rug detector, or a smart-contract audit. It displays CoinGecko-reported mint/freeze authority and honeypot flags but does not independently verify them on-chain; it does not audit program code, lockups, issuer/redemption risk, or transaction execution. CoinGecko coverage and holder data vary by token and plan. Screenshots and live evaluations should disclose fetch timestamps and missing fields. Never send a real API key in chat, commit it, or include it in a screenshot.
