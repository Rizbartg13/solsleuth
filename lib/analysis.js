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
  const mintAuthority = metrics.mintAuthority?.value;
  const freezeAuthority = metrics.freezeAuthority?.value;
  const gtVerified = metrics.gtVerified?.value;

  const severe = [];
  if (totalReserve < 10000) severe.push("Reported total reserve is below $10,000.");
  if (largestPool < 10000) severe.push("Largest returned pool reserve is below $10,000.");
  if (top10 >= 90) severe.push("Reported top-10 holder concentration is at least 90%.");
  if (honeypot === true || String(honeypot).toLowerCase() === "true") severe.push("CoinGecko reports this token as a honeypot.");
  if (severe.length) {
    return { verdict: "AVOID", summary: "The sourced indicators cross a severe market-structure risk threshold.", reasons: severe };
  }

  const caution = [];
  if (totalReserve < 100000) caution.push("Reported total reserve is below $100,000.");
  if (largestPool < 50000) caution.push("Largest returned pool reserve is below $50,000.");
  if (top10 >= 50) caution.push("Reported top-10 holder concentration is at least 50%.");
  if (holders < 1000) caution.push("Reported holder count is below 1,000.");
  if (Math.abs(change7d) >= 100) caution.push("Reported seven-day price movement is at least 100% in either direction.");
  if (String(mintAuthority).toLowerCase() !== "no") caution.push("Mint authority is active or not explicitly reported as absent.");
  if (String(freezeAuthority).toLowerCase() !== "no") caution.push("Freeze authority is active or not explicitly reported as absent.");
  if (honeypot !== false && String(honeypot).toLowerCase() !== "false") caution.push("CoinGecko honeypot status is unknown or not explicitly false.");
  if (gtVerified !== true) caution.push("CoinGecko does not report the token as GeckoTerminal-verified.");
  if (caution.length) {
    return { verdict: "CAUTION", summary: "One or more sourced indicators call for heightened caution.", reasons: caution };
  }

  const meetsScreen = totalReserve >= 1000000
    && largestPool >= 250000
    && top10 <= 25
    && holders >= 1000
    && Math.abs(change7d) < 50
    && String(mintAuthority).toLowerCase() === "no"
    && String(freezeAuthority).toLowerCase() === "no"
    && (honeypot === false || String(honeypot).toLowerCase() === "false")
    && gtVerified === true;
  if (meetsScreen) {
    return {
      verdict: "SAFE",
      summary: "Passes this limited market-structure screen; this is not a finding that the token is safe or legitimate.",
      reasons: ["Required sourced fields are present and the published SAFE thresholds are met."],
    };
  }

  return {
    verdict: "CAUTION",
    summary: "No severe threshold was crossed, but the stricter SAFE thresholds were not all met.",
    reasons: ["A conservative default is used when evidence is complete but mixed or below the SAFE thresholds."],
  };
}

export async function analyzeMint(mint) {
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
  let ohlcvResult = null;
  const selectedPoolAddress = largestPool ? poolAddress(largestPool) : null;
  if (selectedPoolAddress) {
    ohlcvResult = await cgRequest(
      "ohlcv",
      `/onchain/networks/${NETWORK}/pools/${encodeURIComponent(selectedPoolAddress)}/ohlcv/day`,
      { aggregate: 1, limit: 9, currency: "usd", token: mint, include_empty_intervals: true },
    );
    sources.push(ohlcvResult.source);
  } else {
    sources.push({
      id: "ohlcv",
      endpoint: "Not requested because CoinGecko returned no pool address.",
      params: { aggregate: 1, limit: 9, currency: "usd", token: mint, include_empty_intervals: true },
      fetchedAt: new Date().toISOString(),
      status: null,
      rawResponse: null,
      error: "No pool address was available for the OHLCV request.",
    });
  }

  const infoHolderCount = findHolderCount(info);
  const topTen = findTopTenDistribution(info?.holders?.distribution_percentage);
  const candles = parseOhlcv(ohlcvResult?.data);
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
    change7dPct: sourceMetric(sevenDayChange(candles), "ohlcv", "/data/attributes/ohlcv_list", "%", "Calculated from the first and last returned daily close when at least 8 candles span 6 or more days."),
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
  if (metrics.change7dPct.value === null) warnings.push("Seven-day change is unavailable because enough daily candles were not returned; the verdict abstains without it.");
  warnings.push("Mint/freeze authority and honeypot flags are CoinGecko-reported fields, not independent on-chain verification by SolSleuth.");
  if (sources.some((source) => source.id === "pools" && source.status === 200)) {
    warnings.push("Pool counts and largest-pool reserve describe only the returned first page; token total_reserve_in_usd is reported separately.");
  }

  return {
    mint,
    name: token.name || info.name || null,
    symbol: token.symbol || info.symbol || null,
    analyzedAt: new Date().toISOString(),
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
    sources,
  };
}
