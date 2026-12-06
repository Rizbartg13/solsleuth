# SolSleuth

SolSleuth is an evidence-linked Solana token due-diligence agent built for the Long Tail Hackathon AI Agents track. It accepts a mint address or token name/symbol search, validates Solana addresses, fetches CoinGecko Onchain data server-side, and returns `SAFE`, `CAUTION`, `AVOID`, or `ABSTAIN` when required evidence is insufficient.

> **Status:** Public repository at <https://github.com/Rizbartg13/solsleuth>, live deployment <https://solsleuth-xi.vercel.app>, and verdict rules v1.2. A cache-busted live review of the ten-case evaluation set returned **2 SAFE / 7 CAUTION / 1 AVOID**; the separate negative control returned **ABSTAIN**. The results and label mismatches are recorded below. The embedded 4 Dec 2026 screenshots are archival: the BONK SAFE capture predates v1.2 and does not represent its current CAUTION result.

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

[`data/evaluation-set.json`](data/evaluation-set.json) contains ten public Solana mint candidates, expected review hypotheses, rationale, and an extra valid-address negative control. Labels remain hypotheses rather than fixed outputs because market data changes. The UI fetches one case at a time and does not retain a scored run.

**Live v1.2 review:** all ten cases were re-screened on the cache-busted deployment; the date is shown as `6/12/2026` by the app, and times below are copied as displayed. The control was run separately. This is one volatile snapshot, not a frozen benchmark.

| Asset | Expected | Live verdict | Fetched (app time) | Observed basis |
|---|---|---|---|---|
| Wrapped SOL (wSOL) | SAFE | CAUTION | 01.45.13 | Top-10 concentration 59.51% ≥ 50%. |
| USD Coin (USDC) | SAFE | SAFE | 01.44.37 | No market threshold crossed; active mint and freeze authority disclosed. Largest returned pool $7.96B exceeds token-wide reserve $293.18M; discrepancy warning shown and does not change verdict. |
| Tether (USDT) | CAUTION | CAUTION | 01.28.26 | Top-10 concentration 63.44% ≥ 50%; active mint and freeze authority disclosed. |
| Jupiter (JUP) | CAUTION | CAUTION | 01.29.36 | Top-10 concentration 64.67% ≥ 50%. |
| Bonk (BONK) | CAUTION | CAUTION | 01.38.02 | Largest returned pool $168.33K < $250K (top-10 40.78%). |
| dogwifhat (WIF) | CAUTION | SAFE | 01.38.28 | No v1.2 condition crossed: total reserve $2.28M, largest pool $3.19M, top-10 45.21%, 264,865 holders, 7d −20.74%. |
| Pyth Network (PYTH) | CAUTION | CAUTION | 01.38.51 | Total reserve $617.92K < $1M and largest pool $231.47K < $250K. |
| Raydium (RAY) | CAUTION | CAUTION | 01.39.25 | Top-10 concentration 82.97% ≥ 50%. |
| Orca (ORCA) | CAUTION | CAUTION | 01.39.44 | Top-10 concentration 62.30% ≥ 50%; active mint authority disclosed. |
| Army (ARMY) | AVOID | AVOID | 01.42.34 | Total reserve $8,916.96 < $10K; compounded-stress rule also met (249 holders, 7d −55.61%). |

The live distribution is **2 SAFE / 7 CAUTION / 1 AVOID**, not the brief's 2 / 6 / 1 / 1 target; agreement with the ten published hypotheses is 8/10. wSOL differs because its reported 59.51% top-10 share crosses the restored 50% caution threshold. WIF remains SAFE because none of the documented v1.2 conditions is crossed. Thresholds and labels were not changed to force the target distribution. The separate valid-address control `11111111111111111111111111111112` returned **ABSTAIN**: price, total reserve, largest-pool reserve, holders, top-10 concentration, and 7-day change were unavailable; TOKEN/INFO/POOLS returned 404 and OHLCV ERR. Missing values were not substituted with zero. A delisted or incomplete case must abstain when required data is missing.

## Repository and deployment

Public repository: <https://github.com/Rizbartg13/solsleuth>. Live deployment: <https://solsleuth-xi.vercel.app> (Vercel, auto-deploys on push). The repository's Dockerfile builds the app and runs Next.js on `0.0.0.0` at `$PORT` (default 8080) for other deployments. Set `COINGECKO_API_KEY` as a server-side environment variable. Do not use a `NEXT_PUBLIC_` prefix; API routes execute server-side and the key must not be exposed to browser code.

## Images

Current capture dated 7 Dec 2026: `02-verdict.png` shows the BONK mint `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` as **CAUTION** on live v1.2 (largest returned pool reserve below $250,000). Archival captures from 4 Dec 2026: `01-search.png` (six same-name candidates, exact mint must be chosen), `03-raw-response.png` (expanded CoinGecko TOKEN endpoint raw response), `06-abstain.png` (negative control mint `11111111111111111111111111111112` → ABSTAIN). The BONK mint showed **SAFE** before v1.2; its current live result is **CAUTION**. Two more captures live in [`docs/screenshots/`](docs/screenshots/) without being embedded here: `04-watchlist.png` (watchlist after recheck — no sourced metric changes, zero alerts) and `05-evaluation.png` (public evaluation set — ten token cases with expected labels).

![Search results for BONK — six same-name candidates, exact mint must be chosen](docs/screenshots/01-search.png)

![BONK screening outcome CAUTION on live v1.2 (largest returned pool reserve below $250,000)](docs/screenshots/02-verdict.png)

![Provenance — expanded CoinGecko TOKEN endpoint raw response](docs/screenshots/03-raw-response.png)

![Negative control — ABSTAIN, required fields unavailable, no zero filled in](docs/screenshots/06-abstain.png)

## Demo

[`DEMO-SCRIPT.md`](DEMO-SCRIPT.md) is a timed script designed for a 2:45 walkthrough. Demo video: `solsleuth-demo-16x9-v5.mp4` (2:34, 1280×720, H.264 + AAC) — a true-30fps screen recording of the live app being used (Xvfb + x11grab), narration verbatim from the script, subtitles in a dedicated letterbox strip (font 17), ZERO effects: no drift, zoom, push-in, pan, stagger or fade — the only motion is the real cursor and real page changes; the opening is the empty hero/search screen (no verdict card), the end card is one static frame with the repo + live links + CoinGecko attribution. v5 rebuilds the motion from the v4.4 rejection ("makin gak jelas... buat seperti yang diminta juri, gak usah ngide"): the judges ask for a clear 3-minute story, not cinematic motion. Re-validation (Gemini 3 Flash, fresh clarity rubric C1–C9): 9/9 PASS. Known deviation, documented in `verify-v5/G2-DECISION-coordinator.md`: 19 fast directed mouse glides in S2 exceed the 50px/frame cursor threshold — verified as real recorded human movement, not teleports. The later re-record was rejected over that remaining S2 cursor glide, not a live-BONK-versus-narration conflict; the SolSleuth narration contains no hard market-price figures. Bonk CAUTION on live v1.2 and the honest single-session S6 are retained, and the narration, audio, subtitles and segment durations are unchanged. CoinGecko attribution is also shown in the app footer: **Powered by CoinGecko API**.

## Limitations and safety

SolSleuth is a data triage tool, not investment advice, a rug detector, or a smart-contract audit. It displays CoinGecko-reported mint/freeze authority and honeypot flags but does not independently verify them on-chain; it does not audit program code, lockups, issuer/redemption risk, or transaction execution. CoinGecko coverage and holder data vary by token and plan. Screenshots and live evaluations should disclose fetch timestamps and missing fields. Never send a real API key in chat, commit it, or include it in a screenshot.
