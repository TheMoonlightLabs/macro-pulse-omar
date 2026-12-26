import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCrypto,
  analyzeFx,
  analyzeTreasury,
  analyzeEnergy,
  computeMacroRegime,
  computeProvenanceHash,
  renderMarkdownBrief,
} from '../src/analytics.mjs';

const SAMPLE_RAW = {
  crypto: {
    bitcoin: { usd: 49375, usd_market_cap: 993638434474, usd_24h_change: 0.05 },
    ethereum: { usd: 1577.27, usd_market_cap: 192959531869, usd_24h_change: 0.53 },
    solana: { usd: 60.02, usd_market_cap: 35808192795, usd_24h_change: -1.34 },
  },
  fng: {
    data: [
      { value: '15', value_classification: 'Extreme Fear' },
      { value: '15', value_classification: 'Extreme Fear' },
      { value: '13', value_classification: 'Extreme Fear' },
      { value: '10', value_classification: 'Extreme Fear' },
      { value: '12', value_classification: 'Extreme Fear' },
      { value: '14', value_classification: 'Extreme Fear' },
      { value: '13', value_classification: 'Extreme Fear' },
    ],
  },
  fx: {
    base: 'USD',
    date: '2026-12-24',
    rates: { EUR: 0.93502, GBP: 0.78278, JPY: 161.95, CHF: 0.8648 },
  },
  treasuryDebt: {
    data: [
      { record_date: '2026-12-23', debt_held_public_amt: '33053726903343.55', tot_pub_debt_out_amt: '40833934536082.87' },
      { record_date: '2026-12-17', debt_held_public_amt: '33079510784784.59', tot_pub_debt_out_amt: '40859375553777.73' },
    ],
  },
  treasuryRates: {
    data: [
      { record_date: '2026-11-30', security_desc: 'Treasury Bills', avg_interest_rate_amt: '4.101' },
      { record_date: '2026-11-30', security_desc: 'Treasury Notes', avg_interest_rate_amt: '3.451' },
      { record_date: '2026-11-30', security_desc: 'Treasury Bonds', avg_interest_rate_amt: '3.495' },
      { record_date: '2026-11-30', security_desc: 'Treasury Inflation-Protected Securities (TIPS)', avg_interest_rate_amt: '1.243' },
    ],
  },
  energy: {
    data: {
      from: '2026-12-26T17:00Z',
      to: '2026-12-26T17:30Z',
      generationmix: [
        { fuel: 'wind', perc: 67.8 },
        { fuel: 'nuclear', perc: 17.2 },
        { fuel: 'gas', perc: 8.8 },
        { fuel: 'biomass', perc: 2.2 },
        { fuel: 'coal', perc: 0 },
        { fuel: 'solar', perc: 0 },
      ],
    },
  },
};

test('analyzeCrypto computes dominance, weighted 24h change, and FNG z-score', () => {
  const res = analyzeCrypto(SAMPLE_RAW.crypto, SAMPLE_RAW.fng);
  assert.equal(res.assets.length, 3);
  assert.equal(res.fear_greed.current, 15);
  assert.equal(res.fear_greed.classification, 'Extreme Fear');
  assert.ok(res.btc_basket_dominance_pct > 80 && res.btc_basket_dominance_pct < 83);
  assert.ok(res.fear_greed.z_score_7d > 0);
});

test('analyzeFx computes USD strength index and pairs', () => {
  const res = analyzeFx(SAMPLE_RAW.fx);
  assert.equal(res.base, 'USD');
  assert.ok(res.usd_strength_index > 101 && res.usd_strength_index < 104);
  assert.equal(res.pairs['USD/JPY'].rate, 161.95);
});

test('analyzeTreasury computes debt, inverted curve spread, and breakeven proxy', () => {
  const res = analyzeTreasury(SAMPLE_RAW.treasuryDebt, SAMPLE_RAW.treasuryRates);
  assert.equal(res.total_public_debt_t, 40.834);
  assert.equal(res.curve_status, 'inverted_short_end');
  assert.equal(res.bonds_minus_bills_spread_pct, -0.606);
  assert.equal(res.implied_breakeven_proxy_pct, 2.208);
});

test('analyzeEnergy computes low-carbon vs fossil share', () => {
  const res = analyzeEnergy(SAMPLE_RAW.energy);
  assert.equal(res.low_carbon_pct, 87.2);
  assert.equal(res.fossil_pct, 8.8);
});

test('computeMacroRegime produces bounded composite score and handles partial failures', () => {
  const full = computeMacroRegime(SAMPLE_RAW);
  assert.ok(full.composite_risk_appetite_score >= 0 && full.composite_risk_appetite_score <= 100);
  assert.equal(full.components.length, 4);

  const partial = computeMacroRegime({ crypto: null, fng: SAMPLE_RAW.fng, fx: null, treasuryDebt: null, treasuryRates: null, energy: null });
  assert.equal(partial.composite_risk_appetite_score, 15);
  assert.equal(partial.regime, 'Extreme Stress / Risk-Off');
});

test('computeProvenanceHash and renderMarkdownBrief produce deterministic output', async () => {
  const analysis = computeMacroRegime(SAMPLE_RAW);
  const payload = { generated_at: '2026-12-26T17:45:00.000Z', source_status: {}, analysis };
  const h1 = await computeProvenanceHash(payload);
  const h2 = await computeProvenanceHash(payload);
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);

  const md = renderMarkdownBrief({ ...payload, provenance_sha256: h1 });
  assert.match(md, /# Macro-Pulse Analytical Briefing/);
  assert.match(md, /40\.834T/);
  assert.match(md, /87\.2%/);
});
