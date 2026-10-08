import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import axios from 'axios';
import { initDb, getDb } from '../services/db.js';
import apiRouter from '../routes/api.js';
import webhookRouter from '../routes/webhook.js';
import { dispatchAlerts } from '../services/notifier.js';
import { processWebhookPush, scanRepositoryNow } from '../services/githubService.js';
import { getReadiness } from '../services/readiness.js';
import { enqueuePush, drainPushQueue } from '../services/pushQueue.js';

test('Local API, webhook and alert pipeline', async t => {
  const originalDirectory = process.cwd();
  const temporary = await mkdtemp(path.join(tmpdir(), 'keysentry-test-'));
  process.chdir(temporary);
  await initDb();
  const events = [];
  const io = { emit: (...event) => events.push(event) };
  const app = express();
  app.use(express.json({ verify: (req, res, buffer) => { req.rawBody = buffer; } }));
  app.use('/api', apiRouter(io));
  app.use('/api/webhook', webhookRouter(io));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const secretBefore = process.env.GITHUB_WEBHOOK_SECRET;
  const postBefore = axios.post;
  try {
    await t.test('Simulation runs real detector, persists masked history, and emits one event', async () => {
      const response = await fetch(`${url}/api/simulate`, { method: 'POST' });
      assert.equal(response.status, 200);
      const finding = await response.json();
      assert.equal(finding.source, 'simulation');
      assert.equal(finding.keyType, 'Generic Token');
      assert.ok(finding.entropy >= 3.8);
      assert.equal(finding.rawSecret, undefined);
      assert.equal(events.filter(e => e[0] === 'new-threat').length, 1);
      assert.equal(events.filter(e => e[0] === 'pr-created').length, 0);
      const history = await (await fetch(`${url}/api/threats?page=-1&limit=999`)).json();
      assert.equal(history.page, 1);
      assert.equal(history.limit, 100);
      assert.equal(history.data[0].id, finding.id);
      assert.equal(getDb().data.stats.scannedCommits, 0);
    });
    await t.test('Rejects invalid configuration', async () => {
      const response = await fetch(`${url}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entropyThreshold: -1 }) });
      assert.equal(response.status, 400);
    });
    await t.test('Verifies signed GitHub ping and rejects invalid signatures', async () => {
      process.env.GITHUB_WEBHOOK_SECRET = 'local-unit-signing-secret';
      const body = JSON.stringify({ zen: 'local test' });
      const signature = `sha256=${crypto.createHmac('sha256', process.env.GITHUB_WEBHOOK_SECRET).update(body).digest('hex')}`;
      const headers = { 'Content-Type': 'application/json', 'x-github-event': 'ping', 'x-hub-signature-256': signature };
      assert.equal((await fetch(`${url}/api/webhook/github`, { method: 'POST', headers, body })).status, 200);
      assert.equal((await fetch(`${url}/api/webhook/github`, { method: 'POST', headers: { ...headers, 'x-hub-signature-256': 'invalid' }, body })).status, 401);
    });
    await t.test('Repeated commit deliveries are counted only once', async () => {
      const payload = { repository: { full_name: 'local/repository' }, commits: [{ id: 'local-sha', added: [], modified: [] }] };
      await Promise.all([processWebhookPush(payload, io), processWebhookPush(payload, io)]);
      assert.equal(getDb().data.stats.scannedCommits, 1);
    });
    await t.test('Uses saved Discord and Slack settings with required alert fields', async () => {
      getDb().data.config.discordWebhook = 'https://discord.com/api/webhooks/local/mock';
      getDb().data.config.slackWebhook = 'https://hooks.slack.com/services/local/mock';
      const requests = [];
      axios.post = async (...args) => { requests.push(args); return { status: 200 }; };
      const threat = { repo: 'local/repository', commit: 'local-sha', filePath: 'config.js', keyType: 'Generic Token', entropy: 4.8, severity: 'Critical' };
      assert.equal((await dispatchAlerts(threat)).status, 'sent');
      assert.equal(requests.length, 2);
      for (const [, payload, options] of requests) {
        for (const value of [threat.repo, threat.commit, threat.filePath, threat.keyType]) assert.ok(JSON.stringify(payload).includes(value));
        assert.equal(options.timeout, 10000);
      }
    });
    await t.test('Real commit pipeline fetches the exact SHA, detects, alerts, and deduplicates', async () => {
      const credential = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijkl';
      const requests = [];
      axios.post = async (...args) => { requests.push(args); return { status: 200 }; };
      const fetched = [];
      const github = { repos: { getContent: async options => { fetched.push(options); return { data: { content: Buffer.from(`token = "${credential}"`).toString('base64') } }; } } };
      const payload = { repository: { full_name: 'local/commit-pipeline' }, commits: [{ id: 'real-path-sha', author: { name: 'Local tester' }, added: ['config.js', 'node_modules/ignored.js'], modified: ['config.js'] }] };
      const findings = await processWebhookPush(payload, io, github);
      assert.equal(findings.length, 1);
      assert.equal(fetched.length, 1);
      assert.equal(fetched[0].ref, 'real-path-sha');
      assert.equal(findings[0].alertStatus, 'sent');
      assert.deepEqual(findings[0].alertChannels, { discord: 'sent', slack: 'sent' });
      assert.equal(requests.length, 2);
      assert.ok(!JSON.stringify(getDb().data).includes(credential));
      assert.deepEqual(await processWebhookPush(payload, io, github), []);
      assert.equal(requests.length, 2);
    });
    await t.test('Transient alert failures retry the failed channel only', async () => {
      let discordCalls = 0;
      let slackCalls = 0;
      axios.post = async url => {
        if (url.includes('discord.com')) { discordCalls++; if (discordCalls === 1) throw Object.assign(new Error('Temporary failure'), { response: { status: 503 } }); }
        else slackCalls++;
        return { status: 200 };
      };
      const result = await dispatchAlerts({ keyType: 'Generic Token', entropy: 4.5, severity: 'High' });
      assert.equal(result.status, 'sent');
      assert.equal(discordCalls, 2);
      assert.equal(slackCalls, 1);
    });
    await t.test('Readiness describes missing configuration without revealing credentials', () => {
      const report = getReadiness();
      assert.equal(report.readyForPollingTest, false);
      assert.ok(report.missing.some(message => message.includes('owner/repository')));
      assert.ok(!JSON.stringify(report).includes('services/local/mock'));
    });
    await t.test('Webhook queue persists sanitized jobs and drains successful work', async () => {
      const jobId = await enqueuePush({ repository: { full_name: 'local/queue' }, commits: [{ id: 'queued-sha', message: 'Do not persist this message', added: ['config.js'] }] });
      assert.equal(getDb().data.pendingPushes[0].id, jobId);
      assert.ok(!JSON.stringify(getDb().data.pendingPushes).includes('Do not persist'));
      let processed = false;
      await drainPushQueue(io, async payload => { processed = true; assert.equal(payload.repository.full_name, 'local/queue'); });
      assert.equal(processed, true);
      assert.equal(getDb().data.pendingPushes.length, 0);
    });
    await t.test('Manual repository scan reports a clean commit and repeated scans', async () => {
      const github = { repos: {
        get: async () => ({ data: { default_branch: 'develop' } }),
        getCommit: async options => { assert.equal(options.ref, 'develop'); return { data: { sha: 'clean-manual-sha', commit: { author: { name: 'Tester' }, committer: { date: '2026-10-08T12:00:00Z' } } } }; },
        getContent: async () => ({ data: { content: Buffer.from('const message = "hello";').toString('base64') } })
      }, paginate: async () => [{ filename: 'index.js', status: 'modified' }] };
      const result = await scanRepositoryNow('local/manual', io, github);
      assert.equal(result.findings, 0);
      assert.equal(result.alreadyScanned, false);
      assert.equal(result.commit, 'clean-manual-sha');
      assert.equal((await scanRepositoryNow('local/manual', io, github)).alreadyScanned, true);
    });
  } finally {
    axios.post = postBefore;
    if (secretBefore === undefined) delete process.env.GITHUB_WEBHOOK_SECRET;
    else process.env.GITHUB_WEBHOOK_SECRET = secretBefore;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    process.chdir(originalDirectory);
    assert.ok(path.resolve(temporary).startsWith(path.resolve(tmpdir()) + path.sep));
    await rm(temporary, { recursive: true, force: true });
  }
});
