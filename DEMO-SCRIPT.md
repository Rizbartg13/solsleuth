# SolSleuth demo script (2:45 target)

## 0:00–0:20 — Problem

“Token pages are full of numbers, but those numbers often arrive without context or provenance. SolSleuth is an AI-agent-style due-diligence workflow for Solana tokens: it searches a name or symbol, verifies the mint, and refuses to guess when evidence is incomplete.”

## 0:20–0:45 — Search and identity

“Search BONK. Search results can contain multiple pools or similarly named assets, so I select the exact mint and verify the full address before screening. The mint is verified on Solana onchain data via CoinGecko's onchain API. The CoinGecko API key stays on the server; the browser receives only result data.”

## 0:45–1:20 — Evidence-backed screen

“Here is the verdict and the sourced inputs behind it: price, token-wide reserve, the largest returned pool, holder count and top-ten concentration, authority and honeypot status, and seven-day OHLCV change. For the weekly change, SolSleuth checks mature pools matching this mint, prefers a CoinGecko-listed counterparty, and requests fallback candidates in parallel only if the best candidate lacks enough history. Every figure has an endpoint, parameters, request duration, fetch timestamp, response path, and expandable raw response. Pool-page and token-wide reserve values are kept distinct.”

## 1:20–1:50 — Abstention and rules

“Holder concentration is beta data and can be missing. When required market, holder, or seven-day candle evidence is unavailable even after checking eligible pool histories, SolSleuth returns ABSTAIN rather than filling in a zero or weakening the rule. Unknown honeypot status is unverified evidence, not an affirmative honeypot finding; an explicit true flag is severe. Mint and freeze authority values are displayed as CoinGecko-reported facts, not automatic caution triggers, and are not independently verified here. SAFE is a narrow market-structure screen, not a security audit or an investment recommendation.”

## 1:50–2:20 — Watchlist

“I add this mint to the local watchlist and recheck it. The first snapshot is not an alert. On later checks, only changed sourced values—including market figures or provider status flags—are added to the alert history; unchanged values, unavailable metrics, and failed checks do not create change alerts.”

## 2:20–2:45 — Evaluation and close

“The public evaluation set contains ten named Solana mints and a separate negative control for abstention. Its expected labels are explicitly marked as pre-run hypotheses; live results must be timestamped and reviewed against evidence. SolSleuth is powered by CoinGecko API, and it makes no trade or wallet signature.”

**Demo checklist:** capture the current fetch time, mint, verdict, coverage notes, one expanded raw response, and the watchlist change explanation. Replace the illustrative SVGs with real hosted-app screenshots/GIFs before submission.
