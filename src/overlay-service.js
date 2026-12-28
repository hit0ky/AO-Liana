import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { OVERLAY_WIDGETS, OVERLAY_CORNERS, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX, OVERLAY_OPACITY_MIN, OVERLAY_OPACITY_MAX, OVERLAY_OPACITY_DEFAULT, DEFAULT_OVERLAY } from './overlay-view.js';

const copy = config => ({ ...config, widgets: [...config.widgets] });
const coord = value => typeof value === 'number' && Number.isFinite(value) ? Math.max(-20000, Math.min(20000, Math.round(value))) : null;
const scaleValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(OVERLAY_SCALE_MIN, Math.min(OVERLAY_SCALE_MAX, value)) * 100) / 100 : null;
const opacityValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(OVERLAY_OPACITY_MIN, Math.min(OVERLAY_OPACITY_MAX, value)) * 100) / 100 : null;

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

function sanitize(patch, base) {
  const next = copy(base);
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (typeof patch.configured === 'boolean') next.configured = patch.configured;
  if (typeof patch.collapsed === 'boolean') next.collapsed = patch.collapsed;
  if (typeof patch.hidden === 'boolean') next.hidden = patch.hidden;
  if (typeof patch.buffAlerts === 'boolean') next.buffAlerts = patch.buffAlerts;
  if (typeof patch.corner === 'string' && OVERLAY_CORNERS.includes(patch.corner)) next.corner = patch.corner;
  if (Array.isArray(patch.widgets)) next.widgets = OVERLAY_WIDGETS.filter(id => patch.widgets.includes(id));
  if (patch.x === null || typeof patch.x === 'number') next.x = coord(patch.x);
  if (patch.y === null || typeof patch.y === 'number') next.y = coord(patch.y);
  const opacity = opacityValue(patch.opacity);
  if (opacity !== null) next.opacity = opacity;
  applyScale(next, patch);
  return next;
}

export const HIDDEN_REVEAL_MS = 3000;

export function createOverlayService({ configPath = '', onSignal = () => {}, revealMs = HIDDEN_REVEAL_MS } = {}) {
  let config = copy(DEFAULT_OVERLAY);
  if (configPath) {
    try { config = sanitize(JSON.parse(readFileSync(configPath, 'utf8')) || {}, config); } catch { }
  }
  let live = { zone: '', at: 0, kind: '' };
  let moving = false;
  let revealTimer = null;
  let revealUntil = 0;
  const revealDuration = Number.isFinite(revealMs) && revealMs > 0 ? revealMs : HIDDEN_REVEAL_MS;
  const cleanZone = zone => typeof zone === 'string' ? zone.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) : '';
  const clearReveal = () => {
    if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
    revealUntil = 0;
  };
  const revealActive = () => config.hidden && revealUntil > Date.now();
  const mainSignal = () => {
    if (!config.enabled) { moving = false; clearReveal(); return onSignal('hide'); }
    const coords = config.x === null || config.y === null ? '::' : ':' + config.x + ':' + config.y;
    const opacity = Math.abs(config.opacity - OVERLAY_OPACITY_DEFAULT) > 0.0001 ? ':opacity=' + config.opacity : '';
    const scale = scaleSuffix(config.scaleX, config.scaleY);
    const hidden = config.hidden && !revealActive() ? ':hidden' : '';
    onSignal('show:' + config.corner + coords + (moving ? ':move' : '') + hidden + opacity + scale);
  };
  const revealOnPortal = () => {
    const now = Date.now();
    const wasActive = revealUntil > now;
    revealUntil = now + revealDuration;
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      revealTimer = null;
      revealUntil = 0;
      if (config.enabled && config.hidden) mainSignal();
    }, revealDuration);
    if (typeof revealTimer.unref === 'function') revealTimer.unref();
    if (!wasActive) mainSignal();
  };
  const signal = mainSignal;
  return {
    get: () => copy(config),
    update(patch = {}) {
      const clean = patch && typeof patch === 'object' ? patch : {};
      config = sanitize(clean, config);
      if (!config.enabled || !config.hidden) clearReveal();
      if (configPath) {
        try { mkdirSync(path.dirname(configPath), { recursive: true }); writeFileSync(configPath, JSON.stringify(config, null, 2)); } catch { }
      }
      mainSignal();
      return copy(config);
    },
    live: () => ({ ...live }),
    setDetected(zone, kind) {
      const next = cleanZone(zone);
      if (next) {
        live = { zone: next, at: Date.now(), kind: kind === 'ordinary' ? 'ordinary' : 'avalon' };
        if (config.enabled && config.hidden) revealOnPortal();
      }
      return { ...live };
    },
    move: () => ({ active: moving }),
    setMove(active) {
      const next = active === true && config.enabled;
      if (next !== moving) { moving = next; mainSignal(); }
      return { active: moving };
    },
    signal
  };
}
