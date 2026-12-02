# SolSleuth verdict rules v1.0

These deterministic rules classify a narrow market-structure snapshot using CoinGecko-reported fields. They do not independently audit token code, transaction behavior, issuer solvency, liquidity locks, or legal risk. `SAFE` means only that the available market-structure and provider-reported indicators satisfy the thresholds below; it is not a guarantee or investment recommendation.

## Required evidence and abstention

The agent returns `ABSTAIN` if any required field is unavailable: token USD price, token-wide `total_reserve_in_usd`, at least one returned pool and its reserve, holder count, top-10 holder concentration, or a seven-day price change calculated from valid daily OHLCV. Missing values are never converted to zero. Failed, partial, or empty endpoint responses remain visible in the source records.

Seven-day change uses the first and last returned daily close only if at least eight valid candles span six or more days. OHLCV candidates come from page 1 of the token-specific pools response. When included base/quote token addresses are present, the pool must match the requested mint; if that relationship metadata is absent, the token-specific endpoint response is used. Dated candidates must be at least seven days old (pools without a creation date are probed only when no dated mature pool exists). Candidates with a CoinGecko-listed counterparty are preferred; candidates are ranked by 24-hour volume, then reported reserve. The highest-ranked candidate is requested first. Only if its response fails the candle gate are up to two fallback candidates requested in parallel; the first response meeting the gate supplies the metric. Newly created top-reserve pools are not used for a seven-day metric. If all eligible histories are insufficient or unavailable, the verdict still abstains rather than treating a missing change as zero.

## AVOID

Return `AVOID` when any sourced condition is true:

- CoinGecko token `total_reserve_in_usd` is below USD 10,000;
- the highest-reserve pool among records returned on the first token-pools page has `reserve_in_usd` below USD 10,000;
- reported top-10 holder concentration is at least 90%; or
- CoinGecko reports `is_honeypot` as `true`.

## CAUTION

If no AVOID condition applies, return `CAUTION` when any sourced condition is true:

- total reserve is below USD 100,000;
- highest returned pool reserve is below USD 50,000;
- top-10 holder concentration is at least 50%;
- holder count is below 1,000;
- absolute seven-day price movement is at least 100%;
- mint or freeze authority is not explicitly reported as `no`;
- honeypot status is not explicitly reported as `false`; or
- `gt_verified` is not explicitly `true`.

Complete evidence that fails to meet all SAFE thresholds also returns CAUTION.

## SAFE

Return `SAFE` only when all required fields are available and all of the following hold: total reserve at least USD 1,000,000; highest returned pool reserve at least USD 250,000; top-10 holder concentration at most 25%; holder count at least 1,000; absolute seven-day price movement below 50%; mint and freeze authorities explicitly `no`; CoinGecko honeypot status explicitly `false`; and GeckoTerminal `gt_verified` explicitly `true`. The UI qualifies this as passing a limited evidence screen. Authority, honeypot, and verification flags are CoinGecko-reported; SolSleuth does not independently verify them on-chain.

## Evidence and aggregation

Every metric exposes its CoinGecko endpoint, parameters, fetch timestamp, response status, JSON path, and the raw response body. Token `total_reserve_in_usd` is CoinGecko's token-wide reserve field. The largest-pool metric is independently calculated by sorting the first page of token-pools records by `reserve_in_usd`; its JSON path points to the selected record's original array index. It is not mislabeled as token-wide reserve, and no claim is made about pools beyond the returned page. Search requests include base/quote token resources so candidate mint identities are grounded in the returned response.

## Watchlist changes

Watchlists are stored in local browser storage. A manual recheck compares the previous sourced values with new sourced values. An alert is created only when both snapshots have a value and the new value differs, and the new metric points to a successful CoinGecko source record. Initial snapshots, identical values, unavailable metrics, and failed checks do not create change alerts. Unavailable fields preserve the last successful snapshot for a future comparison.
