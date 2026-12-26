import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../worker/index.js';
import { paygateUtf8ToBase64 } from '../src/paygate.mjs';

test('GET /.well-known/x402 returns x402 v2 discovery manifest', async () => {
  const res = await handleRequest(new Request('https://mp.example/.well-known/x402'));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.x402Version, 2);
  assert.equal(body.service, 'macro-pulse-omar');
  assert.equal(body.resources[0].route, 'POST /api/batch');
});

test('POST /api/batch returns 402 + PAYMENT-REQUIRED when unpaid and 200 with valid API key', async () => {
  const unpaid = await handleRequest(
    new Request('https://mp.example/api/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarios: [{ id: 'base', raw: {} }] }),
    })
  );
  assert.equal(unpaid.status, 402);
  assert.ok(unpaid.headers.get('PAYMENT-REQUIRED'));

  const paid = await handleRequest(
    new Request('https://mp.example/api/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': 'mp_live_1' },
      body: JSON.stringify({ scenarios: [{ id: 'base', raw: {} }] }),
    }),
    { MACROPULSE_API_KEYS: 'mp_live_1' }
  );
  assert.equal(paid.status, 200);
  const data = await paid.json();
  assert.equal(data.rail, 'api_key');
  assert.equal(data.count, 1);
  assert.ok(data.results[0].provenance_sha256);
});

test('POST /api/batch verifies+settles x402, rejects unsettled replay, and enforces 20-scenario cap', async () => {
  const sig = paygateUtf8ToBase64(JSON.stringify({ x402Version: 2, scheme: 'exact', network: 'eip155:84532', payload: { sig: '0x1' } }));
  const mockFetch = async (u) => u.endsWith('/verify')
    ? new Response(JSON.stringify({ isValid: true, payer: '0x1' }), { status: 200 })
    : new Response(JSON.stringify({ success: true, transaction: '0xtx7', network: 'eip155:84532' }), { status: 200 });

  const okRes = await handleRequest(
    new Request('https://mp.example/api/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'PAYMENT-SIGNATURE': sig },
      body: JSON.stringify({ scenarios: [{ id: 's1', raw: {} }] }),
    }),
    {},
    mockFetch
  );
  assert.equal(okRes.status, 200);
  assert.ok(okRes.headers.get('PAYMENT-RESPONSE'));
  assert.equal((await okRes.json()).rail, 'x402');

  const replayRes = await handleRequest(
    new Request('https://mp.example/api/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'PAYMENT-SIGNATURE': sig },
      body: JSON.stringify({ scenarios: [{ id: 's1', raw: {} }] }),
    }),
    {},
    async (u) => u.endsWith('/verify')
      ? new Response(JSON.stringify({ isValid: true }), { status: 200 })
      : new Response(JSON.stringify({ success: false, errorReason: 'Replay' }), { status: 200 })
  );
  assert.equal(replayRes.status, 402);

  const capRes = await handleRequest(
    new Request('https://mp.example/api/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'PAYMENT-SIGNATURE': sig },
      body: JSON.stringify({ scenarios: Array.from({ length: 21 }, (_, i) => ({ id: `s${i}`, raw: {} })) }),
    }),
    {},
    mockFetch
  );
  assert.equal(capRes.status, 400);
});
