import test from "node:test";
import assert from "node:assert/strict";
import { decideVerdict, selectOhlcvCandidates } from "../lib/analysis.js";
import { isSolanaAddress } from "../lib/solana.js";

function metric(value) {
  return { value };
}

function profile(overrides = {}) {
  return {
    priceUsd: metric(1),
    totalReserveUsd: metric(2000000),
    largestPoolReserveUsd: metric(500000),
    poolsReturned: metric(5),
    holdersCount: metric(5000),
    top10ConcentrationPct: metric(20),
    change7dPct: metric(8),
    mintAuthority: metric("no"),
    freezeAuthority: metric("no"),
    honeypot: metric(false),
    gtVerified: metric(true),
    ...overrides,
  };
}

test("prefers an older pool with CoinGecko-listed counterpart over newer inflated pools", () => {
  const wsol = "So11111111111111111111111111111111111111112";
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const unknown = "11111111111111111111111111111112";
  const token = (address, name, coingecko_coin_id = null) => ({
    id: `solana_${address}`,
    type: "token",
    attributes: { address, name, coingecko_coin_id },
  });
  const pool = (address, name, createdAt, reserve, volume, base, quote) => ({
    id: `solana_${address}`,
    type: "pool",
    attributes: { address, name, pool_created_at: createdAt, reserve_in_usd: String(reserve), volume_usd: { h24: String(volume) } },
    relationships: {
      base_token: { data: { id: `solana_${base}` } },
      quote_token: { data: { id: `solana_${quote}` } },
    },
  });
  const pools = [
    pool("fresh-pool", "New / SOL", "2026-12-02T00:00:00Z", 8000000000, 9000000000, unknown, wsol),
    pool("old-unlisted", "Unknown / SOL", "2026-06-01T00:00:00Z", 5000000000, 10000000000, unknown, wsol),
    pool("old-listed", "SOL / USDC", "2026-05-01T00:00:00Z", 19000000, 70000000, wsol, usdc),
  ];
  const included = [
    token(wsol, "Wrapped SOL", "wrapped-solana"),
    token(usdc, "USD Coin", "usd-coin"),
    token(unknown, "Unlisted token"),
  ];

  const candidates = selectOhlcvCandidates(pools, included, wsol, Date.parse("2026-12-03T00:00:00Z"));

  assert.deepEqual(candidates.map((candidate) => candidate.address), ["old-listed", "old-unlisted"]);
  assert.equal(candidates[0].counterpartyCoinGeckoId, "usd-coin");
});

test("accepts known 32-byte Solana mint addresses", () => {
  assert.equal(isSolanaAddress("So11111111111111111111111111111111111111112"), true);
  assert.equal(isSolanaAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), true);
});

test("rejects malformed and wrong-length addresses", () => {
  assert.equal(isSolanaAddress("not-a-mint"), false);
  assert.equal(isSolanaAddress("11111111111111111111111111111111"), true);
  assert.equal(isSolanaAddress("111111111111111111111111111111111"), false);
});

test("returns SAFE only when strict market and provider-reported flags pass", () => {
  assert.equal(decideVerdict(profile()).verdict, "SAFE");
});

test("abstains instead of treating missing required evidence as zero", () => {
  assert.equal(decideVerdict(profile({ top10ConcentrationPct: metric(null) })).verdict, "ABSTAIN");
  assert.equal(decideVerdict(profile({ change7dPct: metric(null) })).verdict, "ABSTAIN");
});

test("avoids severe sourced liquidity and honeypot conditions", () => {
  assert.equal(decideVerdict(profile({ totalReserveUsd: metric(9000) })).verdict, "AVOID");
  assert.equal(decideVerdict(profile({ honeypot: metric("true") })).verdict, "AVOID");
});

test("cautions on concentration and extreme weekly movement", () => {
  assert.equal(decideVerdict(profile({ top10ConcentrationPct: metric(55) })).verdict, "CAUTION");
  assert.equal(decideVerdict(profile({ change7dPct: metric(-110) })).verdict, "CAUTION");
});
