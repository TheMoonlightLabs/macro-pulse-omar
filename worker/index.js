import {
  analyzeCrypto,
  analyzeFx,
  analyzeTreasury,
  analyzeEnergy,
  computeMacroRegime,
  computeProvenanceHash,
  renderMarkdownBrief,
} from '../src/analytics.mjs';
import { ENDPOINTS, fetchJsonSafe, fetchCryptoWithFallback, fetchAllSources } from '../src/sources.mjs';
import { buildMacroPulseWellKnownX402, authorizeMacroPulseBatch } from '../src/paygate.mjs';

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
