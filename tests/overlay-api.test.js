import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function startServer(configPath) {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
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
    assert.equal(initial.opacity, 0.85);
    assert.equal(initial.scaleX, 1);
    assert.equal(initial.scaleY, 1);
    assert.equal('loot' in initial, false);
    assert.equal('zone' in initial, false);

    for (const route of ['/loot-overlay', '/loot-overlay.js']) {
      assert.equal((await fetch(address + route)).status, 404, route);
    }
    for (const endpoint of ['/api/overlay/loot-edit', '/api/overlay/loot-feed']) {
      assert.equal((await fetch(address + endpoint)).status, 404, endpoint);
      assert.equal((await fetch(address + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404, endpoint);
    }

    for (const route of ['/overlay', '/overlay.js', '/overlay-view.js', '/item-search.js', '/production.js', '/data/spells.json']) {
      const response = await fetch(address + route);
      assert.equal(response.status, 200, route);
    }
    const spells = await (await fetch(address + '/data/spells.json')).json();
    assert.equal(spells.version, 1);
    assert.equal(spells.buffs['1032'], 'SPAWN_BUFFIMMUNITY');
    assert.equal(spells.debuffs['2944'], 'RENDINGCOMBO_ROOT');
    assert.equal(spells.buffs['1238'], undefined);
    assert.equal(spells.buffs['1184'], undefined);
    assert.equal(spells.long['2469'], 5184000000);
    assert.equal(spells.reg.length, 9350 * 2);
    assert.equal((await fetch(address + '/spell-image/bad!')).status, 404);
    assert.match((await fetch(address + '/overlay')).headers.get('content-type'), /text\/html/);
    const overlayHtml = await (await fetch(address + '/overlay')).text();
    assert.match(overlayHtml, /overlay\.js/);
    assert.match(overlayHtml, /id="ov-stage"/);
    assert.match(overlayHtml, /id="ov-resize"/);
    assert.match(overlayHtml, /html\[data-theme="orange"\]/);
    assert.match(overlayHtml, /html\[data-theme="light"\]/);
    const overlayScript = await (await fetch(address + '/overlay.js')).text();
    assert.match(overlayScript, /avalon-window-theme/);
    assert.match(overlayScript, /dataset\.theme/);
    assert.match(overlayScript, /normalizeOverlayTheme/);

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
    assert.match(first.output(), /AO-OVERLAY:show:main:bl:120:240/);

    const moved = await (await post({ x: 640, y: 360 })).json();
    assert.equal(moved.x, 640);
    assert.equal(moved.y, 360);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(first.output(), /AO-OVERLAY:show:main:bl:640:360/);
    const folded = await (await post({ collapsed: true })).json();
    assert.equal(folded.collapsed, true);
    assert.equal(folded.x, 640);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360');

    const stealthed = await (await post({ hidden: true })).json();
    assert.equal(stealthed.hidden, true);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360:hidden');
    const unstealthed = await (await post({ hidden: false })).json();
    assert.equal(unstealthed.hidden, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360');

    const lastSignal = () => first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim();
    const dimmed = await (await post({ opacity: 0.655 })).json();
    assert.equal(dimmed.opacity, 0.66);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:main:bl:640:360:opacity=0.66');
    const dimClamped = await (await post({ opacity: 0.01 })).json();
    assert.equal(dimClamped.opacity, 0.2);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:main:bl:640:360:opacity=0.2');
    assert.equal((await (await post({ opacity: 'dark' })).json()).opacity, 0.2);
    const defaultOpacity = await (await post({ opacity: 0.85 })).json();
    assert.equal(defaultOpacity.opacity, 0.85);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:main:bl:640:360');

    const scaled = await (await post({ scaleX: 1.25, scaleY: 0.8 })).json();
    assert.equal(scaled.scaleX, 1.25);
    assert.equal(scaled.scaleY, 0.8);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360:sx=1.25:sy=0.8');
    const clampedScale = await (await post({ scaleX: 9, scaleY: 0.01 })).json();
    assert.equal(clampedScale.scaleX, 2);
    assert.equal(clampedScale.scaleY, 0.5);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360:sx=2:sy=0.5');
    const legacyScale = await (await post({ scale: 1.1 })).json();
    assert.equal(legacyScale.scaleX, 1.1);
    assert.equal(legacyScale.scaleY, 1.1);
    assert.equal('scale' in legacyScale, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360:sx=1.1:sy=1.1');
    const resetScale = await (await post({ scaleX: 1, scaleY: 1 })).json();
    assert.equal(resetScale.scaleX, 1);
    assert.equal(resetScale.scaleY, 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:main:bl:640:360');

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
    assert.match(first.output(), /AO-OVERLAY:show:main:bl:640:360:move/);
    assert.deepEqual(await (await postMove({ active: 'yes' })).json(), { active: false });
    assert.equal(await getMove(), false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().slice(first.output().lastIndexOf('AO-OVERLAY:')).includes(':move'), false);
    assert.deepEqual(await (await postMove({ active: true })).json(), { active: true });

    const liveInitial = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveInitial.zone, '');
    assert.equal(liveInitial.at, 0);
    assert.equal(liveInitial.kind, '');
    assert.deepEqual(liveInitial.buffs, []);
    assert.equal((await fetch(address + '/api/overlay/detected', { method: 'PUT' })).status, 405);
    assert.equal((await postDetected({ zone: 'Cases-Ugumlos' }, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await postDetected({ zone: 'Cases-Ugumlos' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await postDetected('{oops')).status, 400);

    const detected = await (await postDetected({ zone: ' Cases-Ugumlos\u0007 ' })).json();
    assert.equal(detected.zone, 'Cases-Ugumlos');
    assert.equal(detected.kind, 'avalon');
    assert.equal(typeof detected.at, 'number');
    const liveAfterAvalon = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveAfterAvalon.zone, 'Cases-Ugumlos');
    assert.equal(liveAfterAvalon.kind, 'avalon');
    const empty = await (await postDetected({})).json();
    assert.equal(empty.zone, 'Cases-Ugumlos');
    assert.equal(empty.kind, 'avalon');
    assert.equal((await (await fetch(address + '/api/overlay/live')).json()).zone, 'Cases-Ugumlos');

    const ordinary = await (await postDetected({ zone: 'Thetford', kind: 'ordinary' })).json();
    assert.equal(ordinary.zone, 'Thetford');
    assert.equal(ordinary.kind, 'ordinary');
    assert.equal(typeof ordinary.at, 'number');
    const liveAfterOrdinary = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveAfterOrdinary.zone, 'Thetford');
    assert.equal(liveAfterOrdinary.kind, 'ordinary');
    const snapshotOrdinary = await (await fetch(address + '/api/overlay/snapshot')).json();
    assert.equal(snapshotOrdinary.live.zone, 'Thetford');
    assert.equal(snapshotOrdinary.live.kind, 'ordinary');
    assert.equal(typeof snapshotOrdinary.live.at, 'number');

    const blankOrdinary = await (await postDetected({ zone: '  ', kind: 'ordinary' })).json();
    assert.equal(blankOrdinary.zone, 'Thetford');
    const badOrdinary = await postDetected({ zone: 42, kind: 'ordinary' });
    assert.equal(badOrdinary.status, 200);
    assert.equal((await badOrdinary.json()).zone, 'Thetford');
    const liveAfterBlank = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveAfterBlank.zone, 'Thetford');
    assert.equal(liveAfterBlank.kind, 'ordinary');

    const avalonAgain = await (await postDetected({ zone: 'Casitos-Alieam' })).json();
    assert.equal(avalonAgain.zone, 'Casitos-Alieam');
    assert.equal(avalonAgain.kind, 'avalon');
    const liveAfterAgain = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveAfterAgain.zone, 'Casitos-Alieam');
    assert.equal(liveAfterAgain.kind, 'avalon');
    const snapshotAvalon = await (await fetch(address + '/api/overlay/snapshot')).json();
    assert.equal(snapshotAvalon.live.zone, 'Casitos-Alieam');
    assert.equal(snapshotAvalon.live.kind, 'avalon');
    const emptyAgain = await (await postDetected({})).json();
    assert.equal(emptyAgain.zone, 'Casitos-Alieam');
    const liveAfterEmpty = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveAfterEmpty.zone, 'Casitos-Alieam');
    assert.equal(liveAfterEmpty.kind, 'avalon');

    const ignoredLoot = await (await post({ loot: { enabled: true, corner: 'tl', rows: 3, opacity: 0.5 } })).json();
    assert.equal('loot' in ignoredLoot, false);
    assert.equal('lootEdit' in ignoredLoot, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.doesNotMatch(first.output(), /AO-OVERLAY:loot-|AO-LOOT:/);

    const hidden = await (await post({ enabled: false })).json();
    assert.equal(hidden.enabled, false);
    assert.equal(await getMove(), false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:hide'));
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
    assert.equal(restored.opacity, 0.85);
    assert.equal(restored.scaleX, 1);
    assert.equal(restored.scaleY, 1);
    assert.equal('loot' in restored, false);
    const liveRestored = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveRestored.zone, '');
    assert.equal(liveRestored.kind, '');
    assert.deepEqual(await (await fetch(address + '/api/overlay/move')).json(), { active: false });
  } finally {
    second.child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay API addresses secondary windows through snapshot, config and move', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-api-windows-'));
  const configPath = path.join(dir, 'overlay.json');
  const server = startServer(configPath);
  try {
    const address = await server.address;
    const post = body => fetch(address + '/api/overlay/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const postMove = body => fetch(address + '/api/overlay/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const lastSignal = () => server.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim();
    const waitSignal = async expected => {
      for (let i = 0; i < 40; i += 1) {
        if (lastSignal() === expected) return;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      assert.equal(lastSignal(), expected);
    };

    const initialSnapshot = await (await fetch(address + '/api/overlay/snapshot?light=1')).json();
    assert.equal(initialSnapshot.windowId, 'main');
    assert.equal(initialSnapshot.config.windowId, 'main');
    assert.equal(initialSnapshot.config.windows.length, 1);
    assert.deepEqual(initialSnapshot.move, { active: false });
    assert.equal('live' in initialSnapshot, false);
    assert.equal('capture' in initialSnapshot, false);

    const added = await (await post({ enabled: true, addWindow: true })).json();
    assert.deepEqual(added.windows.map(window => window.id), ['main', 'w2']);
    assert.equal(added.windows[1].corner, 'tr');
    assert.deepEqual(added.windows[1].widgets, []);
    assert.equal(added.corner, 'tr');
    await waitSignal('AO-OVERLAY:show:w2:tr::');

    const patched = await (await post({ windowId: 'w2', corner: 'bl', x: 100, y: 200, widgets: ['portal', 'might'], opacity: 0.5 })).json();
    assert.equal(patched.corner, 'tr');
    assert.equal(patched.x, null);
    assert.equal(patched.windows[0].corner, 'tr');
    assert.equal(patched.windows[1].corner, 'bl');
    assert.equal(patched.windows[1].x, 100);
    assert.equal(patched.windows[1].y, 200);
    assert.deepEqual(patched.windows[1].widgets, ['portal', 'might']);
    await waitSignal('AO-OVERLAY:show:w2:bl:100:200:opacity=0.5');

    const light = await (await fetch(address + '/api/overlay/snapshot?window=w2&light=1')).json();
    assert.equal(light.windowId, 'w2');
    assert.equal(light.config.windowId, 'w2');
    assert.equal(light.config.corner, 'bl');
    assert.equal(light.config.x, 100);
    assert.equal(light.config.y, 200);
    assert.deepEqual(light.config.widgets, ['portal', 'might']);
    assert.equal(light.config.opacity, 0.5);
    assert.equal(light.config.windows.length, 2);
    assert.equal(light.config.windows[0].corner, 'tr');
    assert.deepEqual(light.move, { active: false });
    assert.equal('live' in light, false);
    assert.equal('capture' in light, false);

    const full = await (await fetch(address + '/api/overlay/snapshot?window=w2')).json();
    assert.equal(full.windowId, 'w2');
    assert.equal(full.config.corner, 'bl');
    assert.equal(typeof full.live, 'object');
    assert.equal(typeof full.capture, 'object');

    const fallback = await (await fetch(address + '/api/overlay/snapshot?window=missing&light=1')).json();
    assert.equal(fallback.windowId, 'main');
    assert.equal(fallback.config.corner, 'tr');

    assert.deepEqual(await (await postMove({ active: true, windowId: 'w2' })).json(), { active: true });
    assert.deepEqual(await (await fetch(address + '/api/overlay/move?window=w2')).json(), { active: true });
    assert.deepEqual(await (await fetch(address + '/api/overlay/move')).json(), { active: false });
    await waitSignal('AO-OVERLAY:show:w2:bl:100:200:move:opacity=0.5');
    assert.deepEqual(await (await postMove({ active: false, windowId: 'w2' })).json(), { active: false });
    const afterMove = await (await fetch(address + '/api/overlay/snapshot?window=w2&light=1')).json();
    assert.deepEqual(afterMove.move, { active: false });

    const removed = await (await post({ removeWindow: 'w2' })).json();
    assert.deepEqual(removed.windows.map(window => window.id), ['main']);
    await waitSignal('AO-OVERLAY:show:main:tr::');
    assert.ok(server.output().split(/\r?\n/).some(line => line.trim() === 'AO-OVERLAY:close:w2'));

    const keptMain = await (await post({ removeWindow: 'main' })).json();
    assert.deepEqual(keptMain.windows.map(window => window.id), ['main']);
    assert.equal(server.output().includes('AO-OVERLAY:close:main'), false);

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored.windows.map(window => window.id), ['main']);
    assert.equal(stored.corner, 'tr');
  } finally {
    server.child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server start always disables overlays while keeping saved settings', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-start-'));
  const configPath = path.join(dir, 'overlay.json');
  const saved = {
    enabled: true,
    configured: true,
    collapsed: true,
    hidden: true,
    buffAlerts: false,
    corner: 'bl',
    widgets: ['pveFame', 'portal'],
    x: 640,
    y: 360,
    opacity: 0.66,
    scaleX: 1.25,
    scaleY: 0.8,
    loot: { enabled: true, collapsed: true, corner: 'tl', x: 320, y: -13, rows: 3, opacity: 0.65, scaleX: 2, scaleY: 0.5 }
  };
  writeFileSync(configPath, JSON.stringify(saved));
  const server = startServer(configPath);
  try {
    const address = await server.address;
    const started = await (await fetch(address + '/api/overlay/config')).json();
    const expectedMain = { id: 'main', widgets: ['pveFame', 'portal'], corner: 'bl', x: 640, y: 360, opacity: 0.66, scaleX: 1.25, scaleY: 0.8, collapsed: true, hidden: true };
    const expectedStarted = {
      enabled: false,
      configured: true,
      buffAlerts: false,
      windows: [expectedMain],
      corner: 'bl',
      widgets: ['pveFame', 'portal'],
      x: 640,
      y: 360,
      opacity: 0.66,
      scaleX: 1.25,
      scaleY: 0.8,
      collapsed: true,
      hidden: true
    };
    assert.deepEqual(started, expectedStarted);
    assert.equal('loot' in started, false);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), started);
    const capture = await (await fetch(address + '/api/capture/state')).json();
    assert.equal(capture.status, 'stopped');
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(server.output(), /AO-OVERLAY:hide/);
    assert.doesNotMatch(server.output(), /AO-OVERLAY:show:/);
    assert.doesNotMatch(server.output(), /AO-OVERLAY:loot-|AO-LOOT:/);
  } finally {
    server.child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
