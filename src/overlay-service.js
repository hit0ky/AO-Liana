import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { OVERLAY_WIDGETS, OVERLAY_CORNERS, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX, OVERLAY_OPACITY_MIN, OVERLAY_OPACITY_MAX, OVERLAY_OPACITY_DEFAULT, LOOT_OPACITY_DEFAULT, LOOT_ROWS_MIN, LOOT_ROWS_MAX, LOOT_ROWS_DEFAULT, DEFAULT_OVERLAY } from './overlay-view.js';

const copy = config => ({ ...config, widgets: [...config.widgets], loot: { ...config.loot } });
const coord = value => typeof value === 'number' && Number.isFinite(value) ? Math.max(-20000, Math.min(20000, Math.round(value))) : null;
const scaleValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(OVERLAY_SCALE_MIN, Math.min(OVERLAY_SCALE_MAX, value)) * 100) / 100 : null;
const opacityValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(OVERLAY_OPACITY_MIN, Math.min(OVERLAY_OPACITY_MAX, value)) * 100) / 100 : null;
const rowsValue = value => typeof value === 'number' && Number.isFinite(value) ? Math.min(LOOT_ROWS_MAX, Math.max(LOOT_ROWS_MIN, Math.round(value))) : null;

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

function sanitizeLoot(patch, base) {
  const next = { ...base };
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (typeof patch.collapsed === 'boolean') next.collapsed = patch.collapsed;
  if (typeof patch.corner === 'string' && OVERLAY_CORNERS.includes(patch.corner)) next.corner = patch.corner;
  if (patch.x === null || typeof patch.x === 'number') next.x = coord(patch.x);
  if (patch.y === null || typeof patch.y === 'number') next.y = coord(patch.y);
  const rows = rowsValue(patch.rows);
  if (rows !== null) next.rows = rows;
  const opacity = opacityValue(patch.opacity);
  if (opacity !== null) next.opacity = opacity;
  if (typeof patch.transparent === 'boolean') next.transparent = patch.transparent;
  applyScale(next, patch);
  return next;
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
  if (typeof patch.transparent === 'boolean') next.transparent = patch.transparent;
  applyScale(next, patch);
  if (patch.loot && typeof patch.loot === 'object' && !Array.isArray(patch.loot)) next.loot = sanitizeLoot(patch.loot, base.loot);
  return next;
}

export function createOverlayService({ configPath = '', onSignal = () => {} } = {}) {
  let config = copy(DEFAULT_OVERLAY);
  if (configPath) {
    try { config = sanitize(JSON.parse(readFileSync(configPath, 'utf8')) || {}, config); } catch { }
  }
  let live = { zone: '', at: 0 };
  let moving = false;
  let lootActive = false;
  let lootEditing = false;
  const cleanZone = zone => typeof zone === 'string' ? zone.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) : '';
  const mainSignal = () => {
    if (!config.enabled) { moving = false; return onSignal('hide'); }
    const coords = config.x === null || config.y === null ? '::' : ':' + config.x + ':' + config.y;
    const opacity = Math.abs(config.opacity - OVERLAY_OPACITY_DEFAULT) > 0.0001 ? ':opacity=' + config.opacity : '';
    const scale = scaleSuffix(config.scaleX, config.scaleY);
    onSignal('show:' + config.corner + coords + (moving ? ':move' : '') + (config.hidden ? ':hidden' : '') + opacity + scale + (config.transparent ? ':transparent' : ''));
  };
  const lootSignal = () => {
    if (!config.loot.enabled) {
      lootEditing = false;
      if (lootActive) { lootActive = false; onSignal('loot-hide'); }
      return;
    }
    lootActive = true;
    const coords = config.loot.x === null || config.loot.y === null ? '' : ':' + config.loot.x + ':' + config.loot.y;
    const scale = scaleSuffix(config.loot.scaleX, config.loot.scaleY);
    const rows = config.loot.rows !== LOOT_ROWS_DEFAULT ? ':rows=' + config.loot.rows : '';
    const opacity = Math.abs(config.loot.opacity - LOOT_OPACITY_DEFAULT) > 0.0001 ? ':opacity=' + config.loot.opacity : '';
    onSignal('loot-show:' + config.loot.corner + coords + scale + (config.loot.collapsed ? ':collapsed' : '') + rows + opacity + (config.loot.transparent ? ':transparent' : '') + (lootEditing ? ':edit' : ''));
  };
  const signal = () => { mainSignal(); lootSignal(); };
  return {
    get: () => copy(config),
    update(patch = {}) {
      const clean = patch && typeof patch === 'object' ? patch : {};
      config = sanitize(clean, config);
      if (configPath) {
        try { mkdirSync(path.dirname(configPath), { recursive: true }); writeFileSync(configPath, JSON.stringify(config, null, 2)); } catch { }
      }
      mainSignal();
      if (Object.prototype.hasOwnProperty.call(clean, 'loot')) lootSignal();
      return copy(config);
    },
    live: () => ({ ...live }),
    setDetected(zone) {
      live = { zone: cleanZone(zone), at: Date.now() };
      return { ...live };
    },
    move: () => ({ active: moving }),
    setMove(active) {
      const next = active === true && config.enabled;
      if (next !== moving) { moving = next; mainSignal(); }
      return { active: moving };
    },
    lootEdit: () => ({ active: lootEditing }),
    setLootEdit(active) {
      const next = active === true && config.loot.enabled;
      if (next !== lootEditing) { lootEditing = next; lootSignal(); }
      return { active: lootEditing };
    },
    signal
  };
}
