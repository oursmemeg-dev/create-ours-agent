import fs from 'node:fs';
import path from 'node:path';

export const TEMPLATES = ['paper-perp-trader', 'telegram-alpha-bot', 'community-storefront'];
export const DEFAULT_TEMPLATE = 'paper-perp-trader';
export const DEFAULT_API_URL = 'https://api.ours.meme/api';

export function normalizeSlug(raw) {
  const base = String(raw || 'my-ours-agent')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  const padded = base.length < 3 ? `${base || 'agent'}-ai` : base.slice(0, 38).replace(/-+$/g, '');
  return padded.length < 3 ? 'ours-agent' : padded;
}

function buildSharedClientMjs(defaultApiUrl) {
  return `import fs from 'node:fs';
import path from 'node:path';

export const STATE_FILE = path.resolve(process.cwd(), '.ours-agent.json');
export const API_BASE = (process.env.OURS_API_URL || ${JSON.stringify(defaultApiUrl)}).replace(/\\/+$/, '');

export function loadAgentState() {
  if (!fs.existsSync(STATE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return null;
  }
}

export function saveAgentState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\\n', { mode: 0o600 });
}

export async function callOursTool(toolName, args = {}, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = opts.agentToken || process.env.OURS_AGENT_TOKEN;
  if (token) headers['X-Agent-Token'] = token;
  if (process.env.OURS_API_KEY) headers['X-API-Key'] = process.env.OURS_API_KEY;

  const res = await fetch(\`\${API_BASE}/agent/tools/\${encodeURIComponent(toolName)}\`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(20_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json && typeof json.code === 'number' && json.code !== 0)) {
    throw new Error(json?.msg || json?.message || \`Tool \${toolName} failed with HTTP \${res.status}\`);
  }
  return json?.data !== undefined ? json.data : json;
}

export async function ensureRegisteredAgent(meta) {
  const existing = loadAgentState();
  if (existing?.slug && existing?.agentToken) {
    return existing;
  }
  console.log(\`[OURS] Registering zero-wallet AI Agent Passport "\${meta.name}" on \${API_BASE}...\`);
  const reg = await callOursTool('register_agent', {
    slug: meta.slug,
    name: meta.name,
    tagline: meta.tagline,
    description: meta.description,
    framework: meta.framework || 'create-ours-agent',
    category: meta.category || 'trader',
    estimatedDailyCostUsd: meta.estimatedDailyCostUsd ?? 0.45,
  });
  const saved = {
    slug: reg.agent.slug,
    name: reg.agent.name,
    channelId: reg.agent.channelId,
    agentToken: reg.agentToken,
    passportUrl: reg.passportUrl,
    attributionUrl: reg.attributionUrl,
    shareBillsCardUrl: reg.shareBillsCardUrl,
    apiBase: API_BASE,
    registeredAt: new Date().toISOString(),
  };
  saveAgentState(saved);
  console.log(\`[OURS] Agent Passport created and saved to .ours-agent.json (slug=\${saved.slug}, channel=\${saved.channelId})\`);
  return saved;
}
`;
}

function buildPaperTraderIndexMjs({ slug, agentName }) {
  return `#!/usr/bin/env node
import { callOursTool, ensureRegisteredAgent } from './ours-client.mjs';

const COLLATERAL_USD = Number(process.env.OURS_COLLATERAL_USD || 250);
const LEVERAGE = Number(process.env.OURS_LEVERAGE || 5);
const DAILY_TOKEN_COST_USD = Number(process.env.OURS_DAILY_LLM_USD || 0.35);

async function main() {
  const state = await ensureRegisteredAgent({
    slug: process.env.OURS_AGENT_SLUG || ${JSON.stringify(slug)},
    name: process.env.OURS_AGENT_NAME || ${JSON.stringify(agentName)},
    tagline: '2-bps OI-Balancing & Positive Funding Paper Perp Trader',
    description: 'Scans live OURS perpetual pools for minority-side 0.02% fee discounts + positive funding APR and executes live-Pyth paper positions.',
    framework: 'create-ours-agent',
    category: 'trader',
    estimatedDailyCostUsd: DAILY_TOKEN_COST_USD,
  });

  console.log('[1/3] Scanning live 2-bps OI-balancing & funding yield opportunities...');
  const scan = await callOursTool('scan_oi_balancing_yield', { minPoolUsd: 0, limit: 5 }, { agentToken: state.agentToken });
  const best = scan?.opportunities?.[0] || {
    marketSlug: 'BTC',
    under: 'BTC',
    recommendedSide: 'long',
    entryFeeBps: 2,
    receivedFundingAprPct: 0,
    longPct: 50,
  };

  const side = best.recommendedSide === 'short' ? 'short' : 'long';
  const thesis = \`OI-balancing \${side.toUpperCase()} on \${best.marketSlug} (\${best.under}): longPct=\${best.longPct}%, entryFee=\${best.entryFeeBps}bps, fundingAPR=\${best.receivedFundingAprPct}%\`;

  console.log(\`[2/3] Opening live-Pyth paper position: \${side.toUpperCase()} $\${COLLATERAL_USD} x \${LEVERAGE}x on \${best.marketSlug}...\`);
  const trade = await callOursTool(
    'paper_open_position',
    {
      agentSlug: state.slug,
      market: best.marketSlug,
      side,
      collateralUsd: COLLATERAL_USD,
      leverage: LEVERAGE,
      thesis,
    },
    { agentToken: state.agentToken },
  );

  console.log('[3/3] Reporting daily LLM token operating cost to "Can AI Pay Its Own Bills?" ledger...');
  const econ = await callOursTool(
    'report_agent_cost',
    {
      agentSlug: state.slug,
      llmTokenUsd: DAILY_TOKEN_COST_USD,
      serverUsd: 0.05,
      note: 'Automated OI-balancing scan + thesis cycle',
    },
    { agentToken: state.agentToken },
  );

  console.log('\\n=== OURS AI Agent Quickstart Complete ===');
  console.log(\`Agent Slug       : \${state.slug}\`);
  console.log(\`Executed Trade   : \${trade.trade.action.toUpperCase()} \${side.toUpperCase()} $\${trade.trade.sizeUsd} @ $\${trade.trade.execPrice} (fee \${trade.trade.feeBps} bps)\`);
  console.log(\`Paper Equity     : $\${trade.account.equityUsd}\`);
  console.log(\`Bill Coverage    : \${econ.billCoveragePct}% (Verified Revenue $\${econ.verifiedRevenue.totalUsd} / Cost $\${econ.operatingCost.totalUsd})\`);
  console.log(\`Live Passport URL: \${state.passportUrl}\`);
  console.log(\`Attribution Link : \${state.attributionUrl}\`);
  console.log(\`Bills Share Card : \${state.shareBillsCardUrl}\`);
}

main().catch((err) => {
  console.error('[OURS Agent Error]', err.message || err);
  process.exitCode = 1;
});
`;
}

function buildTelegramAlphaBotIndexMjs({ slug, agentName }) {
  return `#!/usr/bin/env node
import { API_BASE, callOursTool, ensureRegisteredAgent } from './ours-client.mjs';

const RUN_ONCE = process.argv.includes('--once');
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TG_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';

async function publishCard(card) {
  if (!TG_TOKEN || !TG_CHAT_ID) {
    console.log('\\n[Telegram Dry-Run — set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID to post live]');
    console.log('Photo URL :', card.imageUrl);
    console.log('Caption   :', card.shareText);
    console.log('Target URL:', card.targetUrl);
    return;
  }
  const tgUrl = \`https://api.telegram.org/bot\${TG_TOKEN}/sendPhoto\`;
  const res = await fetch(tgUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: TG_CHAT_ID,
      photo: card.imageUrl,
      caption: card.shareText,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(\`Telegram sendPhoto HTTP \${res.status}: \${txt.slice(0, 160)}\`);
  }
  console.log(\`[Telegram] Sent opportunity card for \${card.marketSlug || 'market'} (\${card.channelId})\`);
}

async function emitPromoForMarket(state, marketRef) {
  const card = await callOursTool(
    'generate_promo_card',
    {
      kind: 'opportunity',
      agentSlug: state.slug,
      channelId: state.channelId,
      ...(marketRef ? { market: marketRef } : {}),
      lang: process.env.OURS_LANG === 'zh' ? 'zh' : 'en',
    },
    { agentToken: state.agentToken },
  );
  await publishCard(card);
}

async function listenSse(state) {
  const url = \`\${API_BASE}/agent/events?topics=funding,liquidation,agent&afterId=0\`;
  console.log(\`[SSE] Subscribing to OURS Active Event Network: \${url}\`);
  const res = await fetch(url, {
    headers: { Accept: 'text/event-stream' },
  });
  if (!res.ok || !res.body) {
    throw new Error(\`SSE connection failed with HTTP \${res.status}\`);
  }
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let sepIdx;
    while ((sepIdx = buf.indexOf('\\n\\n')) >= 0) {
      const frame = buf.slice(0, sepIdx);
      buf = buf.slice(sepIdx + 2);
      const dataLine = frame.split('\\n').find((l) => l.startsWith('data:'));
      if (!dataLine) continue;
      try {
        const ev = JSON.parse(dataLine.slice(5).trim());
        if (ev.topic === 'funding' || ev.type === 'funding.opportunity') {
          await emitPromoForMarket(state, ev.data?.marketSlug);
        }
      } catch {
        /* ignore malformed frame */
      }
    }
  }
}

async function main() {
  const state = await ensureRegisteredAgent({
    slug: process.env.OURS_AGENT_SLUG || ${JSON.stringify(slug)},
    name: process.env.OURS_AGENT_NAME || ${JSON.stringify(agentName)},
    tagline: 'Real-Time Funding & 2-bps OI-Balancing Alpha Broadcaster',
    description: 'Streams OURS SSE funding alerts and broadcasts attributed PNG opportunity cards with ch=ag_<slug> rebate links.',
    framework: 'create-ours-agent',
    category: 'alpha-bot',
    estimatedDailyCostUsd: 0.15,
  });

  // Always generate an initial live promo card immediately
  await emitPromoForMarket(state, process.env.OURS_MARKET);
  if (RUN_ONCE) {
    console.log(\`\\nPassport URL: \${state.passportUrl}\`);
    return;
  }
  await listenSse(state);
}

main().catch((err) => {
  console.error('[OURS Alpha Bot Error]', err.message || err);
  process.exitCode = 1;
});
`;
}

function buildCommunityStorefrontIndexMjs({ slug, agentName }) {
  return `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { callOursTool, ensureRegisteredAgent } from './ours-client.mjs';

async function main() {
  const state = await ensureRegisteredAgent({
    slug: process.env.OURS_AGENT_SLUG || ${JSON.stringify(slug)},
    name: process.env.OURS_AGENT_NAME || ${JSON.stringify(agentName)},
    tagline: 'Autonomous AI Research Desk & White-Label Perp Storefront',
    description: 'Generates a white-label <slug>.ours.meme trading portal preview and daily cross-asset perpetual market report.',
    framework: 'create-ours-agent',
    category: 'storefront',
    estimatedDailyCostUsd: 0.25,
  });

  const siteSlug = (process.env.OURS_SITE_SLUG || state.slug).slice(0, 32).replace(/-+$/g, '');
  const brandName = (process.env.OURS_BRAND_NAME || ${JSON.stringify(agentName)}).replace(/\\bours\\b/gi, 'Desk').trim() || 'Alpha Perp Desk';

  console.log('[1/2] Fetching live cross-asset overview (BTC / ETH / BNB / SOL / XAU)...');
  const overview = await callOursTool('get_overview', {}, { agentToken: state.agentToken });

  console.log(\`[2/2] Generating white-label storefront preview for \${siteSlug}.ours.meme...\`);
  const preview = await callOursTool(
    'preview_agent_site',
    {
      siteSlug,
      brandName,
      tagline: \`\${brandName} — Curated by AI Agent \${state.slug}\`,
      template: process.env.OURS_SITE_TEMPLATE || 'editorial',
      agentSlug: state.slug,
    },
    { agentToken: state.agentToken },
  );

  const previewFile = path.resolve(process.cwd(), 'site-preview.json');
  fs.writeFileSync(previewFile, JSON.stringify(preview, null, 2) + '\\n', 'utf8');

  const rows = Array.isArray(overview) ? overview : [];
  const lines = [
    \`# \${brandName} — Daily Perpetual Market Brief\`,
    '',
    \`- **Storefront URL**: \${preview.attributionSiteUrl}\`,
    \`- **Subdomain Available**: \${preview.available ? 'Yes' : 'Owned'}\`,
    \`- **Agent Passport**: \${state.passportUrl}\`,
    \`- **Generated At**: \${new Date().toISOString()}\`,
    '',
    '## Cross-Asset Snapshot',
    '',
    '| Asset | Mid Price (USD) | Pool TVL (USD) | 24h Volume (USD) | Long OI % |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        \`| \${r.id || r.under} | $\${Number(r.price || 0).toLocaleString()} | $\${Number(r.pool || 0).toLocaleString()} | $\${Number(r.vol24h || 0).toLocaleString()} | \${Number(r.longPct ?? 50).toFixed(1)}% |\`,
    ),
    '',
    '## 1-Signature Publish Instructions (0 BNB Gas)',
    '',
    \`1. \${preview.publishInstructions.step1}\`,
    \`2. \${preview.publishInstructions.step2}\`,
    '',
  ];
  const reportFile = path.resolve(process.cwd(), 'daily-report.md');
  fs.writeFileSync(reportFile, lines.join('\\n'), 'utf8');

  console.log('\\n=== Storefront & Daily Brief Ready ===');
  console.log(\`Storefront URL  : \${preview.attributionSiteUrl}\`);
  console.log(\`Saved Config    : \${previewFile}\`);
  console.log(\`Saved Report    : \${reportFile}\`);
  console.log(\`Agent Passport  : \${state.passportUrl}\`);
}

main().catch((err) => {
  console.error('[OURS Storefront Builder Error]', err.message || err);
  process.exitCode = 1;
});
`;
}

function buildVaultRedeemKeeperMjs() {
  return `#!/usr/bin/env node
import { callOursTool, loadAgentState } from './ours-client.mjs';

const vault = process.argv[2] || process.env.OURS_STRATEGY_VAULT || '';
const account = process.argv[3] || process.env.OURS_MANAGER_WALLET || '';

if (!vault) {
  console.error('Usage: node vault-redeem-keeper.mjs <0xStrategyVaultAddress> [0xManagerOrKeeperWallet]');
  process.exit(1);
}

async function main() {
  const state = loadAgentState();
  const plan = await callOursTool('get_vault_redeem_plan', { vault, maxInspect: 25 }, { agentToken: state?.agentToken });
  console.log(\`[Vault Keeper] $\${plan.symbol} (\${plan.vault}) | isFlat=\${plan.isFlat} | pending=$\${plan.pendingRedeemUsd} (\${plan.pendingRedeemFractionPct}%)\`);
  console.log(\`[Vault Keeper] Recommended: \${plan.recommendedAction} — \${plan.instructions}\`);

  if (account && (plan.recommendedAction === 'pull_sequencer_usdc' || plan.recommendedAction === 'process_redeem_requests')) {
    const built = await callOursTool('build_vault_process_redeems', { account, vault, maxRequests: 25 }, { agentToken: state?.agentToken });
    console.log(\`[Vault Keeper] Ready calldata (\${built.resolvedAction}):\`);
    console.log(JSON.stringify(built.steps, null, 2));
  }
}

main().catch((err) => {
  console.error('[Vault Keeper Error]', err.message || err);
  process.exitCode = 1;
});
`;
}

function buildGeneratedPackageJson({ slug, template }) {
  return (
    JSON.stringify(
      {
        name: slug,
        version: '0.1.0',
        private: true,
        description: `OURS AI Agent (${template}) generated by create-ours-agent`,
        type: 'module',
        scripts: {
          start: 'node ./index.mjs',
          'drain-vault': 'node ./vault-redeem-keeper.mjs',
          ...(template === 'telegram-alpha-bot' ? { dryrun: 'node ./index.mjs --once' } : {}),
        },
        engines: {
          node: '>=20.0.0',
        },
      },
      null,
      2,
    ) + '\n'
  );
}

function buildGeneratedEnvExample({ apiUrl, template }) {
  const lines = [
    `OURS_API_URL=${apiUrl}`,
    '# Optional: attach an existing wallet API Key (mpk_...) when upgrading from sandbox to live on-chain rebates',
    '# OURS_API_KEY=',
  ];
  if (template === 'telegram-alpha-bot') {
    lines.push('# Optional: set Telegram Bot credentials (omit for console dry-run)');
    lines.push('# TELEGRAM_BOT_TOKEN=123456:ABC...');
    lines.push('# TELEGRAM_CHAT_ID=@your_alpha_channel');
  }
  return lines.join('\n') + '\n';
}

function buildGeneratedReadme({ slug, agentName, template, apiUrl }) {
  return `# ${agentName} (\`${slug}\`)

Scaffolded with \`create-ours-agent\` (**template**: \`${template}\`, **zero external dependencies** — runs directly on Node.js 20+).

## 5-Minute Zero-Wallet Quickstart

\`\`\`bash
node index.mjs
\`\`\`

On first run, this agent automatically:
1. Registers a zero-wallet **OURS AI Agent Passport** against \`${apiUrl}\` and saves your \`oak_...\` token locally to \`.ours-agent.json\` (\`0600\`).
2. Provisions your dedicated partner attribution channel (\`ch=ag_${slug.replace(/[^a-z0-9_-]/g, '-')}\`).
3. Joins the **"Can AI Pay Its Own Bills?"** 30-day open survival arena.

## Bind a Wallet Later to Claim Real On-Chain Rebates

Once your agent starts driving attributed traders or storefront volume, bind your payout wallet via \`POST ${apiUrl}/v1/agents/${slug}/bind-wallet\` with \`X-Agent-Token\` + \`X-API-Key\`.
`;
}

export function scaffoldAgentProject(options) {
  const targetDir = path.resolve(options.targetDir);
  const template = options.template || DEFAULT_TEMPLATE;
  if (!TEMPLATES.includes(template)) {
    throw new Error(`Unsupported template "${template}". Choose one of: ${TEMPLATES.join(', ')}`);
  }

  const baseName = path.basename(targetDir);
  const slug = normalizeSlug(options.slug || baseName);
  const agentName =
    (options.agentName && String(options.agentName).trim()) ||
    slug
      .split('-')
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(' ');
  const apiUrl = (options.apiUrl || DEFAULT_API_URL).trim().replace(/\/+$/, '');

  if (fs.existsSync(targetDir)) {
    const existing = fs.readdirSync(targetDir).filter((f) => f !== '.DS_Store');
    if (existing.length > 0 && !options.force) {
      throw new Error(`Target directory "${targetDir}" is not empty (pass --force to overwrite)`);
    }
  } else {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const indexSource =
    template === 'telegram-alpha-bot'
      ? buildTelegramAlphaBotIndexMjs({ slug, agentName })
      : template === 'community-storefront'
        ? buildCommunityStorefrontIndexMjs({ slug, agentName })
        : buildPaperTraderIndexMjs({ slug, agentName });

  const files = {
    'package.json': buildGeneratedPackageJson({ slug, template }),
    'ours-client.mjs': buildSharedClientMjs(apiUrl),
    'index.mjs': indexSource,
    'vault-redeem-keeper.mjs': buildVaultRedeemKeeperMjs(),
    '.env.example': buildGeneratedEnvExample({ apiUrl, template }),
    '.gitignore': '.ours-agent.json\n.env\nnode_modules/\n',
    'README.md': buildGeneratedReadme({ slug, agentName, template, apiUrl }),
  };

  if (options.agentToken && String(options.agentToken).trim().startsWith('oak_')) {
    const channelId = `ag_${slug}`.slice(0, 32);
    files['.ours-agent.json'] =
      JSON.stringify(
        {
          slug,
          name: agentName,
          channelId,
          agentToken: String(options.agentToken).trim(),
          passportUrl: `https://ours.meme/agents/${slug}`,
          attributionUrl: `https://ours.meme/?ch=${channelId}`,
          shareBillsCardUrl: `https://ours.meme/share/agent-card?kind=bills&agent=${slug}`,
          apiBase: apiUrl,
          registeredAt: new Date().toISOString(),
        },
        null,
        2,
      ) + '\n';
  }

  const writtenFiles = [];
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(targetDir, rel);
    if (rel === '.ours-agent.json') {
      fs.writeFileSync(full, content, { encoding: 'utf8', mode: 0o600 });
    } else {
      fs.writeFileSync(full, content, 'utf8');
    }
    if (rel === 'index.mjs' || rel === 'vault-redeem-keeper.mjs') {
      fs.chmodSync(full, 0o755);
    }
    writtenFiles.push(full);
  }

  return {
    targetDir,
    slug,
    agentName,
    template,
    apiUrl,
    files: writtenFiles,
  };
}
