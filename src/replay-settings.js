import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const REPLAY_FPS = Object.freeze([15, 30, 60, 120]);
export const REPLAY_RESOLUTIONS = Object.freeze([480, 720, 1080]);
export const REPLAY_DURATIONS = Object.freeze([30, 60, 180, 300]);
export const REPLAY_VOLUME_MIN = 0;
export const REPLAY_VOLUME_MAX = 200;
export const REPLAY_CAPTURE_MODES = Object.freeze(['window', 'screen']);
export const REPLAY_HOTKEY_MAX = 64;
export const REPLAY_DEFAULT_HOTKEY = 'F10';
export const REPLAY_MAX_PATH = 400;
export const REPLAY_MAX_DEVICE = 200;
export const DEFAULT_REPLAY_SETTINGS = Object.freeze({
  fps: 60,
  resolution: 720,
  durationSec: 60,
  outputDir: '',
  audioOutput: 'default',
  audioInput: 'none',
  gameVolume: 100,
  micVolume: 100,
  hotkey: REPLAY_DEFAULT_HOTKEY,
  captureMode: 'window',
  autoStart: false,
  recordWithoutAlbion: false
});

const copy = settings => ({ ...settings });
const stripControl = value => value.replace(/[\u0000-\u001f\u007f]/g, '');
const toNumber = value => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
};

const HOTKEY_MODIFIERS = Object.freeze(['Ctrl', 'Alt', 'Shift']);
const HOTKEY_MODIFIER_ALIASES = Object.freeze({
  CTRL: 'Ctrl',
  CONTROL: 'Ctrl',
  ALT: 'Alt',
  SHIFT: 'Shift'
});
const HOTKEY_FUNCTION_KEYS = Object.freeze(Array.from({ length: 12 }, (_, index) => 'F' + (index + 1)));
const HOTKEY_NAMED_KEYS = Object.freeze({
  INSERT: 'Insert',
  DELETE: 'Delete',
  HOME: 'Home',
  END: 'End',
  PAGEUP: 'PageUp',
  PAGEDOWN: 'PageDown',
  SPACE: 'Space'
});

function normalizeHotkeyKey(token) {
  if (HOTKEY_NAMED_KEYS[token]) return HOTKEY_NAMED_KEYS[token];
  if (HOTKEY_FUNCTION_KEYS.includes(token)) return token;
  if (/^[A-Z0-9]$/.test(token)) return token;
  return '';
}

function parseHotkey(value) {
  if (typeof value !== 'string') return '';
  const clean = stripControl(value).trim();
  if (!clean || clean.length > REPLAY_HOTKEY_MAX) return '';
  const segments = clean.split('+');
  const modifiers = new Set();
  let key = '';
  for (let index = 0; index < segments.length; index += 1) {
    const token = segments[index].trim().toUpperCase();
    if (!token) return '';
    const modifier = HOTKEY_MODIFIER_ALIASES[token];
    if (modifier) {
      if (key || modifiers.has(modifier)) return '';
      modifiers.add(modifier);
      continue;
    }
    if (key) return '';
    const normalized = normalizeHotkeyKey(token);
    if (!normalized) return '';
    key = normalized;
  }
  if (!key) return '';
  const isFunctionKey = HOTKEY_FUNCTION_KEYS.includes(key);
  if (!isFunctionKey && modifiers.size === 0) return '';
  return HOTKEY_MODIFIERS.filter(modifier => modifiers.has(modifier)).concat(key).join('+');
}

export function sanitizeReplayHotkey(value, fallback = REPLAY_DEFAULT_HOTKEY) {
  return parseHotkey(value) || parseHotkey(fallback) || REPLAY_DEFAULT_HOTKEY;
}

function pickNumber(value, allowed, fallback) {
  const num = toNumber(value);
  return allowed.includes(num) ? num : fallback;
}

function pickVolume(value, fallback) {
  const num = toNumber(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(REPLAY_VOLUME_MIN, Math.min(REPLAY_VOLUME_MAX, Math.round(num)));
}

function cleanOutputDir(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const clean = stripControl(value).trim();
  if (clean.length > REPLAY_MAX_PATH) return fallback;
  if (/[<>"|?*]/.test(clean)) return fallback;
  return clean;
}

function cleanDevice(value, fallback, emptyValue) {
  if (typeof value !== 'string') return fallback;
  const clean = stripControl(value).trim();
  if (!clean) return emptyValue;
  if (clean.length > REPLAY_MAX_DEVICE) return fallback;
  return clean;
}

function cleanCaptureMode(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const clean = stripControl(value).trim().toLowerCase();
  return REPLAY_CAPTURE_MODES.includes(clean) ? clean : fallback;
}

function cleanBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeBase(base) {
  const source = base && typeof base === 'object' && !Array.isArray(base) ? base : {};
  const fallback = DEFAULT_REPLAY_SETTINGS;
  return {
    fps: pickNumber(source.fps, REPLAY_FPS, fallback.fps),
    resolution: pickNumber(source.resolution, REPLAY_RESOLUTIONS, fallback.resolution),
    durationSec: pickNumber(source.durationSec, REPLAY_DURATIONS, fallback.durationSec),
    outputDir: cleanOutputDir(source.outputDir, fallback.outputDir),
    audioOutput: cleanDevice(source.audioOutput, fallback.audioOutput, 'default'),
    audioInput: cleanDevice(source.audioInput, fallback.audioInput, 'none'),
    gameVolume: pickVolume(source.gameVolume, fallback.gameVolume),
    micVolume: pickVolume(source.micVolume, fallback.micVolume),
    hotkey: sanitizeReplayHotkey(source.hotkey, fallback.hotkey),
    captureMode: cleanCaptureMode(source.captureMode, fallback.captureMode),
    autoStart: cleanBoolean(source.autoStart, fallback.autoStart),
    recordWithoutAlbion: cleanBoolean(source.recordWithoutAlbion, fallback.recordWithoutAlbion)
  };
}

export function sanitizeReplaySettings(input, base = DEFAULT_REPLAY_SETTINGS) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const safeBase = normalizeBase(base);
  const next = copy(safeBase);
  if ('fps' in source) next.fps = pickNumber(source.fps, REPLAY_FPS, safeBase.fps);
  if ('resolution' in source) next.resolution = pickNumber(source.resolution, REPLAY_RESOLUTIONS, safeBase.resolution);
  if ('durationSec' in source) next.durationSec = pickNumber(source.durationSec, REPLAY_DURATIONS, safeBase.durationSec);
  if ('outputDir' in source) next.outputDir = cleanOutputDir(source.outputDir, safeBase.outputDir);
  if ('audioOutput' in source) next.audioOutput = cleanDevice(source.audioOutput, safeBase.audioOutput, 'default');
  if ('audioInput' in source) next.audioInput = cleanDevice(source.audioInput, safeBase.audioInput, 'none');
  if ('gameVolume' in source) next.gameVolume = pickVolume(source.gameVolume, safeBase.gameVolume);
  if ('micVolume' in source) next.micVolume = pickVolume(source.micVolume, safeBase.micVolume);
  if ('hotkey' in source) next.hotkey = sanitizeReplayHotkey(source.hotkey, safeBase.hotkey);
  if ('captureMode' in source) next.captureMode = cleanCaptureMode(source.captureMode, safeBase.captureMode);
  if ('autoStart' in source) next.autoStart = cleanBoolean(source.autoStart, safeBase.autoStart);
  if ('recordWithoutAlbion' in source) next.recordWithoutAlbion = cleanBoolean(source.recordWithoutAlbion, safeBase.recordWithoutAlbion);
  return next;
}

export function resolveOutputDir(settings = DEFAULT_REPLAY_SETTINGS, options = {}) {
  const raw = cleanOutputDir(settings && settings.outputDir, '');
  if (raw) return path.resolve(raw);
  const home = options.home || os.homedir();
  return path.join(home, 'Videos', 'AO Liana Replays');
}

export function createReplaySettings({ configPath = '', onSignal = () => {} } = {}) {
  let settings = copy(DEFAULT_REPLAY_SETTINGS);
  if (configPath) {
    try { settings = sanitizeReplaySettings(JSON.parse(readFileSync(configPath, 'utf8'))); } catch { }
  }
  const persist = () => {
    if (!configPath) return;
    const temp = configPath + '.' + process.pid + '.tmp';
    try {
      mkdirSync(path.dirname(configPath), { recursive: true });
      writeFileSync(temp, JSON.stringify(settings, null, 2));
      renameSync(temp, configPath);
    } catch {
      try { rmSync(temp, { force: true }); } catch { }
    }
  };
  return {
    get: () => copy(settings),
    update(patch = {}) {
      const clean = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
      settings = sanitizeReplaySettings(clean, settings);
      persist();
      const snapshot = copy(settings);
      try { onSignal(snapshot); } catch { }
      return snapshot;
    },
    get configPath() { return configPath; }
  };
}
