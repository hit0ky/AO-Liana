import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += String(chunk); });
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 5000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      const onData = chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      };
      child.stdout.on('data', onData);
      if (stdout.match(/http:\/\/127\.0\.0\.1:\d+/)) onData('');
    });
    return { child, address, output: () => stdout };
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

async function waitFor(predicate, timeout = 3000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  return false;
}

test('desktop API validates settings, persists them and emits host signals', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-desktop-api-'));
  const configPath = path.join(dir, 'nested', 'desktop.json');
  let server = null;
  try {
    server = await startServer({ AO_LIANA_DESKTOP_CONFIG: configPath });
    const address = server.address;
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=0;width=0;height=0;transparent=0')));

    const script = await fetch(address + '/settings-view.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /text\/javascript/);
    assert.match(await script.text(), /export function settingsBody/);
    assert.equal((await fetch(address + '/desktop-settings.js')).status, 404);

    const initial = await (await fetch(address + '/api/desktop/settings')).json();
    assert.deepEqual(initial, { version: 1, autostart: false, width: 0, height: 0, autoCheckUpdates: true, transparent: false });

    const post = (url, body, headers = {}) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const enabledResponse = await post('/api/desktop/settings', { autostart: true });
    assert.equal(enabledResponse.status, 200);
    assert.deepEqual(await enabledResponse.json(), { version: 1, autostart: true, width: 0, height: 0, autoCheckUpdates: true, transparent: false });
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=1;width=0;height=0;transparent=0')));
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), { version: 1, autostart: true, width: 0, height: 0, autoCheckUpdates: true, transparent: false });

    const sized = await post('/api/desktop/settings', { resolution: '1920x1080' });
    assert.deepEqual(await sized.json(), { version: 1, autostart: true, width: 1920, height: 1080, autoCheckUpdates: true, transparent: false });
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=1;width=1920;height=1080;transparent=0')));

    const ignored = await (await post('/api/desktop/settings', { resolution: 'bad', width: 10, height: 0, autostart: 'yes' })).json();
    assert.deepEqual(ignored, { version: 1, autostart: true, width: 1920, height: 1080, autoCheckUpdates: true, transparent: false });

    const custom = await (await post('/api/desktop/settings', { width: 9999, height: 9999 })).json();
    assert.deepEqual(custom, { version: 1, autostart: true, width: 3840, height: 2160, autoCheckUpdates: true, transparent: false });

    const auto = await (await post('/api/desktop/settings', { resolution: 'auto', autostart: false })).json();
    assert.deepEqual(auto, { version: 1, autostart: false, width: 0, height: 0, autoCheckUpdates: true, transparent: false });
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=0;width=0;height=0;transparent=0')));

    await post('/api/desktop/settings', { autostart: true, resolution: '1366x768' });
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=1;width=1366;height=768;transparent=0')));
    const transparent = await (await post('/api/desktop/settings', { transparent: true })).json();
    assert.deepEqual(transparent, { version: 1, autostart: true, width: 1366, height: 768, autoCheckUpdates: true, transparent: true });
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=1;width=1366;height=768;transparent=1')));
    assert.equal((await (await post('/api/desktop/settings', { transparent: 'yes' })).json()).transparent, true);

    assert.equal((await fetch(address + '/api/desktop/settings', { method: 'PUT' })).status, 405);
    assert.equal((await fetch(address + '/api/desktop/unknown')).status, 404);
    assert.equal((await post('/api/desktop/unknown', {})).status, 404);
    assert.equal((await post('/api/desktop/settings', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/desktop/settings', { autostart: true }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('/api/desktop/settings', '{oops')).status, 400);
    const arrayBody = await post('/api/desktop/settings', '[]');
    assert.equal(arrayBody.status, 200);
    assert.deepEqual(await arrayBody.json(), { version: 1, autostart: true, width: 1366, height: 768, autoCheckUpdates: true, transparent: true });

    await stopServer(server.child);
    server = null;

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored, { version: 1, autostart: true, width: 1366, height: 768, autoCheckUpdates: true, transparent: true });

    server = await startServer({ AO_LIANA_DESKTOP_CONFIG: configPath });
    const restored = await (await fetch(server.address + '/api/desktop/settings')).json();
    assert.deepEqual(restored, stored);
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:autostart=1;width=1366;height=768;transparent=1')));
    const toggled = await (await fetch(server.address + '/api/desktop/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoCheckUpdates: false })
    })).json();
    assert.equal(toggled.autoCheckUpdates, false);
    assert.equal(toggled.autostart, true);
    assert.equal(toggled.width, 1366);
    assert.equal(toggled.transparent, true);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('desktop API starts uninstall only in desktop mode with confirmation', async () => {
  let server = null;
  try {
    server = await startServer({ AO_LIANA_DESKTOP: '1' });
    const post = (url, body, headers = {}) => fetch(server.address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const missing = await post('/api/desktop/uninstall', {});
    assert.equal(missing.status, 400);
    assert.deepEqual(await missing.json(), { error: 'uninstall-confirm-required' });
    assert.equal((await post('/api/desktop/uninstall', { confirm: false })).status, 400);
    assert.equal((await post('/api/desktop/uninstall', { confirm: 'true' })).status, 400);
    assert.equal((await post('/api/desktop/uninstall', '{"confirm":true}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/desktop/uninstall', { confirm: true }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await fetch(server.address + '/api/desktop/uninstall')).status, 404);
    assert.ok(!server.output().includes('AO-DESKTOP:uninstall'));

    const confirmed = await post('/api/desktop/uninstall', { confirm: true });
    assert.equal(confirmed.status, 200);
    assert.deepEqual(await confirmed.json(), { ok: true });
    assert.ok(await waitFor(() => server.output().includes('AO-DESKTOP:uninstall')));

    await stopServer(server.child);
    server = null;

    server = await startServer({ AO_LIANA_DESKTOP: '' });
    const browser = await post('/api/desktop/uninstall', { confirm: true });
    assert.equal(browser.status, 403);
    assert.deepEqual(await browser.json(), { error: 'uninstall-desktop-only' });
    assert.ok(!server.output().includes('AO-DESKTOP:uninstall'));
  } finally {
    if (server) await stopServer(server.child);
  }
});

test('desktop API tolerates malformed stored config', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-desktop-bad-'));
  const configPath = path.join(dir, 'desktop.json');
  writeFileSync(configPath, '{broken');
  let server = null;
  try {
    assert.ok(existsSync(configPath));
    server = await startServer({ AO_LIANA_DESKTOP_CONFIG: configPath });
    const settings = await (await fetch(server.address + '/api/desktop/settings')).json();
    assert.deepEqual(settings, { version: 1, autostart: false, width: 0, height: 0, autoCheckUpdates: true, transparent: false });
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});
