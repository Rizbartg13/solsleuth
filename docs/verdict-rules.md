# SolSleuth verdict rules v1.2

These deterministic rules classify a narrow market-structure snapshot using CoinGecko-reported fields. They do not independently audit token code, transaction behavior, issuer solvency, liquidity locks, or legal risk. `SAFE` means only that required evidence is present and none of the published market-structure caution or avoid thresholds is crossed; it is not a guarantee, audit, or investment recommendation. CoinGecko figures are provider-reported observations, not independently validated market truth.

## Required evidence and abstention

The agent returns `ABSTAIN` if any required field is unavailable: token USD price, token-wide `total_reserve_in_usd`, at least one returned pool and its reserve, holder count, top-10 holder concentration, or a seven-day price change calculated from valid daily OHLCV. Missing values are never converted to zero. Failed, partial, or empty endpoint responses remain visible in the source records. The evidence gate is unchanged: at least eight valid daily candles must span six or more days for `change7dPct`.

OHLCV comes from page 1 of the token-specific pools response. When included base/quote addresses are present, a candidate must match the requested mint; if relationship metadata is absent, the token-specific endpoint response is used. Dated candidates must be at least seven days old (unknown-age pools are probed only when no dated mature pool exists). Candidates with a CoinGecko-listed counterparty are preferred, then ranked by 24-hour volume and reported reserve. The first candidate is requested before up to two parallel fallbacks. A sufficiently historical pool must pass the same candle gate; newly created pools are not used to manufacture seven-day evidence. If no history passes, the result is `ABSTAIN`.

## AVOID

Return `AVOID` when any sourced condition is true:

- CoinGecko token `total_reserve_in_usd` is below USD 10,000;
- the highest-reserve pool among records returned on the first token-pools page has `reserve_in_usd` below USD 10,000;
- reported top-10 holder concentration is at least 90%;
- CoinGecko reports `is_honeypot` as `true`; or
- all four compounded-stress conditions hold: total reserve below USD 25,000, largest returned pool below USD 50,000, fewer than 500 reported holders, and an absolute seven-day move of at least 50%.

The compounded condition distinguishes a sharp move in a thin, low-holder market from volatility alone. It uses provider-reported values and is not a claim about intent or fraud.

## CAUTION

If no AVOID condition applies, return `CAUTION` when any sourced market condition is true:

- token-wide total reserve is below USD 1,000,000;
- largest returned pool reserve is below USD 250,000;
- top-10 holder concentration is at least 50%;
- holder count is below 1,000; or
- absolute seven-day price movement is at least 50%.

The v1.2 calibration restores the explicit 50% top-10 concentration threshold. A majority held by ten accounts is a straightforward concentration warning; the 90% AVOID boundary remains separate. This is not a claim of beneficial ownership: CoinGecko's distribution may include custodial or operational accounts that SolSleuth cannot classify. The threshold was restored from v1.0 rather than chosen to fit expected token labels.

The SAFE liquidity floors are restored to USD 1,000,000 token-wide reserve and USD 250,000 for the largest returned pool. These are conservative minimums for passing this market-structure screen, not universal definitions of adequate liquidity. The prior v1.1 floors of USD 100,000 and USD 50,000 allowed assets with a wide middle-band liquidity deficit to pass SAFE; restoring the v1.0 floors makes that limitation explicit while keeping the existing USD 10,000 severe AVOID cutoffs. Each reserve field has a distinct meaning: token-wide reserve is provider-reported across its aggregate, while largest pool is only the greatest record on the returned first page.

The holder floor remains 1,000. The weekly-move caution boundary remains effectively 50%: v1.1 states this effective boundary directly, because the earlier SAFE gate already required less than 50%. No threshold is altered to force a target benchmark distribution; live evidence and any mismatch are reported separately.

## SAFE and provider status facts

If all required fields are present and none of the AVOID or CAUTION market conditions applies, return `SAFE`. It is a limited market-structure screen, not a claim that the token, issuer, or contract is safe.

CoinGecko-reported mint authority, freeze authority, honeypot status, and GeckoTerminal verification remain visible in the metric table and do not automatically downgrade a result merely because a field is active, unknown, or unverified:

- Unknown honeypot status is unverified provider evidence, not affirmative evidence that a token is a honeypot. Only an explicit `true` triggers the honeypot AVOID rule; unknown is not a clean bill of health.
- Mint and freeze authority values, including `yes`, are disclosed facts rather than generic market-risk scores. For stablecoins, this screen does not assess issuer controls, redemption, backing, or freeze policy; the values are not hidden or rewritten.
- `gt_verified` is a directory/verification status, not direct evidence of market safety, so lack of verification alone does not change the verdict.

SolSleuth does not independently verify these CoinGecko flags on-chain. A separate quality warning is emitted if a returned pool reserve exceeds the reported token-wide reserve; the two provider aggregates are shown as reported and the discrepancy is not silently reconciled or used as an automatic verdict trigger.

## Evidence and aggregation

Every metric exposes its endpoint, parameters, fetch timestamp, response status, JSON path, and raw response body. The largest-pool metric is independently calculated by sorting the first page of token-pools records by `reserve_in_usd`; no claim is made about pools beyond that page. CoinGecko responses can be incomplete, inconsistent, or stale. Search candidates with a CoinGecko coin ID are marked and ranked ahead of unlisted lookalikes, then sorted by returned reserve; “CoinGecko-listed” is not a security endorsement.

## Watchlist changes

Watchlists are stored in local browser storage. A manual recheck compares prior sourced values with new sourced values. An alert is created only when both snapshots have values, the value changed, and the new metric points to a successful source record. Initial snapshots, identical values, unavailable metrics, and failed checks do not create change alerts. Unavailable fields preserve the last successful snapshot for a future comparison.
