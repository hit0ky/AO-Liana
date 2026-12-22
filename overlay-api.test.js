import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

function startServer(configPath) {
  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_OVERLAY_CONFIG: configPath,
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe')
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const lines = [];
  const address = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => reject(new Error('Server exited: ' + code)));
    child.stdout.on('data', chunk => {
      const text = String(chunk);
      lines.push(text);
      const match = text.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
  });
  return { child, address, output: () => lines.join('') };
}

test('overlay API validates requests, persists config and signals the host', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-api-'));
  const configPath = path.join(dir, 'overlay.json');
  const first = startServer(configPath);
  try {
    const address = await first.address;
    const post = (body, headers = {}) => fetch(address + '/api/overlay/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
    const postDetected = (body, headers = {}) => fetch(address + '/api/overlay/detected', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const initial = await (await fetch(address + '/api/overlay/config')).json();
    assert.equal(initial.enabled, false);
    assert.equal(initial.corner, 'tr');
    assert.equal(initial.hidden, false);
    assert.equal(initial.scale, 1);
    assert.equal('zone' in initial, false);

    for (const route of ['/overlay', '/overlay.js', '/overlay-view.js']) {
      const response = await fetch(address + route);
      assert.equal(response.status, 200, route);
    }
    assert.match((await fetch(address + '/overlay')).headers.get('content-type'), /text\/html/);
    assert.match(await (await fetch(address + '/overlay')).text(), /overlay\.js/);

    assert.equal((await fetch(address + '/api/overlay/config', { method: 'PUT' })).status, 405);
    assert.equal((await post('{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post({ enabled: true }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('{oops')).status, 400);

    const updated = await (await post({
      enabled: true, configured: true, corner: 'bl', widgets: ['fight', 'pveFame', 'portal'], zone: 'ignored', x: 120, y: 240
    })).json();
    assert.equal(updated.enabled, true);
    assert.equal(updated.configured, true);
    assert.equal(updated.corner, 'bl');
    assert.deepEqual(updated.widgets, ['pveFame', 'portal']);
    assert.equal('zone' in updated, false);
    assert.equal(updated.x, 120);
    assert.equal(updated.y, 240);

    const current = await (await fetch(address + '/api/overlay/config')).json();
    assert.deepEqual(current, updated);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(first.output(), /AO-OVERLAY:show:bl:120:240/);

    const moved = await (await post({ x: 640, y: 360 })).json();
    assert.equal(moved.x, 640);
    assert.equal(moved.y, 360);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(first.output(), /AO-OVERLAY:show:bl:640:360/);
    const folded = await (await post({ collapsed: true })).json();
    assert.equal(folded.collapsed, true);
    assert.equal(folded.x, 640);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360');

    const stealthed = await (await post({ hidden: true })).json();
    assert.equal(stealthed.hidden, true);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360:hidden');
    const unstealthed = await (await post({ hidden: false })).json();
    assert.equal(unstealthed.hidden, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360');

    const scaled = await (await post({ scale: 1.25 })).json();
    assert.equal(scaled.scale, 1.25);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360:scale=1.25');
    const clampedScale = await (await post({ scale: 9 })).json();
    assert.equal(clampedScale.scale, 2);
    const resetScale = await (await post({ scale: 1 })).json();
    assert.equal(resetScale.scale, 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360');

    const getMove = async () => (await (await fetch(address + '/api/overlay/move')).json()).active;
    const postMove = (body, headers = {}) => fetch(address + '/api/overlay/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
    assert.equal(await getMove(), false);
    assert.equal((await postMove({ active: true }, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await postMove({ active: true }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await postMove('{oops')).status, 400);
    assert.deepEqual(await (await postMove({ active: true })).json(), { active: true });
    assert.equal(await getMove(), true);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(first.output(), /AO-OVERLAY:show:bl:640:360:move/);
    assert.deepEqual(await (await postMove({ active: 'yes' })).json(), { active: false });
    assert.equal(await getMove(), false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().slice(first.output().lastIndexOf('AO-OVERLAY:')).includes(':move'), false);
    assert.deepEqual(await (await postMove({ active: true })).json(), { active: true });

    const liveInitial = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveInitial.zone, '');
    assert.equal(liveInitial.at, 0);
    assert.equal((await fetch(address + '/api/overlay/detected', { method: 'PUT' })).status, 405);
    assert.equal((await postDetected({ zone: 'Cases-Ugumlos' }, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await postDetected({ zone: 'Cases-Ugumlos' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await postDetected('{oops')).status, 400);

    const detected = await (await postDetected({ zone: ' Cases-Ugumlos\u0007 ' })).json();
    assert.equal(detected.zone, 'Cases-Ugumlos');
    assert.equal(typeof detected.at, 'number');
    assert.equal((await (await fetch(address + '/api/overlay/live')).json()).zone, 'Cases-Ugumlos');
    const cleared = await (await postDetected({})).json();
    assert.equal(cleared.zone, '');
    await (await postDetected({ zone: 'Casitos-Alieam' })).json();

    const hidden = await (await post({ enabled: false })).json();
    assert.equal(hidden.enabled, false);
    assert.equal(await getMove(), false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(first.output(), /AO-OVERLAY:hide/);
  } finally {
    first.child.kill();
  }

  const second = startServer(configPath);
  try {
    const address = await second.address;
    const restored = await (await fetch(address + '/api/overlay/config')).json();
    assert.equal(restored.corner, 'bl');
    assert.deepEqual(restored.widgets, ['pveFame', 'portal']);
    assert.equal(restored.x, 640);
    assert.equal(restored.y, 360);
    assert.equal(restored.collapsed, true);
    assert.equal(restored.hidden, false);
    const liveRestored = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveRestored.zone, '');
    assert.deepEqual(await (await fetch(address + '/api/overlay/move')).json(), { active: false });
  } finally {
    second.child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
