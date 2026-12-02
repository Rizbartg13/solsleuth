const BASE_URL = "https://pro-api.coingecko.com/api/v3";

export class CoinGeckoConfigurationError extends Error {
  constructor() {
    super("CoinGecko API key is missing. Add COINGECKO_API_KEY to the server environment.");
    this.name = "CoinGeckoConfigurationError";
  }
}

function responseBody(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function cgRequest(id, path, params = {}) {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) throw new CoinGeckoConfigurationError();

  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }

  const requestStartedAt = Date.now();
  const source = {
    id,
    endpoint: `${BASE_URL}${path}`,
    params: Object.fromEntries(url.searchParams.entries()),
    fetchedAt: new Date(requestStartedAt).toISOString(),
    durationMs: null,
    status: null,
    rawResponse: null,
    error: null,
  };

  try {
    const response = await fetch(url, {
      headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    source.status = response.status;
    const body = responseBody(await response.text());
    source.rawResponse = body;
    source.fetchedAt = new Date().toISOString();
    source.durationMs = Date.now() - requestStartedAt;
    if (!response.ok) {
      source.error = `CoinGecko returned HTTP ${response.status}.`;
      return { data: null, source };
    }
    return { data: body, source };
  } catch (error) {
    source.error = error?.name === "TimeoutError"
      ? "CoinGecko request timed out after 15 seconds."
      : "CoinGecko could not be reached.";
    source.fetchedAt = new Date().toISOString();
    source.durationMs = Date.now() - requestStartedAt;
    return { data: null, source };
  }
}

export function sourceUnavailable(source) {
  return !source || source.status === null || source.status < 200 || source.status >= 300;
}
