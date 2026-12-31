import { appendFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';

const CLIP_DATA = Buffer.from('AO-LIANA-REPLAY-CLIP-DATA-'.repeat(40));
const devices = {
  outputs: [
    { id: 'default', name: 'Default Output', isDefault: true },
    { id: 'speakers', name: 'Speakers', isDefault: false }
  ],
  inputs: [
    { id: 'mic-1', name: 'Microphone', isDefault: false }
  ]
};
const configured = {
  fps: 60,
  resolution: 720,
  durationSec: 60,
  outputDir: '',
  audioOutput: 'default',
  audioInput: 'none',
  gameVolume: 100,
  micVolume: 100,
  hotkey: 'F10',
  captureMode: 'window'
};
const engine = { running: false, status: 'idle', bufferReady: false, bufferSeconds: 0, windowFound: false, windowTitle: '', encoder: 'fake-h264', lastSaved: null, lastError: '' };
const meta = new Map();
const logPath = process.env.FAKE_REPLAY_LOG || '';
let counter = 0;

function log(entry) {
  if (!logPath) return;
  try { appendFileSync(logPath, JSON.stringify(entry) + '\n'); } catch { }
}
function send(payload) {
  process.stdout.write(JSON.stringify(payload) + '\n');
}
function statePayload() {
  return { ...engine, devices };
}
function clipIds(dir) {
  try { return readdirSync(dir).filter(name => name.toLowerCase().endsWith('.mp4')); } catch { return []; }
}
function clipFromFile(dir, fileName) {
  const id = fileName.replace(/\.mp4$/i, '');
  const file = path.join(dir, fileName);
  const stored = meta.get(id);
  const sizeBytes = statSync(file).size;
  if (stored) return { ...stored, sizeBytes };
  return { id, fileName, sizeBytes, createdAt: new Date().toISOString(), durationMs: 1000, width: 1280, height: 720, fps: configured.fps, hasAudio: true };
}
function uniqueId(base) {
  const dir = configured.outputDir;
  let cleaned = String(base || '').replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.+$/, '').slice(0, 60);
  if (!cleaned || cleaned === '.' || cleaned === '..') cleaned = 'clip-' + (++counter);
  let candidate = cleaned;
  let n = 2;
  while (existsSync(path.join(dir, candidate + '.mp4'))) { candidate = cleaned + '-' + n++; }
  return candidate;
}
function createClip(id, patch = {}) {
  const dir = configured.outputDir;
  mkdirSync(dir, { recursive: true });
  const fileName = id + '.mp4';
  writeFileSync(path.join(dir, fileName), CLIP_DATA);
  const clip = {
    id,
    fileName,
    sizeBytes: CLIP_DATA.length,
    createdAt: new Date().toISOString(),
    durationMs: patch.durationMs ?? 1000,
    width: patch.width ?? Math.round(configured.resolution * 16 / 9),
    height: patch.height ?? configured.resolution,
    fps: patch.fps ?? configured.fps,
    hasAudio: patch.hasAudio ?? true
  };
  meta.set(id, clip);
  return clip;
}
function findClip(id) {
  const dir = configured.outputDir;
  const file = path.join(dir, id + '.mp4');
  if (!existsSync(file)) return null;
  return clipFromFile(dir, id + '.mp4');
}

function handle(method, params) {
  switch (method) {
    case 'state':
      return { result: statePayload() };
    case 'configure': {
      for (const key of Object.keys(configured)) {
        if (params && params[key] !== undefined) configured[key] = params[key];
      }
      if (configured.outputDir) mkdirSync(configured.outputDir, { recursive: true });
      send({ event: 'log', message: 'configured' });
      return { result: statePayload() };
    }
    case 'start': {
      if (!configured.outputDir) return { error: 'output directory is not configured' };
      mkdirSync(configured.outputDir, { recursive: true });
      engine.running = true;
      engine.status = 'running';
      engine.bufferReady = true;
      engine.bufferSeconds = configured.durationSec;
      engine.windowFound = true;
      engine.windowTitle = 'Albion Online';
      engine.lastError = '';
      send({ event: 'started' });
      return { result: statePayload() };
    }
    case 'stop':
      engine.running = false;
      engine.status = 'idle';
      engine.bufferReady = false;
      engine.bufferSeconds = 0;
      engine.windowFound = false;
      engine.windowTitle = '';
      return { result: statePayload() };
    case 'save': {
      if (!engine.running) return { error: 'not running' };
      if (!engine.bufferReady) return { error: 'buffer is not ready yet' };
      const durationSec = Number(params?.durationSec ?? configured.durationSec);
      const clip = createClip('clip-' + (++counter), { durationMs: Math.round(durationSec * 1000) });
      engine.lastSaved = clip;
      send({ event: 'saved', clip });
      return { result: { clip } };
    }
    case 'listClips': {
      const dir = params?.outputDir || configured.outputDir;
      const clips = clipIds(dir).map(name => clipFromFile(dir, name));
      return { result: { clips } };
    }
    case 'deleteClip': {
      const id = params?.id;
      if (typeof id !== 'string' || !id) return { error: 'invalid id' };
      const dir = params?.outputDir || configured.outputDir;
      const file = path.join(dir, id + '.mp4');
      if (!existsSync(file)) return { error: 'clip not found' };
      unlinkSync(file);
      meta.delete(id);
      return { result: {} };
    }
    case 'trimClip': {
      const id = params?.id;
      const original = typeof id === 'string' ? findClip(id) : null;
      if (!original) return { error: 'clip not found' };
      const startSec = Number(params?.startSec);
      const endSec = Number(params?.endSec);
      if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec) return { error: 'invalid range' };
      if (startSec > original.durationMs / 1000 || endSec > original.durationMs / 1000 + 0.001) return { error: 'range exceeds clip duration' };
      const cuts = Array.isArray(params?.audioCuts) ? params.audioCuts : [];
      for (const cut of cuts) {
        const a = Number(cut?.startSec);
        const b = Number(cut?.endSec);
        if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a || b > original.durationMs / 1000) return { error: 'invalid audio cut' };
      }
      const newId = params?.name ? uniqueId(params.name) : 'trim-' + (++counter);
      const clip = createClip(newId, {
        durationMs: Math.round((endSec - startSec) * 1000),
        width: original.width,
        height: original.height,
        fps: original.fps,
        hasAudio: params?.muteAudio === true ? false : original.hasAudio
      });
      return { result: { clip } };
    }
    case 'mergeClips': {
      const ids = Array.isArray(params?.ids) ? params.ids : [];
      if (!ids.length) return { error: 'invalid ids' };
      const clips = [];
      for (const id of ids) {
        const clip = typeof id === 'string' ? findClip(id) : null;
        if (!clip) return { error: 'clip not found: ' + id };
        clips.push(clip);
      }
      const newId = params?.name ? uniqueId(params.name) : 'merge-' + (++counter);
      const first = clips[0];
      const clip = createClip(newId, {
        durationMs: clips.reduce((sum, item) => sum + item.durationMs, 0),
        width: first.width,
        height: first.height,
        fps: first.fps,
        hasAudio: clips.some(item => item.hasAudio)
      });
      return { result: { clip } };
    }
    case 'chooseFolder': {
      if (process.env.FAKE_REPLAY_CHOOSE === 'cancel') return { result: { cancelled: true } };
      const base = configured.outputDir || process.cwd();
      return { result: { path: path.join(base, 'picked-folder') } };
    }
    case 'openFolder':
      return { result: {} };
    case 'shutdown':
      return { shutdown: true };
    default:
      return { error: 'unknown method: ' + method };
  }
}

process.stderr.write('fake replay host started\n');
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', line => {
  const text = line.trim();
  if (!text) return;
  let request;
  try { request = JSON.parse(text); } catch { return; }
  if (!request || typeof request !== 'object' || request.id === undefined) return;
  const { id, method, params } = request;
  log({ method, params });
  let outcome;
  try { outcome = handle(method, params || {}); }
  catch (error) { outcome = { error: error && error.message ? error.message : 'fake host failure' }; }
  if (outcome && outcome.error) {
    send({ id, ok: false, error: String(outcome.error) });
    return;
  }
  send({ id, ok: true, result: outcome && outcome.result ? outcome.result : {} });
  if (outcome && outcome.shutdown) setImmediate(() => process.exit(0));
});
rl.on('close', () => process.exit(0));
process.stdin.on('end', () => process.exit(0));
