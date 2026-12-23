import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROUTE_LIMITS, ROUTE_CHECK_TTL_MS, ROUTE_DETECTED_DEDUPE_MS, sanitizePlannerState, createRoutePlannerService } from '../src/route-planner.js';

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
          { id: 'st_a', zone: 'Hiros-Exozlos', timer: { minutes: 999, startedAt: 100, endsAt: 200 } },
          { id: 'st_b', zone: 'Hiros-Exozlos' },
          { id: 'st_c', zone: 'Unknown-Zone' },
          { id: 'st_d', zone: 'Honos-Oyezam' }
        ]
      },
      { id: 'rt_one', name: '', stops: [{ zone: 'Cases-Ugumlos' }] },
      null
    ],
    checks: [
      { zone: 'Hiros-Exozlos', at: now - 1000, source: 'detected', routeId: 'rt_one' },
      { zone: 'Hiros-Exozlos', at: now - 2000, source: 'other' },
      { zone: 'Unknown-Zone', at: now, source: 'manual' },
      { zone: 'Honos-Oyezam', at: now - ROUTE_CHECK_TTL_MS - 1 },
      { zone: 'Cases-Ugumlos', at: now + 6 * 60 * 1000 }
    ]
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
  assert.equal(sanitizePlannerState(null).routes.length, 0);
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
  const started = service.startTimer(route.id, stop.id, 600);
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
  service.check({ zone: 'Hiros-Exozlos', source: 'detected' });
  const saved = JSON.parse(readFileSync(filePath, 'utf8'));
  assert.equal(saved.routes[0].name, 'Saved');
  assert.equal(saved.routes[0].stops[0].timer.minutes, 15);

  clock = 20_000;
  const reloaded = createRoutePlannerService({ filePath, zones: ZONES, now: () => clock });
  assert.equal(reloaded.state().routes.length, 1);
  assert.equal(reloaded.state().routes[0].stops[0].zone, 'Hiros-Exozlos');
  assert.equal(reloaded.state().checks.length, 1);

  writeFileSync(filePath, '{broken');
  const recovered = createRoutePlannerService({ filePath, zones: ZONES, now: () => clock });
  assert.equal(recovered.state().routes.length, 0);
}));
