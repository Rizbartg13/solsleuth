# SolSleuth verdict rules v1.1

These deterministic rules classify a narrow market-structure snapshot using CoinGecko-reported fields. They do not independently audit token code, transaction behavior, issuer solvency, liquidity locks, or legal risk. `SAFE` means only that the available required data does not cross the published market-structure thresholds; it is not a guarantee, an audit, or an investment recommendation. All CoinGecko figures are provider-reported observations and are not independently validated market truth.

## Required evidence and abstention

The agent returns `ABSTAIN` if any required field is unavailable: token USD price, token-wide `total_reserve_in_usd`, at least one returned pool and its reserve, holder count, top-10 holder concentration, or a seven-day price change calculated from valid daily OHLCV. Missing values are never converted to zero. Failed, partial, or empty endpoint responses remain visible in the source records. These evidence requirements are unchanged in v1.1.

Seven-day change uses the first and last returned daily close only if at least eight valid candles span six or more days. OHLCV candidates come from page 1 of the token-specific pools response. When included base/quote token addresses are present, the pool must match the requested mint; if that relationship metadata is absent, the token-specific endpoint response is used. Dated candidates must be at least seven days old (pools without a creation date are probed only when no dated mature pool exists). Candidates with a CoinGecko-listed counterparty are preferred; candidates are ranked by 24-hour volume, then reported reserve. The highest-ranked candidate is requested first. Only if its response fails the candle gate are up to two fallback candidates requested in parallel; the first response meeting the gate supplies the metric. Newly created top-reserve pools are not used for a seven-day metric. If all eligible histories are insufficient or unavailable, the verdict still abstains rather than treating a missing change as zero.

## AVOID

Return `AVOID` when any sourced condition is true:

- CoinGecko token `total_reserve_in_usd` is below USD 10,000;
- the highest-reserve pool among records returned on the first token-pools page has `reserve_in_usd` below USD 10,000;
- reported top-10 holder concentration is at least 90%;
- CoinGecko reports `is_honeypot` as `true`; or
- all four signs of compounded stress are present: total reserve below USD 25,000, largest returned pool below USD 50,000, fewer than 500 reported holders, and an absolute seven-day move of at least 50%.

The combined condition is intended to distinguish a sharp move in a thin, poorly distributed market from volatility by itself. It uses reported values and is not a claim about intent or fraud.

## CAUTION

If no AVOID condition applies, return `CAUTION` when any sourced market condition is true:

- total reserve is below USD 100,000;
- highest returned pool reserve is below USD 50,000;
- top-10 holder concentration is at least 65%;
- holder count is below 1,000; or
- absolute seven-day price movement is at least 50%.

The concentration rule is calibrated in v1.1: the v1.0 text named 50% as a caution trigger, while its SAFE gate capped concentration at 25%, so values above 25% effectively defaulted to CAUTION. The v1.1 direct caution threshold is 65%. A 50% share alone was too blunt for this narrow screen: provider holder distributions can include custodial, exchange, or other operational accounts and the available data does not classify beneficial ownership. A 65% threshold reserves a caution for stronger concentration evidence; 90% remains severe.

The effective liquidity floors for SAFE also change: v1.0 required total reserve of at least USD 1,000,000 and largest pool of at least USD 250,000, while v1.1 uses the existing caution boundaries of USD 100,000 and USD 50,000. This avoids automatically treating an asset as cautionary in the wide middle band despite no defined low-liquidity trigger, while preserving the separate AVOID cutoffs below USD 10,000. The holder floor remains 1,000. The weekly-move caution boundary is effectively unchanged at 50%: v1.0 explicitly listed 100%, but its SAFE rule required less than 50% and values in between fell through to CAUTION; v1.1 states the effective 50% boundary and provides a direct reason.

## SAFE and provider status facts

If all required evidence is present and none of the AVOID or CAUTION market conditions applies, return `SAFE`. This is a limited market-structure screen, not a claim that the token, issuer, or contract is safe.

CoinGecko-reported mint authority, freeze authority, honeypot status, and GeckoTerminal verification remain visible in the sourced metric table. They do not automatically downgrade a result merely because a field is active, unknown, or not verified:

- Unknown honeypot status is unverified/missing provider evidence, not affirmative evidence that a token is a honeypot. Only an explicit `true` triggers the honeypot AVOID rule; an unknown value is never represented as a clean bill of health.
- Mint and freeze authority values, including `yes`, are disclosed as provider-reported facts rather than generic market-risk scores. For stablecoins, an authority may be part of issuer operation and can also matter to holders; this screen does not assess the issuer's controls, redemption, backing, or freeze policy. The value is not hidden or rewritten.
- `gt_verified` is a directory/verification status, not direct evidence of market safety, so lack of verification alone does not change the verdict.

This separation prevents missing provider metadata or a stablecoin's disclosed authority flag from being mistaken for an observed market-structure risk. It does not imply that these facts are harmless. SolSleuth does not independently verify any of these flags on-chain.

## Evidence and aggregation

Every metric exposes its CoinGecko endpoint, parameters, fetch timestamp, response status, JSON path, and raw response body. Token `total_reserve_in_usd` is CoinGecko's token-wide reserve field. The largest-pool metric is independently calculated by sorting the first page of token-pools records by `reserve_in_usd`; its JSON path points to the selected record's original array index. It is not mislabeled as token-wide reserve, and no claim is made about pools beyond the returned page. Search requests include base/quote token resources so candidate mint identities are grounded in the returned response. CoinGecko responses can be incomplete, inconsistent, or stale; the app presents them as evidence from that provider, not independently validated truth.

## Watchlist changes

Watchlists are stored in local browser storage. A manual recheck compares the previous sourced values with new sourced values. An alert is created only when both snapshots have a value and the new value differs, and the new metric points to a successful CoinGecko source record. Initial snapshots, identical values, unavailable metrics, and failed checks do not create change alerts. Unavailable fields preserve the last successful snapshot for a future comparison.
