import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReplaySettings, resolveOutputDir } from './replay-settings.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const CLIP_ID_PATTERN = /^[A-Za-z0-9._-]+$/;
const CLIP_ID_MAX = 128;
const MAX_NAME = 80;
const MAX_LINE_BUFFER = 1024 * 1024;
const MAX_STDERR_BUFFER = 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15000;
const STATE_TIMEOUT_MS = 15000;
const CONFIGURE_TIMEOUT_MS = 30000;
const START_TIMEOUT_MS = 30000;
const SAVE_TIMEOUT_MS = 60000;
const LIST_TIMEOUT_MS = 15000;
const TRIM_TIMEOUT_MS = 120000;
const MERGE_TIMEOUT_MS = 180000;
const CHOOSE_TIMEOUT_MS = 600000;
const DEFAULT_FAILURE_BACKOFF_MS = 5000;
const MAX_MERGE_IDS = 30;
const MAX_AUDIO_CUTS = 200;
const MAX_CLIP_MS = 86400;

export class ReplayError extends Error {
  constructor(code, message = '', status = 500) {
    super(message || code);
    this.name = 'ReplayError';
    this.code = code;
    this.status = status;
  }
}

export function isSafeClipId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= CLIP_ID_MAX && CLIP_ID_PATTERN.test(id) && id !== '.' && id !== '..';
}

export function clipFilePath(outputDir, id) {
  if (!isSafeClipId(id)) return null;
  const dir = path.resolve(outputDir);
  const file = path.resolve(dir, id + '.mp4');
  if (path.dirname(file) !== dir) return null;
  return file;
}

export function parseByteRange(header, size) {
  const total = Number.isFinite(size) && size > 0 ? Math.floor(size) : 0;
  if (typeof header !== 'string' || !header.trim()) return { type: 'full' };
  const match = header.trim().match(/^bytes\s*=\s*(.+)$/i);
  if (!match) return { type: 'full' };
  const spec = match[1].split(',')[0].trim();
  const parts = spec.match(/^(\d*)-(\d*)$/);
  if (!parts) return { type: 'unsatisfiable' };
  const [, rawStart, rawEnd] = parts;
  if (!rawStart && !rawEnd) return { type: 'unsatisfiable' };
  if (total <= 0) return { type: 'unsatisfiable' };
  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { type: 'unsatisfiable' };
    return { type: 'range', start: Math.max(0, total - suffix), end: total - 1 };
  }
  const start = Number(rawStart);
  if (!Number.isSafeInteger(start) || start >= total) return { type: 'unsatisfiable' };
  if (!rawEnd) return { type: 'range', start, end: total - 1 };
  const end = Number(rawEnd);
  if (!Number.isSafeInteger(end) || end < start) return { type: 'unsatisfiable' };
  return { type: 'range', start, end: Math.min(end, total - 1) };
}

const HOST_MESSAGES = {
  host_missing: 'Модуль откатов replay-host.exe не найден',
  host_failed: 'Не удалось запустить модуль откатов',
  host_exited: 'Модуль откатов завершил работу',
  host_timeout: 'Модуль откатов не отвечает',
  disposed: 'Служба откатов остановлена'
};

function hostMessage(code, detail = '') {
  const base = HOST_MESSAGES[code] || 'Модуль откатов недоступен';
  return detail ? base + ' (' + detail + ')' : base;
}

function engineError(message) {
  const text = String(message || '').trim();
  if (/not\s*running|not\s*started|isn'?t\s*running|stopped/i.test(text)) return new ReplayError('not_running', text || 'Запись не запущена', 409);
  if (/buffer/i.test(text) && /not|empty|warm|ready|prepar|fill/i.test(text)) return new ReplayError('buffer_not_ready', text || 'Буфер ещё не готов', 409);
  if (/not\s*found|missing|no\s+such|unknown|does\s+not\s+exist|not\s+exist/i.test(text)) return new ReplayError('clip_not_found', text || 'Клип не найден', 404);
  if (/busy|already/i.test(text)) return new ReplayError('busy', text || 'Модуль откатов занят', 409);
  if (/invalid|bad|range|argument|param/i.test(text)) return new ReplayError('invalid_request', text || 'Некорректный запрос', 400);
  return new ReplayError('engine_error', text || 'Ошибка модуля откатов', 500);
}

function normalizeDevice(device) {
  if (!device || typeof device !== 'object') return null;
  const id = typeof device.id === 'string' ? device.id.trim() : '';
  if (!id) return null;
  const name = typeof device.name === 'string' && device.name.trim() ? device.name.trim() : id;
  return { id, name, isDefault: device.isDefault === true };
}

function normalizeDevices(list) {
  if (!Array.isArray(list)) return [];
  return list.map(normalizeDevice).filter(Boolean);
}

function normalizeEngineState(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const statusValue = typeof source.status === 'string' ? source.status : '';
  const status = ['idle', 'starting', 'running', 'stopping', 'error'].includes(statusValue) ? statusValue : (source.running === true ? 'running' : 'idle');
  const bufferSeconds = Number(source.bufferSeconds);
  const lastSaved = source.lastSaved && typeof source.lastSaved === 'object' ? source.lastSaved : null;
  return {
    running: source.running === true,
    status,
    bufferReady: source.bufferReady === true,
    bufferSeconds: Number.isFinite(bufferSeconds) && bufferSeconds > 0 ? bufferSeconds : 0,
    windowFound: source.windowFound === true,
    windowTitle: typeof source.windowTitle === 'string' ? source.windowTitle : '',
    encoder: typeof source.encoder === 'string' ? source.encoder : '',
    lastSaved,
    lastError: typeof source.lastError === 'string' ? source.lastError : '',
    devices: {
      outputs: normalizeDevices(source.devices && source.devices.outputs),
      inputs: normalizeDevices(source.devices && source.devices.inputs)
    }
  };
}

function normalizeClip(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!isSafeClipId(id)) return null;
  const sizeBytes = Number(raw.sizeBytes);
  const durationMs = Number(raw.durationMs);
  const width = Number(raw.width);
  const height = Number(raw.height);
  const fps = Number(raw.fps);
  return {
    id,
    fileName: typeof raw.fileName === 'string' && raw.fileName ? raw.fileName : id + '.mp4',
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? Math.round(sizeBytes) : 0,
    createdAt: raw.createdAt !== undefined ? raw.createdAt : null,
    durationMs: Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : 0,
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : 0,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : 0,
    fps: Number.isFinite(fps) && fps > 0 ? Math.round(fps) : 0,
    hasAudio: raw.hasAudio === true
  };
}

function decorateClip(clip) {
  return { ...clip, url: '/api/replay/clips/' + encodeURIComponent(clip.id) + '/file' };
}

function cleanClipName(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ReplayError('invalid_name', 'Некорректное имя клипа', 400);
  const clean = value.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '').trim();
  if (clean.length > MAX_NAME) return clean.slice(0, MAX_NAME);
  return clean;
}

function normalizeAudioCuts(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ReplayError('invalid_audio_cuts', 'Некорректные вырезки звука', 400);
  if (value.length > MAX_AUDIO_CUTS) throw new ReplayError('invalid_audio_cuts', 'Слишком много вырезок звука', 400);
  return value.map(item => {
    if (!item || typeof item !== 'object') throw new ReplayError('invalid_audio_cuts', 'Некорректные вырезки звука', 400);
    const startSec = Number(item.startSec);
    const endSec = Number(item.endSec);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec || endSec > MAX_CLIP_MS) {
      throw new ReplayError('invalid_audio_cuts', 'Некорректные вырезки звука', 400);
    }
    return { startSec, endSec };
  });
}

function requireClipId(id) {
  if (!isSafeClipId(id)) throw new ReplayError('invalid_id', 'Некорректный идентификатор клипа', 400);
  return id;
}

export function createReplayService({
  rootDir = root,
  helperPath = process.env.AO_LIANA_REPLAY_HOST || '',
  configPath = '',
  spawnImpl = spawn,
  failureBackoffMs = DEFAULT_FAILURE_BACKOFF_MS
} = {}) {
  const settingsStore = createReplaySettings({ configPath });
  const devHelper = path.join(rootDir, 'desktop', 'replay-host.exe');
  let child = null;
  let spawnPromise = null;
  let disposed = false;
  let failureReason = '';
  let failureUntil = 0;
  let stdoutBuffer = '';
  let stderrBuffer = '';
  let sequence = 0;
  let configuredKey = '';
  let lastError = '';
  const pending = new Map();

  function helper() {
    if (helperPath) return helperPath;
    try {
      readFileSync(devHelper);
      return devHelper;
    } catch {
      return path.join(rootDir, 'replay-host.exe');
    }
  }

  function effectiveSettings() {
    const raw = settingsStore.get();
    return { ...raw, outputDir: resolveOutputDir(raw) };
  }

  function settingsSignature(settings) {
    return JSON.stringify([
      settings.fps,
      settings.resolution,
      settings.durationSec,
      settings.outputDir,
      settings.audioOutput,
      settings.audioInput,
      settings.gameVolume,
      settings.micVolume,
      settings.hotkey,
      settings.captureMode,
      settings.autoStart === true,
      settings.recordWithoutAlbion === true
    ]);
  }

  function markFailure(code, detail = '') {
    failureReason = code || 'host_unavailable';
    failureUntil = Date.now() + Math.max(0, failureBackoffMs);
    lastError = hostMessage(failureReason, detail);
  }

  function rejectPending(code) {
    const error = new ReplayError(code, hostMessage(code), 503);
    for (const entry of pending.values()) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.reject(error);
    }
    pending.clear();
  }

  function handleLine(line) {
    let message;
    try { message = JSON.parse(line); } catch {
      console.log('AO-REPLAY:' + line.slice(0, 300));
      return;
    }
    if (!message || typeof message !== 'object') return;
    const hasId = message.id !== undefined && message.id !== null;
    if (hasId && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (entry.timer) clearTimeout(entry.timer);
      if (message.ok === true) {
        const result = message.result && typeof message.result === 'object' ? message.result : {};
        entry.resolve(result);
      } else {
        entry.reject(engineError(message.error || message.message || ''));
      }
      return;
    }
    if (message.event) return;
  }

  function consumeStdout(proc, chunk) {
    if (child !== proc) return;
    stdoutBuffer += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    if (stdoutBuffer.length > MAX_LINE_BUFFER) stdoutBuffer = stdoutBuffer.slice(-Math.floor(MAX_LINE_BUFFER / 2));
    let newline;
    while ((newline = stdoutBuffer.indexOf('\n')) >= 0) {
      const line = stdoutBuffer.slice(0, newline).replace(/\r$/, '').trim();
      stdoutBuffer = stdoutBuffer.slice(newline + 1);
      if (line) handleLine(line);
    }
  }

  function consumeStderr(proc, chunk) {
    if (child !== proc) return;
    stderrBuffer += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    let newline;
    while ((newline = stderrBuffer.indexOf('\n')) >= 0) {
      const line = stderrBuffer.slice(0, newline).trim();
      stderrBuffer = stderrBuffer.slice(newline + 1);
      if (line) console.error('AO-REPLAY-HOST: ' + line.slice(0, 400));
    }
    if (stderrBuffer.length > MAX_STDERR_BUFFER) stderrBuffer = stderrBuffer.slice(-Math.floor(MAX_STDERR_BUFFER / 2));
  }

  function onHostGone(proc, code, detail = '') {
    if (child !== proc) return;
    child = null;
    stdoutBuffer = '';
    stderrBuffer = '';
    configuredKey = '';
    rejectPending(code);
    markFailure(code);
    if (detail) console.error('AO-REPLAY-HOST: ' + detail);
  }

  function attachHost(proc) {
    child = proc;
    lastError = '';
    failureReason = '';
    failureUntil = 0;
    configuredKey = '';
    stdoutBuffer = '';
    stderrBuffer = '';
    proc.stdout?.on('data', chunk => consumeStdout(proc, chunk));
    proc.stderr?.on('data', chunk => consumeStderr(proc, chunk));
    proc.on('error', error => {
      const code = error && error.code === 'ENOENT' ? 'host_missing' : 'host_failed';
      onHostGone(proc, code, error && error.message ? error.message : '');
    });
    proc.on('close', () => onHostGone(proc, 'host_exited'));
  }

  function launch(target) {
    const options = { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] };
    if (/\.(?:c?js|mjs)$/i.test(target)) return spawnImpl(process.execPath, [target], options);
    return spawnImpl(target, [], options);
  }

  function spawnHost() {
    return new Promise((resolve, reject) => {
      let proc;
      try {
        proc = launch(helper());
      } catch (error) {
        const code = error && error.code === 'ENOENT' ? 'host_missing' : 'host_failed';
        markFailure(code);
        reject(new ReplayError(code, hostMessage(code, error && error.message ? error.message : ''), 503));
        return;
      }
      if (!proc) {
        markFailure('host_failed');
        reject(new ReplayError('host_failed', hostMessage('host_failed'), 503));
        return;
      }
      let settled = false;
      const fail = (code, detail = '') => {
        if (settled) return;
        settled = true;
        markFailure(code);
        try { proc.kill?.(); } catch { }
        reject(new ReplayError(code, hostMessage(code, detail), 503));
      };
      const ready = () => {
        if (settled) return;
        settled = true;
        attachHost(proc);
        resolve(proc);
      };
      proc.once('error', error => {
        if (settled) return;
        const code = error && error.code === 'ENOENT' ? 'host_missing' : 'host_failed';
        fail(code, error && error.message ? error.message : '');
      });
      proc.once('close', () => {
        if (settled) return;
        fail('host_exited');
      });
      if (spawnImpl !== spawn) ready();
      else proc.once('spawn', ready);
    });
  }

  async function ensureHost() {
    if (disposed) throw new ReplayError('disposed', hostMessage('disposed'), 503);
    if (child) return child;
    if (spawnPromise) return spawnPromise;
    if (Date.now() < failureUntil) throw new ReplayError(failureReason || 'host_unavailable', hostMessage(failureReason || 'host_unavailable'), 503);
    spawnPromise = spawnHost().finally(() => { spawnPromise = null; });
    return spawnPromise;
  }

  async function call(method, params = {}, options = {}) {
    const timeoutMs = options.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : options.timeoutMs;
    const proc = await ensureHost();
    if (!proc || child !== proc) {
      const code = failureReason || 'host_unavailable';
      throw new ReplayError(code, hostMessage(code), 503);
    }
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      let timer = null;
      const entry = { resolve, reject, timer: null };
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (!pending.has(id)) return;
          pending.delete(id);
          reject(new ReplayError('host_timeout', hostMessage('host_timeout'), 503));
        }, timeoutMs);
        timer.unref?.();
      }
      entry.timer = timer;
      pending.set(id, entry);
      try {
        proc.stdin.write(JSON.stringify({ id, method, params }) + '\n');
      } catch (error) {
        pending.delete(id);
        if (timer) clearTimeout(timer);
        reject(new ReplayError('host_unavailable', hostMessage('host_unavailable', error && error.message ? error.message : ''), 503));
      }
    });
  }

  async function fetchClips() {
    const outputDir = effectiveSettings().outputDir;
    const result = await call('listClips', { outputDir }, { timeoutMs: LIST_TIMEOUT_MS });
    const list = Array.isArray(result.clips) ? result.clips : [];
    return list.map(normalizeClip).filter(Boolean).map(decorateClip);
  }

  async function safeClips() {
    try { return await fetchClips(); } catch { return []; }
  }

  async function state() {
    const settings = effectiveSettings();
    const base = {
      settings,
      available: false,
      reason: '',
      running: false,
      status: 'idle',
      bufferReady: false,
      bufferSeconds: 0,
      windowFound: false,
      windowTitle: '',
      encoder: '',
      lastSaved: null,
      lastError: '',
      devices: { outputs: [], inputs: [] },
      clips: []
    };
    if (disposed) return { ...base, reason: 'disposed', lastError: hostMessage('disposed') };
    let engine;
    try {
      engine = await call('state', {}, { timeoutMs: STATE_TIMEOUT_MS });
    } catch (error) {
      const code = error instanceof ReplayError ? error.code : 'host_unavailable';
      if (code.startsWith('host_') || code === 'disposed') {
        return { ...base, reason: code, lastError: lastError || hostMessage(code) };
      }
      return { ...base, available: true, status: 'error', lastError: error && error.message ? error.message : code };
    }
    const normalized = normalizeEngineState(engine);
    const clips = await safeClips();
    return {
      settings,
      available: true,
      reason: '',
      running: normalized.running,
      status: normalized.status,
      bufferReady: normalized.bufferReady,
      bufferSeconds: normalized.bufferSeconds,
      windowFound: normalized.windowFound,
      windowTitle: normalized.windowTitle,
      encoder: normalized.encoder,
      lastSaved: normalized.lastSaved,
      lastError: normalized.lastError || lastError,
      devices: normalized.devices,
      clips
    };
  }

  async function devices() {
    const engine = await call('state', {}, { timeoutMs: STATE_TIMEOUT_MS });
    const normalized = normalizeEngineState(engine);
    return normalized.devices;
  }

  async function updateSettings(patch = {}) {
    settingsStore.update(patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {});
    const next = effectiveSettings();
    try {
      await call('configure', next, { timeoutMs: CONFIGURE_TIMEOUT_MS });
      configuredKey = settingsSignature(next);
      lastError = '';
      try { mkdirSync(next.outputDir, { recursive: true }); } catch { }
    } catch (error) {
      if (!(error instanceof ReplayError)) lastError = error && error.message ? error.message : String(error);
      else if (!error.code.startsWith('host_')) lastError = error.message || error.code;
    }
    return state();
  }

  async function start() {
    const settings = effectiveSettings();
    const key = settingsSignature(settings);
    if (configuredKey !== key) {
      await call('configure', settings, { timeoutMs: CONFIGURE_TIMEOUT_MS });
      configuredKey = key;
    }
    try { mkdirSync(settings.outputDir, { recursive: true }); } catch { }
    await call('start', {}, { timeoutMs: START_TIMEOUT_MS });
    lastError = '';
    return state();
  }

  async function stop() {
    await call('stop', {}, { timeoutMs: START_TIMEOUT_MS });
    return state();
  }

  async function autoStart() {
    if (effectiveSettings().autoStart !== true) return null;
    try {
      return await start();
    } catch (error) {
      lastError = error && error.message ? error.message : String(error);
      return null;
    }
  }

  async function saveClip(durationSec) {
    const params = {};
    if (durationSec !== undefined && durationSec !== null && durationSec !== '') {
      const value = Number(durationSec);
      if (!Number.isFinite(value) || value <= 0 || value > MAX_CLIP_MS) {
        throw new ReplayError('invalid_duration', 'Некорректная длительность клипа', 400);
      }
      params.durationSec = Math.round(value * 1000) / 1000;
    }
    const result = await call('save', params, { timeoutMs: SAVE_TIMEOUT_MS });
    const clip = normalizeClip(result.clip);
    if (!clip) throw new ReplayError('engine_error', 'Модуль откатов не вернул клип', 500);
    const decorated = decorateClip(clip);
    const snapshot = await state();
    return { clip: decorated, state: snapshot };
  }

  async function listClips() {
    return fetchClips();
  }

  async function deleteClip(id) {
    requireClipId(id);
    const outputDir = effectiveSettings().outputDir;
    await call('deleteClip', { id, outputDir }, { timeoutMs: LIST_TIMEOUT_MS });
    return { clips: await fetchClips() };
  }

  async function trimClip(id, payload = {}) {
    requireClipId(id);
    const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    const startSec = Number(body.startSec);
    const endSec = Number(body.endSec);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) throw new ReplayError('invalid_range', 'Некорректный диапазон обрезки', 400);
    if (startSec < 0 || endSec <= startSec || endSec > MAX_CLIP_MS) throw new ReplayError('invalid_range', 'Некорректный диапазон обрезки', 400);
    const audioCuts = normalizeAudioCuts(body.audioCuts);
    const params = {
      id,
      startSec,
      endSec,
      muteAudio: body.muteAudio === true,
      audioCuts,
      outputDir: effectiveSettings().outputDir
    };
    const name = cleanClipName(body.name);
    if (name) params.name = name;
    const result = await call('trimClip', params, { timeoutMs: TRIM_TIMEOUT_MS });
    const clip = normalizeClip(result.clip);
    if (!clip) throw new ReplayError('engine_error', 'Модуль откатов не вернул клип', 500);
    return { clip: decorateClip(clip), clips: await fetchClips() };
  }

  async function mergeClips(ids, name) {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_MERGE_IDS) {
      throw new ReplayError('invalid_ids', 'Нужно выбрать от 1 до ' + MAX_MERGE_IDS + ' клипов', 400);
    }
    for (const id of ids) requireClipId(id);
    const params = { ids: [...ids], outputDir: effectiveSettings().outputDir };
    const cleanName = cleanClipName(name);
    if (cleanName) params.name = cleanName;
    const result = await call('mergeClips', params, { timeoutMs: MERGE_TIMEOUT_MS });
    const clip = normalizeClip(result.clip);
    if (!clip) throw new ReplayError('engine_error', 'Модуль откатов не вернул клип', 500);
    return { clip: decorateClip(clip), clips: await fetchClips() };
  }

  async function chooseFolder() {
    const current = effectiveSettings().outputDir;
    const result = await call('chooseFolder', { current }, { timeoutMs: CHOOSE_TIMEOUT_MS });
    if (result && result.cancelled === true) return { cancelled: true };
    const chosen = typeof result?.path === 'string' ? result.path.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
    if (!chosen) return { cancelled: true };
    return { path: chosen };
  }

  async function openFolder(targetPath) {
    let target = '';
    if (targetPath !== undefined && targetPath !== null && targetPath !== '') {
      if (typeof targetPath !== 'string') throw new ReplayError('invalid_path', 'Некорректный путь', 400);
      const clean = targetPath.replace(/[\u0000-\u001f\u007f]/g, '').trim();
      if (!clean || clean.length > 400 || /[<>"|?*]/.test(clean) || !path.isAbsolute(clean)) throw new ReplayError('invalid_path', 'Некорректный путь', 400);
      target = clean;
    } else {
      target = effectiveSettings().outputDir;
      try { mkdirSync(target, { recursive: true }); } catch { }
    }
    await call('openFolder', { path: target }, { timeoutMs: LIST_TIMEOUT_MS });
    return { ok: true };
  }

  function clipFile(id) {
    if (!isSafeClipId(id)) throw new ReplayError('invalid_id', 'Некорректный идентификатор клипа', 400);
    const file = clipFilePath(effectiveSettings().outputDir, id);
    if (!file) throw new ReplayError('invalid_id', 'Некорректный идентификатор клипа', 400);
    let info;
    try { info = statSync(file); } catch { throw new ReplayError('clip_not_found', 'Клип не найден', 404); }
    if (!info.isFile()) throw new ReplayError('clip_not_found', 'Клип не найден', 404);
    return { file, size: info.size, name: id + '.mp4' };
  }

  function destroy() {
    disposed = true;
    const proc = child;
    child = null;
    stdoutBuffer = '';
    stderrBuffer = '';
    rejectPending('disposed');
    if (proc) {
      try { proc.stdin?.write(JSON.stringify({ id: ++sequence, method: 'shutdown', params: {} }) + '\n'); } catch { }
      try { proc.stdin?.end(); } catch { }
      const timer = setTimeout(() => { try { proc.kill?.(); } catch { } }, 800);
      timer.unref?.();
    }
  }

  return {
    state,
    devices,
    updateSettings,
    start,
    stop,
    autoStart,
    saveClip,
    listClips,
    deleteClip,
    trimClip,
    mergeClips,
    chooseFolder,
    openFolder,
    clipFile,
    destroy,
    settings: () => effectiveSettings(),
    get helperPath() { return helper(); }
  };
}
