import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROUTE_LIMITS, ROUTE_CHECK_TTL_MS, ROUTE_DETECTED_DEDUPE_MS, ROUTE_TRAVERSAL_TTL_MS, sanitizePlannerState, createRoutePlannerService, createTraversalRecorder } from '../src/route-planner.js';

const ZONES = ['Hiros-Exozlos', 'Honos-Oyezam', 'Cases-Ugumlos'];

function withTempDir(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-routes-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('sanitizePlannerState validates zones, limits and checks', () => {
  const now = 1_800_000_000_000;
  const state = sanitizePlannerState({
    routes: [
      {
        id: 'rt_one', name: '  Road  ', createdAt: 10, updatedAt: 20,
        stops: [
          { id: 'st_a', zone: 'Hiros-Exozlos', timer: { minutes: ROUTE_LIMITS.timerMinutes + 99, startedAt: 100, endsAt: 200 } },
          { id: 'st_b', zone: 'Hiros-Exozlos' },
          { id: 'st_c', zone: 'Unknown-Zone' },
          { id: 'st_d', zone: 'Honos-Oyezam' }
        ]
      },
      { id: 'rt_one', name: '', stops: [{ zone: 'Cases-Ugumlos' }] },
      null
    ],
    checks: [
      { zone: 'Hiros-Exozlos', at: now - 1000, source: 'detected', routeId: 'rt_one', tripId: 'tr_1', from: 'Thetford', to: 'Fort Sterling', exitAt: now - 500, closesAt: now + 1000, exitClosesAt: now + 2000 },
      { zone: 'Hiros-Exozlos', at: now - 2000, source: 'other' },
      { zone: 'Unknown-Zone', at: now, source: 'manual' },
      { zone: 'Honos-Oyezam', at: now - ROUTE_CHECK_TTL_MS - 1 },
      { zone: 'Cases-Ugumlos', at: now + 6 * 60 * 1000 }
    ],
    trail: {
      entrance: { zone: '  Thetford  ', at: now - 500 },
      exit: { zone: 'Fort Sterling', at: 0 }
    }
  }, ZONES, now);
  assert.equal(state.version, 1);
  assert.equal(state.routes.length, 2);
  assert.equal(state.routes[0].name, 'Road');
  assert.equal(state.routes[0].stops.length, 2);
  assert.equal(state.routes[0].stops[0].timer.minutes, ROUTE_LIMITS.timerMinutes);
  assert.equal(state.routes[0].stops[1].timer.minutes, ROUTE_LIMITS.defaultTimerMinutes);
  assert.notEqual(state.routes[1].id, 'rt_one');
  assert.equal(state.routes[1].name, 'Маршрут 2');
  assert.equal(state.routes[1].stops[0].zone, 'Cases-Ugumlos');
  assert.equal(state.checks.length, 2);
  assert.equal(state.checks[0].source, 'manual');
  assert.equal(state.checks[1].source, 'detected');
  assert.equal(state.checks[1].tripId, 'tr_1');
  assert.equal(state.checks[1].from, 'Thetford');
  assert.equal(state.checks[1].to, 'Fort Sterling');
  assert.equal(state.checks[1].exitAt, now - 500);
  assert.equal(state.checks[1].closesAt, now + 1000);
  assert.equal(state.checks[1].exitClosesAt, now + 2000);
  assert.deepEqual(state.trail, {
    entrance: { zone: 'Thetford', at: now - 500 },
    exit: { zone: 'Fort Sterling', at: 0 }
  });
  assert.deepEqual(sanitizePlannerState(null).routes.length, 0);
  assert.deepEqual(sanitizePlannerState(null).trail, {
    entrance: { zone: '', at: 0 },
    exit: { zone: '', at: 0 }
  });
});

test('sanitizePlannerState enforces route, stop and check limits', () => {
  const manyRoutes = Array.from({ length: ROUTE_LIMITS.routes + 5 }, (_, i) => ({ id: 'r' + i, name: 'R' + i, stops: [] }));
  assert.equal(sanitizePlannerState({ routes: manyRoutes }).routes.length, ROUTE_LIMITS.routes);

  const stops = Array.from({ length: ROUTE_LIMITS.stops + 3 }, (_, i) => ({ id: 's' + i, zone: 'Zone-' + i }));
  const zones = stops.map(stop => stop.zone);
  assert.equal(sanitizePlannerState({ routes: [{ id: 'r', name: 'R', stops }] }, zones).routes[0].stops.length, ROUTE_LIMITS.stops);

  const checks = Array.from({ length: ROUTE_LIMITS.checks + 2 }, (_, i) => ({ zone: 'Hiros-Exozlos', at: 1000 + i }));
  const trimmed = sanitizePlannerState({ checks }, ZONES, 5000).checks;
  assert.equal(trimmed.length, ROUTE_LIMITS.checks);
  assert.equal(trimmed[0].at, 1002);
  assert.equal(trimmed[trimmed.length - 1].at, 2001);
});

test('route planner CRUD, limits and validation', () => {
  let clock = 1000;
  const service = createRoutePlannerService({ zones: ZONES, now: () => clock });
  assert.throws(() => service.createRoute('   '), error => error.code === 'invalid-name');
  const route = service.createRoute('  Мой путь  ');
  assert.equal(route.name, 'Мой путь');
  assert.equal(route.stops.length, 0);
  assert.equal(service.state().routes.length, 1);

  const renamed = service.renameRoute(route.id, 'Новое имя');
  assert.equal(renamed.name, 'Новое имя');
  assert.throws(() => service.renameRoute('missing', 'x'), error => error.code === 'route-not-found');

  const stop = service.addStop(route.id, 'Hiros-Exozlos');
  assert.equal(stop.zone, 'Hiros-Exozlos');
  assert.equal(stop.timer.minutes, ROUTE_LIMITS.defaultTimerMinutes);
  assert.throws(() => service.addStop(route.id, 'Hiros-Exozlos'), error => error.code === 'duplicate-zone');
  assert.throws(() => service.addStop(route.id, 'Nope'), error => error.code === 'invalid-zone');
  const second = service.addStop(route.id, 'Honos-Oyezam');
  const third = service.addStop(route.id, 'Cases-Ugumlos');
  clock = 2000;
  service.moveStop(route.id, third.id, -1);
  assert.deepEqual(service.state().routes[0].stops.map(item => item.zone), ['Hiros-Exozlos', 'Cases-Ugumlos', 'Honos-Oyezam']);
  service.moveStop(route.id, third.id, -100);
  assert.deepEqual(service.state().routes[0].stops.map(item => item.zone), ['Cases-Ugumlos', 'Hiros-Exozlos', 'Honos-Oyezam']);
  service.moveStop(route.id, second.id, -1);
  assert.deepEqual(service.state().routes[0].stops.map(item => item.zone), ['Cases-Ugumlos', 'Honos-Oyezam', 'Hiros-Exozlos']);
  service.removeStop(route.id, stop.id);
  assert.equal(service.state().routes[0].stops.length, 2);
  service.deleteRoute(route.id);
  assert.equal(service.state().routes.length, 0);
  assert.throws(() => service.deleteRoute(route.id), error => error.code === 'route-not-found');

  for (let i = 0; i < ROUTE_LIMITS.routes; i++) service.createRoute('R' + i);
  assert.throws(() => service.createRoute('overflow'), error => error.code === 'routes-limit');

  const limitedZones = Array.from({ length: ROUTE_LIMITS.stops + 1 }, (_, i) => 'Z' + i);
  const limited = createRoutePlannerService({ zones: limitedZones, now: () => clock });
  const limitedRoute = limited.createRoute('Limit');
  for (let i = 0; i < ROUTE_LIMITS.stops; i++) limited.addStop(limitedRoute.id, 'Z' + i);
  assert.throws(() => limited.addStop(limitedRoute.id, 'Z' + ROUTE_LIMITS.stops), error => error.code === 'stops-limit');
});

test('route timers clamp minutes, start and reset', () => {
  let clock = 5000;
  const service = createRoutePlannerService({ zones: ZONES, now: () => clock });
  const route = service.createRoute('Timers');
  const stop = service.addStop(route.id, 'Hiros-Exozlos');
  const started = service.startTimer(route.id, stop.id, ROUTE_LIMITS.timerMinutes + 100);
  assert.equal(started.timer.minutes, ROUTE_LIMITS.timerMinutes);
  assert.equal(started.timer.startedAt, 5000);
  assert.equal(started.timer.endsAt, 5000 + ROUTE_LIMITS.timerMinutes * 60000);
  const short = service.startTimer(route.id, stop.id, 0);
  assert.equal(short.timer.minutes, 1);
  assert.equal(short.timer.endsAt, 5000 + 60000);
  const reset = service.resetTimer(route.id, stop.id);
  assert.equal(reset.timer.minutes, 1);
  assert.equal(reset.timer.startedAt, 0);
  assert.equal(reset.timer.endsAt, 0);
  assert.throws(() => service.startTimer(route.id, 'missing', 5), error => error.code === 'stop-not-found');
});

test('checks resolve zones, dedupe detected checks and prune old entries', () => {
  let clock = 1_000_000;
  const service = createRoutePlannerService({ zones: ZONES, now: () => clock });
  const route = service.createRoute('Checks');
  const stop = service.addStop(route.id, 'Hiros-Exozlos');
  assert.deepEqual(service.check({ zone: 'Hiros-Exozlos', source: 'manual' }), { added: true });
  assert.deepEqual(service.check({ stopId: stop.id, source: 'detected' }), { added: true });
  assert.deepEqual(service.check({ zone: 'Hiros-Exozlos', source: 'detected' }), { added: false });
  clock += ROUTE_DETECTED_DEDUPE_MS + 1;
  assert.deepEqual(service.check({ zone: 'Hiros-Exozlos', source: 'detected' }), { added: true });
  assert.deepEqual(service.check({ zone: 'Honos-Oyezam', source: 'detected' }), { added: true });
  assert.deepEqual(service.check({ routeId: route.id, stopId: stop.id, source: 'manual' }), { added: true });
  assert.equal(service.state().checks.length, 5);
  assert.throws(() => service.check({ zone: 'Nope' }), error => error.code === 'invalid-zone');
  assert.throws(() => service.check({ stopId: 'missing' }), error => error.code === 'invalid-zone');
  clock += ROUTE_CHECK_TTL_MS + 1;
  service.check({ zone: 'Honos-Oyezam', source: 'manual' });
  assert.equal(service.state().checks.length, 1);
  service.clearChecks();
  assert.equal(service.state().checks.length, 0);
});

test('route planner persists and reloads valid state', () => withTempDir(dir => {
  const filePath = path.join(dir, 'nested', 'routes.json');
  let clock = 10_000;
  const service = createRoutePlannerService({ filePath, zones: ZONES, now: () => clock });
  const route = service.createRoute('Saved');
  const stop = service.addStop(route.id, 'Hiros-Exozlos');
  service.startTimer(route.id, stop.id, 15);
  service.recordTraversal({ zone: 'Thetford', kind: 'ordinary' });
  service.recordTraversal({ zone: 'Hiros-Exozlos', kind: 'avalon' });
  const saved = JSON.parse(readFileSync(filePath, 'utf8'));
  assert.equal(saved.routes[0].name, 'Saved');
  assert.equal(saved.routes[0].stops[0].timer.minutes, 15);
  assert.equal(saved.checks[0].zone, 'Hiros-Exozlos');
  assert.equal(saved.checks[0].source, 'detected');
  assert.deepEqual(saved.trail, {
    entrance: { zone: 'Thetford', at: 10_000 },
    exit: { zone: 'Thetford', at: 10_000 }
  });

  clock = 20_000;
  const reloaded = createRoutePlannerService({ filePath, zones: ZONES, now: () => clock });
  assert.equal(reloaded.state().routes.length, 1);
  assert.equal(reloaded.state().routes[0].stops[0].zone, 'Hiros-Exozlos');
  assert.equal(reloaded.state().checks.length, 1);
  assert.deepEqual(reloaded.state().trail, saved.trail);

  writeFileSync(filePath, '{broken');
  const recovered = createRoutePlannerService({ filePath, zones: ZONES, now: () => clock });
  assert.equal(recovered.state().routes.length, 0);
  assert.deepEqual(recovered.state().trail, { entrance: { zone: '', at: 0 }, exit: { zone: '', at: 0 } });
}));

test('traversal recorder records only real portal transitions and keeps one entrance and exit', () => {
  let clock = 100_000;
  const service = createRoutePlannerService({ zones: ZONES, now: () => clock });
  const recorder = createTraversalRecorder({ planner: service, now: () => clock });
  assert.equal(service.revision(), 0);

  recorder.detect({ zone: 'Hiros-Exozlos', kind: 'avalon' });
  assert.deepEqual(recorder.pending(), { zone: 'Hiros-Exozlos', kind: 'avalon', at: 100_000 });
  recorder.cancel();
  assert.equal(recorder.pending(), null);
  assert.equal(recorder.clusterChange(), null);
  assert.equal(service.state().checks.length, 0);

  recorder.detect({ zone: 'Thetford', kind: 'ordinary' });
  clock += 2000;
  const exited = recorder.clusterChange();
  assert.equal(exited.recorded, true);
  assert.equal(exited.kind, 'ordinary');
  assert.equal(service.state().checks.length, 0);
  assert.equal(service.state().trail.exit.zone, 'Thetford');
  assert.equal(service.state().trail.exit.at, 102_000);
  assert.equal(service.state().trail.entrance.zone, '');

  recorder.detect({ zone: 'Hiros-Exozlos', kind: 'avalon' });
  clock += 2000;
  const entered = recorder.clusterChange();
  assert.equal(entered.recorded, true);
  assert.equal(entered.kind, 'avalon');
  assert.equal(service.state().checks.length, 1);
  assert.equal(service.state().checks[0].zone, 'Hiros-Exozlos');
  assert.equal(service.state().checks[0].source, 'detected');
  assert.equal(service.state().trail.entrance.zone, 'Thetford');
  assert.equal(service.state().trail.entrance.at, 104_000);

  recorder.detect({ zone: 'Fort Sterling', kind: 'ordinary' });
  clock += 2000;
  recorder.clusterChange();
  assert.equal(service.state().trail.exit.zone, 'Fort Sterling');
  assert.equal(service.state().trail.exit.at, 106_000);

  recorder.detect({ zone: 'Martlock', kind: 'ordinary' });
  clock += 2000;
  recorder.clusterChange();
  assert.equal(service.state().trail.exit.zone, 'Fort Sterling');
  assert.equal(recorder.pending(), null);

  recorder.detect({ zone: 'Honos-Oyezam', kind: 'avalon' });
  clock += 2000;
  recorder.clusterChange();
  assert.equal(service.state().trail.entrance.zone, 'Martlock');
  assert.equal(service.state().checks.length, 2);

  recorder.detect({ zone: 'Nowhere', kind: 'avalon' });
  clock += 2000;
  const invalid = recorder.clusterChange();
  assert.equal(invalid.recorded, false);
  assert.equal(service.state().checks.length, 2);

  recorder.detect({ zone: 'Cases-Ugumlos', kind: 'avalon' });
  clock += ROUTE_TRAVERSAL_TTL_MS + 1;
  assert.equal(recorder.clusterChange(), null);
  assert.equal(service.state().checks.length, 2);

  recorder.detect({ zone: 'Thetford', kind: 'ordinary' });
  recorder.detect({ zone: '', kind: 'avalon' });
  assert.equal(recorder.pending(), null);
  clock += 2000;
  assert.equal(recorder.clusterChange(), null);

  const beforeClear = service.revision();
  service.clearChecks();
  assert.equal(service.state().checks.length, 0);
  assert.deepEqual(service.state().trail, { entrance: { zone: '', at: 0 }, exit: { zone: '', at: 0 } });
  assert.equal(service.revision(), beforeClear + 1);

  recorder.detect({ zone: 'Hiros-Exozlos', kind: 'avalon' });
  clock += 2000;
  recorder.clusterChange();
  assert.equal(service.state().trail.entrance.zone, '');
  assert.equal(service.state().checks.length, 1);
});

test('traversal recorder builds trips from entrance to exit with closing deadlines', () => {
  let clock = 1_000_000;
  const service = createRoutePlannerService({ zones: ZONES, now: () => clock });
  const recorder = createTraversalRecorder({ planner: service, now: () => clock });
  const hour = 60 * 60 * 1000;

  recorder.detect({ zone: 'Thetford', kind: 'ordinary' });
  clock += 2000;
  recorder.clusterChange();

  recorder.detect({ zone: 'Hiros-Exozlos', kind: 'avalon', closesInMs: 14 * hour + 32 * 60000 });
  clock += 2000;
  recorder.clusterChange();

  recorder.detect({ zone: 'Honos-Oyezam', kind: 'avalon', closesInMs: 2 * hour });
  clock += 2000;
  recorder.clusterChange();

  recorder.detect({ zone: 'Fort Sterling', kind: 'ordinary', closesInMs: hour });
  clock += 2000;
  recorder.clusterChange();

  const checks = service.state().checks;
  assert.equal(checks.length, 2);
  assert.ok(checks[0].tripId);
  assert.equal(checks[0].tripId, checks[1].tripId);
  assert.equal(checks[0].from, 'Thetford');
  assert.equal(checks[1].from, 'Thetford');
  assert.equal(checks[0].zone, 'Hiros-Exozlos');
  assert.equal(checks[1].zone, 'Honos-Oyezam');
  assert.equal(checks[0].closesAt, checks[0].at - 2000 + 14 * hour + 32 * 60000);
  assert.equal(checks[1].closesAt, checks[1].at - 2000 + 2 * hour);
  assert.equal(checks[0].to, 'Fort Sterling');
  assert.equal(checks[1].to, 'Fort Sterling');
  assert.equal(checks[0].exitAt, checks[1].exitAt);
  assert.equal(checks[0].exitClosesAt, checks[0].exitAt - 2000 + hour);
  assert.equal(checks[0].exitClosesAt, checks[1].exitClosesAt);

  recorder.detect({ zone: 'Cases-Ugumlos', kind: 'avalon' });
  clock += 2000;
  recorder.clusterChange();
  const next = service.state().checks;
  assert.equal(next.length, 3);
  assert.notEqual(next[2].tripId, checks[0].tripId);
  assert.equal(next[2].from, 'Fort Sterling');
  assert.equal(next[2].to, undefined);
  assert.equal(next[2].closesAt, undefined);
});

test('createRouteFromHistory turns trip stops into timers and names the route', () => {
  let clock = 5_000_000;
  const service = createRoutePlannerService({ zones: ZONES, now: () => clock });
  const deadline = clock + 14 * 60 * 60 * 1000 + 30 * 60000 + 1500;
  const route = service.createRouteFromHistory({
    from: 'Thetford', to: 'Fort Sterling',
    stops: [
      { zone: 'Hiros-Exozlos', closesAt: deadline },
      { zone: 'Hiros-Exozlos', closesAt: deadline },
      { zone: 'Honos-Oyezam', closesAt: clock - 1000 },
      { zone: 'Nowhere', closesAt: deadline }
    ]
  });
  assert.equal(route.name, 'Thetford → Fort Sterling');
  assert.deepEqual(route.stops.map(stop => stop.zone), ['Hiros-Exozlos', 'Honos-Oyezam']);
  assert.equal(route.stops[0].timer.minutes, Math.ceil((deadline - clock) / 60000));
  assert.equal(route.stops[0].timer.startedAt, clock);
  assert.equal(route.stops[0].timer.endsAt, deadline);
  assert.equal(route.stops[1].timer.minutes, ROUTE_LIMITS.defaultTimerMinutes);
  assert.equal(route.stops[1].timer.startedAt, 0);
  assert.equal(route.stops[1].timer.endsAt, 0);

  const unnamed = service.createRouteFromHistory({ stops: [{ zone: 'Cases-Ugumlos' }] });
  assert.equal(unnamed.name, 'Cases-Ugumlos');
  assert.equal(unnamed.stops[0].timer.endsAt, 0);
  assert.throws(() => service.createRouteFromHistory({ stops: [{ zone: 'Nowhere' }] }), error => error.code === 'invalid-zone');
  assert.throws(() => service.createRouteFromHistory({ stops: [] }), error => error.code === 'invalid-zone');
  for (let i = service.state().routes.length; i < ROUTE_LIMITS.routes; i++) service.createRoute('R' + i);
  assert.throws(() => service.createRouteFromHistory({ stops: [{ zone: 'Hiros-Exozlos' }] }), error => error.code === 'routes-limit');
});
