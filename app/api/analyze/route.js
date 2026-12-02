import { NextResponse } from "next/server";
import { analyzeMint } from "../../../lib/analysis.js";
import { CoinGeckoConfigurationError } from "../../../lib/coingecko.js";
import { isSolanaAddress } from "../../../lib/solana.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json();
    const mint = String(body?.mint || "").trim();
    if (!isSolanaAddress(mint)) {
      return NextResponse.json({ error: "This is not a valid 32-byte Solana address. Search by token name or symbol instead." }, { status: 400 });
    }
    return NextResponse.json(await analyzeMint(mint));
  } catch (error) {
    const status = error instanceof CoinGeckoConfigurationError ? 503 : 500;
    return NextResponse.json({ error: error.message || "Analysis failed." }, { status });
  }
}
