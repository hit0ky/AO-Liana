import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { OVERLAY_WIDGETS, OVERLAY_CORNERS, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX, OVERLAY_OPACITY_MIN, OVERLAY_OPACITY_MAX, OVERLAY_OPACITY_DEFAULT, DEFAULT_OVERLAY } from './overlay-view.js';

export const HIDDEN_REVEAL_MS = 3000;
export const OVERLAY_MAX_WINDOWS = 4;

const MAIN_WINDOW_ID = 'main';
const EXTRA_WINDOW_IDS = Object.freeze(['w2', 'w3', 'w4']);
const WINDOW_ID_PATTERN = /^[a-z0-9_-]{1,24}$/;
const WINDOW_KEYS = Object.freeze(['corner', 'widgets', 'x', 'y', 'opacity', 'scaleX', 'scaleY', 'scale', 'collapsed', 'hidden']);

const coord = value => typeof value === 'number' && Number.isFinite(value) ? Math.max(-20000, Math.min(20000, Math.round(value))) : null;
const scaleValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(OVERLAY_SCALE_MIN, Math.min(OVERLAY_SCALE_MAX, value)) * 100) / 100 : null;
const opacityValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(OVERLAY_OPACITY_MIN, Math.min(OVERLAY_OPACITY_MAX, value)) * 100) / 100 : null;

const defaultWindow = (id, widgets = [...DEFAULT_OVERLAY.widgets]) => ({
  id,
  widgets,
  corner: DEFAULT_OVERLAY.corner,
  x: null,
  y: null,
  opacity: OVERLAY_OPACITY_DEFAULT,
  scaleX: 1,
  scaleY: 1,
  collapsed: false,
  hidden: false
});

const copyWindow = window => ({
  id: window.id,
  widgets: [...window.widgets],
  corner: window.corner,
  x: window.x,
  y: window.y,
  opacity: window.opacity,
  scaleX: window.scaleX,
  scaleY: window.scaleY,
  collapsed: window.collapsed,
  hidden: window.hidden
});

const sanitizeWidgets = list => {
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (typeof id !== 'string' || !OVERLAY_WIDGETS.includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
};

function applyScale(next, patch) {
  if (typeof patch.scale === 'number') {
    const scale = scaleValue(patch.scale);
    if (scale !== null) { next.scaleX = scale; next.scaleY = scale; }
  }
  if (typeof patch.scaleX === 'number') {
    const scale = scaleValue(patch.scaleX);
    if (scale !== null) next.scaleX = scale;
  }
  if (typeof patch.scaleY === 'number') {
    const scale = scaleValue(patch.scaleY);
    if (scale !== null) next.scaleY = scale;
  }
}

function scaleSuffix(scaleX, scaleY) {
  return Math.abs(scaleX - 1) > 0.0001 || Math.abs(scaleY - 1) > 0.0001 ? ':sx=' + scaleX + ':sy=' + scaleY : '';
}

function sanitizeWindow(patch, base) {
  const source = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const next = copyWindow(base);
  if (typeof source.collapsed === 'boolean') next.collapsed = source.collapsed;
  if (typeof source.hidden === 'boolean') next.hidden = source.hidden;
  if (typeof source.corner === 'string' && OVERLAY_CORNERS.includes(source.corner)) next.corner = source.corner;
  if (Array.isArray(source.widgets)) next.widgets = sanitizeWidgets(source.widgets);
  if (source.x === null || typeof source.x === 'number') next.x = coord(source.x);
  if (source.y === null || typeof source.y === 'number') next.y = coord(source.y);
  const opacity = opacityValue(source.opacity);
  if (opacity !== null) next.opacity = opacity;
  applyScale(next, source);
  return next;
}

function sanitizeWindows(source) {
  const windows = [];
  if (Array.isArray(source)) {
    const seen = new Set();
    for (const item of source) {
      if (windows.length >= OVERLAY_MAX_WINDOWS) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const id = typeof item.id === 'string' && WINDOW_ID_PATTERN.test(item.id) ? item.id : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      windows.push(sanitizeWindow(item, defaultWindow(id)));
    }
  }
  const mainIndex = windows.findIndex(window => window.id === MAIN_WINDOW_ID);
  if (mainIndex < 0) {
    const main = sanitizeWindow(source && typeof source === 'object' && !Array.isArray(source) ? source : {}, defaultWindow(MAIN_WINDOW_ID));
    windows.unshift(main);
    while (windows.length > OVERLAY_MAX_WINDOWS) windows.pop();
  } else if (mainIndex > 0) {
    windows.unshift(...windows.splice(mainIndex, 1));
  }
  return windows;
}

function loadConfig(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_OVERLAY.enabled,
    configured: typeof source.configured === 'boolean' ? source.configured : DEFAULT_OVERLAY.configured,
    buffAlerts: typeof source.buffAlerts === 'boolean' ? source.buffAlerts : DEFAULT_OVERLAY.buffAlerts,
    windows: sanitizeWindows(Array.isArray(source.windows) ? source.windows : source)
  };
}

function primaryOf(windows) {
  return windows.find(window => window.id === MAIN_WINDOW_ID) || windows[0];
}

function fullConfig(state) {
  const windows = state.windows.map(copyWindow);
  const primary = primaryOf(windows);
  return {
    enabled: state.enabled,
    configured: state.configured,
    buffAlerts: state.buffAlerts,
    windows,
    corner: primary.corner,
    widgets: [...primary.widgets],
    x: primary.x,
    y: primary.y,
    opacity: primary.opacity,
    scaleX: primary.scaleX,
    scaleY: primary.scaleY,
    collapsed: primary.collapsed,
    hidden: primary.hidden
  };
}

export function createOverlayService({ configPath = '', onSignal = () => {}, revealMs = HIDDEN_REVEAL_MS } = {}) {
  let state = loadConfig(DEFAULT_OVERLAY);
  if (configPath) {
    try { state = loadConfig(JSON.parse(readFileSync(configPath, 'utf8'))); } catch { }
  }
  let live = { zone: '', at: 0, kind: '' };
  const moving = new Set();
  let revealTimer = null;
  let revealUntil = 0;
  const revealDuration = Number.isFinite(revealMs) && revealMs > 0 ? revealMs : HIDDEN_REVEAL_MS;
  const cleanZone = zone => typeof zone === 'string' ? zone.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) : '';
  const clearReveal = () => {
    if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
    revealUntil = 0;
  };
  const revealActive = () => revealUntil > Date.now();
  const hasHiddenWindow = () => state.windows.some(window => window.hidden);
  const findWindow = id => state.windows.find(window => window.id === id) || null;
  const primaryWindow = () => primaryOf(state.windows);
  const resolveWindow = id => {
    if (typeof id !== 'string' || !id) return primaryWindow();
    return findWindow(id) || primaryWindow();
  };
  const windowSignal = window => {
    const coords = window.x === null || window.y === null ? '::' : ':' + window.x + ':' + window.y;
    const opacity = Math.abs(window.opacity - OVERLAY_OPACITY_DEFAULT) > 0.0001 ? ':opacity=' + window.opacity : '';
    const scale = scaleSuffix(window.scaleX, window.scaleY);
    const hidden = window.hidden && !revealActive() ? ':hidden' : '';
    const move = moving.has(window.id) ? ':move' : '';
    return 'show:' + window.id + ':' + window.corner + coords + move + hidden + opacity + scale;
  };
  const mainSignal = () => {
    if (!state.enabled) { moving.clear(); clearReveal(); return onSignal('hide'); }
    for (const window of state.windows) onSignal(windowSignal(window));
  };
  const persist = () => {
    if (!configPath) return;
    try { mkdirSync(path.dirname(configPath), { recursive: true }); writeFileSync(configPath, JSON.stringify(fullConfig(state), null, 2)); } catch { }
  };
  const revealOnPortal = () => {
    const now = Date.now();
    const wasActive = revealUntil > now;
    revealUntil = now + revealDuration;
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      revealTimer = null;
      revealUntil = 0;
      if (state.enabled && hasHiddenWindow()) mainSignal();
    }, revealDuration);
    if (typeof revealTimer.unref === 'function') revealTimer.unref();
    if (!wasActive) mainSignal();
  };
  const signal = mainSignal;
  return {
    get: () => fullConfig(state),
    windowConfig(windowId) {
      const full = fullConfig(state);
      const requested = typeof windowId === 'string' && windowId ? windowId : MAIN_WINDOW_ID;
      const target = full.windows.find(window => window.id === requested) || full.windows.find(window => window.id === MAIN_WINDOW_ID) || full.windows[0];
      return {
        ...full,
        windowId: target.id,
        corner: target.corner,
        widgets: [...target.widgets],
        x: target.x,
        y: target.y,
        opacity: target.opacity,
        scaleX: target.scaleX,
        scaleY: target.scaleY,
        collapsed: target.collapsed,
        hidden: target.hidden
      };
    },
    update(patch = {}) {
      const clean = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
      if (typeof clean.enabled === 'boolean') state.enabled = clean.enabled;
      if (typeof clean.configured === 'boolean') state.configured = clean.configured;
      if (typeof clean.buffAlerts === 'boolean') state.buffAlerts = clean.buffAlerts;
      let removedId = '';
      const removeId = typeof clean.removeWindow === 'string' && clean.removeWindow ? clean.removeWindow : '';
      if (removeId) {
        const index = state.windows.findIndex(window => window.id === removeId);
        if (index > 0 && state.windows.length > 1) {
          state.windows.splice(index, 1);
          moving.delete(removeId);
          removedId = removeId;
        }
      }
      if (clean.addWindow === true && state.windows.length < OVERLAY_MAX_WINDOWS) {
        const id = EXTRA_WINDOW_IDS.find(candidate => !findWindow(candidate));
        if (id) state.windows.push(defaultWindow(id, []));
      }
      const hasWindowFields = WINDOW_KEYS.some(key => key in clean);
      if (!removeId && hasWindowFields) {
        const requested = typeof clean.windowId === 'string' && clean.windowId ? clean.windowId : '';
        const target = requested ? findWindow(requested) : primaryWindow();
        if (target) {
          const next = sanitizeWindow(clean, target);
          state.windows = state.windows.map(window => window.id === target.id ? next : window);
        }
      }
      if (!state.enabled || !hasHiddenWindow()) clearReveal();
      persist();
      if (removedId) onSignal('close:' + removedId);
      mainSignal();
      return fullConfig(state);
    },
    live: () => ({ ...live }),
    setDetected(zone, kind) {
      const next = cleanZone(zone);
      if (next) {
        live = { zone: next, at: Date.now(), kind: kind === 'ordinary' ? 'ordinary' : 'avalon' };
        if (state.enabled && hasHiddenWindow()) revealOnPortal();
      }
      return { ...live };
    },
    move(windowId = MAIN_WINDOW_ID) {
      return { active: moving.has(resolveWindow(windowId).id) };
    },
    setMove(active, windowId = MAIN_WINDOW_ID) {
      const id = resolveWindow(windowId).id;
      const next = active === true && state.enabled;
      const was = moving.has(id);
      if (next) moving.add(id); else moving.delete(id);
      if (next !== was) mainSignal();
      return { active: moving.has(id) };
    },
    signal
  };
}
