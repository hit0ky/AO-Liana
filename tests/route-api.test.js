import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function startServer(env) {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: { ...process.env, PORT: '0', AVALON_DISABLE_REFRESH: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const address = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => reject(new Error('Server exited: ' + code)));
    child.stdout.on('data', chunk => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
  });
  return { child, address };
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  const done = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await done;
}

async function post(base, pathname, body, headers = {}) {
  const response = await fetch(base + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() };
}

test('routes API validates mutations, keeps detections pending until traversal and persists state', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-routes-api-'));
  const filePath = path.join(dir, 'routes.json');
  const env = { AO_LIANA_ROUTES: filePath };
  const first = startServer(env);
  try {
    const base = await first.address;
    const view = await fetch(base + '/route-view.js');
    assert.equal(view.status, 200);
    assert.match(view.headers.get('content-type'), /text\/javascript/);
    assert.match(await view.text(), /export function routePlannerBody/);

    const initial = await (await fetch(base + '/api/routes')).json();
    assert.deepEqual(initial, {
      version: 1,
      routes: [],
      checks: [],
      trail: { entrance: { zone: '', at: 0 }, exit: { zone: '', at: 0 } }
    });

    const wrongType = await fetch(base + '/api/routes/create', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"name":"x"}' });
    assert.equal(wrongType.status, 415);
    const crossSite = await post(base, '/api/routes/create', { name: 'x' }, { 'Sec-Fetch-Site': 'cross-site' });
    assert.equal(crossSite.status, 403);
    const badName = await post(base, '/api/routes/create', { name: '  ' });
    assert.equal(badName.status, 400);
    assert.equal(badName.body.error, 'invalid-name');

    const created = await post(base, '/api/routes/create', { name: 'Main road' });
    assert.equal(created.status, 200);
    assert.equal(created.body.routes.length, 1);
    const routeId = created.body.focus;
    assert.equal(created.body.routes[0].id, routeId);
    assert.equal(created.body.routes[0].name, 'Main road');

    const badZone = await post(base, '/api/routes/stops/add', { routeId, zone: 'Nowhere' });
    assert.equal(badZone.status, 400);
    assert.equal(badZone.body.error, 'invalid-zone');

    const added = await post(base, '/api/routes/stops/add', { routeId, zone: 'Hiros-Exozlos' });
    assert.equal(added.status, 200);
    const stopId = added.body.routes[0].stops[0].id;
    const duplicate = await post(base, '/api/routes/stops/add', { routeId, zone: 'Hiros-Exozlos' });
    assert.equal(duplicate.status, 400);
    assert.equal(duplicate.body.error, 'duplicate-zone');
    const added2 = await post(base, '/api/routes/stops/add', { routeId, zone: 'Honos-Oyezam' });
    const stop2 = added2.body.routes[0].stops[1].id;

    const moved = await post(base, '/api/routes/stops/move', { routeId, stopId: stop2, direction: -1 });
    assert.equal(moved.status, 200);
    assert.deepEqual(moved.body.routes[0].stops.map(stop => stop.zone), ['Honos-Oyezam', 'Hiros-Exozlos']);

    const renamed = await post(base, '/api/routes/rename', { id: routeId, name: 'Renamed' });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.routes[0].name, 'Renamed');

    const missing = await post(base, '/api/routes/rename', { id: 'missing', name: 'x' });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error, 'route-not-found');

    const timer = await post(base, '/api/routes/timer/start', { routeId, stopId, minutes: 15 });
    assert.equal(timer.status, 200);
    assert.equal(timer.body.routes[0].stops[1].timer.minutes, 15);
    assert.ok(timer.body.routes[0].stops[1].timer.endsAt > Date.now());

    const checked = await post(base, '/api/routes/check', { routeId, stopId, source: 'manual' });
    assert.equal(checked.status, 200);
    assert.equal(checked.body.checks.length, 1);
    assert.equal(checked.body.checks[0].zone, 'Hiros-Exozlos');
    assert.equal(checked.body.checks[0].source, 'manual');

    const detected1 = await post(base, '/api/overlay/detected', { zone: 'Cases-Ugumlos' });
    assert.equal(detected1.status, 200);
    assert.equal(detected1.body.zone, 'Cases-Ugumlos');
    assert.equal(detected1.body.kind, 'avalon');
    const liveAfterDetect = await (await fetch(base + '/api/overlay/live')).json();
    assert.equal(liveAfterDetect.zone, 'Cases-Ugumlos');
    assert.equal(liveAfterDetect.kind, 'avalon');
    assert.equal(typeof liveAfterDetect.routeRev, 'number');
    const afterDetect = await (await fetch(base + '/api/routes')).json();
    assert.equal(afterDetect.checks.length, 1);
    assert.equal(afterDetect.checks[0].zone, 'Hiros-Exozlos');

    const ordinary = await post(base, '/api/overlay/detected', { zone: 'Thetford', kind: 'ordinary' });
    assert.equal(ordinary.status, 200);
    assert.equal(ordinary.body.zone, 'Thetford');
    assert.equal(ordinary.body.kind, 'ordinary');
    assert.equal(typeof ordinary.body.at, 'number');
    const liveAfterOrdinary = await (await fetch(base + '/api/overlay/live')).json();
    assert.equal(liveAfterOrdinary.zone, 'Thetford');
    assert.equal(liveAfterOrdinary.kind, 'ordinary');
    const afterOrdinary = await (await fetch(base + '/api/routes')).json();
    assert.equal(afterOrdinary.checks.length, 1);
    assert.deepEqual(afterOrdinary.trail, initial.trail);

    const empty = await post(base, '/api/overlay/detected', {});
    assert.equal(empty.status, 200);
    assert.equal(empty.body.zone, 'Thetford');
    assert.equal(empty.body.kind, 'avalon');
    const liveAfterEmpty = await (await fetch(base + '/api/overlay/live')).json();
    assert.equal(liveAfterEmpty.zone, 'Thetford');
    assert.equal(liveAfterEmpty.kind, 'ordinary');

    const cleared = await post(base, '/api/routes/history/clear', {});
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.checks.length, 0);
    assert.deepEqual(cleared.body.trail, initial.trail);
    const liveAfterClear = await (await fetch(base + '/api/overlay/live')).json();
    assert.ok(liveAfterClear.routeRev > liveAfterDetect.routeRev);

    const limitRoute = await post(base, '/api/routes/check', { zone: 'Nope' });
    assert.equal(limitRoute.status, 400);
  } finally {
    await stopServer(first.child);
  }

  const second = startServer(env);
  try {
    const base = await second.address;
    const reloaded = await (await fetch(base + '/api/routes')).json();
    assert.equal(reloaded.routes.length, 1);
    assert.equal(reloaded.routes[0].name, 'Renamed');
    assert.equal(reloaded.routes[0].stops.length, 2);
    const stop = reloaded.routes[0].stops[1];
    assert.equal(stop.zone, 'Hiros-Exozlos');
    assert.equal(stop.timer.minutes, 15);
    assert.ok(stop.timer.endsAt > 0);
    const routeId = reloaded.routes[0].id;
    const reset = await post(base, '/api/routes/timer/reset', { routeId, stopId: stop.id });
    assert.equal(reset.status, 200);
    assert.equal(reset.body.routes[0].stops[1].timer.endsAt, 0);
    const removed = await post(base, '/api/routes/stops/remove', { routeId, stopId: stop.id });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.routes[0].stops.length, 1);
    const badStop = await post(base, '/api/routes/stops/remove', { routeId, stopId: 'missing' });
    assert.equal(badStop.status, 404);
    assert.equal(badStop.body.error, 'stop-not-found');
    const deleted = await post(base, '/api/routes/delete', { id: routeId });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.routes.length, 0);
  } finally {
    await stopServer(second.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('history save API builds a route with closing deadlines and accepts closesInMs detections', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-routes-history-'));
  const filePath = path.join(dir, 'routes.json');
  const server = startServer({ AO_LIANA_ROUTES: filePath });
  try {
    const base = await server.address;
    const wrongType = await fetch(base + '/api/routes/history/save', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(wrongType.status, 415);
    const invalid = await post(base, '/api/routes/history/save', { stops: [{ zone: 'Nowhere' }] });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error, 'invalid-zone');

    const deadline = Date.now() + 90 * 60000;
    const saved = await post(base, '/api/routes/history/save', {
      from: 'Thetford', to: 'Fort Sterling',
      stops: [{ zone: 'Hiros-Exozlos', closesAt: deadline }, { zone: 'Honos-Oyezam' }]
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.routes.length, 1);
    assert.equal(saved.body.focus, saved.body.routes[0].id);
    assert.equal(saved.body.routes[0].name, 'Thetford → Fort Sterling');
    assert.equal(saved.body.routes[0].stops.length, 2);
    assert.equal(saved.body.routes[0].stops[0].timer.endsAt, deadline);
    assert.ok(saved.body.routes[0].stops[0].timer.startedAt > 0);
    assert.equal(saved.body.routes[0].stops[1].timer.endsAt, 0);

    const detected = await post(base, '/api/overlay/detected', { zone: 'Hiros-Exozlos', kind: 'avalon', closesInMs: 5400000 });
    assert.equal(detected.status, 200);
    assert.equal(detected.body.zone, 'Hiros-Exozlos');
    const cleared = await post(base, '/api/routes/history/clear', {});
    assert.equal(cleared.status, 200);
  } finally {
    await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});
