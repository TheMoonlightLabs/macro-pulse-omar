import { readFileSync, writeFileSync } from 'node:fs';

const analytics = readFileSync(new URL('../src/analytics.mjs', import.meta.url), 'utf8')
  .replace(/^export\s+/gm, '');
const sources = readFileSync(new URL('../src/sources.mjs', import.meta.url), 'utf8')
  .replace(/^export\s+/gm, '');
const paygate = readFileSync(new URL('../src/paygate.mjs', import.meta.url), 'utf8')
  .replace(/^export\s+/gm, '');
const worker = readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from\s+['"]\.\.\/src\/(?:analytics|sources|paygate)\.mjs['"];?\n/gm, '');

const bundle = `// Auto-generated single-file Cloudflare Worker bundle (from src/ + worker/index.js)\n\n${analytics}\n${sources}\n${paygate}\n${worker}`;
writeFileSync(new URL('../worker/bundle.js', import.meta.url), bundle, 'utf8');
console.log('Built worker/bundle.js (' + bundle.length + ' bytes)');
