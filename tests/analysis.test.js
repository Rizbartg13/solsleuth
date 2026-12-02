import test from "node:test";
import assert from "node:assert/strict";
import { decideVerdict } from "../lib/analysis.js";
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
