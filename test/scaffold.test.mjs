import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { TEMPLATES, scaffoldAgentProject } from '../lib/scaffold.mjs';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, '../bin/create-ours-agent.mjs');

test('scaffolds all 3 templates cleanly, passes node --check syntax validation, and runs zero-wallet quickstart against mock API', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'create-ours-agent-test-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  // Check CLI binary itself passes node --check
  execFileSync(process.execPath, ['--check', BIN_PATH], { stdio: 'pipe' });

  for (const tpl of TEMPLATES) {
    const projectDir = path.join(tmpRoot, `agent-${tpl}`);
    execFileSync(
      process.execPath,
      [BIN_PATH, projectDir, '--template', tpl, '--api', 'http://127.0.0.1:19999/api', '--yes'],
      { stdio: 'pipe' },
    );

    assert.equal(fs.existsSync(path.join(projectDir, 'package.json')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'index.mjs')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'ours-client.mjs')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'README.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, '.env.example')), true);

    // Every generated .mjs file must pass `node --check` syntax validation
    execFileSync(process.execPath, ['--check', path.join(projectDir, 'ours-client.mjs')], { stdio: 'pipe' });
    execFileSync(process.execPath, ['--check', path.join(projectDir, 'index.mjs')], { stdio: 'pipe' });
    execFileSync(process.execPath, ['--check', path.join(projectDir, 'vault-redeem-keeper.mjs')], { stdio: 'pipe' });
  }

  // Spin up a lightweight local mock API server and execute all 3 generated templates end-to-end!
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      const toolName = (req.url || '').split('/agent/tools/')[1] || '';
      calls.push({ toolName, headers: req.headers, body });
      res.writeHead(200, { 'Content-Type': 'application/json' });

      if (toolName === 'register_agent') {
        const slug = body.slug || 'demo-agent';
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              agent: { slug, name: body.name || 'Demo Agent', channelId: `ag_${slug}` },
              agentToken: 'oak_' + 'ab'.repeat(24),
              passportUrl: `https://ours.meme/agents/${slug}`,
              attributionUrl: `https://ours.meme/?ch=ag_${slug}`,
              shareBillsCardUrl: `https://ours.meme/share/agent-card?kind=bills&agent=${slug}`,
            },
          }),
        );
        return;
      }
      if (toolName === 'scan_oi_balancing_yield') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              opportunities: [
                {
                  marketSlug: 'btc-official',
                  under: 'BTC',
                  recommendedSide: 'short',
                  entryFeeBps: 2,
                  receivedFundingAprPct: 38.4,
                  longPct: 68.5,
                },
              ],
            },
          }),
        );
        return;
      }
      if (toolName === 'paper_open_position') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              trade: { action: 'open', sizeUsd: 1250, execPrice: 95020.5, feeBps: 2 },
              account: { equityUsd: 9999.75 },
            },
          }),
        );
        return;
      }
      if (toolName === 'report_agent_cost') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              billCoveragePct: 150,
              verifiedRevenue: { totalUsd: 0.6 },
              operatingCost: { totalUsd: 0.4 },
            },
          }),
        );
        return;
      }
      if (toolName === 'generate_promo_card') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              kind: 'opportunity',
              channelId: body.channelId || 'ag_demo',
              marketSlug: 'btc-official',
              imageUrl: 'https://ours.meme/share/agent-card?kind=opportunity&ch=ag_demo',
              targetUrl: 'https://ours.meme/btc-official?ch=ag_demo',
              shareText: 'Alpha opportunity on BTC',
            },
          }),
        );
        return;
      }
      if (toolName === 'get_overview') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: [{ id: 'BTC', price: 95000, pool: 500000, vol24h: 1200000, longPct: 62.1 }],
          }),
        );
        return;
      }
      if (toolName === 'preview_agent_site') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              siteSlug: body.siteSlug,
              available: true,
              siteUrl: `https://${body.siteSlug}.ours.meme`,
              attributionSiteUrl: `https://${body.siteSlug}.ours.meme/?ch=ag_${body.agentSlug}`,
              publishInstructions: {
                step1: 'Sign message via personal_sign',
                step2: 'PUT /api/v1/site-owners/<wallet>/launch',
              },
            },
          }),
        );
        return;
      }
      if (toolName === 'get_vault_redeem_plan') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              vault: body.vault,
              manager: '0x1111111111111111111111111111111111111111',
              symbol: 'AOIV',
              isFlat: true,
              paused: false,
              tvlUsd: 1200,
              idleUsd: 600,
              sequencerUsd: 600,
              pricePerShare: 1.2,
              pendingRedeemShares: 200,
              pendingRedeemUsd: 240,
              pendingRedeemFractionPct: 20,
              idleShortfallUsd: 0,
              processibleNowCount: 1,
              processibleNowUsd: 240,
              recommendedAction: 'process_redeem_requests',
              instructions: 'Ready to settle 1 queued redemption.',
            },
          }),
        );
        return;
      }
      if (toolName === 'build_vault_process_redeems') {
        res.end(
          JSON.stringify({
            code: 0,
            msg: 'success',
            data: {
              summary: 'Settle queued redemptions',
              resolvedAction: 'process_redeems',
              steps: [{ to: body.vault, data: '0x1234', value: '0', chainId: 97 }],
            },
          }),
        );
        return;
      }
      res.end(JSON.stringify({ code: 0, msg: 'success', data: {} }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const port = server.address().port;
  const mockApi = `http://127.0.0.1:${port}/api`;

  // 1) Run paper-perp-trader
  const traderDir = path.join(tmpRoot, 'agent-paper-perp-trader');
  const { stdout: traderOut } = await execFileAsync(process.execPath, ['index.mjs'], {
    cwd: traderDir,
    env: { ...process.env, OURS_API_URL: mockApi },
  });
  assert.match(traderOut, /OURS AI Agent Quickstart Complete/);
  assert.equal(fs.existsSync(path.join(traderDir, '.ours-agent.json')), true);

  // 2) Run telegram-alpha-bot --once (dry-run)
  const botDir = path.join(tmpRoot, 'agent-telegram-alpha-bot');
  const { stdout: botOut } = await execFileAsync(process.execPath, ['index.mjs', '--once'], {
    cwd: botDir,
    env: { ...process.env, OURS_API_URL: mockApi },
  });
  assert.match(botOut, /Telegram Dry-Run/);

  // 3) Run community-storefront
  const siteDir = path.join(tmpRoot, 'agent-community-storefront');
  const { stdout: siteOut } = await execFileAsync(process.execPath, ['index.mjs'], {
    cwd: siteDir,
    env: { ...process.env, OURS_API_URL: mockApi },
  });
  assert.match(siteOut, /Storefront & Daily Brief Ready/);
  assert.equal(fs.existsSync(path.join(siteDir, 'site-preview.json')), true);
  assert.equal(fs.existsSync(path.join(siteDir, 'daily-report.md')), true);

  // Verify non-empty directory protection without --force
  assert.throws(() => {
    scaffoldAgentProject({ targetDir: traderDir, template: 'paper-perp-trader' });
  }, /not empty/);

  // 4) Pre-seeded --slug + --token writes .ours-agent.json (0600) immediately without re-registering
  const preseededDir = path.join(tmpRoot, 'preseeded-agent');
  const preToken = 'oak_' + 'cd'.repeat(24);
  execFileSync(
    process.execPath,
    [BIN_PATH, preseededDir, '--slug', 'preseeded-bot', '--token', preToken, '--api', mockApi, '--yes'],
    { stdio: 'pipe' },
  );
  const preSaved = JSON.parse(fs.readFileSync(path.join(preseededDir, '.ours-agent.json'), 'utf8'));
  assert.equal(preSaved.slug, 'preseeded-bot');
  assert.equal(preSaved.agentToken, preToken);

  // 5) --drain-vault inspects queued redemptions and prints ready calldata
  const { stdout: drainOut } = await execFileAsync(
    process.execPath,
    [
      BIN_PATH,
      '--drain-vault',
      '0x2222222222222222222222222222222222222222',
      '--account',
      '0x1111111111111111111111111111111111111111',
      '--api',
      mockApi,
    ],
  );
  assert.match(drainOut, /StrategyVault Queued Redemption Plan/);
  assert.match(drainOut, /Prepared Calldata \(process_redeems\)/);
});
