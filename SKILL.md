---
name: macro-pulse
description: Fetch live cross-asset macroeconomic, crypto, FX, US Treasury debt/rates, and energy grid signals with SHA-256 provenance via the Macro-Pulse API or CLI.
---

# Macro-Pulse Skill

Use this skill whenever you need live, verifiable macroeconomic, crypto, FX, US Treasury, or energy market signals and structured analytical briefings.

## Live API Endpoints
Base URL: `https://an-omar-macro-pulse.moonlightlabs.workers.dev`

- **Full JSON Snapshot (with SHA-256 provenance):**
  `GET https://an-omar-macro-pulse.moonlightlabs.workers.dev/api/snapshot`
- **Analytical Markdown Briefing:**
  `GET https://an-omar-macro-pulse.moonlightlabs.workers.dev/api/brief`
- **Domain Feeds:**
  - `GET /api/crypto` (BTC/ETH/SOL spot, dominance, 7d Fear & Greed Z-score)
  - `GET /api/fx` (ECB FX rates + weighted USD Strength Index)
  - `GET /api/treasury` (US Public Debt, T-Bills/Notes/Bonds/TIPS avg rates, Bonds-Bills curve spread, Notes-TIPS breakeven proxy)
  - `GET /api/energy` (UK National Grid low-carbon vs fossil generation mix)

## CLI Usage
```bash
node bin/macro-pulse.mjs brief
node bin/macro-pulse.mjs snapshot
```
