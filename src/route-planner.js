import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const ROUTE_PLANNER_VERSION = 1;
export const ROUTE_LIMITS = Object.freeze({
  routes: 30,
  stops: 20,
  checks: 1000,
  name: 60,
  timerMinutes: 1440,
  defaultTimerMinutes: 30
});
export const ROUTE_CHECK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ROUTE_DETECTED_DEDUPE_MS = 5 * 60 * 1000;
export const ROUTE_TRAVERSAL_TTL_MS = 60 * 1000;
export const ROUTE_TRAVERSAL_DEBOUNCE_MS = 1500;

const cleanText = (value, max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)
  : '';
const timeValue = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
const timerMinutes = value => {
  const n = Number(value);
  if (!Number.isFinite(n)) return ROUTE_LIMITS.defaultTimerMinutes;
  return Math.round(Math.min(ROUTE_LIMITS.timerMinutes, Math.max(1, n)));
};
const newId = prefix => prefix + '_' + randomUUID().replace(/-/g, '').slice(0, 12);

function error(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function allowedZones(zones) {
  if (!zones) return null;
  if (zones instanceof Set) return new Set([...zones].map(zone => cleanText(zone, 60)).filter(Boolean));
  return new Set([...zones].map(zone => cleanText(zone, 60)).filter(Boolean));
}

function cleanZone(value, allowed) {
  const zone = cleanText(value, 60);
  if (!zone) return '';
  if (allowed && !allowed.has(zone)) return '';
  return zone;
}

function cleanTimer(raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const minutes = timerMinutes(value.minutes);
  const endsAt = timeValue(value.endsAt);
  const startedAt = timeValue(value.startedAt);
  return {
    minutes,
    startedAt: endsAt > 0 ? (startedAt || Math.max(0, endsAt - minutes * 60000)) : 0,
    endsAt
  };
}

function cleanStop(raw, allowed, usedZones) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const zone = cleanZone(raw.zone, allowed);
  if (!zone || usedZones.has(zone)) return null;
  usedZones.add(zone);
  return {
    id: cleanText(raw.id, 40) || newId('st'),
    zone,
    timer: cleanTimer(raw.timer)
  };
}

function cleanRoute(raw, allowed, index, usedIds) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  let id = cleanText(raw.id, 40) || newId('rt');
  if (usedIds.has(id)) id = newId('rt');
  usedIds.add(id);
  const name = cleanText(raw.name, ROUTE_LIMITS.name) || ('Маршрут ' + (index + 1));
  const usedZones = new Set();
  const stops = [];
  for (const item of Array.isArray(raw.stops) ? raw.stops : []) {
    const stop = cleanStop(item, allowed, usedZones);
    if (!stop) continue;
    stops.push(stop);
    if (stops.length >= ROUTE_LIMITS.stops) break;
  }
  const createdAt = timeValue(raw.createdAt);
  const updatedAt = timeValue(raw.updatedAt) || createdAt;
  return { id, name, stops, createdAt, updatedAt };
}

function cleanCheck(raw, allowed) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const zone = cleanZone(raw.zone, allowed);
  const at = timeValue(raw.at);
  if (!zone || !at) return null;
  const check = {
    zone,
    at,
    source: raw.source === 'detected' ? 'detected' : 'manual',
    routeId: cleanText(raw.routeId, 40)
  };
  const tripId = cleanText(raw.tripId, 40);
  if (tripId) check.tripId = tripId;
  const from = cleanText(raw.from, 60);
  if (from) check.from = from;
  const to = cleanText(raw.to, 60);
  if (to) check.to = to;
  const exitAt = timeValue(raw.exitAt);
  if (exitAt) check.exitAt = exitAt;
  const closesAt = timeValue(raw.closesAt);
  if (closesAt) check.closesAt = closesAt;
  const exitClosesAt = timeValue(raw.exitClosesAt);
  if (exitClosesAt) check.exitClosesAt = exitClosesAt;
  return check;
}

const emptyTrail = () => ({
  entrance: { zone: '', at: 0 },
  exit: { zone: '', at: 0 }
});

const cleanTrailEntry = raw => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { zone: '', at: 0 };
  const zone = cleanText(raw.zone, 60);
  if (!zone) return { zone: '', at: 0 };
  return { zone, at: timeValue(raw.at) };
};

const cleanTrail = raw => {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    entrance: cleanTrailEntry(value.entrance),
    exit: cleanTrailEntry(value.exit)
  };
};

const copyTrail = trail => ({
  entrance: { ...trail.entrance },
  exit: { ...trail.exit }
});

export function sanitizePlannerState(raw, zones = null, now = Date.now()) {
  const allowed = allowedZones(zones);
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const routes = [];
  const usedRouteIds = new Set();
  for (const item of Array.isArray(source.routes) ? source.routes : []) {
    const route = cleanRoute(item, allowed, routes.length, usedRouteIds);
    if (!route) continue;
    routes.push(route);
    if (routes.length >= ROUTE_LIMITS.routes) break;
  }
  const minAt = now - ROUTE_CHECK_TTL_MS;
  const maxAt = now + 5 * 60 * 1000;
  const checks = [];
  for (const item of Array.isArray(source.checks) ? source.checks : []) {
    const check = cleanCheck(item, allowed);
    if (!check || check.at < minAt || check.at > maxAt) continue;
    checks.push(check);
  }
  checks.sort((a, b) => a.at - b.at);
  const trimmed = checks.length > ROUTE_LIMITS.checks ? checks.slice(checks.length - ROUTE_LIMITS.checks) : checks;
  return { version: ROUTE_PLANNER_VERSION, routes, checks: trimmed, trail: cleanTrail(source.trail) };
}

const copyTimer = timer => ({ ...timer });
const copyStop = stop => ({ id: stop.id, zone: stop.zone, timer: copyTimer(stop.timer) });
const copyRoute = route => ({
  id: route.id,
  name: route.name,
  stops: route.stops.map(copyStop),
  createdAt: route.createdAt,
  updatedAt: route.updatedAt
});
const copyState = state => ({
  version: state.version,
  routes: state.routes.map(copyRoute),
  checks: state.checks.map(check => ({ ...check })),
  trail: copyTrail(state.trail)
});

export function createRoutePlannerService({ filePath = '', zones = null, now = () => Date.now() } = {}) {
  const allowed = allowedZones(zones);
  let state = { version: ROUTE_PLANNER_VERSION, routes: [], checks: [], trail: emptyTrail() };
  let location = { kind: '', zone: '' };
  let activeTripId = '';
  let revision = 0;
  if (filePath) {
    try { state = sanitizePlannerState(JSON.parse(readFileSync(filePath, 'utf8')), allowed, now()); } catch { }
  }

  function save() {
    if (!filePath) return;
    try {
      mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileSync(filePath, JSON.stringify(state, null, 2));
    } catch { }
  }

  function findRoute(routeId) {
    const id = cleanText(routeId, 40);
    const route = state.routes.find(item => item.id === id);
    if (!route) throw error('route-not-found');
    return route;
  }

  function findStop(routeId, stopId) {
    const route = findRoute(routeId);
    const stop = route.stops.find(item => item.id === cleanText(stopId, 40));
    if (!stop) throw error('stop-not-found');
    return { route, stop };
  }

  function pruneChecks(stamp) {
    const minAt = stamp - ROUTE_CHECK_TTL_MS;
    state.checks = state.checks.filter(check => check.at >= minAt && check.at <= stamp + 5 * 60 * 1000);
    if (state.checks.length > ROUTE_LIMITS.checks) state.checks = state.checks.slice(state.checks.length - ROUTE_LIMITS.checks);
  }

  function latestOpenTripId() {
    for (let i = state.checks.length - 1; i >= 0; i--) {
      const check = state.checks[i];
      if (check && check.tripId && !check.exitAt) return check.tripId;
    }
    return '';
  }

  return {
    state: () => copyState(state),
    createRoute(name) {
      const label = cleanText(name, ROUTE_LIMITS.name);
      if (!label) throw error('invalid-name');
      if (state.routes.length >= ROUTE_LIMITS.routes) throw error('routes-limit');
      const stamp = now();
      const route = { id: newId('rt'), name: label, stops: [], createdAt: stamp, updatedAt: stamp };
      state.routes.push(route);
      save();
      return copyRoute(route);
    },
    createRouteFromHistory(raw) {
      const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      if (state.routes.length >= ROUTE_LIMITS.routes) throw error('routes-limit');
      const stamp = now();
      const usedZones = new Set();
      const stops = [];
      for (const item of Array.isArray(value.stops) ? value.stops : []) {
        const entry = item && typeof item === 'object' && !Array.isArray(item) ? item : { zone: item };
        const zone = cleanZone(entry.zone, allowed);
        if (!zone || usedZones.has(zone)) continue;
        usedZones.add(zone);
        const deadline = timeValue(entry.closesAt);
        let timer = { minutes: ROUTE_LIMITS.defaultTimerMinutes, startedAt: 0, endsAt: 0 };
        if (deadline > stamp) {
          timer = {
            minutes: timerMinutes(Math.ceil((deadline - stamp) / 60000)),
            startedAt: stamp,
            endsAt: deadline
          };
        }
        stops.push({ id: newId('st'), zone, timer });
        if (stops.length >= ROUTE_LIMITS.stops) break;
      }
      if (!stops.length) throw error('invalid-zone');
      const from = cleanText(value.from, 60);
      const to = cleanText(value.to, 60);
      let name = cleanText(value.name, ROUTE_LIMITS.name);
      if (!name) name = cleanText(from && to ? from + ' → ' + to : stops[0].zone, ROUTE_LIMITS.name);
      const route = { id: newId('rt'), name, stops, createdAt: stamp, updatedAt: stamp };
      state.routes.push(route);
      save();
      return copyRoute(route);
    },
    renameRoute(routeId, name) {
      const label = cleanText(name, ROUTE_LIMITS.name);
      if (!label) throw error('invalid-name');
      const route = findRoute(routeId);
      route.name = label;
      route.updatedAt = now();
      save();
      return copyRoute(route);
    },
    deleteRoute(routeId) {
      const route = findRoute(routeId);
      state.routes = state.routes.filter(item => item.id !== route.id);
      save();
    },
    addStop(routeId, zone) {
      const route = findRoute(routeId);
      const target = cleanZone(zone, allowed);
      if (!target) throw error('invalid-zone');
      if (route.stops.length >= ROUTE_LIMITS.stops) throw error('stops-limit');
      if (route.stops.some(stop => stop.zone === target)) throw error('duplicate-zone');
      const stop = {
        id: newId('st'),
        zone: target,
        timer: { minutes: ROUTE_LIMITS.defaultTimerMinutes, startedAt: 0, endsAt: 0 }
      };
      route.stops.push(stop);
      route.updatedAt = now();
      save();
      return copyStop(stop);
    },
    removeStop(routeId, stopId) {
      const { route, stop } = findStop(routeId, stopId);
      route.stops = route.stops.filter(item => item.id !== stop.id);
      route.updatedAt = now();
      save();
    },
    moveStop(routeId, stopId, direction) {
      const { route, stop } = findStop(routeId, stopId);
      const index = route.stops.indexOf(stop);
      const delta = Number(direction) < 0 ? -1 : 1;
      const target = index + delta;
      if (target < 0 || target >= route.stops.length) return;
      [route.stops[index], route.stops[target]] = [route.stops[target], route.stops[index]];
      route.updatedAt = now();
      save();
    },
    startTimer(routeId, stopId, minutes) {
      const { route, stop } = findStop(routeId, stopId);
      const duration = timerMinutes(minutes);
      const stamp = now();
      stop.timer = { minutes: duration, startedAt: stamp, endsAt: stamp + duration * 60000 };
      route.updatedAt = stamp;
      save();
      return copyStop(stop);
    },
    resetTimer(routeId, stopId) {
      const { route, stop } = findStop(routeId, stopId);
      stop.timer = { minutes: stop.timer.minutes, startedAt: 0, endsAt: 0 };
      route.updatedAt = now();
      save();
      return copyStop(stop);
    },
    check({ zone = '', routeId = '', stopId = '', source = 'manual' } = {}) {
      let target = cleanZone(zone, allowed);
      if (!target && routeId && stopId) {
        const found = findStop(routeId, stopId);
        target = found.stop.zone;
      } else if (!target && stopId) {
        const foundRoute = state.routes.find(route => route.stops.some(stop => stop.id === cleanText(stopId, 40)));
        const foundStop = foundRoute?.stops.find(stop => stop.id === cleanText(stopId, 40));
        if (foundStop) target = foundStop.zone;
      }
      if (!target) throw error('invalid-zone');
      const stamp = now();
      const kind = source === 'detected' ? 'detected' : 'manual';
      if (kind === 'detected') {
        const recent = state.checks.find(check => check.zone === target && check.source === 'detected' && stamp - check.at >= 0 && stamp - check.at < ROUTE_DETECTED_DEDUPE_MS);
        if (recent) return { added: false };
      }
      state.checks.push({ zone: target, at: stamp, source: kind, routeId: cleanText(routeId, 40) });
      pruneChecks(stamp);
      save();
      return { added: true };
    },
    recordTraversal({ zone = '', kind = 'avalon', closesAt = 0 } = {}) {
      const stamp = now();
      const deadline = timeValue(closesAt);
      if (kind === 'ordinary') {
        const target = cleanText(zone, 60);
        if (!target) return { recorded: false, kind: 'ordinary', zone: '' };
        const wasOrdinary = location.kind === 'ordinary';
        location = { kind: 'ordinary', zone: target };
        if (wasOrdinary) return { recorded: true, kind: 'ordinary', zone: target, trail: copyTrail(state.trail) };
        state.trail.exit = { zone: target, at: stamp };
        const openId = activeTripId || latestOpenTripId();
        if (openId) {
          const openChecks = state.checks.filter(check => check.tripId === openId && !check.exitAt);
          if (openChecks.length) {
            for (const check of openChecks) {
              check.to = target;
              check.exitAt = stamp;
              if (deadline > 0) check.exitClosesAt = deadline;
            }
            activeTripId = '';
          }
        }
        revision++;
        save();
        return { recorded: true, kind: 'ordinary', zone: target, trail: copyTrail(state.trail) };
      }
      const target = cleanZone(zone, allowed);
      if (!target) return { recorded: false, kind: 'avalon', zone: '' };
      if (location.kind === 'ordinary' && location.zone) {
        state.trail.entrance = { zone: location.zone, at: stamp };
      }
      let tripId = location.kind === 'avalon' ? (activeTripId || latestOpenTripId()) : '';
      let from = '';
      if (tripId) {
        const sameTrip = state.checks.find(check => check.tripId === tripId && !check.exitAt);
        if (sameTrip) from = sameTrip.from || state.trail.entrance.zone || '';
        else tripId = '';
      }
      if (!tripId) {
        tripId = newId('tr');
        from = location.kind === 'ordinary' && location.zone ? location.zone : '';
      }
      activeTripId = tripId;
      location = { kind: 'avalon', zone: target };
      const check = { zone: target, at: stamp, source: 'detected', routeId: '', tripId };
      if (from) check.from = from;
      if (deadline > 0) check.closesAt = deadline;
      state.checks.push(check);
      pruneChecks(stamp);
      revision++;
      save();
      return { recorded: true, kind: 'avalon', zone: target, trail: copyTrail(state.trail) };
    },
    revision: () => revision,
    clearChecks() {
      state.checks = [];
      state.trail = emptyTrail();
      location = { kind: '', zone: '' };
      activeTripId = '';
      revision++;
      save();
    }
  };
}

export function createTraversalRecorder({
  planner = null,
  now = () => Date.now(),
  ttl = ROUTE_TRAVERSAL_TTL_MS,
  debounceMs = ROUTE_TRAVERSAL_DEBOUNCE_MS
} = {}) {
  let pending = null;
  let lastClusterAt = -Infinity;
  return {
    detect({ zone = '', kind = 'avalon', closesInMs = 0 } = {}) {
      const target = cleanText(zone, 60);
      if (!target) { pending = null; return null; }
      const stamp = now();
      pending = { zone: target, kind: kind === 'ordinary' ? 'ordinary' : 'avalon', at: stamp };
      const left = Number(closesInMs);
      if (Number.isFinite(left) && left > 0) pending.closesAt = stamp + Math.round(left);
      return { ...pending };
    },
    cancel() { pending = null; },
    pending: () => pending ? { ...pending } : null,
    clusterChange() {
      const stamp = now();
      if (stamp - lastClusterAt < debounceMs) return null;
      lastClusterAt = stamp;
      const hit = pending;
      pending = null;
      if (!hit || stamp - hit.at < 0 || stamp - hit.at > ttl) return null;
      if (!planner || typeof planner.recordTraversal !== 'function') return null;
      try { return planner.recordTraversal({ zone: hit.zone, kind: hit.kind, closesAt: hit.closesAt || 0 }); } catch { return null; }
    }
  };
}
