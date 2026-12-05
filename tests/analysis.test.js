import test from "node:test";
import assert from "node:assert/strict";
import { decideVerdict, selectOhlcvCandidates } from "../lib/analysis.js";
import { isSolanaAddress } from "../lib/solana.js";
import { rankSearchCandidates } from "../lib/search.js";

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

test("applies the 50% concentration threshold while provider flags remain informational", () => {
  const wsol = profile({
    top10ConcentrationPct: metric(59.94),
    mintAuthority: metric("No active authority reported"),
    freezeAuthority: metric("No active authority reported"),
    honeypot: metric(null),
    gtVerified: metric(null),
  });
  const usdc = profile({
    top10ConcentrationPct: metric(38.97),
    mintAuthority: metric("yes"),
    freezeAuthority: metric("yes"),
    honeypot: metric(null),
    gtVerified: metric(null),
  });

  assert.equal(decideVerdict(wsol).verdict, "CAUTION");
  assert.equal(decideVerdict(usdc).verdict, "SAFE");
  assert.equal(decideVerdict(profile({ top10ConcentrationPct: metric(49.99) })).verdict, "SAFE");
});

test("abstains instead of treating missing required evidence as zero", () => {
  assert.equal(decideVerdict(profile({ top10ConcentrationPct: metric(null) })).verdict, "ABSTAIN");
  assert.equal(decideVerdict(profile({ change7dPct: metric(null) })).verdict, "ABSTAIN");
  assert.equal(decideVerdict(profile({ poolsReturned: metric(0) })).verdict, "ABSTAIN");
});

test("avoids severe sourced conditions including compounded illiquidity and market stress", () => {
  assert.equal(decideVerdict(profile({ totalReserveUsd: metric(9000) })).verdict, "AVOID");
  assert.equal(decideVerdict(profile({ honeypot: metric("true") })).verdict, "AVOID");
  assert.equal(decideVerdict(profile({
    totalReserveUsd: metric(11975),
    largestPoolReserveUsd: metric(23219),
    holdersCount: metric(251),
    change7dPct: metric(55),
  })).verdict, "AVOID");
});

test("cautions on material concentration, restored reserve floors, low holders, or large weekly moves", () => {
  assert.equal(decideVerdict(profile({ top10ConcentrationPct: metric(50) })).verdict, "CAUTION");
  assert.equal(decideVerdict(profile({ change7dPct: metric(-50) })).verdict, "CAUTION");
  assert.equal(decideVerdict(profile({ holdersCount: metric(999) })).verdict, "CAUTION");
  assert.equal(decideVerdict(profile({ totalReserveUsd: metric(999999) })).verdict, "CAUTION");
  assert.equal(decideVerdict(profile({ largestPoolReserveUsd: metric(249999) })).verdict, "CAUTION");
  assert.equal(decideVerdict(profile({ totalReserveUsd: metric(1000000), largestPoolReserveUsd: metric(250000) })).verdict, "SAFE");
});

test("ranks CoinGecko-listed search candidates ahead of unlisted lookalikes", () => {
  const ranked = rankSearchCandidates([
    { mint: "lookalike", reserveUsd: 9000000, coingeckoCoinId: null },
    { mint: "catalogued", reserveUsd: 1000, coingeckoCoinId: "known-token" },
  ]);

  assert.deepEqual(ranked.map((candidate) => candidate.mint), ["catalogued", "lookalike"]);
});
