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
    assert.deepEqual(initial.loot, { enabled: false, collapsed: false, corner: 'br', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1, scaleY: 1 });
    assert.equal('zone' in initial, false);

    const feed = await (await fetch(address + '/api/overlay/loot-feed')).json();
    assert.deepEqual(feed.rows, []);
    assert.equal(feed.cursor, 0);
    assert.equal(feed.more, false);
    assert.equal(typeof feed.at, 'number');
    assert.deepEqual((await (await fetch(address + '/api/overlay/loot-feed?after=7')).json()).rows, []);
    assert.equal((await fetch(address + '/api/overlay/loot-feed', { method: 'PUT' })).status, 405);
    const lootScript = await (await fetch(address + '/loot-overlay.js')).text();
    assert.match(lootScript, /\/api\/overlay\/loot-feed\?after=/);
    assert.match(lootScript, /post\('loot-active'\)/);

    for (const route of ['/overlay', '/overlay.js', '/overlay-view.js', '/loot-overlay', '/loot-overlay.js', '/item-search.js', '/production.js', '/data/spells.json']) {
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
    assert.match((await fetch(address + '/loot-overlay')).headers.get('content-type'), /text\/html/);
    const lootHtml = await (await fetch(address + '/loot-overlay')).text();
    assert.match(lootHtml, /loot-overlay\.js/);
    assert.match(lootHtml, /id="loot-stage"/);
    assert.match(lootHtml, /id="loot-resize"/);
    assert.match(lootHtml, /id="loot-edit-hint"/);
    assert.match(lootHtml, /id="loot-collapsed-name"/);
    assert.match(lootHtml, /id="loot-collapsed-qty"/);
    assert.match(lootHtml, /data-preview-name/);
    assert.match(lootHtml, /pointer-events:\s*none/);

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

    const lastSignal = () => first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim();
    const dimmed = await (await post({ opacity: 0.655 })).json();
    assert.equal(dimmed.opacity, 0.66);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:bl:640:360:opacity=0.66');
    const dimClamped = await (await post({ opacity: 0.01 })).json();
    assert.equal(dimClamped.opacity, 0.2);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:bl:640:360:opacity=0.2');
    assert.equal((await (await post({ opacity: 'dark' })).json()).opacity, 0.2);
    const defaultOpacity = await (await post({ opacity: 0.85 })).json();
    assert.equal(defaultOpacity.opacity, 0.85);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:bl:640:360');

    const clear = await (await post({ transparent: true })).json();
    assert.equal(clear.transparent, true);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:bl:640:360:transparent');
    const clearOff = await (await post({ transparent: false })).json();
    assert.equal(clearOff.transparent, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(lastSignal(), 'AO-OVERLAY:show:bl:640:360');

    const scaled = await (await post({ scaleX: 1.25, scaleY: 0.8 })).json();
    assert.equal(scaled.scaleX, 1.25);
    assert.equal(scaled.scaleY, 0.8);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360:sx=1.25:sy=0.8');
    const clampedScale = await (await post({ scaleX: 9, scaleY: 0.01 })).json();
    assert.equal(clampedScale.scaleX, 2);
    assert.equal(clampedScale.scaleY, 0.5);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360:sx=2:sy=0.5');
    const legacyScale = await (await post({ scale: 1.1 })).json();
    assert.equal(legacyScale.scaleX, 1.1);
    assert.equal(legacyScale.scaleY, 1.1);
    assert.equal('scale' in legacyScale, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(first.output().split(/\r?\n/).filter(line => line.includes('AO-OVERLAY:')).pop().trim(), 'AO-OVERLAY:show:bl:640:360:sx=1.1:sy=1.1');
    const resetScale = await (await post({ scaleX: 1, scaleY: 1 })).json();
    assert.equal(resetScale.scaleX, 1);
    assert.equal(resetScale.scaleY, 1);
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
    assert.deepEqual(liveInitial.buffs, []);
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

    const lootOn = await (await post({ loot: { enabled: true, corner: 'tl', scaleX: 1.257, scaleY: 0.8 } })).json();
    assert.deepEqual(lootOn.loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.26, scaleY: 0.8 });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=1.26:sy=0.8'));

    const getLootEdit = async () => (await (await fetch(address + '/api/overlay/loot-edit')).json()).active;
    const postLootEdit = (body, headers = {}) => fetch(address + '/api/overlay/loot-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
    assert.equal(await getLootEdit(), false);
    assert.equal((await fetch(address + '/api/overlay/loot-edit', { method: 'PUT' })).status, 405);
    assert.equal((await postLootEdit({ active: true }, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await postLootEdit({ active: true }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await postLootEdit('{oops')).status, 400);
    assert.deepEqual(await (await postLootEdit({ active: true })).json(), { active: true });
    assert.equal(await getLootEdit(), true);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=1.26:sy=0.8:edit'));
    assert.deepEqual(await (await postLootEdit({ active: false })).json(), { active: false });
    assert.equal(await getLootEdit(), false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=1.26:sy=0.8'));

    const lootMoved = await (await post({ loot: { x: 320.4, y: -12.6 } })).json();
    assert.deepEqual(lootMoved.loot, { enabled: true, collapsed: false, corner: 'tl', x: 320, y: -13, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.26, scaleY: 0.8 });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:320:-13:sx=1.26:sy=0.8'));
    const lootReset = await (await post({ loot: { x: null, y: null } })).json();
    assert.deepEqual(lootReset.loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.26, scaleY: 0.8 });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=1.26:sy=0.8'));

    const lootBad = await (await post({ loot: { corner: 'nowhere', scaleX: 99, enabled: 'yes' } })).json();
    assert.deepEqual(lootBad.loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 2, scaleY: 0.8 });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8'));

    const lootTuned = await (await post({ loot: { rows: 3, opacity: 0.65 } })).json();
    assert.equal(lootTuned.loot.rows, 3);
    assert.equal(lootTuned.loot.opacity, 0.65);
    assert.equal(lootTuned.loot.collapsed, false);
    assert.equal('hidden' in lootTuned.loot, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8:rows=3:opacity=0.65'));
    const lootClamped = await (await post({ loot: { rows: 9, opacity: 0.01 } })).json();
    assert.equal(lootClamped.loot.rows, 5);
    assert.equal(lootClamped.loot.opacity, 0.2);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8:opacity=0.2'));
    assert.equal((await (await post({ loot: { rows: 'many', opacity: 'yes' } })).json()).loot.rows, 5);
    const lootCollapsed = await (await post({ loot: { collapsed: true, rows: 2 } })).json();
    assert.equal(lootCollapsed.loot.collapsed, true);
    assert.equal(lootCollapsed.loot.rows, 2);
    assert.equal(lootCollapsed.loot.opacity, 0.2);
    assert.equal('hidden' in lootCollapsed.loot, false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8:collapsed:rows=2:opacity=0.2'));
    await (await post({ loot: { collapsed: false, rows: 5, opacity: 0.94 } })).json();
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8'));

    const lootClear = await (await post({ loot: { transparent: true } })).json();
    assert.equal(lootClear.loot.transparent, true);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8:transparent'));
    await (await post({ loot: { transparent: false } })).json();
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-show:tl:sx=2:sy=0.8'));

    const lootOff = await (await post({ loot: { enabled: false } })).json();
    assert.equal(lootOff.loot.enabled, false);
    assert.deepEqual(await (await postLootEdit({ active: true })).json(), { active: false });
    assert.equal(await getLootEdit(), false);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(first.output().split(/\r?\n/).map(line => line.trim()).includes('AO-OVERLAY:loot-hide'));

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
    assert.deepEqual(restored.loot, { enabled: false, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 2, scaleY: 0.8 });
    const liveRestored = await (await fetch(address + '/api/overlay/live')).json();
    assert.equal(liveRestored.zone, '');
    assert.deepEqual(await (await fetch(address + '/api/overlay/move')).json(), { active: false });
    assert.deepEqual(await (await fetch(address + '/api/overlay/loot-edit')).json(), { active: false });
  } finally {
    second.child.kill();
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
    transparent: false,
    scaleX: 1.25,
    scaleY: 0.8,
    loot: { enabled: true, collapsed: true, corner: 'tl', x: 320, y: -13, rows: 3, opacity: 0.65, transparent: false, scaleX: 2, scaleY: 0.5 }
  };
  writeFileSync(configPath, JSON.stringify(saved));
  const server = startServer(configPath);
  try {
    const address = await server.address;
    const started = await (await fetch(address + '/api/overlay/config')).json();
    assert.deepEqual(started, { ...saved, enabled: false, loot: { ...saved.loot, enabled: false } });
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), started);
    const capture = await (await fetch(address + '/api/capture/state')).json();
    assert.equal(capture.status, 'stopped');
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(server.output(), /AO-OVERLAY:hide/);
    assert.doesNotMatch(server.output(), /AO-OVERLAY:(loot-)?show:/);
  } finally {
    server.child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
