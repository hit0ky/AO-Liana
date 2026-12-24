import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createUserCounter,
  estimateWindowsUsers,
  USER_COUNTER_CACHE_MS
} from '../src/user-counter.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function release(downloads, extra = []) {
  return {
    draft: false,
    prerelease: false,
    assets: [
      { name: 'AO-Liana-2.5.6-Windows-x64.zip', download_count: downloads },
      ...extra
    ]
  };
}

test('estimateWindowsUsers sums unique Windows releases without double-counting versions', () => {
  const releases = [
    { draft: true, assets: [{ name: 'AO-Liana-9.9.9-Windows-x64.zip', download_count: 1000 }] },
    { prerelease: true, assets: [{ name: 'AO-Liana-9.9.8-Windows-x64.zip', download_count: 500 }] },
    {
      assets: [
        { name: 'AO-Liana-2.5.6-Windows-x64.zip', download_count: 12 },
        { name: 'AO-Liana-2.5.6-Windows-x64.zip', download_count: 5 },
        { name: 'AO-Liana-2.5.5-Windows-x64.zip', download_count: '8' },
        { name: 'AO-Liana-2.5.6-Source.zip', download_count: 999 },
        { name: 'AO-Liana-2.5.6-Windows-x64.zip.sha256', download_count: 999 },
        { name: 'other.zip', download_count: 500 },
        { name: 'AO-Liana-2.5.4-Windows-x64.zip', download_count: -5 },
        { name: 'AO-Liana-2.5.3-Windows-x64.zip', download_count: 'bad' },
        null
      ]
    },
    { tag_name: 'v2.5.2', assets: [{ name: 'AO-Liana-2.5.2-Windows-x64.zip', download_count: 14 }] },
    { tag_name: 'v2.5.2', assets: [{ name: 'AO-Liana-2.5.2-Windows-x64.zip', download_count: 14 }] },
    { assets: null },
    null
  ];
  assert.equal(estimateWindowsUsers(releases), 34);
  assert.equal(estimateWindowsUsers([]), 0);
  assert.throws(() => estimateWindowsUsers({}), /GitHub/);
  assert.throws(() => estimateWindowsUsers(null), /GitHub/);
});

test('user counter caches counts for ten minutes, dedupes refreshes and keeps stale data', async () => {
  let calls = 0;
  let payload = [];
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
  const url = `http://127.0.0.1:${feed.address().port}/releases?per_page=100`;
  let current = 1_000_000;
  try {
    const counter = createUserCounter({ releasesUrl: url, now: () => current });
    assert.equal(USER_COUNTER_CACHE_MS, 10 * 60 * 1000);

    payload = [release(10), release(5)];
    const first = await counter.get();
    assert.equal(first.count, 10);
    assert.equal(first.updatedAt, current);
    assert.equal(first.refreshMs, 600000);
    assert.equal(first.stale, false);
    assert.equal(first.error, '');
    assert.equal(calls, 1);

    payload = [release(20)];
    current += USER_COUNTER_CACHE_MS - 1;
    const cached = await counter.get();
    assert.equal(cached.count, 10);
    assert.equal(calls, 1);

    current += 1;
    const [concurrentA, concurrentB] = await Promise.all([counter.get(), counter.get()]);
    assert.equal(concurrentA.count, 20);
    assert.equal(concurrentB.count, 20);
    assert.equal(concurrentA.updatedAt, current);
    assert.equal(calls, 2);

    payload = [release(25)];
    current += 1;
    const forced = await counter.get({ force: true });
    assert.equal(forced.count, 25);
    assert.equal(calls, 3);

    fail = true;
    current += USER_COUNTER_CACHE_MS;
    const failed = await counter.get();
    assert.equal(failed.count, 25);
    assert.equal(failed.stale, true);
    assert.match(failed.error, /503/);
    assert.equal(counter.state().stale, true);

    fail = false;
    payload = [release(30)];
    current += 1;
    const recovered = await counter.get({ force: true });
    assert.equal(recovered.count, 30);
    assert.equal(recovered.updatedAt, current);
    assert.equal(recovered.stale, false);
    assert.equal(recovered.error, '');
  } finally {
    await new Promise(resolve => feed.close(resolve));
  }
});

test('users API serves cached public GitHub download counts', async () => {
  let calls = 0;
  const feed = http.createServer((req, res) => {
    calls++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([release(42, [
      { name: 'AO-Liana-2.5.5-Source.zip', download_count: 1000 }
    ])]));
  });
  await new Promise(resolve => feed.listen(0, '127.0.0.1', resolve));
  const feedUrl = `http://127.0.0.1:${feed.address().port}/releases?per_page=100`;
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-users-api-'));
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      AO_LIANA_DESKTOP: '0',
      AO_LIANA_RELEASES_FEED: feedUrl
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

    const first = await (await fetch(address + '/api/stats/users')).json();
    assert.equal(first.count, 42);
    assert.equal(first.refreshMs, 600000);
    assert.equal(first.stale, false);
    assert.equal(first.error, '');
    assert.ok(first.updatedAt > 0);

    const second = await (await fetch(address + '/api/stats/users')).json();
    assert.equal(second.count, 42);
    assert.equal(second.updatedAt, first.updatedAt);
    assert.equal(calls, 1);
    assert.equal((await fetch(address + '/api/stats/users', { method: 'POST' })).status, 405);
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
