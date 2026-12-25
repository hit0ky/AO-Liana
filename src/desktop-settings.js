import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { WINDOW_RESOLUTIONS } from './settings-view.js';

export const DESKTOP_VERSION = 1;
export const DESKTOP_MIN_WIDTH = 800;
export const DESKTOP_MIN_HEIGHT = 560;
export const DESKTOP_MAX_WIDTH = 3840;
export const DESKTOP_MAX_HEIGHT = 2160;
export const DEFAULT_DESKTOP_SETTINGS = Object.freeze({ version: DESKTOP_VERSION, autostart: false, width: 0, height: 0, autoCheckUpdates: true, transparent: false });

const copy = settings => ({ ...settings });
const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

export function normalizeSize(width, height) {
  if (typeof width !== 'number' || typeof height !== 'number' || !Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width <= 0 && height <= 0) return { width: 0, height: 0 };
  if (width <= 0 || height <= 0) return null;
  return {
    width: clamp(width, DESKTOP_MIN_WIDTH, DESKTOP_MAX_WIDTH),
    height: clamp(height, DESKTOP_MIN_HEIGHT, DESKTOP_MAX_HEIGHT)
  };
}

function sanitize(patch, base) {
  const next = copy(base);
  if (typeof patch.autostart === 'boolean') next.autostart = patch.autostart;
  if (typeof patch.autoCheckUpdates === 'boolean') next.autoCheckUpdates = patch.autoCheckUpdates;
  if (typeof patch.transparent === 'boolean') next.transparent = patch.transparent;
  if (typeof patch.resolution === 'string') {
    const preset = WINDOW_RESOLUTIONS.find(item => item.id === patch.resolution);
    if (preset) { next.width = preset.width; next.height = preset.height; }
  }
  if (patch.width !== undefined || patch.height !== undefined) {
    const sized = normalizeSize(patch.width, patch.height);
    if (sized) { next.width = sized.width; next.height = sized.height; }
  }
  next.version = DESKTOP_VERSION;
  return next;
}

export function createDesktopSettings({ configPath = '', onSignal = () => {} } = {}) {
  let settings = copy(DEFAULT_DESKTOP_SETTINGS);
  if (configPath) {
    try { settings = sanitize(JSON.parse(readFileSync(configPath, 'utf8')) || {}, settings); } catch { }
  }
  const signal = () => onSignal('autostart=' + (settings.autostart ? 1 : 0) + ';width=' + settings.width + ';height=' + settings.height + ';transparent=' + (settings.transparent ? 1 : 0));
  return {
    get: () => copy(settings),
    update(patch = {}) {
      const clean = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
      settings = sanitize(clean, settings);
      if (configPath) {
        try { mkdirSync(path.dirname(configPath), { recursive: true }); writeFileSync(configPath, JSON.stringify(settings, null, 2)); } catch { }
      }
      signal();
      return copy(settings);
    },
    uninstall() {
      onSignal('uninstall');
    },
    signal
  };
}
