import { cgRequest, sourceUnavailable } from "./coingecko.js";

const NETWORK = "solana";

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sourceMetric(value, sourceId, sourcePath, unit, derivation = null) {
  return {
    value: numberOrNull(value),
    unit,
    sourceId,
    sourcePath,
    ...(derivation ? { derivation } : {}),
  };
}

function sourceValue(value, sourceId, sourcePath, unit) {
  return { value: value === undefined ? null : value, unit, sourceId, sourcePath };
}

function findTopTenDistribution(value, path = "/data/attributes/holders/distribution_percentage") {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const item = value[index];
      if (!item || typeof item !== "object") continue;
      const label = String(item.label || item.name || item.bucket || item.key || "").toLowerCase();
      if (/top[ _-]?10|top ten/.test(label)) {
        const percentage = numberOrNull(item.percentage ?? item.value ?? item.share);
        if (percentage !== null) return { value: percentage, path: `${path}/${index}/percentage` };
      }
    }
  }

  if (!value || typeof value !== "object") return null;
  for (const [key, entry] of Object.entries(value)) {
    if (/^top[ _-]?10(?:_percentage|_percent|_pct)?$/i.test(key)) {
      const percentage = numberOrNull(typeof entry === "object" ? entry.percentage ?? entry.value : entry);
      if (percentage !== null) return { value: percentage, path: `${path}/${key}` };
    }
  }
  for (const [key, entry] of Object.entries(value)) {
    if (entry && typeof entry === "object") {
      const found = findTopTenDistribution(entry, `${path}/${key}`);
      if (found) return found;
    }
  }
  return null;
}

function findHolderCount(info) {
  const holders = info?.holders;
  const value = numberOrNull(holders?.count ?? info?.holder_count ?? info?.holders_count);
  if (value === null) return null;
  const path = holders?.count !== undefined
    ? "/data/attributes/holders/count"
    : info?.holder_count !== undefined
      ? "/data/attributes/holder_count"
      : "/data/attributes/holders_count";
  return { value, path };
}

function tokenAttributes(response) {
  return response?.data?.attributes || {};
}

function poolAddress(item) {
  const attributes = item?.attributes || {};
  return attributes.address || String(item?.id || "").replace(/^solana_/, "");
}

function tokenAddress(resource) {
  return resource?.attributes?.address || String(resource?.id || "").replace(/^solana_/, "");
}

function poolCandidate(item, includedById, mint) {
  const relationships = item?.relationships || {};
  const relatedTokens = ["base_token", "quote_token"]
    .map((key) => includedById.get(relationships[key]?.data?.id))
    .filter(Boolean);
  const relatedAddresses = relatedTokens.map(tokenAddress).filter(Boolean);
  const targetTokenIndex = relatedTokens.findIndex((token) => tokenAddress(token) === mint);
  const hasRelationshipAddresses = relatedAddresses.length > 0;
  const targetTokenMatched = targetTokenIndex >= 0;
  const counterparty = targetTokenMatched
    ? relatedTokens.find((_, index) => index !== targetTokenIndex) || null
    : null;
  const attributes = item?.attributes || {};
  const createdAtMs = Date.parse(attributes.pool_created_at || "");
  const createdAt = Number.isFinite(createdAtMs) ? createdAtMs : null;

  return {
    item,
    address: poolAddress(item),
    name: attributes.name || null,
    createdAt,
    poolCreatedAt: attributes.pool_created_at || null,
    reserveUsd: numberOrNull(attributes.reserve_in_usd),
    volume24hUsd: numberOrNull(attributes.volume_usd?.h24),
    targetTokenMatched,
    targetTokenMatchKnown: hasRelationshipAddresses,
    counterpartyName: counterparty?.attributes?.name || null,
    counterpartyCoinGeckoId: counterparty?.attributes?.coingecko_coin_id || null,
  };
}

export function selectOhlcvCandidates(poolItems, included, mint, now = Date.now(), limit = 3) {
  const includedById = new Map((Array.isArray(included) ? included : []).map((item) => [item.id, item]));
  const candidates = (Array.isArray(poolItems) ? poolItems : [])
    .map((item) => poolCandidate(item, includedById, mint))
    .filter((candidate) => candidate.address && (!candidate.targetTokenMatchKnown || candidate.targetTokenMatched));
  const matureBefore = now - 7 * 86400 * 1000;
  const mature = candidates.filter((candidate) => candidate.createdAt !== null && candidate.createdAt <= matureBefore);
  const unknownAge = candidates.filter((candidate) => candidate.createdAt === null);
  const eligible = mature.length ? mature : unknownAge;

  return eligible
    .sort((a, b) => Number(Boolean(b.counterpartyCoinGeckoId)) - Number(Boolean(a.counterpartyCoinGeckoId))
      || (b.volume24hUsd ?? -1) - (a.volume24hUsd ?? -1)
      || (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1))
    .slice(0, limit);
}

function poolSelectionDiagnostics(poolItems, included, mint, now, candidates, largestPool) {
  const includedById = new Map((Array.isArray(included) ? included : []).map((item) => [item.id, item]));
  const matchingPools = (Array.isArray(poolItems) ? poolItems : [])
    .map((item) => poolCandidate(item, includedById, mint))
    .filter((candidate) => candidate.address && (!candidate.targetTokenMatchKnown || candidate.targetTokenMatched));
  const matureBefore = now - 7 * 86400 * 1000;
  const tooRecent = matchingPools.filter((candidate) => candidate.createdAt !== null && candidate.createdAt > matureBefore);
  const largest = largestPool ? poolCandidate(largestPool, includedById, mint) : null;
  const largestWasTooRecent = largest?.createdAt !== null && largest?.createdAt > matureBefore;

  return {
    kind: "pool-selection",
    candidatePoolCount: candidates.length,
    maturePoolCount: matchingPools.filter((candidate) => candidate.createdAt !== null && candidate.createdAt <= matureBefore).length,
    unknownAgePoolCount: matchingPools.filter((candidate) => candidate.createdAt === null).length,
    tooRecentPoolCount: tooRecent.length,
    requiredAgeDays: 7,
    skippedLargestPool: largestWasTooRecent ? {
      name: largest.name,
      address: largest.address,
      poolCreatedAt: largest.poolCreatedAt,
      reserveUsd: largest.reserveUsd,
      reason: "Pool is younger than the 7-day history eligibility threshold.",
    } : null,
    tooRecentExamples: tooRecent.slice(0, 3).map(({ name, address, poolCreatedAt }) => ({ name, address, poolCreatedAt })),
  };
}

function candleDiagnostics(response, candles, candidate) {
  const rawRows = response?.data?.attributes?.ohlcv_list;
  const spanSeconds = candles.length > 1 ? candles[candles.length - 1].timestamp - candles[0].timestamp : 0;
  return {
    poolAddress: candidate.address,
    poolName: candidate.name,
    poolCreatedAt: candidate.poolCreatedAt,
    poolReserveUsd: candidate.reserveUsd,
    counterpartyName: candidate.counterpartyName,
    counterpartyCoinGeckoId: candidate.counterpartyCoinGeckoId,
    rawRowCount: Array.isArray(rawRows) ? rawRows.length : 0,
    validCandleCount: candles.length,
    spanDays: Number((spanSeconds / 86400).toFixed(2)),
    sevenDayChangeAvailable: sevenDayChange(candles) !== null,
  };
}

function parseOhlcv(response) {
  const rows = response?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => Array.isArray(row) && row.length >= 6 && row.slice(0, 6).every((value) => Number.isFinite(Number(value))))
    .map((row) => ({ timestamp: Number(row[0]), close: Number(row[4]) }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

function sevenDayChange(candles) {
  if (candles.length < 8) return null;
  const first = candles[0];
  const last = candles[candles.length - 1];
  if (last.timestamp - first.timestamp < 6 * 86400 || first.close <= 0) return null;
  return ((last.close - first.close) / first.close) * 100;
}

export function decideVerdict(metrics) {
  const required = [
    metrics.priceUsd,
    metrics.totalReserveUsd,
    metrics.largestPoolReserveUsd,
    metrics.poolsReturned,
    metrics.holdersCount,
    metrics.top10ConcentrationPct,
    metrics.change7dPct,
  ];
  const missing = required.filter((metric) => !metric || metric.value === null);
  if (missing.length || metrics.poolsReturned.value < 1) {
    return {
      verdict: "ABSTAIN",
      summary: "Not enough sourced market and holder data to make a defensible classification.",
      reasons: ["One or more required CoinGecko fields are unavailable; missing values are not treated as zero."],
    };
  }

  const totalReserve = metrics.totalReserveUsd.value;
  const largestPool = metrics.largestPoolReserveUsd.value;
  const top10 = metrics.top10ConcentrationPct.value;
  const holders = metrics.holdersCount.value;
  const change7d = metrics.change7dPct.value;
  const honeypot = metrics.honeypot?.value;

  const severe = [];
  if (totalReserve < 10000) severe.push("Reported total reserve is below $10,000.");
  if (largestPool < 10000) severe.push("Largest returned pool reserve is below $10,000.");
  if (top10 >= 90) severe.push("Reported top-10 holder concentration is at least 90%.");
  if (honeypot === true || String(honeypot).toLowerCase() === "true") severe.push("CoinGecko reports this token as a honeypot.");
  if (totalReserve < 25000 && largestPool < 50000 && holders < 500 && Math.abs(change7d) >= 50) {
    severe.push("Low reported reserves and holder count coincide with a seven-day move of at least 50%, indicating compounded illiquidity and market stress.");
  }
  if (severe.length) {
    return { verdict: "AVOID", summary: "The sourced indicators cross a severe market-structure risk threshold.", reasons: severe };
  }

  const caution = [];
  if (totalReserve < 1000000) caution.push("Reported total reserve is below $1,000,000.");
  if (largestPool < 250000) caution.push("Largest returned pool reserve is below $250,000.");
  if (top10 >= 50) caution.push("Reported top-10 holder concentration is at least 50%.");
  if (holders < 1000) caution.push("Reported holder count is below 1,000.");
  if (Math.abs(change7d) >= 50) caution.push("Reported seven-day price movement is at least 50% in either direction.");
  if (caution.length) {
    return { verdict: "CAUTION", summary: "One or more sourced market indicators call for heightened caution.", reasons: caution };
  }

  return {
    verdict: "SAFE",
    summary: "No defined market-structure risk threshold was crossed; this is not a finding that the token is safe or legitimate.",
    reasons: ["Required market and holder evidence is present and the published screen thresholds are met. Provider status flags are disclosed separately and are not treated as adverse evidence when unknown."],
  };
}

export async function analyzeMint(mint) {
  const analysisStartedAt = Date.now();
  const tokenPath = `/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(mint)}`;
  const infoPath = `${tokenPath}/info`;
  const poolsPath = `${tokenPath}/pools`;
  const [tokenResult, infoResult, poolsResult] = await Promise.all([
    cgRequest("token", tokenPath, { include: "top_pools" }),
    cgRequest("info", infoPath),
    cgRequest("pools", poolsPath, { page: 1, sort: "h24_volume_usd_liquidity_desc", include: "base_token,quote_token,dex" }),
  ]);

  const sources = [tokenResult.source, infoResult.source, poolsResult.source];
  const token = tokenAttributes(tokenResult.data);
  const info = tokenAttributes(infoResult.data);
  const poolItems = Array.isArray(poolsResult.data?.data) ? poolsResult.data.data : [];
  const rankedPools = poolItems.map((item, index) => ({ item, index })).sort((left, right) => {
    const a = numberOrNull(left.item?.attributes?.reserve_in_usd) ?? -1;
    const b = numberOrNull(right.item?.attributes?.reserve_in_usd) ?? -1;
    return b - a;
  });
  const largestPoolEntry = rankedPools[0] || null;
  const largestPool = largestPoolEntry?.item || null;
  const selectedPoolAddress = largestPool ? poolAddress(largestPool) : null;
  const ohlcvCandidates = selectOhlcvCandidates(
    poolItems,
    poolsResult.data?.included,
    mint,
    analysisStartedAt,
  );
  poolsResult.source.analysis = poolSelectionDiagnostics(
    poolItems,
    poolsResult.data?.included,
    mint,
    analysisStartedAt,
    ohlcvCandidates,
    largestPool,
  );
  const ohlcvParams = { aggregate: 1, limit: 9, currency: "usd", token: mint, include_empty_intervals: true };
  const requestOhlcvCandidate = async (candidate, index) => {
    const result = await cgRequest(
      index === 0 ? "ohlcv" : `ohlcv-${index + 1}`,
      `/onchain/networks/${NETWORK}/pools/${encodeURIComponent(candidate.address)}/ohlcv/day`,
      ohlcvParams,
    );
    const candles = parseOhlcv(result.data);
    result.source.analysis = candleDiagnostics(result.data, candles, candidate);
    result.source.analysis.selectionRank = index + 1;
    return { ...result, candidate, candles };
  };
  const ohlcvResults = [];
  if (ohlcvCandidates.length) {
    const firstCandidate = await requestOhlcvCandidate(ohlcvCandidates[0], 0);
    ohlcvResults.push(firstCandidate);
    if (sevenDayChange(firstCandidate.candles) === null && ohlcvCandidates.length > 1) {
      const fallbacks = await Promise.all(ohlcvCandidates.slice(1).map((candidate, index) => requestOhlcvCandidate(candidate, index + 1)));
      ohlcvResults.push(...fallbacks);
    }
  }
  const chosenOhlcv = ohlcvResults.find((result) => sevenDayChange(result.candles) !== null)
    || ohlcvResults[0]
    || null;
  if (chosenOhlcv) {
    sources.push(...ohlcvResults.map((result) => result.source));
  } else {
    const reason = poolItems.length
      ? "CoinGecko returned no matching pool with at least 7 days of known history; the app did not request OHLCV from newly created pools."
      : "CoinGecko returned no pool address for an OHLCV request.";
    sources.push({
      id: "ohlcv",
      endpoint: "Not requested because no sufficiently historical pool was available on page 1.",
      params: ohlcvParams,
      fetchedAt: new Date().toISOString(),
      durationMs: 0,
      status: null,
      rawResponse: null,
      error: reason,
      analysis: { candidatePoolCount: 0, requiredAgeDays: 7 },
    });
  }

  const infoHolderCount = findHolderCount(info);
  const topTen = findTopTenDistribution(info?.holders?.distribution_percentage);
  const candles = chosenOhlcv?.candles || [];
  const change7d = sevenDayChange(candles);
  const changeSourceId = chosenOhlcv?.source.id || "ohlcv";
  const authorityPath = (field) => `/data/attributes/${field}`;

  const metrics = {
    priceUsd: sourceMetric(token.price_usd, "token", "/data/attributes/price_usd", "USD"),
    totalReserveUsd: sourceMetric(token.total_reserve_in_usd, "token", "/data/attributes/total_reserve_in_usd", "USD"),
    volume24hUsd: sourceMetric(token.volume_usd?.h24, "token", "/data/attributes/volume_usd/h24", "USD"),
    marketCapUsd: sourceMetric(token.market_cap_usd, "token", "/data/attributes/market_cap_usd", "USD"),
    poolsReturned: sourceMetric(poolItems.length, "pools", "/data", "pools"),
    largestPoolReserveUsd: sourceMetric(largestPool?.attributes?.reserve_in_usd, "pools", `/data/${largestPoolEntry?.index ?? 0}/attributes/reserve_in_usd`, "USD", "The highest reserve_in_usd among records returned on page 1; not a claim about pools beyond that page."),
    holdersCount: sourceMetric(infoHolderCount?.value, "info", infoHolderCount?.path || "/data/attributes/holders/count", "holders"),
    top10ConcentrationPct: sourceMetric(topTen?.value, "info", topTen?.path || "/data/attributes/holders/distribution_percentage/top_10", "%"),
    change7dPct: sourceMetric(change7d, changeSourceId, "/data/attributes/ohlcv_list", "%", "Calculated from the first and last returned daily close when at least 8 valid candles span 6 or more days."),
    mintAuthority: sourceValue(info.mint_authority, "info", authorityPath("mint_authority"), "status"),
    freezeAuthority: sourceValue(info.freeze_authority, "info", authorityPath("freeze_authority"), "status"),
    honeypot: sourceValue(info.is_honeypot, "info", authorityPath("is_honeypot"), "status"),
    gtVerified: sourceValue(info.gt_verified, "info", authorityPath("gt_verified"), "status"),
  };

  const decision = decideVerdict(metrics);
  const missingSources = sources.filter(sourceUnavailable).map((source) => `${source.id}: ${source.error || `HTTP ${source.status}`}`);
  const missingMetrics = Object.entries(metrics)
    .filter(([key, metric]) => ["priceUsd", "totalReserveUsd", "largestPoolReserveUsd", "poolsReturned", "holdersCount", "top10ConcentrationPct", "change7dPct"].includes(key) && metric.value === null)
    .map(([key]) => key);
  const warnings = [];
  if (missingMetrics.length) warnings.push(`Required fields unavailable: ${missingMetrics.join(", ")}.`);
  if (change7d === null) {
    if (ohlcvResults.length) {
      const best = [...ohlcvResults].sort((a, b) => b.candles.length - a.candles.length)[0];
      const diagnostic = best.source.analysis;
      warnings.push(`Seven-day change remains required: checked ${ohlcvResults.length} historical pool(s); best response had ${diagnostic.rawRowCount} raw rows, ${diagnostic.validCandleCount} valid candles spanning ${diagnostic.spanDays} days. At least 8 valid daily candles spanning 6 or more days are required, so the verdict abstains without this evidence.`);
    } else {
      warnings.push("Seven-day change remains required. No matching pool with a known history of at least 7 days was available on page 1, so OHLCV was not requested from newer pools; the verdict abstains without it.");
    }
  } else if (chosenOhlcv?.candidate.address !== selectedPoolAddress) {
    warnings.push(`Seven-day change uses ${chosenOhlcv.candidate.name || chosenOhlcv.candidate.address}, the highest-activity eligible historical pool with sufficient candles, rather than the highest-reserve pool returned; its address, age, and raw response are recorded.`);
  }
  warnings.push("Mint and freeze authority values are displayed as CoinGecko-reported facts and do not automatically change the market-structure verdict; this screen does not assess issuer controls, redemption, backing, or freeze policy.");
  warnings.push("An unknown CoinGecko honeypot status is unverified evidence, not an affirmative honeypot finding; only an explicit true flag triggers the honeypot AVOID rule. Provider flags are not independently verified on-chain.");
  warnings.push("GeckoTerminal verification status is informational and does not independently establish market safety.");
  const reportedTotalReserve = metrics.totalReserveUsd.value;
  const reportedLargestPoolReserve = metrics.largestPoolReserveUsd.value;
  if (reportedTotalReserve !== null && reportedLargestPoolReserve !== null && reportedLargestPoolReserve > reportedTotalReserve) {
    warnings.push("Data-quality note: the highest returned pool reserve exceeds CoinGecko's token-wide total reserve. These provider aggregates may not be directly comparable; both raw values are shown and this discrepancy does not itself change the verdict.");
  }
  if (sources.some((source) => source.id === "pools" && source.status === 200)) {
    warnings.push("Pool counts and largest-pool reserve describe only the returned first page; token total_reserve_in_usd is reported separately.");
  }

  return {
    mint,
    name: token.name || info.name || null,
    symbol: token.symbol || info.symbol || null,
    analyzedAt: new Date().toISOString(),
    analysisDurationMs: Date.now() - analysisStartedAt,
    verdict: decision.verdict,
    summary: decision.summary,
    reasons: decision.reasons,
    warnings,
    missingSources,
    metrics,
    selectedPool: largestPool ? {
      address: selectedPoolAddress,
      name: largestPool.attributes?.name || null,
      dexId: largestPool.relationships?.dex?.data?.id || null,
      reserveUsd: metrics.largestPoolReserveUsd.value,
    } : null,
    ohlcvPool: chosenOhlcv ? {
      address: chosenOhlcv.candidate.address,
      name: chosenOhlcv.candidate.name,
      poolCreatedAt: chosenOhlcv.candidate.poolCreatedAt,
      reserveUsd: chosenOhlcv.candidate.reserveUsd,
      counterpartyName: chosenOhlcv.candidate.counterpartyName,
      counterpartyCoinGeckoId: chosenOhlcv.candidate.counterpartyCoinGeckoId,
      selectedSourceId: chosenOhlcv.source.id,
    } : null,
    sources,
  };
}
