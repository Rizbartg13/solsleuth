import { cgRequest } from "./coingecko.js";
import { isSolanaAddress } from "./solana.js";

function includedById(included, type, id) {
  return included?.find((item) => item.type === type && item.id === id) || null;
}

export function rankSearchCandidates(candidates) {
  return [...candidates]
    .sort((a, b) => Number(Boolean(b.coingeckoCoinId)) - Number(Boolean(a.coingeckoCoinId))
      || (b.reserveUsd || 0) - (a.reserveUsd || 0))
    .slice(0, 12);
}

export async function searchTokens(query) {
  const trimmed = String(query || "").trim();
  if (isSolanaAddress(trimmed)) return { directMint: trimmed, candidates: [], source: null };
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
    const error = new Error("That looks like a Solana mint, but it does not decode to a 32-byte address.");
    error.status = 400;
    throw error;
  }
  if (!trimmed || trimmed.length > 80) {
    const error = new Error("Enter a token name, symbol, or valid Solana mint address.");
    error.status = 400;
    throw error;
  }

  const result = await cgRequest("search", "/onchain/search/pools", { query: trimmed, network: "solana", include: "base_token,quote_token,dex" });
  if (!result.data) {
    const error = new Error(result.source.error || "CoinGecko search failed.");
    error.status = result.source.status === 429 ? 429 : 502;
    error.source = result.source;
    throw error;
  }

  const included = result.data.included || [];
  const candidates = new Map();
  for (const pool of result.data.data || []) {
    const attributes = pool.attributes || {};
    for (const side of ["base_token", "quote_token"]) {
      const relation = pool.relationships?.[side]?.data;
      if (!relation) continue;
      const token = includedById(included, "token", relation.id);
      const tokenAttributes = token?.attributes || {};
      const address = tokenAttributes.address || String(relation.id).replace(/^solana_/, "");
      if (!address) continue;
      const searchable = `${address} ${tokenAttributes.name || ""} ${tokenAttributes.symbol || ""}`.toLowerCase();
      if (!searchable.includes(trimmed.toLowerCase())) continue;
      const existing = candidates.get(address);
      const reserveValue = attributes.reserve_in_usd;
      const reserveNumber = reserveValue === null || reserveValue === undefined || reserveValue === "" ? null : Number(reserveValue);
      const candidate = {
        mint: address,
        name: tokenAttributes.name || "Unknown token",
        symbol: tokenAttributes.symbol || "—",
        poolName: attributes.name || null,
        reserveUsd: Number.isFinite(reserveNumber) ? reserveNumber : null,
        coingeckoCoinId: tokenAttributes.coingecko_coin_id || null,
        sourceId: "search",
      };
      if (!existing || (candidate.reserveUsd || 0) > (existing.reserveUsd || 0)) candidates.set(address, candidate);
    }
  }

  return { directMint: null, candidates: rankSearchCandidates([...candidates.values()]), source: result.source }; 
}
