import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('capture API validates requests and exposes state', async () => {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe')
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const address = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code => reject(new Error('Server exited: ' + code)));
      child.stdout.on('data', chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) resolve(match[0]);
      });
    });
    const post = (url, body, headers = {}) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const state = await (await fetch(address + '/api/capture/state')).json();
    assert.equal(state.status, 'stopped');
    assert.equal(state.error, '');
    assert.equal(state.backend, '');
    assert.equal(state.backendMode, 'npcap');
    assert.equal(typeof state.traffic.datagrams, 'number');
    assert.deepEqual(state.loot.rows, []);
    assert.equal('silver' in state.loot, false);
    assert.equal(state.dps.encounter, null);
    assert.equal(state.dps.history, undefined);
    assert.equal(state.identity.name, '');
    assert.deepEqual(state.stats, { pveFame: 0, fameCredits: 0, might: 0, favor: 0, lastAt: 0 });
    assert.equal(state.npcap.status, 'idle');
    assert.equal(state.npcap.busy, false);
    assert.equal(state.npcapInstallAvailable, false);
    assert.deepEqual(state.npcap, { ...state.npcap, status: 'idle', busy: false, error: '' });

    const adapters = await (await fetch(address + '/api/capture/adapters')).json();
    assert.equal(adapters.ok, false);
    assert.equal(adapters.error, 'helper_missing');
    assert.deepEqual(adapters.adapters, []);
    assert.equal(adapters.backendMode, 'npcap');
    assert.equal(adapters.windivert.ok, false);
    assert.equal(adapters.windivert.available, false);
    assert.equal(adapters.windivert.error, 'helper_missing');
    assert.equal(adapters.npcap.status, 'idle');
    assert.equal(adapters.npcapInstallAvailable, false);

    const npcapState = await (await fetch(address + '/api/capture/npcap')).json();
    assert.equal(npcapState.npcap.status, 'idle');
    const cannotInstall = await post('/api/capture/install-npcap', {});
    assert.equal(cannotInstall.status, 409);
    const cannotInstallBody = await cannotInstall.json();
    assert.equal(cannotInstallBody.error, 'helper_missing');
    assert.equal(cannotInstallBody.npcap.status, 'idle');
    const cannotUninstall = await post('/api/capture/uninstall-npcap', {});
    assert.equal(cannotUninstall.status, 409);
    const cannotUninstallBody = await cannotUninstall.json();
    assert.equal(cannotUninstallBody.error, 'helper_missing');
    assert.equal(cannotUninstallBody.npcap.status, 'idle');
    const cannotUpload = await fetch(address + '/api/capture/install-npcap-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: Buffer.alloc(64)
    });
    assert.equal(cannotUpload.status, 409);
    assert.equal((await cannotUpload.json()).error, 'helper_missing');

    const script = await fetch(address + '/capture-view.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /text\/javascript/);

    assert.equal((await fetch(address + '/api/capture/start')).status, 404);
    assert.equal((await fetch(address + '/api/capture/state', { method: 'PUT' })).status, 405);
    assert.equal((await post('/api/capture/identity', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/capture/identity', { name: 'Hacker' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('/api/capture/identity', '{oops')).status, 400);

    const identityResponse = await post('/api/capture/identity', { name: '  Tester\u0000  ' });
    assert.equal(identityResponse.status, 200);
    const identity = await identityResponse.json();
    assert.equal(identity.identity.name, 'Tester');
    assert.equal(identity.identity.objectId, '');

    const bound = await (await post('/api/capture/identity', { name: 'Tester', objectId: ' 12345 ' })).json();
    assert.equal(bound.identity.objectId, '12345');
    const ignored = await (await post('/api/capture/identity', { objectId: 'not-a-number' })).json();
    assert.equal(ignored.identity.objectId, '12345');

    assert.equal((await post('/api/capture/assign', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/capture/assign', '{oops')).status, 400);
    const rejectedAssign = await (await post('/api/capture/assign', { objectId: '0', name: 'Tester' })).json();
    assert.equal(rejectedAssign.identity.objectId, '12345');
    const strangerAssign = await (await post('/api/capture/assign', { objectId: '48059', name: 'Stranger' })).json();
    assert.equal(strangerAssign.identity.objectId, '12345');
    assert.equal(strangerAssign.dps.encounter, null);
    const selfAssign = await (await post('/api/capture/assign', { objectId: ' 777 ', name: ' Tester ' })).json();
    assert.equal(selfAssign.identity.name, 'Tester');
    assert.equal(selfAssign.identity.objectId, '777');

    const reset = await (await post('/api/capture/reset', { scope: 'dps' })).json();
    assert.equal(reset.identity.name, 'Tester');
    const resetStats = await (await post('/api/capture/reset', { scope: 'stats' })).json();
    assert.equal(resetStats.stats.pveFame, 0);

    const preference = await (await post('/api/capture/adapter', { adapter: '  lan  ' })).json();
    assert.equal(preference.preferredAdapter, 'lan');
    assert.equal((await (await fetch(address + '/api/capture/state')).json()).preferredAdapter, 'lan');
    const autoPreference = await (await post('/api/capture/adapter', { adapter: '  ' })).json();
    assert.equal(autoPreference.preferredAdapter, '');

    assert.equal((await post('/api/capture/adapter', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/capture/backend', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/capture/backend', { backend: 'windivert' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('/api/capture/backend', '{oops')).status, 400);
    const backendSwitch = await (await post('/api/capture/backend', { backend: 'windivert' })).json();
    assert.equal(backendSwitch.status, 'stopped');
    assert.equal(backendSwitch.backendMode, 'windivert');
    assert.equal((await (await fetch(address + '/api/capture/state')).json()).backendMode, 'windivert');
    const invalidBackend = await (await post('/api/capture/backend', { backend: 'bogus' })).json();
    assert.equal(invalidBackend.backendMode, 'windivert');
    const backToNpcap = await (await post('/api/capture/backend', { backend: 'npcap' })).json();
    assert.equal(backToNpcap.backendMode, 'npcap');

    const windivertStart = await (await post('/api/capture/start', { backend: 'windivert' })).json();
    assert.equal(windivertStart.status, 'error');
    assert.equal(windivertStart.error, 'helper_missing');
    assert.equal(windivertStart.backendMode, 'windivert');
    assert.equal((await (await post('/api/capture/backend', { backend: 'npcap' })).json()).backendMode, 'npcap');

    const start = await (await post('/api/capture/start', {})).json();
    assert.equal(start.status, 'error');
    assert.equal(start.error, 'helper_missing');
    assert.equal(start.backendMode, 'npcap');

    const stop = await post('/api/capture/stop', {});
    assert.equal(stop.status, 200);
    assert.equal((await fetch(address + '/api/capture/unknown')).status, 404);
  } finally {
    child.kill();
  }
});

test('capture auto-starts without an enabled overlay so session fame is tracked', async () => {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_AUTOSTART: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe')
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const address = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code => reject(new Error('Server exited: ' + code)));
      child.stdout.on('data', chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) resolve(match[0]);
      });
    });
    const overlay = await (await fetch(address + '/api/overlay/config')).json();
    assert.equal(overlay.enabled, false);
    let state = null;
    for (let attempt = 0; attempt < 80; attempt++) {
      state = await (await fetch(address + '/api/capture/state')).json();
      if (state.status === 'error') break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(state.status, 'error');
    assert.equal(state.error, 'helper_missing');
  } finally {
    child.kill();
  }
});
