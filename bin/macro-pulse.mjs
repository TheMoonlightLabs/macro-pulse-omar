#!/usr/bin/env node
import { fetchAllSources } from '../src/sources.mjs';
import { computeMacroRegime, computeProvenanceHash, renderMarkdownBrief } from '../src/analytics.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'brief';

if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
  console.log(`macro-pulse v0.1.0 — Live Macro, Crypto, FX, US Treasury & Energy Signal Engine

Usage:
  macro-pulse brief       Fetch live public APIs and print a Markdown analytical briefing
  macro-pulse snapshot    Fetch live public APIs and print canonical JSON with SHA-256 provenance
  macro-pulse --help      Show this help message`);
  process.exit(0);
}

if (cmd !== 'brief' && cmd !== 'snapshot') {
  console.error(`Unknown command: ${cmd}. Use "brief", "snapshot", or "--help".`);
  process.exit(1);
}

const { raw, source_status } = await fetchAllSources();
const analysis = computeMacroRegime(raw);
const generated_at = new Date().toISOString();
const payload = { generated_at, source_status, analysis };
const provenance_sha256 = await computeProvenanceHash(payload);
const snapshot = { ...payload, provenance_sha256 };

if (cmd === 'snapshot') {
  console.log(JSON.stringify(snapshot, null, 2));
} else {
  console.log(renderMarkdownBrief(snapshot));
}
