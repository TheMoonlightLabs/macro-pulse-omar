# Macro-Pulse (`macro-pulse-omar`)

Zero-dependency live **Macro, Crypto, FX, US Treasury & Energy** quantitative signal engine, analytical briefing generator, CLI, Cloudflare Worker API, and interactive dashboard.

- **Live Worker & Dashboard:** https://an-omar-macro-pulse.moonlightlabs.workers.dev
- **GitHub Pages:** https://themoonlightlabs.github.io/macro-pulse-omar/
- **OpenAPI 3.1:** https://an-omar-macro-pulse.moonlightlabs.workers.dev/openapi.json

## Data Sources (100% Live, Keyless Public APIs)
1. **Crypto Spot & Market Cap:** CoinGecko (`bitcoin`, `ethereum`, `solana`)
2. **Crypto Sentiment:** Alternative.me Fear & Greed Index (7-day series + Z-score)
3. **FX & USD Liquidity:** Frankfurter / ECB (`USD` vs `EUR`, `GBP`, `JPY`, `CHF` -> weighted USD Strength Index)
4. **US Treasury Fiscal & Rates:** U.S. Treasury Fiscal Data (`debt_to_penny` + `avg_interest_rates` -> Bonds-Bills curve spread & Notes-TIPS breakeven inflation proxy)
5. **Energy Grid:** UK National Grid Carbon Intensity (`generationmix` -> low-carbon vs fossil share)

## Quick Start (Node.js 22+)
```bash
npm test
node bin/macro-pulse.mjs brief
node bin/macro-pulse.mjs snapshot
```

## API Endpoints
- `GET /` — Interactive dark-mode Macro-Pulse Dashboard
- `GET /health` — Service health & canonical repo metadata
- `GET /openapi.json` — OpenAPI 3.1 specification
- `GET /api/snapshot` — Full cross-asset JSON snapshot with `provenance_sha256` & `source_status`
- `GET /api/brief` — Live Markdown analytical briefing (`?format=json` for JSON)
- `GET /api/crypto` | `/api/fx` | `/api/treasury` | `/api/energy` — Domain-specific live feeds

## License
MIT
