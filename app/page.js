"use client";

import { useEffect, useMemo, useState } from "react";
import evaluationSet from "../data/evaluation-set.json";

const WATCH_KEY = "solsleuth_watchlist_v1";
const ALERT_KEY = "solsleuth_alerts_v1";
const BENCHMARK = evaluationSet.cases;
const ABSTENTION_CASE = evaluationSet.abstention_case;

const METRIC_LABELS = {
  priceUsd: "Spot price",
  totalReserveUsd: "Total reserve",
  largestPoolReserveUsd: "Largest returned pool",
  volume24hUsd: "24h volume",
  marketCapUsd: "Market cap",
  holdersCount: "Holder count",
  top10ConcentrationPct: "Top-10 concentration",
  change7dPct: "7d price change",
  mintAuthority: "Mint authority",
  freezeAuthority: "Freeze authority",
  honeypot: "CoinGecko honeypot flag",
  gtVerified: "GeckoTerminal verified",
  poolsReturned: "Pools returned (page 1)",
};

function money(value) {
  if (value === null || value === undefined) return "Unavailable";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: Math.abs(value) >= 100000 ? "compact" : "standard", maximumFractionDigits: Math.abs(value) < 1 ? 8 : 2 }).format(value);
}

function displayMetric(key, metric) {
  if (!metric || metric.value === null) return "Unavailable";
  if (key.toLowerCase().includes("usd")) return money(metric.value);
  if (key.toLowerCase().includes("pct")) return `${metric.value > 0 ? "+" : ""}${metric.value.toFixed(2)}%`;
  if (typeof metric.value === "boolean") {
    if (key === "gtVerified") return metric.value ? "Verified" : "Not verified";
    if (key === "honeypot") return metric.value ? "Flagged" : "Not flagged";
    return metric.value ? "Yes" : "No";
  }
  if (typeof metric.value === "string") return metric.value.toLowerCase() === "no" ? "No active authority reported" : metric.value;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(metric.value);
}

function shortAddress(value) {
  return value ? `${value.slice(0, 7)}…${value.slice(-6)}` : "";
}

function timeLabel(value) {
  return value ? new Date(value).toLocaleString() : "Unknown time";
}

function durationLabel(value) {
  return Number.isFinite(value) ? `${(value / 1000).toFixed(1)}s` : "Unavailable";
}

function sourceAnalysisLabel(analysis) {
  if (analysis.kind === "pool-selection") {
    const topPool = analysis.skippedLargestPool
      ? `Highest-reserve pool ${analysis.skippedLargestPool.name || analysis.skippedLargestPool.address} excluded: created ${analysis.skippedLargestPool.poolCreatedAt} (<${analysis.requiredAgeDays}d).`
      : "Highest-reserve pool was not excluded by the age gate.";
    return `${analysis.candidatePoolCount} candidate(s); ${analysis.tooRecentPoolCount} pool(s) younger than ${analysis.requiredAgeDays}d skipped. ${topPool}`;
  }
  if (analysis.rawRowCount === undefined) {
    return `No request: ${analysis.candidatePoolCount} candidate pools; at least ${analysis.requiredAgeDays} days of pool history required.`;
  }
  return `${analysis.poolName || analysis.poolAddress} · created ${analysis.poolCreatedAt || "unknown"} · ${analysis.rawRowCount} raw / ${analysis.validCandleCount} valid candles · ${analysis.spanDays}d · ${analysis.sevenDayChangeAvailable ? "sufficient history" : "insufficient history"} · peer ${analysis.counterpartyCoinGeckoId || "not catalogued"}`;
}

async function jsonResponse(response, label) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`${label} returned a non-JSON response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(data.error || `${label} failed (HTTP ${response.status}).`);
  return data;
}

function safeLoad(key, fallback) {
  try {
    return JSON.parse(window.localStorage.getItem(key) || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function snapshot(result) {
  const watchedKeys = ["priceUsd", "totalReserveUsd", "largestPoolReserveUsd", "volume24hUsd", "holdersCount", "top10ConcentrationPct", "change7dPct", "mintAuthority", "freezeAuthority", "honeypot", "gtVerified"];
  return Object.fromEntries(watchedKeys.map((key) => {
    const metric = result.metrics[key];
    return [key, metric && metric.value !== null && metric.sourceId ? { value: metric.value, sourceId: metric.sourceId, sourcePath: metric.sourcePath } : null];
  }));
}

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [searchSource, setSearchSource] = useState(null);
  const [result, setResult] = useState(null);
  const [watchlist, setWatchlist] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [checkingWatchlist, setCheckingWatchlist] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("analysis");

  useEffect(() => {
    setWatchlist(safeLoad(WATCH_KEY, []));
    setAlerts(safeLoad(ALERT_KEY, []));
  }, []);

  const sourceMap = useMemo(() => new Map((result?.sources || []).map((source) => [source.id, source])), [result]);
  const metricEntries = useMemo(() => Object.entries(result?.metrics || {}), [result]);
  const watched = Boolean(result && watchlist.some((item) => item.mint === result.mint));
  const activeAuthorities = [
    ["mint", result?.metrics?.mintAuthority?.value],
    ["freeze", result?.metrics?.freezeAuthority?.value],
  ].filter(([, value]) => value === true || ["yes", "true"].includes(String(value || "").trim().toLowerCase()))
    .map(([name]) => name);

  async function analyze(mint, label = "") {
    setBusy(true);
    setError("");
    setNotice("");
    setCandidates([]);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ mint }),
      });
      const data = await jsonResponse(response, "Analysis");
      setResult(data);
      setQuery(label || data.symbol || mint);
      setTab("analysis");
    } catch (reason) {
      setError(reason.message || "Could not analyze this mint.");
    } finally {
      setBusy(false);
    }
  }

  async function search(event) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    setBusy(true);
    setError("");
    setNotice("");
    setCandidates([]);
    setResult(null);
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(value)}`, { cache: "no-store" });
      const data = await jsonResponse(response, "Search");
      setSearchSource(data.source || null);
      if (data.directMint) {
        await analyze(data.directMint, value);
      } else if (data.candidates?.length) {
        setCandidates(data.candidates);
        setNotice(`Found ${data.candidates.length} Solana token candidates. Select the mint you intended.`);
      } else {
        setNotice("No Solana token candidates were returned for that search.");
      }
    } catch (reason) {
      setError(reason.message || "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  function persistWatchlist(next) {
    setWatchlist(next);
    window.localStorage.setItem(WATCH_KEY, JSON.stringify(next));
  }

  function addCurrentToWatchlist() {
    if (!result || watched) return;
    const next = [...watchlist, {
      mint: result.mint,
      name: result.name || result.symbol || shortAddress(result.mint),
      symbol: result.symbol || "—",
      snapshot: snapshot(result),
      lastCheckedAt: result.analyzedAt,
    }];
    persistWatchlist(next);
    setNotice("Added locally. Alerts are created only when a sourced metric value changes on a later check.");
  }

  function removeWatch(mint) {
    persistWatchlist(watchlist.filter((item) => item.mint !== mint));
  }

  async function recheckWatchlist() {
    if (!watchlist.length || checkingWatchlist) return;
    setCheckingWatchlist(true);
    setError("");
    setNotice("");
    const nextWatchlist = [...watchlist];
    const newAlerts = [];
    let checkErrors = 0;
    for (let index = 0; index < nextWatchlist.length; index += 1) {
      const item = nextWatchlist[index];
      try {
        const response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ mint: item.mint }),
        });
        const latest = await jsonResponse(response, "Watchlist check");
        const currentSnapshot = snapshot(latest);
        for (const [key, value] of Object.entries(currentSnapshot)) {
          if (value === null && item.snapshot?.[key]) currentSnapshot[key] = item.snapshot[key];
        }
        for (const [key, newValue] of Object.entries(currentSnapshot)) {
          const oldValue = item.snapshot?.[key];
          if (!oldValue || !newValue || oldValue.value === newValue.value) continue;
          const source = latest.sources.find((entry) => entry.id === newValue.sourceId);
          if (!source || source.status < 200 || source.status >= 300) continue;
          newAlerts.push({
            id: `${item.mint}:${key}:${source.fetchedAt}:${newValue.value}`,
            mint: item.mint,
            label: item.symbol || item.name,
            metric: METRIC_LABELS[key] || key,
            previous: oldValue.value,
            current: newValue.value,
            unit: latest.metrics[key].unit,
            sourceId: source.id,
            sourcePath: newValue.sourcePath,
            endpoint: source.endpoint,
            params: source.params,
            fetchedAt: source.fetchedAt,
          });
        }
        nextWatchlist[index] = { ...item, name: latest.name || item.name, symbol: latest.symbol || item.symbol, snapshot: currentSnapshot, lastCheckedAt: latest.analyzedAt };
      } catch {
        checkErrors += 1;
      }
    }
    const nextAlerts = [...newAlerts, ...alerts].slice(0, 50);
    persistWatchlist(nextWatchlist);
    setAlerts(nextAlerts);
    window.localStorage.setItem(ALERT_KEY, JSON.stringify(nextAlerts));
    setCheckingWatchlist(false);
    setNotice(newAlerts.length
      ? `${newAlerts.length} sourced change${newAlerts.length === 1 ? "" : "s"} recorded. Unchanged metrics did not create alerts.${checkErrors ? ` ${checkErrors} mint check${checkErrors === 1 ? "" : "s"} failed and created no alert.` : ""}`
      : checkErrors
        ? `No sourced changes were detected; ${checkErrors} mint check${checkErrors === 1 ? "" : "s"} failed and created no alert.`
        : "Check complete. No sourced metric changes were detected.");
  }

  function clearAlerts() {
    setAlerts([]);
    window.localStorage.setItem(ALERT_KEY, "[]");
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="SolSleuth home">
          <span className="brand-mark">S</span>
          <span><strong>SolSleuth</strong><small>ONCHAIN DUE DILIGENCE</small></span>
        </a>
        <div className="network-chip"><span className="network-dot" /> SOLANA MAINNET</div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow">LONG TAIL HACKATHON <span>·</span> AI AGENTS</div>
          <h1>Follow the evidence.<br /><em>Not the hype.</em></h1>
          <p>Screen a Solana mint against CoinGecko Onchain market, pool, holder and OHLCV data. Every reported metric links back to its request and raw response.</p>
        </div>
        <div className="hero-stamp"><span>VERDICT SET</span><strong>4 states</strong><small>SAFE · CAUTION · AVOID · ABSTAIN</small></div>
      </section>

      <section className="search-panel" aria-label="Token search">
        <form onSubmit={search}>
          <label htmlFor="token-query">TOKEN NAME, SYMBOL OR SOLANA MINT</label>
          <div className="search-row">
            <input id="token-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. BONK or paste a mint address" autoComplete="off" />
            <button type="submit" disabled={busy}>{busy ? <><i className="spinner" /> Working</> : "Search token"}</button>
          </div>
        </form>
        <div className="search-hint">Names and symbols may match several assets. Always verify the mint before analysis.</div>
      </section>

      {error && <div className="notice error"><strong>Request failed</strong><span>{error}</span></div>}
      {notice && <div className="notice"><span className="notice-mark">i</span>{notice}</div>}

      {candidates.length > 0 && <section className="candidate-list">
        <div className="section-head"><div><span className="section-kicker">SEARCH RESULTS</span><h2>Choose the exact mint</h2></div>{searchSource && <a href="#search-source">Search evidence ↗</a>}</div>
        {candidates.map((candidate) => <button className="candidate" key={candidate.mint} onClick={() => analyze(candidate.mint, candidate.symbol)}>
          <span className="candidate-name"><strong>{candidate.name}</strong><small>{candidate.symbol} · {candidate.poolName || "Solana pool"}{candidate.coingeckoCoinId ? " · CoinGecko-listed" : ""}</small></span>
          <code>{shortAddress(candidate.mint)}</code><span className="candidate-reserve">{candidate.reserveUsd === null ? "—" : money(candidate.reserveUsd)}</span><span className="candidate-arrow">↗</span>
        </button>)}
        {searchSource && <details className="search-source" id="search-source"><summary>Search endpoint evidence · {searchSource.status}</summary><pre>{JSON.stringify(searchSource, null, 2)}</pre></details>}
      </section>}

      <nav className="tabs" aria-label="Main sections">
        <button className={tab === "analysis" ? "active" : ""} onClick={() => setTab("analysis")}>Analysis {result && <span>1</span>}</button>
        <button className={tab === "watchlist" ? "active" : ""} onClick={() => setTab("watchlist")}>Watchlist <span>{watchlist.length}</span></button>
        <button className={tab === "evaluation" ? "active" : ""} onClick={() => setTab("evaluation")}>Evaluation set <span>10</span></button>
        <span className="tabs-meta">CoinGecko Onchain · fetched on demand</span>
      </nav>

      {tab === "analysis" && !result && <section className="empty-state">
        <div className="empty-icon">⌕</div><h2>Start with a token</h2><p>Search a name or symbol, or paste a Solana mint. SolSleuth validates mint addresses before asking CoinGecko for evidence.</p>
        <button onClick={() => { setQuery("BONK"); }}>Try a sample search <span>↗</span></button>
      </section>}

      {tab === "analysis" && result && <>
        <section className="analysis-heading">
          <div><span className="section-kicker">SCREENED TOKEN</span><h2>{result.name || result.symbol || "Unknown token"} <small>{result.symbol ? `$${result.symbol}` : ""}</small></h2><code>{result.mint}</code></div>
          <div className="analysis-actions"><span className="freshness">Fetched {timeLabel(result.analyzedAt)} · {durationLabel(result.analysisDurationMs)} total</span><button className="secondary-button" onClick={addCurrentToWatchlist} disabled={watched}>{watched ? "In watchlist" : "+ Add to watchlist"}</button></div>
        </section>

        <section className={`verdict-card verdict-${result.verdict.toLowerCase()}`}>
          <div className="verdict-label"><span className="verdict-mark">{result.verdict === "SAFE" ? "✓" : result.verdict === "AVOID" ? "×" : result.verdict === "ABSTAIN" ? "?" : "!"}</span><span>SCREENING OUTCOME</span><strong>{result.verdict}</strong></div>
          <div className="verdict-copy"><p>{result.summary}</p><ul>{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>
          <div className="verdict-foot">Rule-set v1.2 · market-structure screen only · not investment advice{activeAuthorities.length ? ` · CoinGecko reports active ${activeAuthorities.join(" and ")} authority; see the sourced flags.` : ""}</div>
        </section>

        {result.warnings.length > 0 && <div className="warning-strip"><strong>Coverage notes</strong>{result.warnings.map((warning) => <span key={warning}>{warning}</span>)}</div>}

        <section className="metric-grid">
          {[
            ["priceUsd", "SPOT PRICE"], ["totalReserveUsd", "TOTAL TOKEN RESERVE"], ["largestPoolReserveUsd", "LARGEST RETURNED POOL"], ["top10ConcentrationPct", "TOP-10 HOLDER SHARE"],
          ].map(([key, title]) => <article className="metric-card" key={key}>
            <span>{title}</span><strong>{displayMetric(key, result.metrics[key])}</strong>
            <a href={`#source-${result.metrics[key]?.sourceId || "token"}`}>View source ↗</a>
          </article>)}
        </section>

        <section className="data-section">
          <div className="section-head"><div><span className="section-kicker">OBSERVATIONS</span><h2>Every number has a trail</h2></div><span className="section-side">{result.sources.length} endpoint records</span></div>
          <div className="metric-table-wrap"><table className="metric-table"><thead><tr><th>METRIC</th><th>VALUE</th><th>RAW SOURCE</th></tr></thead><tbody>
            {metricEntries.map(([key, metric]) => {
              const source = sourceMap.get(metric.sourceId);
              return <tr key={key}><td>{METRIC_LABELS[key] || key}</td><td className={metric.value === null ? "unavailable" : "metric-value"}>{displayMetric(key, metric)}</td><td>{source ? <a href={`#source-${source.id}`}>{source.id} · {metric.sourcePath}</a> : "No source returned"}{metric.derivation && <small>{metric.derivation}</small>}</td></tr>;
            })}
          </tbody></table></div>
        </section>

        {result.selectedPool && <section className="pool-card"><div><span className="section-kicker">DEEPEST RETURNED POOL</span><h3>{result.selectedPool.name || "Unnamed pool"}</h3><code>{result.selectedPool.address}</code></div><a href="#source-pools">Inspect pool response ↗</a></section>}
        {result.ohlcvPool && <section className="pool-card"><div><span className="section-kicker">SEVEN-DAY HISTORY POOL</span><h3>{result.ohlcvPool.name || "Unnamed pool"}</h3><code>{result.ohlcvPool.address} · created {result.ohlcvPool.poolCreatedAt || "date unavailable"}</code></div><a href={`#source-${result.ohlcvPool.selectedSourceId}`}>Inspect OHLCV evidence ↗</a></section>}

        <section className="sources-section">
          <div className="section-head"><div><span className="section-kicker">PROVENANCE</span><h2>CoinGecko request records</h2></div><span className="section-side">No API key is sent to the browser</span></div>
          <div className="source-list">{result.sources.map((source) => <details id={`source-${source.id}`} className="source-record" key={`${source.id}-${source.fetchedAt}`}>
            <summary><span className="source-status">{source.status || "ERR"}</span><span className="source-title">{source.id.toUpperCase()} endpoint</span><span className="source-time">{timeLabel(source.fetchedAt)}</span><span className="source-toggle">View raw response</span></summary>
            <div className="source-meta"><div><small>ENDPOINT</small><code>{source.endpoint}</code></div><div><small>PARAMETERS</small><code>{JSON.stringify(source.params)}</code></div>{source.durationMs !== null && source.durationMs !== undefined && <div><small>REQUEST TIME</small><code>{durationLabel(source.durationMs)}</code></div>}{source.analysis && <div><small>{source.analysis.kind === "pool-selection" ? "OHLCV POOL SELECTION" : "OHLCV DIAGNOSTICS"}</small><code>{sourceAnalysisLabel(source.analysis)}</code></div>}{source.error && <div><small>STATUS</small><code>{source.error}</code></div>}</div>
            <pre>{JSON.stringify(source.rawResponse, null, 2) || "No response body was received."}</pre>
          </details>)}</div>
        </section>
      </>}

      {tab === "watchlist" && <section className="watchlist-section">
        <div className="section-head"><div><span className="section-kicker">LOCAL WATCHLIST</span><h2>Source-driven change alerts</h2><p>Stored in this browser only. Checks are manual; unchanged sourced values do not create alerts.</p></div><button className="secondary-button" onClick={recheckWatchlist} disabled={!watchlist.length || checkingWatchlist}>{checkingWatchlist ? "Checking…" : "Check all now"}</button></div>
        {!watchlist.length ? <div className="empty-inline">No watched mints yet. Add one from its analysis.</div> : <div className="watch-items">{watchlist.map((item) => <article className="watch-item" key={item.mint}><div><strong>{item.name} <small>{item.symbol}</small></strong><code>{item.mint}</code><span>Last checked {timeLabel(item.lastCheckedAt)}</span></div><div className="watch-item-actions"><button onClick={() => analyze(item.mint, item.symbol)}>Analyze</button><button onClick={() => removeWatch(item.mint)}>Remove</button></div></article>)}</div>}
        <div className="section-head alert-head"><div><span className="section-kicker">ALERT HISTORY</span><h2>Observed changes <small>{alerts.length}</small></h2></div>{alerts.length > 0 && <button className="text-button" onClick={clearAlerts}>Clear history</button>}</div>
        {!alerts.length ? <div className="empty-inline">No changes recorded. A first snapshot is not treated as a change.</div> : <div className="alert-list">{alerts.map((alert) => <article className={`alert-item ${alert.message ? "alert-error" : ""}`} key={alert.id}><div><strong>{alert.label} · {alert.metric}</strong><small>{timeLabel(alert.fetchedAt)}</small></div>{alert.message ? <p>{alert.message}</p> : <p>{alert.unit === "USD" ? money(alert.previous) : alert.unit === "%" ? `${alert.previous.toFixed(2)}%` : alert.previous} <span>→</span> {alert.unit === "USD" ? money(alert.current) : alert.unit === "%" ? `${alert.current.toFixed(2)}%` : alert.current}</p>}{alert.endpoint && <small className="alert-source">Source: {alert.endpoint} · {JSON.stringify(alert.params)} · {alert.sourcePath}</small>}</article>)}</div>}
      </section>}

      {tab === "evaluation" && <section className="evaluation-section">
        <div className="section-head"><div><span className="section-kicker">PUBLIC EVALUATION SET</span><h2>Ten token cases</h2><p>Expected labels are pre-run benchmark hypotheses, not current market claims. Current outcomes must be re-evaluated from the linked CoinGecko evidence.</p></div></div>
        <div className="evaluation-note"><strong>Reproducibility note</strong><span>The live benchmark cannot be frozen without falsely implying that volatile prices, reserves, and holder distributions are timeless. Use each case to obtain a timestamped result; the case's expected label is a review target. Mint or pool removals should return ABSTAIN when required evidence is missing.</span></div>
        <div className="evaluation-table-wrap"><table className="evaluation-table"><thead><tr><th>ASSET</th><th>MINT</th><th>EXPECTED</th><th>ACTION</th></tr></thead><tbody>{BENCHMARK.map((token) => <tr key={token.mint}><td><strong>{token.name}</strong><small>{token.symbol}</small></td><td><code>{token.mint}</code></td><td><span className={`expected expected-${token.expected_verdict.toLowerCase()}`}>{token.expected_verdict}</span></td><td><button onClick={() => analyze(token.mint, token.symbol)}>Screen ↗</button></td></tr>)}</tbody></table></div>
        <div className="evaluation-note"><strong>Abstention control</strong><span>Separate negative control: {ABSTENTION_CASE.mint} · expected {ABSTENTION_CASE.expected_verdict} — {ABSTENTION_CASE.rationale}</span><button className="secondary-button" onClick={() => analyze(ABSTENTION_CASE.mint, "Unknown valid address")}>Run control</button></div>
        <div className="evaluation-note caution-note"><strong>Baseline caveat</strong><span>Expected classes are review hypotheses, not fixed live labels. The UI fetches one case at a time and does not save a scored run; record each timestamped verdict and its source evidence before scoring, and change labels only with documented rationale.</span></div>
      </section>}

      <footer className="footer">
        <div><strong>Powered by CoinGecko API</strong><span>Onchain token, pool, holder and OHLCV records are fetched from CoinGecko's Pro API.</span></div>
        <div><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API ↗</a><a href="https://docs.coingecko.com/reference/authentication-pro" target="_blank" rel="noreferrer">Data source documentation ↗</a></div>
      </footer>
    </main>
  );
}
