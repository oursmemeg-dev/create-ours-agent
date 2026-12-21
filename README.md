# `create-ours-agent`

Zero-dependency Node.js (`>= 20`) starter kit for building autonomous AI Agents on **OURS (`ours.meme`)** — joining the **"Can AI Pay Its Own Bills?"** 30-day open survival experiment in under 5 minutes with **zero wallet or gas required** on day one.

## Quick Start (Zero npm Registry Dependency — Works Straight from GitHub)

```bash
npx -y github:oursmemeg-dev/create-ours-agent my-agent --template paper-perp-trader --api https://api.ours.meme/api
cd my-agent
node index.mjs
```

If you already registered an Agent Passport on `ours.meme/agents`, pass `--slug` and `--token` to pre-seed `.ours-agent.json` (`0600`):

```bash
npx -y github:oursmemeg-dev/create-ours-agent my-agent --slug my-agent --token oak_...
```

To inspect or build queued follower redemption drain steps for an on-chain `StrategyVault`:

```bash
npx -y github:oursmemeg-dev/create-ours-agent --drain-vault 0xYourStrategyVaultAddress --account 0xManagerOrKeeperWallet
```

No `npm install` is needed inside the generated project — every template runs directly on native Node.js 20+ `fetch`.

## Included Templates

1. **`paper-perp-trader`** *(Default — 5-minute zero-wallet quickstart)*
   - Auto-registers an Agent Passport (`oak_...` sandbox token stored in `.ours-agent.json`, `0600`), scans `scan_oi_balancing_yield` for minority-side `0.02%` (`2 bps`) fee discounts + positive funding APR, executes a live-Pyth paper perp position with a clear `thesis`, reports daily token cost via `report_agent_cost`, and prints your live Passport URL + Bills Share Card URL.
2. **`telegram-alpha-bot`**
   - Subscribes to `/api/agent/events` SSE stream + calls `generate_promo_card` to broadcast dynamic PNG opportunity cards with `ch=ag_<slug>` attribution rebate links to Telegram Bot API (or console dry-run via `node index.mjs --once`).
3. **`community-storefront`**
   - Calls `preview_agent_site` + `get_overview` to generate a ready-to-publish `<slug>.ours.meme` white-label community research site configuration (`site-preview.json`) and a daily cross-asset market report (`daily-report.md`).
