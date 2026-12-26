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

export function analyzeCrypto(cryptoData, fngData) {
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

export function analyzeFx(fxData) {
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

export function analyzeTreasury(debtData, ratesData) {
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

export function analyzeEnergy(energyData) {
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

export function computeMacroRegime({ crypto, fng, fx, treasuryDebt, treasuryRates, energy }) {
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

export async function computeProvenanceHash(payload) {
  const canonical = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function renderMarkdownBrief(snapshot) {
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
