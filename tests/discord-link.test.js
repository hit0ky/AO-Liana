import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDiscordLink,
  normalizeDiscordUrl,
  DEFAULT_DISCORD_URL,
  DEFAULT_DISCORD_FEED,
  DISCORD_CACHE_MS
} from '../src/discord-link.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('normalizeDiscordUrl accepts only https Discord invites', () => {
  assert.equal(normalizeDiscordUrl(' https://discord.gg/J4mpNpfyCP '), 'https://discord.gg/J4mpNpfyCP');
  assert.equal(normalizeDiscordUrl('https://discord.com/invite/abc'), 'https://discord.com/invite/abc');
  assert.equal(normalizeDiscordUrl('https://www.discord.com/invite/abc'), 'https://www.discord.com/invite/abc');
  assert.equal(normalizeDiscordUrl('https://discordapp.com/invite/abc'), 'https://discordapp.com/invite/abc');
  assert.equal(normalizeDiscordUrl('http://discord.gg/J4mpNpfyCP'), '');
  assert.equal(normalizeDiscordUrl('https://evil.example/J4mpNpfyCP'), '');
  assert.equal(normalizeDiscordUrl('https://discord.gg.evil.example/J4mpNpfyCP'), '');
  assert.equal(normalizeDiscordUrl('https://discord.gg/'), '');
  assert.equal(normalizeDiscordUrl(''), '');
  assert.equal(normalizeDiscordUrl(null), '');
  assert.equal(DEFAULT_DISCORD_URL, 'https://discord.gg/J4mpNpfyCP');
  assert.match(DEFAULT_DISCORD_FEED, /^https:\/\/raw\.githubusercontent\.com\/hit0ky\/AO-Liana\/main\/discord\.json$/);
  assert.equal(DISCORD_CACHE_MS, 30 * 60 * 1000);
});

test('discord link caches remote invite, dedupes refreshes and falls back safely', async () => {
  let calls = 0;
  let payload = { url: 'https://discord.gg/FirstInvite' };
  let fail = false;
  const feed = http.createServer((req, res) => {
    calls++;
    if (fail) {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      res.end('unavailable');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
  await new Promise(resolve => feed.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${feed.address().port}/discord.json`;
  let current = 1_000_000;
  try {
    const link = createDiscordLink({ feedUrl: url, now: () => current });
    assert.equal(link.state().url, DEFAULT_DISCORD_URL);
    assert.equal(link.state().source, 'default');

    const first = await link.get();
    assert.equal(first.url, 'https://discord.gg/FirstInvite');
    assert.equal(first.source, 'remote');
    assert.equal(first.updatedAt, current);
    assert.equal(first.error, '');
    assert.equal(calls, 1);

    payload = { invite: 'https://discord.com/invite/SecondInvite' };
    current += DISCORD_CACHE_MS - 1;
    const cached = await link.get();
    assert.equal(cached.url, 'https://discord.gg/FirstInvite');
    assert.equal(calls, 1);

    current += 1;
    const [concurrentA, concurrentB] = await Promise.all([link.get(), link.get()]);
    assert.equal(concurrentA.url, 'https://discord.com/invite/SecondInvite');
    assert.equal(concurrentB.url, 'https://discord.com/invite/SecondInvite');
    assert.equal(calls, 2);

    payload = 'https://discord.gg/ThirdInvite';
    current += 1;
    const forced = await link.get({ force: true });
    assert.equal(forced.url, 'https://discord.gg/ThirdInvite');
    assert.equal(calls, 3);

    payload = { url: 'https://evil.example/invite' };
    current += 1;
    const rejected = await link.get({ force: true });
    assert.equal(rejected.url, 'https://discord.gg/ThirdInvite');
    assert.match(rejected.error, /invalid-url/);

    fail = true;
    current += DISCORD_CACHE_MS;
    const failed = await link.get();
    assert.equal(failed.url, 'https://discord.gg/ThirdInvite');
    assert.match(failed.error, /503/);

    fail = false;
    payload = { url: 'https://discord.gg/RecoveredInvite' };
    current += 1;
    const recovered = await link.get({ force: true });
    assert.equal(recovered.url, 'https://discord.gg/RecoveredInvite');
    assert.equal(recovered.source, 'remote');
    assert.equal(recovered.error, '');
  } finally {
    await new Promise(resolve => feed.close(resolve));
  }
});

test('discord link keeps default URL when feed is unavailable', async () => {
  const link = createDiscordLink({ feedUrl: 'http://127.0.0.1:1/discord.json', now: () => 5000 });
  const result = await link.get();
  assert.equal(result.url, DEFAULT_DISCORD_URL);
  assert.equal(result.source, 'default');
  assert.ok(result.error);
});

test('discord API serves cached invite and rejects writes', async () => {
  let calls = 0;
  const feed = http.createServer((req, res) => {
    calls++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ url: 'https://discord.gg/ApiInvite' }));
  });
  await new Promise(resolve => feed.listen(0, '127.0.0.1', resolve));
  const feedUrl = `http://127.0.0.1:${feed.address().port}/discord.json`;
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-discord-api-'));
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      AO_LIANA_DESKTOP: '0',
      AO_LIANA_DISCORD_FEED: feedUrl
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += String(chunk); });
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 8000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      const onData = chunk => {
        const match = String(chunk + stdout).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      };
      child.stdout.on('data', onData);
      onData('');
    });

    const first = await (await fetch(address + '/api/discord')).json();
    assert.equal(first.url, 'https://discord.gg/ApiInvite');
    assert.equal(first.source, 'remote');
    assert.equal(first.error, '');
    assert.ok(first.updatedAt > 0);

    const second = await (await fetch(address + '/api/discord')).json();
    assert.equal(second.url, first.url);
    assert.equal(second.updatedAt, first.updatedAt);
    assert.equal(calls, 1);
    assert.equal((await fetch(address + '/api/discord', { method: 'POST' })).status, 405);
  } finally {
    if (child.exitCode === null) {
      await new Promise(resolve => {
        child.once('exit', resolve);
        child.kill();
      });
    }
    await new Promise(resolve => feed.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
