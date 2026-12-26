/**
 * Zero-dependency x402 v2 (/verify + /settle + PAYMENT-RESPONSE) + timing-safe Stripe API-key gate
 * for Macro-Pulse. Derived from https://github.com/TheMoonlightLabs/x402-paygate
 */

export const PAYGATE_FACILITATOR_URL = 'https://x402.org/facilitator';
export const PAYGATE_NETWORK = 'eip155:84532';
export const PAYGATE_USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
export const PAYGATE_MAX_SIG_BYTES = 16 * 1024;
const PAYGATE_FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const paygateEncoder = new TextEncoder();
const paygateDecoder = new TextDecoder('utf-8', { fatal: true });

export function paygateTimingSafeEqual(a, b) {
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

export function paygateUtf8ToBase64(str) {
  const bytes = paygateEncoder.encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function parsePaygateSignature(headerValue) {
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

export function buildMacroPulseWellKnownX402(env = {}) {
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

export async function authorizeMacroPulseBatch(request, env = {}, fetchImpl = globalThis.fetch) {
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
