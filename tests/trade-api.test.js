import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function startServer(env) {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 5000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      child.stdout.on('data', chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      });
    });
    return { child, address };
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise(resolve => {
    child.once('exit', resolve);
    child.kill();
  });
}

test('trades API serves history, validates favorite requests and persists across restart', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-trade-api-'));
  const historyPath = path.join(dir, 'trade-history.json');
  const base = 1710000000000;
  const rawA = {
    tradeId: '8001', ts: base + 1000, startedAt: base,
    partner: { objectId: '111', name: 'Older', guild: 'G1' },
    outgoing: { silver: 1000, items: [{ itemIndex: 1841, itemId: 'T4_BAG', quantity: 2 }] },
    incoming: { silver: 0, items: [] },
    favorite: true
  };
  const rawB = {
    tradeId: '8002', ts: base + 3000, startedAt: base + 2500,
    partner: { objectId: '222', name: 'Newer', guild: 'G2' },
    outgoing: { silver: 0, items: [] },
    incoming: { silver: 5000, items: [{ itemIndex: 4123, itemId: 'T5_SWORD', quantity: 1 }] },
    favorite: false
  };
  const rawC = {
    tradeId: '8003', ts: base + 2000, startedAt: base + 1500,
    partner: { objectId: '333', name: 'Middle', guild: 'G3' },
    outgoing: { silver: 0, items: [] },
    incoming: { silver: 0, items: [] },
    favorite: false
  };
  writeFileSync(historyPath, JSON.stringify({
    version: 1,
    entries: [rawA, rawB, rawC, { tradeId: '0', ts: 1 }, { tradeId: '8004', ts: 0 }]
  }));

  let server = null;
  try {
    server = await startServer({ AO_LIANA_TRADE_HISTORY: historyPath });
    const address = server.address;
    const post = (url, body, headers = {}) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const script = await fetch(address + '/trade-view.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /text\/javascript/);
    assert.match(await script.text(), /export function tradeHistoryBody/);

    const initial = await (await fetch(address + '/api/trades')).json();
    assert.equal(initial.limit, 20);
    assert.deepEqual(initial.favorites.map(entry => entry.tradeId), ['8001']);
    assert.deepEqual(initial.recent.map(entry => entry.tradeId), ['8002', '8003']);
    assert.equal(initial.favorites[0].id, '8001:' + (base + 1000));
    assert.equal(initial.recent[0].partner.name, 'Newer');
    assert.equal(initial.recent[0].incoming.silver, 5000);
    assert.equal(initial.recent[0].incoming.items[0].itemId, 'T5_SWORD');

    assert.equal((await fetch(address + '/api/trades/favorite')).status, 404);
    assert.equal((await fetch(address + '/api/trades/unknown')).status, 404);
    assert.equal((await fetch(address + '/api/trades/favorite', { method: 'PUT' })).status, 405);
    assert.equal((await fetch(address + '/api/trades', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);

    assert.equal((await post('/api/trades/favorite', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/trades/favorite', { id: '8002:1', favorite: true }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('/api/trades/favorite', '{oops')).status, 400);
    assert.equal((await post('/api/trades/favorite', {})).status, 400);
    assert.equal((await post('/api/trades/favorite', { id: '', favorite: true })).status, 400);
    assert.equal((await post('/api/trades/favorite', { id: '8002:1', favorite: 'true' })).status, 400);
    assert.equal((await post('/api/trades/favorite', { id: 'missing:1', favorite: true })).status, 404);

    const favorited = await post('/api/trades/favorite', { id: '8002:' + (base + 3000), favorite: true });
    assert.equal(favorited.status, 200);
    const favoritedBody = await favorited.json();
    assert.deepEqual(favoritedBody.favorites.map(entry => entry.tradeId), ['8002', '8001']);
    assert.deepEqual(favoritedBody.recent.map(entry => entry.tradeId), ['8003']);
    assert.equal(favoritedBody.favorites[0].favorite, true);

    const stored = JSON.parse(readFileSync(historyPath, 'utf8'));
    assert.equal(stored.entries.length, 3);
    assert.equal(stored.entries.find(entry => entry.tradeId === '8002').favorite, true);

    await stopServer(server.child);
    server = await startServer({ AO_LIANA_TRADE_HISTORY: historyPath });
    const restarted = await (await fetch(server.address + '/api/trades')).json();
    assert.deepEqual(restarted.favorites.map(entry => entry.tradeId), ['8002', '8001']);
    assert.deepEqual(restarted.recent.map(entry => entry.tradeId), ['8003']);

    const unfavorite = async (url, body, headers) => fetch(server.address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body)
    });
    const toggled = await unfavorite('/api/trades/favorite', { id: '8002:' + (base + 3000), favorite: false });
    assert.equal(toggled.status, 200);
    const toggledBody = await toggled.json();
    assert.deepEqual(toggledBody.favorites.map(entry => entry.tradeId), ['8001']);
    assert.deepEqual(toggledBody.recent.map(entry => entry.tradeId), ['8002', '8003']);

    const state = await (await fetch(server.address + '/api/capture/state')).json();
    assert.equal(state.status, 'stopped');
    const identity = await fetch(server.address + '/api/capture/identity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Tester' })
    });
    assert.equal(identity.status, 200);
    assert.equal((await identity.json()).identity.name, 'Tester');
    const overlay = await (await fetch(server.address + '/api/overlay/config')).json();
    assert.equal(typeof overlay.enabled, 'boolean');
  } finally {
    await stopServer(server?.child);
    rmSync(dir, { recursive: true, force: true });
  }
});
