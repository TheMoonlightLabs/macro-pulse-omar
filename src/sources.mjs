/**
 * Live keyless public API fetchers for macro-pulse-omar.
 * Uses native fetch + AbortSignal.timeout with graceful partial-failure handling.
 */

export const ENDPOINTS = {
  crypto: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true&include_market_cap=true',
  fng: 'https://api.alternative.me/fng/?limit=7',
  fx: 'https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,CHF',
  treasuryDebt: 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=5',
  treasuryRates: 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=6',
  energy: 'https://api.carbonintensity.org.uk/generation',
};

export async function fetchJsonSafe(url, timeoutMs = 8000) {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'macro-pulse-omar/0.1.0 (+https://github.com/TheMoonlightLabs/macro-pulse-omar)',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, latency_ms: Date.now() - start, error: `HTTP ${res.status}`, data: null };
    }
    const data = await res.json();
    return { ok: true, status: res.status, latency_ms: Date.now() - start, error: null, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latency_ms: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
      data: null,
    };
  }
}

export async function fetchAllSources(timeoutMs = 8000) {
  const keys = Object.keys(ENDPOINTS);
  const results = await Promise.all(keys.map((k) => fetchJsonSafe(ENDPOINTS[k], timeoutMs)));

  const raw = {};
  const source_status = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    raw[key] = results[i].data;
    source_status[key] = {
      ok: results[i].ok,
      status: results[i].status,
      latency_ms: results[i].latency_ms,
      ...(results[i].error ? { error: results[i].error } : {}),
    };
  }
  return { raw, source_status };
}
