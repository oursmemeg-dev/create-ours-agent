#!/usr/bin/env node
import path from 'node:path';
import readline from 'node:readline/promises';
import {
  DEFAULT_API_URL,
  DEFAULT_TEMPLATE,
  TEMPLATES,
  normalizeSlug,
  scaffoldAgentProject,
} from '../lib/scaffold.mjs';

function parseArgs(argv) {
  const out = {
    projectDir: '',
    template: '',
    apiUrl: '',
    agentName: '',
    slug: '',
    agentToken: '',
    drainVault: '',
    account: '',
    maxRequests: 20,
    force: false,
    yes: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      out.help = true;
    } else if (a === '--force' || a === '-f') {
      out.force = true;
    } else if (a === '--yes' || a === '-y') {
      out.yes = true;
    } else if (a === '--template' || a === '-t') {
      out.template = argv[++i] || '';
    } else if (a.startsWith('--template=')) {
      out.template = a.slice('--template='.length);
    } else if (a === '--api') {
      out.apiUrl = argv[++i] || '';
    } else if (a.startsWith('--api=')) {
      out.apiUrl = a.slice('--api='.length);
    } else if (a === '--name') {
      out.agentName = argv[++i] || '';
    } else if (a.startsWith('--name=')) {
      out.agentName = a.slice('--name='.length);
    } else if (a === '--slug') {
      out.slug = argv[++i] || '';
    } else if (a.startsWith('--slug=')) {
      out.slug = a.slice('--slug='.length);
    } else if (a === '--token') {
      out.agentToken = argv[++i] || '';
    } else if (a.startsWith('--token=')) {
      out.agentToken = a.slice('--token='.length);
    } else if (a === '--drain-vault') {
      out.drainVault = argv[++i] || '';
    } else if (a.startsWith('--drain-vault=')) {
      out.drainVault = a.slice('--drain-vault='.length);
    } else if (a === '--account') {
      out.account = argv[++i] || '';
    } else if (a.startsWith('--account=')) {
      out.account = a.slice('--account='.length);
    } else if (a === '--max-requests') {
      out.maxRequests = Math.max(1, Math.min(100, Number(argv[++i]) || 20));
    } else if (a.startsWith('--max-requests=')) {
      out.maxRequests = Math.max(1, Math.min(100, Number(a.slice('--max-requests='.length)) || 20));
    } else if (!a.startsWith('-') && !out.projectDir) {
      out.projectDir = a;
    }
  }
  return out;
}

function printHelp() {
  console.log(`
create-ours-agent — Zero-Wallet OURS AI Agent Starter Kit (Node.js >= 20)

Usage:
  npx -y github:oursmemeg-dev/create-ours-agent <project-dir> [options]
  npx -y github:oursmemeg-dev/create-ours-agent --drain-vault <0xVault> [--account <0xWallet>]

Templates:
  paper-perp-trader     (default) 5-min zero-wallet quickstart: auto-registers Passport,
                        scans 2-bps OI-balancing yield, opens live-Pyth paper trade & reports cost
  telegram-alpha-bot    Streams /api/agent/events SSE & posts PNG opportunity cards with ch=ag_<slug>
  community-storefront  Builds white-label <slug>.ours.meme site config + daily perp market report

Options:
  -t, --template <name>  Template (${TEMPLATES.join(' | ')})
  --api <url>            OURS API base URL (default: ${DEFAULT_API_URL})
  --name <title>         Display name for your AI Agent Passport
  --slug <slug>          Agent Passport slug (also used as default folder name if <project-dir> omitted)
  --token <oak_...>      Pre-seed an already issued Agent Sandbox Token into .ours-agent.json (0600)
  --drain-vault <0x...>  Inspect StrategyVault queued redemptions & build drain calldata steps
  --account <0x...>      Manager or keeper wallet address when building --drain-vault calldata
  -f, --force            Allow scaffolding into a non-empty directory
  -y, --yes              Skip interactive prompts and use defaults
  -h, --help             Show this help message
`);
}

async function promptInteractive(parsed) {
  const isInteractive = Boolean(process.stdin.isTTY && process.stdout.isTTY && !parsed.yes);
  if (!isInteractive || (parsed.projectDir && parsed.template)) {
    return {
      projectDir: parsed.projectDir || 'my-ours-agent',
      template: parsed.template || DEFAULT_TEMPLATE,
      apiUrl: parsed.apiUrl || DEFAULT_API_URL,
      agentName: parsed.agentName || '',
    };
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const dirAns = parsed.projectDir || (await rl.question('Project directory (my-ours-agent): ')).trim() || 'my-ours-agent';
    const tplPrompt = `Template [${TEMPLATES.join(' / ')}] (${parsed.template || DEFAULT_TEMPLATE}): `;
    const tplAns = parsed.template || (await rl.question(tplPrompt)).trim() || DEFAULT_TEMPLATE;
    const apiAns = parsed.apiUrl || (await rl.question(`OURS API base URL (${DEFAULT_API_URL}): `)).trim() || DEFAULT_API_URL;
    return {
      projectDir: dirAns,
      template: tplAns,
      apiUrl: apiAns,
      agentName: parsed.agentName || '',
    };
  } finally {
    rl.close();
  }
}

async function runDrainVaultHelper(parsed) {
  const apiBase = (parsed.apiUrl || process.env.OURS_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  if (parsed.agentToken || process.env.OURS_AGENT_TOKEN) {
    headers['X-Agent-Token'] = parsed.agentToken || process.env.OURS_AGENT_TOKEN;
  }
  if (process.env.OURS_API_KEY) {
    headers['X-API-Key'] = process.env.OURS_API_KEY;
  }
  const planRes = await fetch(`${apiBase}/agent/tools/get_vault_redeem_plan`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ vault: parsed.drainVault, maxInspect: parsed.maxRequests }),
    signal: AbortSignal.timeout(20_000),
  });
  const planJson = await planRes.json().catch(() => ({}));
  if (!planRes.ok || (typeof planJson.code === 'number' && planJson.code !== 0)) {
    throw new Error(planJson?.msg || planJson?.message || `get_vault_redeem_plan HTTP ${planRes.status}`);
  }
  const plan = planJson?.data !== undefined ? planJson.data : planJson;
  console.log(`\n=== StrategyVault Queued Redemption Plan ($${plan.symbol}) ===`);
  console.log(`Vault             : ${plan.vault}`);
  console.log(`Flat Book         : ${plan.isFlat} (TVL $${plan.tvlUsd} | Idle $${plan.idleUsd} | Sequencer $${plan.sequencerUsd})`);
  console.log(`Pending Redeems   : $${plan.pendingRedeemUsd} (${plan.pendingRedeemFractionPct}% of vault, ${plan.pendingRedeemShares} shares)`);
  console.log(`Recommended Action: ${plan.recommendedAction}`);
  console.log(`Guidance          : ${plan.instructions}`);

  if (parsed.account && (plan.recommendedAction === 'pull_sequencer_usdc' || plan.recommendedAction === 'process_redeem_requests')) {
    const txRes = await fetch(`${apiBase}/agent/tools/build_vault_process_redeems`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        account: parsed.account,
        vault: parsed.drainVault,
        maxRequests: parsed.maxRequests,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const txJson = await txRes.json().catch(() => ({}));
    if (txRes.ok && (!txJson.code || txJson.code === 0)) {
      const tx = txJson?.data !== undefined ? txJson.data : txJson;
      console.log(`\nPrepared Calldata (${tx.resolvedAction}): ${tx.summary}`);
      console.log(JSON.stringify(tx.steps, null, 2));
    }
  }
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    printHelp();
    return;
  }
  if (parsed.drainVault) {
    await runDrainVaultHelper(parsed);
    return;
  }

  if (!parsed.projectDir && parsed.slug) {
    parsed.projectDir = normalizeSlug(parsed.slug);
    if (parsed.agentToken) parsed.yes = true;
  }

  const answers = await promptInteractive(parsed);
  const targetDir = path.resolve(process.cwd(), answers.projectDir);
  const result = scaffoldAgentProject({
    targetDir,
    slug: normalizeSlug(parsed.slug || path.basename(targetDir)),
    agentName: answers.agentName,
    agentToken: parsed.agentToken,
    template: answers.template,
    apiUrl: answers.apiUrl,
    force: parsed.force,
  });

  const relDir = path.relative(process.cwd(), result.targetDir) || '.';
  console.log(`\nScaffolded OURS AI Agent "${result.agentName}" (${result.template}) in ${result.targetDir}`);
  console.log('\nNext steps (0 npm install required — native Node 20+ fetch):');
  if (relDir !== '.') {
    console.log(`  cd ${relDir}`);
  }
  console.log('  node index.mjs\n');
}

main().catch((err) => {
  console.error(`[create-ours-agent] Error: ${err.message || err}`);
  process.exitCode = 1;
});
