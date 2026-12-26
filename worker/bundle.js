// Auto-generated single-file Cloudflare Worker bundle (from src/ + worker/index.js)

/**
 * macro-pulse-omar — Zero-dependency quantitative macro, crypto, FX,
 * US Treasury & energy signal analytics engine.
 * Compatible with Node.js 22+ and Cloudflare Workers (Web Crypto API).
 */

const FX_BASELINE = {
  EUR: 0.92,
  GBP: 0.79,
  JPY: 150.0,
  CHF: 0.88,
};

const FX_WEIGHTS = {
  EUR: 0.45,
  JPY: 0.25,
  GBP: 0.20,
  CHF: 0.10,
};

function round(val, decimals = 2) {
  if (!Number.isFinite(val)) return null;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function analyzeCrypto(cryptoData, fngData) {
  const btc = cryptoData?.bitcoin ?? null;
  const eth = cryptoData?.ethereum ?? null;
  const sol = cryptoData?.solana ?? null;

  const assets = [
    { symbol: 'BTC', price_usd: btc?.usd, change_24h_pct: btc?.usd_24h_change, market_cap_usd: btc?.usd_market_cap },
    { symbol: 'ETH', price_usd: eth?.usd, change_24h_pct: eth?.usd_24h_change, market_cap_usd: eth?.usd_market_cap },
    { symbol: 'SOL', price_usd: sol?.usd, change_24h_pct: sol?.usd_24h_change, market_cap_usd: sol?.usd_market_cap },
  ].filter((a) => Number.isFinite(a.price_usd));

  const totalMcap = assets.reduce((sum, a) => sum + (Number.isFinite(a.market_cap_usd) ? a.market_cap_usd : 0), 0);
  const weightedChange24h = totalMcap > 0
    ? assets.reduce((sum, a) => sum + ((a.change_24h_pct ?? 0) * (a.market_cap_usd ?? 0)), 0) / totalMcap
    : (assets.length > 0 ? assets.reduce((sum, a) => sum + (a.change_24h_pct ?? 0), 0) / assets.length : null);

  const btcSharePct = totalMcap > 0 && Number.isFinite(btc?.usd_market_cap)
    ? (btc.usd_market_cap / totalMcap) * 100
    : null;

  const fngSeries = Array.isArray(fngData?.data)
    ? fngData.data.map((d) => Number(d.value)).filter((v) => Number.isFinite(v))
    : [];

  const fngCurrent = fngSeries.length > 0 ? fngSeries[0] : null;
  const fngMean7d = fngSeries.length > 0
    ? fngSeries.reduce((s, v) => s + v, 0) / fngSeries.length
    : null;
  const fngStd7d = fngSeries.length > 1
    ? Math.sqrt(fngSeries.reduce((s, v) => s + (v - fngMean7d) ** 2, 0) / fngSeries.length)
    : null;
  const fngZScore = fngCurrent !== null && fngMean7d !== null && fngStd7d && fngStd7d > 0
    ? (fngCurrent - fngMean7d) / fngStd7d
    : 0;
  const fngClassification = fngData?.data?.[0]?.value_classification ?? null;

  return {
    assets: assets.map((a) => ({
      symbol: a.symbol,
      price_usd: round(a.price_usd, 2),
      change_24h_pct: round(a.change_24h_pct, 2),
      market_cap_b: Number.isFinite(a.market_cap_usd) ? round(a.market_cap_usd / 1e9, 2) : null,
    })),
    basket_mcap_b: totalMcap > 0 ? round(totalMcap / 1e9, 2) : null,
    weighted_change_24h_pct: round(weightedChange24h, 2),
    btc_basket_dominance_pct: round(btcSharePct, 2),
    fear_greed: {
      current: fngCurrent,
      classification: fngClassification,
      mean_7d: round(fngMean7d, 2),
      std_7d: round(fngStd7d, 2),
      z_score_7d: round(fngZScore, 2),
      series_7d: fngSeries,
    },
  };
}

function analyzeFx(fxData) {
  const rates = fxData?.rates ?? {};
  let indexWeighted = 0;
  let weightSum = 0;
  const pairs = {};

  for (const [ccy, baseRate] of Object.entries(FX_BASELINE)) {
    const live = Number(rates[ccy]);
    if (Number.isFinite(live) && live > 0) {
      const pctVsBaseline = ((live - baseRate) / baseRate) * 100;
      const w = FX_WEIGHTS[ccy] ?? 0;
      indexWeighted += (100 + pctVsBaseline) * w;
      weightSum += w;
      pairs[`USD/${ccy}`] = {
        rate: round(live, 4),
        vs_baseline_pct: round(pctVsBaseline, 2),
      };
    }
  }

  const usdStrengthIndex = weightSum > 0 ? indexWeighted / weightSum : null;
  let regime = 'unavailable';
  if (usdStrengthIndex !== null) {
    if (usdStrengthIndex >= 103) regime = 'strong_usd_tightening';
    else if (usdStrengthIndex <= 97) regime = 'weak_usd_easing';
    else regime = 'neutral_usd';
  }

  return {
    date: fxData?.date ?? null,
    base: fxData?.base ?? 'USD',
    usd_strength_index: round(usdStrengthIndex, 2),
    regime,
    pairs,
  };
}

function analyzeTreasury(debtData, ratesData) {
  const debtRows = Array.isArray(debtData?.data) ? debtData.data : [];
  const latestDebt = debtRows[0] ?? null;
  const oldestDebt = debtRows.length > 1 ? debtRows[debtRows.length - 1] : null;

  const totalDebtT = latestDebt ? Number(latestDebt.tot_pub_debt_out_amt) / 1e12 : null;
  const publicDebtT = latestDebt ? Number(latestDebt.debt_held_public_amt) / 1e12 : null;
  const deltaRecentB = latestDebt && oldestDebt
    ? (Number(latestDebt.tot_pub_debt_out_amt) - Number(oldestDebt.tot_pub_debt_out_amt)) / 1e9
    : null;

  const rateRows = Array.isArray(ratesData?.data) ? ratesData.data : [];
  const rateMap = {};
  for (const row of rateRows) {
    if (row?.security_desc && Number.isFinite(Number(row.avg_interest_rate_amt))) {
      rateMap[row.security_desc] = Number(row.avg_interest_rate_amt);
    }
  }

  const billsRate = rateMap['Treasury Bills'] ?? null;
  const notesRate = rateMap['Treasury Notes'] ?? null;
  const bondsRate = rateMap['Treasury Bonds'] ?? null;
  const tipsRate = rateMap['Treasury Inflation-Protected Securities (TIPS)'] ?? null;

  const bondsMinusBillsSpread = bondsRate !== null && billsRate !== null ? bondsRate - billsRate : null;
  const breakevenProxy = notesRate !== null && tipsRate !== null ? notesRate - tipsRate : null;

  return {
    debt_record_date: latestDebt?.record_date ?? null,
    total_public_debt_t: round(totalDebtT, 3),
    debt_held_by_public_t: round(publicDebtT, 3),
    recent_window_delta_b: round(deltaRecentB, 2),
    rates_record_date: rateRows[0]?.record_date ?? null,
    avg_rates_pct: {
      treasury_bills: round(billsRate, 3),
      treasury_notes: round(notesRate, 3),
      treasury_bonds: round(bondsRate, 3),
      tips: round(tipsRate, 3),
    },
    bonds_minus_bills_spread_pct: round(bondsMinusBillsSpread, 3),
    curve_status: bondsMinusBillsSpread === null
      ? 'unavailable'
      : (bondsMinusBillsSpread < 0 ? 'inverted_short_end' : 'normal_upward'),
    implied_breakeven_proxy_pct: round(breakevenProxy, 3),
  };
}

function analyzeEnergy(energyData) {
  const mix = Array.isArray(energyData?.data?.generationmix) ? energyData.data.generationmix : [];
  const byFuel = {};
  for (const item of mix) {
    if (item?.fuel && Number.isFinite(Number(item.perc))) {
      byFuel[item.fuel] = Number(item.perc);
    }
  }

  const lowCarbonFuels = ['wind', 'solar', 'nuclear', 'hydro', 'biomass'];
  const fossilFuels = ['gas', 'coal'];

  const lowCarbonPct = lowCarbonFuels.reduce((s, f) => s + (byFuel[f] ?? 0), 0);
  const fossilPct = fossilFuels.reduce((s, f) => s + (byFuel[f] ?? 0), 0);

  return {
    from: energyData?.data?.from ?? null,
    to: energyData?.data?.to ?? null,
    region: 'GB (UK National Grid)',
    low_carbon_pct: mix.length > 0 ? round(lowCarbonPct, 1) : null,
    fossil_pct: mix.length > 0 ? round(fossilPct, 1) : null,
    wind_pct: byFuel.wind !== undefined ? round(byFuel.wind, 1) : null,
    gas_pct: byFuel.gas !== undefined ? round(byFuel.gas, 1) : null,
    nuclear_pct: byFuel.nuclear !== undefined ? round(byFuel.nuclear, 1) : null,
    solar_pct: byFuel.solar !== undefined ? round(byFuel.solar, 1) : null,
  };
}

function computeMacroRegime({ crypto, fng, fx, treasuryDebt, treasuryRates, energy }) {
  const cryptoAnalysis = analyzeCrypto(crypto, fng);
  const fxAnalysis = analyzeFx(fx);
  const treasuryAnalysis = analyzeTreasury(treasuryDebt, treasuryRates);
  const energyAnalysis = analyzeEnergy(energy);

  // Composite Risk-Appetite Score (0 = Extreme Risk-Off, 100 = Euphoric Risk-On)
  const components = [];

  if (cryptoAnalysis.fear_greed.current !== null) {
    components.push({ name: 'crypto_sentiment', weight: 0.35, score: clamp(cryptoAnalysis.fear_greed.current, 0, 100) });
  }
  if (cryptoAnalysis.weighted_change_24h_pct !== null) {
    const momScore = clamp(50 + cryptoAnalysis.weighted_change_24h_pct * 5, 0, 100);
    components.push({ name: 'crypto_momentum_24h', weight: 0.25, score: round(momScore, 2) });
  }
  if (fxAnalysis.usd_strength_index !== null) {
    // Stronger USD tightens global liquidity -> lowers risk-appetite score
    const fxScore = clamp(50 - (fxAnalysis.usd_strength_index - 100) * 6, 0, 100);
    components.push({ name: 'usd_liquidity_impulse', weight: 0.20, score: round(fxScore, 2) });
  }
  if (treasuryAnalysis.bonds_minus_bills_spread_pct !== null) {
    // Inverted short-end curve signals tighter monetary policy
    const curveScore = clamp(50 + treasuryAnalysis.bonds_minus_bills_spread_pct * 25, 0, 100);
    components.push({ name: 'treasury_curve_slope', weight: 0.20, score: round(curveScore, 2) });
  }

  const totalWeight = components.reduce((s, c) => s + c.weight, 0);
  const compositeScore = totalWeight > 0
    ? round(components.reduce((s, c) => s + c.score * c.weight, 0) / totalWeight, 1)
    : null;

  let regimeLabel = 'Insufficient Data';
  if (compositeScore !== null) {
    if (compositeScore >= 68) regimeLabel = 'Risk-On Expansion';
    else if (compositeScore >= 48) regimeLabel = 'Cautious Neutral';
    else if (compositeScore >= 30) regimeLabel = 'Defensive / Tightening';
    else regimeLabel = 'Extreme Stress / Risk-Off';
  }

  return {
    composite_risk_appetite_score: compositeScore,
    regime: regimeLabel,
    components,
    crypto: cryptoAnalysis,
    fx: fxAnalysis,
    treasury: treasuryAnalysis,
    energy: energyAnalysis,
  };
}

async function computeProvenanceHash(payload) {
  const canonical = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function renderMarkdownBrief(snapshot) {
  const { generated_at, provenance_sha256, analysis } = snapshot;
  const { crypto: c, fx, treasury: t, energy: e } = analysis;

  const lines = [
    `# Macro-Pulse Analytical Briefing`,
    `- **Generated:** ${generated_at}`,
    `- **Composite Risk-Appetite Score:** **${analysis.composite_risk_appetite_score ?? 'N/A'}/100** (${analysis.regime})`,
    `- **Provenance SHA-256:** \`${provenance_sha256}\``,
    ``,
    `## 1. Crypto & Sentiment`,
    ...c.assets.map((a) => `- **${a.symbol}:** $${a.price_usd?.toLocaleString('en-US')} (${a.change_24h_pct >= 0 ? '+' : ''}${a.change_24h_pct}% 24h | MCap $${a.market_cap_b}B)`),
    `- **Fear & Greed Index:** ${c.fear_greed.current ?? 'N/A'} (${c.fear_greed.classification ?? 'N/A'}) | 7d mean: ${c.fear_greed.mean_7d ?? 'N/A'} (z=${c.fear_greed.z_score_7d ?? 'N/A'})`,
    `- **BTC Basket Dominance:** ${c.btc_basket_dominance_pct ?? 'N/A'}% | Weighted 24h: ${c.weighted_change_24h_pct ?? 'N/A'}%`,
    ``,
    `## 2. FX & Global USD Liquidity (${fx.date ?? 'N/A'})`,
    `- **USD Strength Index (baseline=100):** ${fx.usd_strength_index ?? 'N/A'} (\`${fx.regime}\`)`,
    ...Object.entries(fx.pairs).map(([pair, d]) => `- **${pair}:** ${d.rate} (${d.vs_baseline_pct >= 0 ? '+' : ''}${d.vs_baseline_pct}% vs baseline)`),
    ``,
    `## 3. US Treasury Debt & Rates`,
    `- **Total Public Debt (${t.debt_record_date ?? 'N/A'}):** $${t.total_public_debt_t ?? 'N/A'}T (Public: $${t.debt_held_by_public_t ?? 'N/A'}T | Recent Δ: ${t.recent_window_delta_b >= 0 ? '+' : ''}$${t.recent_window_delta_b ?? 'N/A'}B)`,
    `- **Avg Interest Rates (${t.rates_record_date ?? 'N/A'}):** Bills ${t.avg_rates_pct.treasury_bills ?? 'N/A'}% | Notes ${t.avg_rates_pct.treasury_notes ?? 'N/A'}% | Bonds ${t.avg_rates_pct.treasury_bonds ?? 'N/A'}% | TIPS ${t.avg_rates_pct.tips ?? 'N/A'}%`,
    `- **Curve Spread (Bonds - Bills):** ${t.bonds_minus_bills_spread_pct ?? 'N/A'}% (\`${t.curve_status}\`) | **Implied Breakeven Proxy:** ${t.implied_breakeven_proxy_pct ?? 'N/A'}%`,
    ``,
    `## 4. Energy Grid Signal (${e.region})`,
    `- **Low-Carbon Share:** ${e.low_carbon_pct ?? 'N/A'}% (Wind ${e.wind_pct ?? 'N/A'}%, Nuclear ${e.nuclear_pct ?? 'N/A'}%, Solar ${e.solar_pct ?? 'N/A'}%) | **Fossil:** ${e.fossil_pct ?? 'N/A'}% (Gas ${e.gas_pct ?? 'N/A'}%)`,
  ];

  return lines.join('\n');
}

/**
 * Live keyless public API fetchers for macro-pulse-omar.
 * Uses native fetch + AbortSignal.timeout with graceful partial-failure handling.
 */

const ENDPOINTS = {
  crypto: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true&include_market_cap=true',
  cryptoFallback: 'https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD,SOLUSD',
  fng: 'https://api.alternative.me/fng/?limit=7',
  fx: 'https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,CHF',
  treasuryDebt: 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=5',
  treasuryRates: 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=6',
  energy: 'https://api.carbonintensity.org.uk/generation',
};

function normalizeKrakenTicker(krakenJson) {
  const r = krakenJson?.result;
  if (!r || typeof r !== 'object') return null;
  const pick = (keys) => {
    for (const k of keys) {
      if (r[k]?.c?.[0]) {
        const last = Number(r[k].c[0]);
        const open = Number(r[k].o);
        const change24h = Number.isFinite(open) && open > 0 ? ((last - open) / open) * 100 : 0;
        return { usd: last, usd_24h_change: change24h, usd_market_cap: null };
      }
    }
    return null;
  };
  return {
    bitcoin: pick(['XXBTZUSD', 'XBTUSD']),
    ethereum: pick(['XETHZUSD', 'ETHUSD']),
    solana: pick(['SOLUSD']),
  };
}

async function fetchCryptoWithFallback(timeoutMs = 8000) {
  const primary = await fetchJsonSafe(ENDPOINTS.crypto, timeoutMs);
  if (primary.ok && primary.data?.bitcoin?.usd) return primary;
  const fb = await fetchJsonSafe(ENDPOINTS.cryptoFallback, timeoutMs);
  if (fb.ok) {
    const normalized = normalizeKrakenTicker(fb.data);
    if (normalized?.bitcoin?.usd) {
      return { ok: true, status: fb.status, latency_ms: fb.latency_ms, error: null, provider: 'kraken_fallback', data: normalized };
    }
  }
  return primary;
}

async function fetchJsonSafe(url, timeoutMs = 8000) {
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

async function fetchAllSources(timeoutMs = 8000) {
  const keys = ['crypto', 'fng', 'fx', 'treasuryDebt', 'treasuryRates', 'energy'];
  const results = await Promise.all(
    keys.map((k) => (k === 'crypto' ? fetchCryptoWithFallback(timeoutMs) : fetchJsonSafe(ENDPOINTS[k], timeoutMs)))
  );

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

/**
 * Zero-dependency x402 v2 (/verify + /settle + PAYMENT-RESPONSE) + timing-safe Stripe API-key gate
 * for Macro-Pulse. Derived from https://github.com/TheMoonlightLabs/x402-paygate
 */

const PAYGATE_FACILITATOR_URL = 'https://x402.org/facilitator';
const PAYGATE_NETWORK = 'eip155:84532';
const PAYGATE_USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
const PAYGATE_MAX_SIG_BYTES = 16 * 1024;
const PAYGATE_FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const paygateEncoder = new TextEncoder();
const paygateDecoder = new TextDecoder('utf-8', { fatal: true });

function paygateTimingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = paygateEncoder.encode(a);
  const bb = paygateEncoder.encode(b);
  let diff = ba.length ^ bb.length;
  const max = Math.max(ba.length, bb.length);
  for (let i = 0; i < max; i++) {
    diff |= (i < ba.length ? ba[i] : 0) ^ (i < bb.length ? bb[i] : 0);
  }
  return diff === 0;
}

function paygateUtf8ToBase64(str) {
  const bytes = paygateEncoder.encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function parsePaygateSignature(headerValue) {
  if (typeof headerValue !== 'string' || !headerValue.trim() || headerValue.length > PAYGATE_MAX_SIG_BYTES) {
    return { ok: false, error: 'Invalid or oversized PAYMENT-SIGNATURE header' };
  }
  try {
    const bin = atob(headerValue.trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(paygateDecoder.decode(bytes), (k, v) => (PAYGATE_FORBIDDEN_KEYS.has(k) ? undefined : v));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'PAYMENT-SIGNATURE must decode to a JSON object' };
    }
    if ((parsed.x402Version !== 1 && parsed.x402Version !== 2) || typeof parsed.scheme !== 'string' || typeof parsed.network !== 'string' || !parsed.payload || typeof parsed.payload !== 'object') {
      return { ok: false, error: 'Malformed x402 payment payload' };
    }
    return { ok: true, payload: parsed };
  } catch (err) {
    return { ok: false, error: `Invalid PAYMENT-SIGNATURE: ${err.message}` };
  }
}

function buildMacroPulseWellKnownX402(env = {}) {
  const payTo = env.PAY_TO_ADDRESS || '0x0000000000000000000000000000000000000000';
  const network = env.X402_NETWORK || PAYGATE_NETWORK;
  const facilitator = env.X402_FACILITATOR_URL || PAYGATE_FACILITATOR_URL;
  return {
    x402Version: 2,
    service: 'macro-pulse-omar',
    version: '0.1.0',
    repo: 'https://github.com/TheMoonlightLabs/macro-pulse-omar',
    facilitator,
    ownerConfigured: payTo !== '0x0000000000000000000000000000000000000000',
    rails: {
      x402: { enabled: true, network, asset: PAYGATE_USDC, facilitator },
      stripe: { enabled: true, authHeaders: ['X-API-Key', 'Authorization: Bearer <key>'] },
    },
    resources: [
      {
        route: 'POST /api/batch',
        description: 'Batch macro regime & provenance scenario evaluation (up to 20 scenarios)',
        scheme: 'exact',
        network,
        asset: PAYGATE_USDC,
        maxAmountRequired: '2000',
        priceDisplay: '$0.002 USDC',
        payTo,
      },
    ],
  };
}

async function authorizeMacroPulseBatch(request, env = {}, fetchImpl = globalThis.fetch) {
  const keys = (env.MACROPULSE_API_KEYS || '').split(',').map((k) => k.trim()).filter(Boolean);
  const auth = request.headers.get('authorization') || '';
  const apiKey = request.headers.get('x-api-key') || (auth.startsWith('Bearer ') ? auth.slice(7).trim() : '');
  if (apiKey && keys.some((k) => paygateTimingSafeEqual(apiKey, k))) {
    return { ok: true, rail: 'api_key', paymentResponseHeader: null };
  }

  const payTo = env.PAY_TO_ADDRESS || '0x0000000000000000000000000000000000000000';
  const network = env.X402_NETWORK || PAYGATE_NETWORK;
  const facilitator = env.X402_FACILITATOR_URL || PAYGATE_FACILITATOR_URL;
  const requirement = {
    scheme: 'exact',
    network,
    asset: PAYGATE_USDC,
    payTo,
    maxAmountRequired: '2000',
    resource: request.url,
    description: 'Batch macro regime & provenance scenario evaluation (up to 20 scenarios)',
    maxTimeoutSeconds: 60,
  };
  const challengeBody = {
    x402Version: 2,
    error: 'Payment Required',
    accepts: [requirement],
    discovery: '/.well-known/x402',
  };
  const headerValue = paygateUtf8ToBase64(JSON.stringify(challengeBody));

  const sigHdr = request.headers.get('payment-signature');
  if (!sigHdr) {
    return { ok: false, status: 402, body: challengeBody, headerValue };
  }
  const parsed = parsePaygateSignature(sigHdr);
  if (!parsed.ok) {
    return { ok: false, status: 402, body: { ...challengeBody, invalidReason: parsed.error }, headerValue };
  }
  try {
    const vRes = await fetchImpl(`${facilitator.replace(/\/+$/, '')}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        x402Version: parsed.payload.x402Version,
        paymentPayload: parsed.payload,
        paymentRequirements: requirement,
      }),
    });
    const vData = vRes.ok ? await vRes.json() : null;
    if (!vData?.isValid) {
      return {
        ok: false,
        status: 402,
        body: { ...challengeBody, invalidReason: vData?.invalidReason || 'Facilitator rejected payment' },
        headerValue,
      };
    }
    const sRes = await fetchImpl(`${facilitator.replace(/\/+$/, '')}/settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        x402Version: parsed.payload.x402Version,
        paymentPayload: parsed.payload,
        paymentRequirements: requirement,
      }),
    });
    const sData = sRes.ok ? await sRes.json() : null;
    if (!sData?.success) {
      return {
        ok: false,
        status: 402,
        body: { ...challengeBody, invalidReason: sData?.errorReason || 'Facilitator settlement failed' },
        headerValue,
      };
    }
    const paymentResponseHeader = paygateUtf8ToBase64(JSON.stringify({
      success: true,
      transaction: sData.transaction || null,
      network: sData.network || network,
    }));
    return { ok: true, rail: 'x402', payer: vData.payer || null, paymentResponseHeader };
  } catch (err) {
    return {
      ok: false,
      status: 402,
      body: { ...challengeBody, invalidReason: `Facilitator unreachable: ${err.message}` },
      headerValue,
    };
  }
}


const REPO_URL = 'https://github.com/TheMoonlightLabs/macro-pulse-omar';
const VERSION = '0.1.0';
const MAX_BATCH_BODY_BYTES = 128 * 1024;
const MAX_BATCH_SCENARIOS = 20;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, PAYMENT-SIGNATURE',
  'Access-Control-Expose-Headers': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
  'X-Content-Type-Options': 'nosniff',
};

function jsonResponse(data, status = 200, cacheSeconds = 60, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${cacheSeconds}`,
      ...extraHeaders,
    },
  });
}

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'Macro-Pulse API',
    version: VERSION,
    description: 'Live Macro, Crypto, FX, US Treasury & Energy quantitative signal engine with SHA-256 provenance.',
    license: { name: 'MIT', url: `${REPO_URL}/blob/master/LICENSE` },
  },
  servers: [{ url: 'https://an-omar-macro-pulse.moonlightlabs.workers.dev' }],
  paths: {
    '/health': { get: { summary: 'Health & canonical repo metadata', responses: { '200': { description: 'Healthy' } } } },
    '/api/snapshot': { get: { summary: 'Full cross-asset macro snapshot with SHA-256 provenance', responses: { '200': { description: 'Snapshot JSON' } } } },
    '/api/brief': { get: { summary: 'Analytical Markdown briefing (or JSON with ?format=json)', responses: { '200': { description: 'Markdown or JSON brief' } } } },
    '/api/crypto': { get: { summary: 'Live crypto spot & Fear/Greed sentiment analytics', responses: { '200': { description: 'Crypto JSON' } } } },
    '/api/fx': { get: { summary: 'Live ECB FX rates & USD strength index', responses: { '200': { description: 'FX JSON' } } } },
    '/api/treasury': { get: { summary: 'Live US Treasury debt, average rates, curve spread & breakeven proxy', responses: { '200': { description: 'Treasury JSON' } } } },
    '/api/energy': { get: { summary: 'Live UK National Grid generation mix & low-carbon share', responses: { '200': { description: 'Energy JSON' } } } },
  },
};

const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Macro-Pulse — Live Macro, Crypto, FX, Treasury & Energy Signals</title>
<style>
  :root { --bg:#0b0f17; --card:#131a26; --border:#243047; --text:#e6edf7; --muted:#93a4bd; --accent:#4ea1ff; --good:#2dd4bf; --warn:#f59e0b; --bad:#f87171; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--text); line-height:1.5; }
  header { max-width:1100px; margin:0 auto; padding:24px 20px 12px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; border-bottom:1px solid var(--border); }
  h1 { margin:0; font-size:1.45rem; letter-spacing:-0.02em; }
  .sub { color:var(--muted); font-size:0.9rem; }
  .links a { color:var(--accent); text-decoration:none; margin-left:14px; font-size:0.9rem; }
  main { max-width:1100px; margin:0 auto; padding:20px; display:grid; gap:16px; }
  .hero { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:20px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:16px; }
  .score { font-size:2.6rem; font-weight:700; line-height:1; }
  .grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap:16px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; }
  .card h2 { margin:0 0 10px; font-size:1rem; color:var(--accent); }
  .row { display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid #1c2536; font-size:0.92rem; }
  .row:last-child { border-bottom:none; }
  .muted { color:var(--muted); }
  .good { color:var(--good); } .warn { color:var(--warn); } .bad { color:var(--bad); }
  pre { background:#080c12; border:1px solid var(--border); border-radius:10px; padding:14px; overflow-x:auto; font-size:0.84rem; color:#cdd9e5; white-space:pre-wrap; }
  button { background:var(--accent); color:#06101f; border:none; border-radius:8px; padding:8px 14px; font-weight:600; cursor:pointer; }
  button:hover { opacity:0.9; }
</style>
</head>
<body>
<header>
  <div>
    <h1>Macro-Pulse <span class="sub">v${VERSION}</span></h1>
    <div class="sub">Live Macro, Crypto, FX, US Treasury &amp; Energy Quantitative Signal Engine</div>
  </div>
  <div class="links">
    <a href="/api/snapshot">JSON Snapshot</a>
    <a href="/api/brief">Markdown Brief</a>
    <a href="/openapi.json">OpenAPI 3.1</a>
    <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>
  </div>
</header>
<main>
  <section class="hero">
    <div>
      <div class="sub">Composite Risk-Appetite Score</div>
      <div class="score" id="score">--</div>
      <div id="regime" class="sub">Loading live public feeds...</div>
    </div>
    <div>
      <button id="refreshBtn">Refresh Live Feeds</button>
      <div class="sub" id="meta" style="margin-top:8px;"></div>
    </div>
  </section>
  <section class="grid" id="cards"></section>
  <section class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <h2 style="margin:0;">Analytical Briefing (Markdown)</h2>
      <button id="copyBtn">Copy Brief</button>
    </div>
    <pre id="brief">Loading...</pre>
  </section>
</main>
<script>
const esc = (s) => String(s ?? 'N/A').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function load() {
  document.getElementById('regime').textContent = 'Fetching live public APIs...';
  const [snapRes, briefRes] = await Promise.all([fetch('/api/snapshot'), fetch('/api/brief')]);
  const snap = await snapRes.json();
  const brief = await briefRes.text();
  const a = snap.analysis;
  const sc = a.composite_risk_appetite_score;
  const scoreEl = document.getElementById('score');
  scoreEl.textContent = sc !== null ? sc + ' / 100' : 'N/A';
  scoreEl.className = 'score ' + (sc >= 68 ? 'good' : sc >= 48 ? 'warn' : 'bad');
  document.getElementById('regime').textContent = a.regime;
  document.getElementById('meta').textContent = 'Updated: ' + snap.generated_at + ' | SHA-256: ' + snap.provenance_sha256.slice(0, 12) + '...';
  document.getElementById('brief').textContent = brief;

  const cryptoRows = a.crypto.assets.map((x) =>
    '<div class="row"><span>' + esc(x.symbol) + '</span><span>$' + esc(x.price_usd) + ' (' + (x.change_24h_pct >= 0 ? '+' : '') + esc(x.change_24h_pct) + '%)</span></div>'
  ).join('') + '<div class="row"><span>Fear &amp; Greed</span><span>' + esc(a.crypto.fear_greed.current) + ' (' + esc(a.crypto.fear_greed.classification) + ')</span></div>';

  const fxRows = '<div class="row"><span>USD Strength Idx</span><span>' + esc(a.fx.usd_strength_index) + '</span></div>' +
    Object.entries(a.fx.pairs).map(([k, v]) => '<div class="row"><span>' + esc(k) + '</span><span>' + esc(v.rate) + '</span></div>').join('');

  const t = a.treasury;
  const trRows =
    '<div class="row"><span>Total Public Debt</span><span>$' + esc(t.total_public_debt_t) + 'T</span></div>' +
    '<div class="row"><span>T-Bills / T-Bonds</span><span>' + esc(t.avg_rates_pct.treasury_bills) + '% / ' + esc(t.avg_rates_pct.treasury_bonds) + '%</span></div>' +
    '<div class="row"><span>Bonds - Bills Spread</span><span>' + esc(t.bonds_minus_bills_spread_pct) + '%</span></div>' +
    '<div class="row"><span>Breakeven Proxy</span><span>' + esc(t.implied_breakeven_proxy_pct) + '%</span></div>';

  const e = a.energy;
  const enRows =
    '<div class="row"><span>Low-Carbon Share</span><span class="good">' + esc(e.low_carbon_pct) + '%</span></div>' +
    '<div class="row"><span>Wind / Nuclear</span><span>' + esc(e.wind_pct) + '% / ' + esc(e.nuclear_pct) + '%</span></div>' +
    '<div class="row"><span>Fossil (Gas)</span><span>' + esc(e.fossil_pct) + '% (' + esc(e.gas_pct) + '%)</span></div>';

  document.getElementById('cards').innerHTML =
    '<div class="card"><h2>Crypto &amp; Sentiment</h2>' + cryptoRows + '</div>' +
    '<div class="card"><h2>FX &amp; USD Liquidity</h2>' + fxRows + '</div>' +
    '<div class="card"><h2>US Treasury &amp; Curve</h2>' + trRows + '</div>' +
    '<div class="card"><h2>Energy Grid (GB)</h2>' + enRows + '</div>';
}
document.getElementById('refreshBtn').addEventListener('click', load);
document.getElementById('copyBtn').addEventListener('click', () => navigator.clipboard?.writeText(document.getElementById('brief').textContent));
load();
</script>
</body>
</html>`;

export async function handleRequest(request, env = {}, fetchImpl = globalThis.fetch) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const path = url.pathname;

    if (request.method === 'POST' && path === '/api/batch') {
      const cl = Number(request.headers.get('content-length') || 0);
      if (Number.isFinite(cl) && cl > MAX_BATCH_BODY_BYTES) {
        return jsonResponse({ ok: false, error: `Payload exceeds ${MAX_BATCH_BODY_BYTES} bytes` }, 413, 0);
      }
      const rawText = await request.text();
      if (new TextEncoder().encode(rawText).length > MAX_BATCH_BODY_BYTES) {
        return jsonResponse({ ok: false, error: `Payload exceeds ${MAX_BATCH_BODY_BYTES} bytes` }, 413, 0);
      }

      const auth = await authorizeMacroPulseBatch(request, env, fetchImpl);
      if (!auth.ok) {
        return jsonResponse(auth.body, auth.status, 0, { 'PAYMENT-REQUIRED': auth.headerValue });
      }

      let body;
      try {
        body = JSON.parse(rawText);
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400, 0);
      }
      if (!body || !Array.isArray(body.scenarios) || body.scenarios.length === 0) {
        return jsonResponse({ ok: false, error: 'Request must include a non-empty scenarios array' }, 400, 0);
      }
      if (body.scenarios.length > MAX_BATCH_SCENARIOS) {
        return jsonResponse({ ok: false, error: `Batch exceeds maximum of ${MAX_BATCH_SCENARIOS} scenarios` }, 400, 0);
      }

      const results = [];
      for (let i = 0; i < body.scenarios.length; i++) {
        const sc = body.scenarios[i];
        const raw = sc && typeof sc === 'object' && sc.raw && typeof sc.raw === 'object' ? sc.raw : {};
        const analysis = computeMacroRegime(raw);
        const provenance_sha256 = await computeProvenanceHash({ id: sc?.id ?? `scenario-${i + 1}`, analysis });
        results.push({ id: sc?.id ?? `scenario-${i + 1}`, analysis, provenance_sha256 });
      }
      return jsonResponse(
        { ok: true, rail: auth.rail, count: results.length, results },
        200,
        0,
        auth.paymentResponseHeader ? { 'PAYMENT-RESPONSE': auth.paymentResponseHeader } : {}
      );
    }

    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: 'Method Not Allowed. Use GET, POST, or OPTIONS.' }, 405, 0);
    }

    if (path === '/.well-known/x402') {
      return jsonResponse(buildMacroPulseWellKnownX402(env), 200, 60);
    }

    if (path === '/' || path === '') {
      return new Response(DASHBOARD_HTML, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=120',
        },
      });
    }

    if (path === '/health') {
      return jsonResponse({
        ok: true,
        service: 'macro-pulse-omar',
        version: VERSION,
        status: 'healthy',
        repo_url: REPO_URL,
        endpoints: ['/health', '/openapi.json', '/api/snapshot', '/api/brief', '/api/crypto', '/api/fx', '/api/treasury', '/api/energy'],
      }, 200, 30);
    }

    if (path === '/openapi.json') {
      return jsonResponse(OPENAPI_SPEC, 200, 300);
    }

    if (path === '/api/snapshot' || path === '/api/brief') {
      const { raw, source_status } = await fetchAllSources();
      const analysis = computeMacroRegime(raw);
      const generated_at = new Date().toISOString();
      const payload = { generated_at, source_status, analysis };
      const provenance_sha256 = await computeProvenanceHash(payload);
      const snapshot = { ok: true, service: 'macro-pulse-omar', repo_url: REPO_URL, ...payload, provenance_sha256 };

      if (path === '/api/brief' && url.searchParams.get('format') !== 'json') {
        return new Response(renderMarkdownBrief(snapshot), {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            'Content-Type': 'text/markdown; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
          },
        });
      }
      return jsonResponse(snapshot, 200, 60);
    }

    if (path === '/api/crypto') {
      const [c, f] = await Promise.all([fetchCryptoWithFallback(), fetchJsonSafe(ENDPOINTS.fng)]);
      return jsonResponse({ ok: true, generated_at: new Date().toISOString(), source_status: { crypto: c.ok, fng: f.ok }, data: analyzeCrypto(c.data, f.data) });
    }

    if (path === '/api/fx') {
      const fx = await fetchJsonSafe(ENDPOINTS.fx);
      return jsonResponse({ ok: true, generated_at: new Date().toISOString(), source_status: { fx: fx.ok }, data: analyzeFx(fx.data) });
    }

    if (path === '/api/treasury') {
      const [d, r] = await Promise.all([fetchJsonSafe(ENDPOINTS.treasuryDebt), fetchJsonSafe(ENDPOINTS.treasuryRates)]);
      return jsonResponse({ ok: true, generated_at: new Date().toISOString(), source_status: { treasuryDebt: d.ok, treasuryRates: r.ok }, data: analyzeTreasury(d.data, r.data) });
    }

    if (path === '/api/energy') {
      const e = await fetchJsonSafe(ENDPOINTS.energy);
      return jsonResponse({ ok: true, generated_at: new Date().toISOString(), source_status: { energy: e.ok }, data: analyzeEnergy(e.data) });
    }

    return jsonResponse({ ok: false, error: 'Not Found', endpoints: ['/health', '/openapi.json', '/.well-known/x402', '/api/snapshot', '/api/brief', '/api/crypto', '/api/fx', '/api/treasury', '/api/energy', '/api/batch'] }, 404, 0);
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  },
};
