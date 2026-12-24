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
  inviteCode,
  normalizeDiscordUrl,
  DEFAULT_DISCORD_URL,
  DEFAULT_DISCORD_FEED,
  DISCORD_GUILD_ID,
  DISCORD_CACHE_MS
} from '../src/discord-link.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeDiscordApi({ guildId = DISCORD_GUILD_ID } = {}) {
  const state = {
    widgetStatus: 200,
    widget: { instant_invite: null },
    invites: new Map(),
    feed: null,
    calls: []
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.calls.push(url.pathname + url.search);
    if (url.pathname === `/api/v10/guilds/${guildId}/widget.json`) {
      res.writeHead(state.widgetStatus, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(state.widget));
      return;
    }
    if (url.pathname.startsWith('/api/v10/invites/')) {
      const code = decodeURIComponent(url.pathname.slice('/api/v10/invites/'.length));
      const invite = state.invites.get(code);
      if (!invite) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Unknown Invite', code: 10006 }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code, guild: { id: invite.guildId || guildId }, expires_at: invite.expiresAt ?? null }));
      return;
    }
    if (url.pathname === '/discord.json' && state.feed !== null) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(state.feed));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Not Found' }));
  });
  return {
    state,
    server,
    async start() {
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      const base = `http://127.0.0.1:${server.address().port}`;
      return {
        apiBase: `${base}/api/v10`,
        feedUrl: `${base}/discord.json`
      };
    },
    close: () => new Promise(resolve => server.close(resolve))
  };
}

test('normalizeDiscordUrl accepts only https Discord invites', () => {
  assert.equal(normalizeDiscordUrl(' https://discord.gg/J4mpNpfyCP '), 'https://discord.gg/J4mpNpfyCP');
  assert.equal(normalizeDiscordUrl('https://discord.com/invite/abc'), 'https://discord.com/invite/abc');
  assert.equal(normalizeDiscordUrl('https://www.discord.com/invite/abc'), 'https://www.discord.com/invite/abc');
  assert.equal(normalizeDiscordUrl('https://discordapp.com/invite/abc'), 'https://discordapp.com/invite/abc');
  assert.equal(normalizeDiscordUrl('http://discord.gg/J4mpNpfyCP'), '');
  assert.equal(normalizeDiscordUrl('https://evil.example/J4mpNpfyCP'), '');
  assert.equal(normalizeDiscordUrl('https://discord.gg.evil.example/J4mpNpfyCP'), '');
  assert.equal(normalizeDiscordUrl('https://discord.gg/'), '');
  assert.equal(normalizeDiscordUrl('https://discord.com/channels/1/2'), '');
  assert.equal(normalizeDiscordUrl(''), '');
  assert.equal(normalizeDiscordUrl(null), '');
  assert.equal(inviteCode('https://discord.gg/J4mpNpfyCP'), 'J4mpNpfyCP');
  assert.equal(inviteCode('https://discord.com/invite/Abc-123'), 'Abc-123');
  assert.equal(inviteCode('https://discord.com/foo/bar'), '');
  assert.equal(DEFAULT_DISCORD_URL, 'https://discord.gg/J4mpNpfyCP');
  assert.match(DISCORD_GUILD_ID, /^\d+$/);
  assert.match(DEFAULT_DISCORD_FEED, /^https:\/\/raw\.githubusercontent\.com\/hit0ky\/AO-Liana\/main\/discord\.json$/);
  assert.equal(DISCORD_CACHE_MS, 30 * 60 * 1000);
});

test('discord link discovers the current invite from the server widget and updates it', async () => {
  const api = makeDiscordApi();
  const { apiBase, feedUrl } = await api.start();
  let current = 1_000_000;
  try {
    api.state.widget = { instant_invite: 'https://discord.gg/FirstInvite' };
    api.state.invites.set('J4mpNpfyCP', { expiresAt: null });
    api.state.invites.set('FirstInvite', { expiresAt: null });
    api.state.invites.set('SecondInvite', { expiresAt: null });
    const link = createDiscordLink({ apiBase, feedUrl, now: () => current });
    assert.equal(link.state().url, DEFAULT_DISCORD_URL);

    const first = await link.get();
    assert.equal(first.url, 'https://discord.gg/FirstInvite');
    assert.equal(first.source, 'widget');
    assert.equal(first.updatedAt, current);
    assert.equal(first.error, '');

    current += DISCORD_CACHE_MS - 1;
    const cached = await link.get();
    assert.equal(cached.url, 'https://discord.gg/FirstInvite');
    assert.equal(cached.updatedAt, first.updatedAt);

    api.state.widget = { instant_invite: 'https://discord.com/invite/SecondInvite' };
    current += 1;
    const [concurrentA, concurrentB] = await Promise.all([link.get(), link.get()]);
    assert.equal(concurrentA.url, 'https://discord.com/invite/SecondInvite');
    assert.equal(concurrentB.url, 'https://discord.com/invite/SecondInvite');
    assert.equal(concurrentA.source, 'widget');
    assert.equal(api.state.calls.filter(call => call === `/api/v10/guilds/${DISCORD_GUILD_ID}/widget.json`).length, 2);

    api.state.invites.set('ExpiredInvite', { expiresAt: new Date(current - 1000).toISOString() });
    api.state.widget = { instant_invite: 'https://discord.gg/ExpiredInvite' };
    current += 1;
    const fallback = await link.get({ force: true });
    assert.equal(fallback.url, DEFAULT_DISCORD_URL);
    assert.equal(fallback.source, 'default');
    assert.equal(fallback.error, '');
  } finally {
    await api.close();
  }
});

test('discord link falls back to the remote feed when widget and default invite fail', async () => {
  const api = makeDiscordApi();
  const { apiBase, feedUrl } = await api.start();
  try {
    api.state.widgetStatus = 403;
    api.state.widget = { message: 'Widget Disabled', code: 50004 };
    api.state.feed = { url: 'https://discord.com/invite/FeedInvite' };
    api.state.invites.set('FeedInvite', { expiresAt: null });
    const link = createDiscordLink({ apiBase, feedUrl, now: () => 2_000_000 });
    const result = await link.get();
    assert.equal(result.url, 'https://discord.com/invite/FeedInvite');
    assert.equal(result.source, 'feed');
    assert.equal(result.error, '');
  } finally {
    await api.close();
  }
});

test('discord link ignores invites from another guild and keeps an error when nothing resolves', async () => {
  const api = makeDiscordApi();
  const { apiBase, feedUrl } = await api.start();
  try {
    api.state.widget = { instant_invite: 'https://discord.gg/OtherGuild' };
    api.state.invites.set('OtherGuild', { guildId: '999999999999999999', expiresAt: null });
    const link = createDiscordLink({ apiBase, feedUrl: feedUrl + '-missing', now: () => 3_000_000 });
    const result = await link.get();
    assert.equal(result.url, DEFAULT_DISCORD_URL);
    assert.equal(result.source, 'default');
    assert.match(result.error, /wrong-guild/);
  } finally {
    await api.close();
  }
});

test('discord API serves the discovered invite and rejects writes', async () => {
  const api = makeDiscordApi();
  const { apiBase } = await api.start();
  api.state.widget = { instant_invite: 'https://discord.gg/ApiInvite' };
  api.state.invites.set('ApiInvite', { expiresAt: null });
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-discord-api-'));
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      AO_LIANA_DESKTOP: '0',
      AO_LIANA_DISCORD_API_BASE: apiBase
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
    assert.equal(first.source, 'widget');
    assert.equal(first.error, '');
    assert.ok(first.updatedAt > 0);
    const widgetCalls = api.state.calls.filter(call => call === `/api/v10/guilds/${DISCORD_GUILD_ID}/widget.json`).length;

    const second = await (await fetch(address + '/api/discord')).json();
    assert.equal(second.url, first.url);
    assert.equal(second.updatedAt, first.updatedAt);
    assert.equal(api.state.calls.filter(call => call === `/api/v10/guilds/${DISCORD_GUILD_ID}/widget.json`).length, widgetCalls);
    assert.equal((await fetch(address + '/api/discord', { method: 'POST' })).status, 405);
  } finally {
    if (child.exitCode === null) {
      await new Promise(resolve => {
        child.once('exit', resolve);
        child.kill();
      });
    }
    await api.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
