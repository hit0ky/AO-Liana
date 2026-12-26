import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDiscordGate, DISCORD_GATE_INTERVAL_MS, DISCORD_GATE_POLL_MS } from '../src/discord-gate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fakeClock(start = 1000) {
  let now = start;
  let nextId = 1;
  const timeouts = new Map();
  const intervals = new Map();
  const timers = {
    now: () => now,
    setTimeoutImpl: (fn, ms) => {
      const task = { id: nextId++, fn, at: now + Math.max(0, ms), delay: Math.max(0, ms) };
      timeouts.set(task.id, task);
      return task;
    },
    clearTimeoutImpl: task => { if (task) timeouts.delete(task.id); },
    setIntervalImpl: (fn, ms) => {
      const delay = Math.max(1, ms);
      const task = { id: nextId++, fn, at: now + delay, delay };
      intervals.set(task.id, task);
      return task;
    },
    clearIntervalImpl: task => { if (task) intervals.delete(task.id); }
  };
  async function flush() {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  }
  async function advance(ms) {
    const target = now + ms;
    for (let guard = 0; guard < 1000; guard++) {
      let soonest = null;
      for (const task of timeouts.values()) {
        if (task.at <= target && (!soonest || task.at < soonest.at)) soonest = task;
      }
      for (const task of intervals.values()) {
        if (task.at <= target && (!soonest || task.at < soonest.at)) soonest = task;
      }
      if (!soonest) break;
      now = soonest.at;
      if (timeouts.has(soonest.id)) timeouts.delete(soonest.id);
      else soonest.at += soonest.delay;
      soonest.fn();
      await flush();
    }
    now = target;
    await flush();
  }
  return { timers, advance, now: () => now };
}

test('Discord gate exposes sanitized constants', () => {
  assert.equal(DISCORD_GATE_INTERVAL_MS, 30 * 60 * 1000);
  assert.equal(DISCORD_GATE_POLL_MS, 3000);
});

test('gate shows at launch when Discord is missing and hides when it starts', async () => {
  const clock = fakeClock();
  let running = false;
  const events = [];
  const gate = createDiscordGate({
    ...clock.timers,
    checkPresence: async () => ({ running, checked: true }),
    onSignal: signal => events.push(signal),
    intervalMs: 1000,
    pollMs: 100
  });
  await gate.start();
  assert.deepEqual(events, ['show']);
  assert.deepEqual(gate.state(), { confirmed: false, visible: true, nextAt: 0 });

  running = true;
  await clock.advance(100);
  assert.deepEqual(events, ['show', 'hide']);
  assert.deepEqual(gate.state(), { confirmed: false, visible: false, nextAt: 2100 });

  await clock.advance(1000);
  assert.deepEqual(events, ['show', 'hide']);
  assert.deepEqual(gate.state(), { confirmed: false, visible: false, nextAt: 3100 });

  running = false;
  await clock.advance(1000);
  assert.deepEqual(events, ['show', 'hide', 'show']);
  assert.equal(gate.state().visible, true);
});

test('gate skips launch when Discord is already running and checks again later', async () => {
  const clock = fakeClock();
  let running = true;
  const events = [];
  const gate = createDiscordGate({
    ...clock.timers,
    checkPresence: async () => ({ running, checked: true }),
    onSignal: signal => events.push(signal)
  });
  await gate.start();
  assert.deepEqual(events, []);
  assert.deepEqual(gate.state(), { confirmed: false, visible: false, nextAt: 1000 + DISCORD_GATE_INTERVAL_MS });

  running = false;
  await clock.advance(DISCORD_GATE_INTERVAL_MS - 1);
  assert.deepEqual(events, []);
  await clock.advance(1);
  assert.deepEqual(events, ['show']);
  assert.equal(gate.state().visible, true);
});

test('closing the gate postpones it for 30 minutes and then shows it again', async () => {
  const clock = fakeClock();
  const events = [];
  const gate = createDiscordGate({
    ...clock.timers,
    checkPresence: async () => ({ running: false, checked: true }),
    onSignal: signal => events.push(signal)
  });
  await gate.start();
  assert.deepEqual(events, ['show']);
  const dismissed = gate.dismiss();
  assert.deepEqual(dismissed, { confirmed: false, visible: false, nextAt: 1000 + DISCORD_GATE_INTERVAL_MS });
  assert.deepEqual(events, ['show', 'hide']);

  await clock.advance(DISCORD_GATE_INTERVAL_MS - 1);
  assert.deepEqual(events, ['show', 'hide']);
  await clock.advance(1);
  assert.deepEqual(events, ['show', 'hide', 'show']);
  assert.equal(gate.state().visible, true);
});

test('confirmation persists forever and ignores later checks and dismissals', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-discord-gate-'));
  const configPath = path.join(dir, 'nested', 'discord-gate.json');
  try {
    const clock = fakeClock();
    const events = [];
    let checks = 0;
    const gate = createDiscordGate({
      ...clock.timers,
      configPath,
      checkPresence: async () => { checks++; return { running: false, checked: true }; },
      onSignal: signal => events.push(signal)
    });
    await gate.start();
    assert.equal(checks, 1);
    assert.deepEqual(events, ['show']);
    const confirmed = gate.confirm();
    assert.deepEqual(confirmed, { confirmed: true, visible: false, nextAt: 0 });
    assert.deepEqual(events, ['show', 'hide']);
    const saved = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(saved, { version: 1, confirmed: true, confirmedAt: 1000 });

    await clock.advance(10 * DISCORD_GATE_INTERVAL_MS);
    assert.equal(checks, 1);
    assert.deepEqual(events, ['show', 'hide']);

    const restartClock = fakeClock();
    const restartEvents = [];
    let restartChecks = 0;
    const restarted = createDiscordGate({
      ...restartClock.timers,
      configPath,
      checkPresence: async () => { restartChecks++; return { running: false, checked: true }; },
      onSignal: signal => restartEvents.push(signal)
    });
    await restarted.start();
    assert.equal(restartChecks, 0);
    assert.deepEqual(restartEvents, []);
    assert.deepEqual(restarted.state(), { confirmed: true, visible: false, nextAt: 0 });
    assert.deepEqual(restarted.dismiss(), { confirmed: true, visible: false, nextAt: 0 });
    assert.deepEqual(restarted.confirm(), { confirmed: true, visible: false, nextAt: 0 });
    assert.deepEqual(restartEvents, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('gate API verifies Discord membership via OAuth and persists confirmation', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-discord-gate-api-'));
  const configPath = path.join(dir, 'discord-gate.json');
  const redirectUri = 'http://127.0.0.1:4179/api/discord/gate/callback';
  const oauthCalls = [];
  const mockDiscord = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');
    oauthCalls.push({ method: req.method, url: req.url, headers: req.headers, body });
    const url = new URL(req.url, 'http://127.0.0.1');
    const reply = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (url.pathname === '/oauth2/token') return reply(200, { access_token: 'mock-access-token', token_type: 'Bearer' });
    if (url.pathname === '/users/@me/guilds') return reply(200, [{ id: '111' }, { id: '1468636499082744028' }]);
    if (url.pathname === '/oauth2/token/revoke') return reply(200, {});
    reply(404, { error: 'not_found' });
  });
  await new Promise(resolve => mockDiscord.listen(0, '127.0.0.1', resolve));
  const mockBase = 'http://127.0.0.1:' + mockDiscord.address().port;
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      AO_LIANA_DESKTOP: '1',
      AO_LIANA_DISCORD_PRESENCE: '0',
      AO_LIANA_DISCORD_GATE: configPath,
      AO_LIANA_DISCORD_OAUTH_API_BASE: mockBase,
      AO_LIANA_DISCORD_REDIRECT_URI: redirectUri
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += String(chunk); });
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  const waitFor = async (predicate, timeout = 3000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (predicate()) return true;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return false;
  };
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 8000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      const onData = () => {
        const match = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      };
      child.stdout.on('data', onData);
      onData();
    });
    assert.ok(await waitFor(() => stdout.includes('AO-GATE:show')));

    const initial = await (await fetch(address + '/api/discord/gate')).json();
    assert.deepEqual(initial, { confirmed: false, visible: true, nextAt: 0 });

    const page = await fetch(address + '/discord-gate');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const html = await page.text();
    assert.match(html, /id="gate-shell"/);
    assert.match(html, /\/discord-gate-page\.js/);

    const script = await fetch(address + '/discord-gate-page.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /text\/javascript/);
    const scriptText = await script.text();
    assert.match(scriptText, /discordGateBody/);
    assert.match(scriptText, /verify\/start/);

    const post = (url, body = {}) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const beforeDismiss = Date.now();
    const dismissedResponse = await post('/api/discord/gate/dismiss');
    assert.equal(dismissedResponse.status, 200);
    const dismissed = await dismissedResponse.json();
    assert.equal(dismissed.confirmed, false);
    assert.equal(dismissed.visible, false);
    assert.equal(typeof dismissed.nextAt, 'number');
    assert.ok(dismissed.nextAt >= beforeDismiss + DISCORD_GATE_INTERVAL_MS - 500);
    assert.ok(dismissed.nextAt <= Date.now() + DISCORD_GATE_INTERVAL_MS + 500);
    assert.ok(await waitFor(() => stdout.includes('AO-GATE:hide')));

    assert.equal((await post('/api/discord/gate/confirm')).status, 404);

    const startResponse = await post('/api/discord/gate/verify/start');
    assert.equal(startResponse.status, 200);
    const started = await startResponse.json();
    assert.match(started.url, /^https:\/\/discord\.com\/oauth2\/authorize\?/);
    const authUrl = new URL(started.url);
    assert.equal(authUrl.searchParams.get('client_id'), '1586446473695068352');
    assert.equal(authUrl.searchParams.get('scope'), 'guilds');
    assert.equal(authUrl.searchParams.get('redirect_uri'), redirectUri);
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
    const state = authUrl.searchParams.get('state');
    const challenge = authUrl.searchParams.get('code_challenge');
    assert.ok(state && challenge);
    assert.deepEqual(await (await fetch(address + '/api/discord/gate/verify/status')).json(), { status: 'pending', error: '' });

    const callback = await fetch(address + '/api/discord/gate/callback?' + new URLSearchParams({ code: 'oauth-code', state }));
    assert.equal(callback.status, 200);
    assert.match(callback.headers.get('content-type'), /text\/html/);
    assert.match(await callback.text(), /Вход в Discord подтверждён/);

    assert.deepEqual(await (await fetch(address + '/api/discord/gate')).json(), { confirmed: true, visible: false, nextAt: 0 });
    assert.deepEqual(await (await fetch(address + '/api/discord/gate/verify/status')).json(), { status: 'success', error: '' });
    assert.ok(await waitFor(() => (stdout.match(/AO-GATE:hide/g) || []).length >= 2));
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).confirmed, true);

    const tokenCall = oauthCalls.find(call => call.url === '/oauth2/token');
    assert.ok(tokenCall);
    const tokenBody = new URLSearchParams(tokenCall.body);
    assert.equal(tokenBody.get('code'), 'oauth-code');
    assert.equal(tokenBody.get('redirect_uri'), redirectUri);
    assert.equal(createHash('sha256').update(tokenBody.get('code_verifier')).digest('base64url'), challenge);
    const guildCall = oauthCalls.find(call => call.url.startsWith('/users/@me/guilds'));
    assert.equal(guildCall.headers.authorization, 'Bearer mock-access-token');
    assert.ok(oauthCalls.some(call => call.url === '/oauth2/token/revoke'));

    const confirmedStart = await post('/api/discord/gate/verify/start');
    assert.deepEqual(await confirmedStart.json(), { confirmed: true });
    assert.equal((await fetch(address + '/api/discord/gate', { method: 'PUT' })).status, 405);
  } finally {
    if (child.exitCode === null) {
      await new Promise(resolve => {
        child.once('exit', resolve);
        child.kill();
      });
    }
    mockDiscord.closeAllConnections?.();
    await new Promise(resolve => mockDiscord.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
