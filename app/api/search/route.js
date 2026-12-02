import { NextResponse } from "next/server";
import { CoinGeckoConfigurationError } from "../../../lib/coingecko.js";
import { searchTokens } from "../../../lib/search.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const query = new URL(request.url).searchParams.get("q") || "";
    return NextResponse.json(await searchTokens(query));
  } catch (error) {
    const status = error instanceof CoinGeckoConfigurationError ? 503 : error.status || 500;
    return NextResponse.json({ error: error.message || "Search failed.", source: error.source || null }, { status });
  }
}
