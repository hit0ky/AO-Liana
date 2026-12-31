import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import {
  createReplayService,
  parseByteRange,
  isSafeClipId,
  clipFilePath,
  ReplayError
} from '../src/replay-service.js';
import { DEFAULT_REPLAY_SETTINGS } from '../src/replay-settings.js';

class FakeHostProc extends EventEmitter {
  constructor(handler) {
    super();
    this.handler = handler;
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.requests = [];
    this.killed = false;
    this.stdinEnded = false;
    this.stdin = {
      write: chunk => {
        for (const line of String(chunk).split('\n')) {
          const text = line.trim();
          if (!text) continue;
          const request = JSON.parse(text);
          this.requests.push(request);
          if (this.handler) this.handler(request, this);
        }
        return true;
      },
      end: () => { this.stdinEnded = true; }
    };
  }
  reply(id, result) {
    this.stdout.write(JSON.stringify({ id, ok: true, result }) + '\n');
  }
  fail(id, error) {
    this.stdout.write(JSON.stringify({ id, ok: false, error }) + '\n');
  }
  line(text) {
    this.stdout.write(text + '\n');
  }
  kill() {
    this.killed = true;
  }
}

function engineState(overrides = {}) {
  return {
    running: false,
    status: 'idle',
    bufferReady: false,
    bufferSeconds: 0,
    windowFound: false,
    windowTitle: '',
    encoder: '',
    lastSaved: null,
    lastError: '',
    devices: {
      outputs: [{ id: 'default', name: 'Default Output', isDefault: true }],
      inputs: [{ id: 'mic-1', name: 'Microphone', isDefault: false }, { name: 'no id' }]
    },
    ...overrides
  };
}

function makeService(handler, options = {}) {
  const spawned = [];
  const spawnImpl = (cmd, args, spawnOptions) => {
    const proc = new FakeHostProc(handler);
    proc.cmd = cmd;
    proc.args = args;
    proc.options = spawnOptions;
    spawned.push(proc);
    return proc;
  };
  const service = createReplayService({
    helperPath: options.helperPath === undefined ? 'fake-replay-host.js' : options.helperPath,
    spawnImpl,
    configPath: options.configPath || '',
    failureBackoffMs: options.failureBackoffMs === undefined ? 10 : options.failureBackoffMs
  });
  return { service, spawned };
}

test('parseByteRange handles full, open, suffix and invalid ranges', () => {
  assert.deepEqual(parseByteRange(undefined, 100), { type: 'full' });
  assert.deepEqual(parseByteRange('', 100), { type: 'full' });
  assert.deepEqual(parseByteRange('items=0-1', 100), { type: 'full' });
  assert.deepEqual(parseByteRange('bytes=0-9', 100), { type: 'range', start: 0, end: 9 });
  assert.deepEqual(parseByteRange('bytes=10-', 100), { type: 'range', start: 10, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-20', 100), { type: 'range', start: 80, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-500', 100), { type: 'range', start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=50-500', 100), { type: 'range', start: 50, end: 99 });
  assert.deepEqual(parseByteRange('bytes=0-100', 100), { type: 'range', start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=0-', 100), { type: 'range', start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=0-1,5-6', 100), { type: 'range', start: 0, end: 1 });
  assert.deepEqual(parseByteRange('BYTES = 4-5', 100), { type: 'range', start: 4, end: 5 });
  assert.deepEqual(parseByteRange('bytes=100-', 100), { type: 'unsatisfiable' });
  assert.deepEqual(parseByteRange('bytes=50-10', 100), { type: 'unsatisfiable' });
  assert.deepEqual(parseByteRange('bytes=-0', 100), { type: 'unsatisfiable' });
  assert.deepEqual(parseByteRange('bytes=-', 100), { type: 'unsatisfiable' });
  assert.deepEqual(parseByteRange('bytes=abc', 100), { type: 'unsatisfiable' });
  assert.deepEqual(parseByteRange('bytes=0-9', 0), { type: 'unsatisfiable' });
});

test('clip identifiers are validated and paths stay inside the output folder', () => {
  assert.equal(isSafeClipId('clip-1'), true);
  assert.equal(isSafeClipId('a.b_c-2'), true);
  assert.equal(isSafeClipId(''), false);
  assert.equal(isSafeClipId('.'), false);
  assert.equal(isSafeClipId('..'), false);
  assert.equal(isSafeClipId('../evil'), false);
  assert.equal(isSafeClipId('..\\evil'), false);
  assert.equal(isSafeClipId('clip 1'), false);
  assert.equal(isSafeClipId('clip%2f1'), false);
  assert.equal(isSafeClipId('clip/1'), false);
  assert.equal(isSafeClipId('..%2Fevil'), false);
  assert.equal(isSafeClipId('x'.repeat(129)), false);
  assert.equal(isSafeClipId(42), false);

  const dir = path.join(os.tmpdir(), 'ao-liana-replay-path-test');
  assert.equal(clipFilePath(dir, 'clip-1'), path.join(path.resolve(dir), 'clip-1.mp4'));
  assert.equal(clipFilePath(dir, '../evil'), null);
  assert.equal(clipFilePath(dir, '..\\evil'), null);
  assert.equal(clipFilePath(dir, '..'), null);
  assert.equal(clipFilePath(dir, 'sub/clip'), null);
  assert.equal(clipFilePath(dir, ''), null);
});

test('replay service drives host protocol, persists settings and proxies state', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-service-'));
  try {
    const configPath = path.join(dir, 'replay.json');
    const outDir = path.join(dir, 'clips');
    const configureCalls = [];
    const saveCalls = [];
    let clip = null;
    let running = false;
    const handler = (req, proc) => {
      switch (req.method) {
        case 'state':
          proc.reply(req.id, engineState({ running, status: running ? 'running' : 'idle', bufferReady: running, bufferSeconds: running ? 60 : 0, windowFound: running, windowTitle: running ? 'Albion Online' : '', encoder: 'fake-h264', lastSaved: clip }));
          break;
        case 'configure':
          configureCalls.push(req.params);
          proc.line('{"event":"log","message":"configured"}');
          proc.line('plain stderr-ish garbage');
          proc.reply(req.id, engineState());
          break;
        case 'start':
          running = true;
          proc.reply(req.id, engineState({ running: true, status: 'running', bufferReady: true, bufferSeconds: 60, windowFound: true, windowTitle: 'Albion Online', encoder: 'fake-h264' }));
          break;
        case 'stop':
          running = false;
          proc.reply(req.id, engineState());
          break;
        case 'save':
          saveCalls.push(req.params);
          clip = { id: 'clip-1', fileName: 'clip-1.mp4', sizeBytes: 1120, createdAt: '2026-01-01T00:00:00.000Z', durationMs: 12500, width: 1280, height: 720, fps: 120, hasAudio: true };
          proc.line(JSON.stringify({ event: 'saved', clip }));
          proc.line('{"event":"unknown"}');
          proc.reply(req.id, { clip });
          break;
        case 'listClips':
          proc.reply(req.id, { clips: clip ? [clip, { id: '../bad', fileName: 'bad.mp4' }, { id: 'bad id' }, { nope: 1 }] : [] });
          break;
        case 'shutdown':
          proc.reply(req.id, {});
          break;
        default:
          proc.fail(req.id, 'unknown method');
      }
    };
    const { service, spawned } = makeService(handler, { configPath });
    assert.deepEqual(service.settings(), { ...DEFAULT_REPLAY_SETTINGS, outputDir: path.join(os.homedir(), 'Videos', 'AO Liana Replays') });

    const initial = await service.state();
    assert.equal(initial.available, true);
    assert.equal(initial.reason, '');
    assert.equal(initial.running, false);
    assert.equal(initial.status, 'idle');
    assert.equal(initial.bufferReady, false);
    assert.equal(initial.bufferSeconds, 0);
    assert.deepEqual(initial.devices, {
      outputs: [{ id: 'default', name: 'Default Output', isDefault: true }],
      inputs: [{ id: 'mic-1', name: 'Microphone', isDefault: false }]
    });
    assert.deepEqual(initial.clips, []);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].cmd, process.execPath);
    assert.deepEqual(spawned[0].args, ['fake-replay-host.js']);
    assert.equal(spawned[0].options.windowsHide, true);
    assert.deepEqual(spawned[0].options.stdio, ['pipe', 'pipe', 'pipe']);

    const configured = await service.updateSettings({ fps: 120, outputDir: outDir, hotkey: 'f3', gameVolume: 500 });
    assert.equal(configureCalls.length, 1);
    assert.deepEqual(configureCalls[0], configured.settings);
    assert.equal(configured.settings.fps, 120);
    assert.equal(configured.settings.hotkey, 'F3');
    assert.equal(configured.settings.gameVolume, 200);
    assert.equal(configured.settings.resolution, 720);
    assert.equal(configured.settings.outputDir, path.resolve(outDir));
    assert.equal(configured.settings.captureMode, 'window');
    assert.equal(configured.available, true);
    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored, {
      fps: 120,
      resolution: 720,
      durationSec: 60,
      outputDir: outDir,
      audioOutput: 'default',
      audioInput: 'none',
      gameVolume: 200,
      micVolume: 100,
      hotkey: 'F3',
      captureMode: 'window',
      autoStart: false,
      recordWithoutAlbion: false
    });

    const started = await service.start();
    assert.equal(started.running, true);
    assert.equal(started.status, 'running');
    assert.equal(started.bufferReady, true);
    assert.equal(started.bufferSeconds, 60);
    assert.equal(started.windowFound, true);
    assert.equal(started.windowTitle, 'Albion Online');
    assert.equal(started.encoder, 'fake-h264');
    assert.equal(configureCalls.length, 1);
    const methods = spawned[0].requests.map(request => request.method);
    assert.deepEqual(methods.slice(0, 4), ['state', 'listClips', 'configure', 'state']);
    assert.ok(methods.indexOf('start') > methods.indexOf('configure'));

    const saved = await service.saveClip(12.5);
    assert.deepEqual(saveCalls[0], { durationSec: 12.5 });
    assert.equal(saved.clip.id, 'clip-1');
    assert.equal(saved.clip.url, '/api/replay/clips/clip-1/file');
    assert.equal(saved.clip.sizeBytes, 1120);
    assert.equal(saved.state.running, true);
    assert.equal(saved.state.clips.length, 1);
    assert.equal(saved.state.clips[0].url, '/api/replay/clips/clip-1/file');
    assert.equal(saved.state.lastSaved.id, 'clip-1');

    await service.saveClip();
    assert.deepEqual(saveCalls[1], {});
    await assert.rejects(service.saveClip(0), error => error instanceof ReplayError && error.code === 'invalid_duration' && error.status === 400);
    await assert.rejects(service.saveClip('abc'), error => error.code === 'invalid_duration');
    assert.equal(saveCalls.length, 2);

    const listed = await service.listClips();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].url, '/api/replay/clips/clip-1/file');
    assert.deepEqual(await service.devices(), {
      outputs: [{ id: 'default', name: 'Default Output', isDefault: true }],
      inputs: [{ id: 'mic-1', name: 'Microphone', isDefault: false }]
    });

    const stopped = await service.stop();
    assert.equal(stopped.status, 'idle');

    service.destroy();
    assert.ok(spawned[0].requests.some(request => request.method === 'shutdown'));
    const afterDestroy = await service.state();
    assert.equal(afterDestroy.available, false);
    assert.equal(afterDestroy.reason, 'disposed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay service spawns executable helpers directly', async () => {
  const handler = (req, proc) => {
    if (req.method === 'state') proc.reply(req.id, engineState());
    else proc.reply(req.id, {});
  };
  const { service, spawned } = makeService(handler, { helperPath: 'C:\\fake\\replay-host.exe' });
  const state = await service.state();
  assert.equal(state.available, true);
  assert.equal(spawned[0].cmd, 'C:\\fake\\replay-host.exe');
  assert.deepEqual(spawned[0].args, []);
  service.destroy();
});

test('replay service maps engine errors to API error codes', async () => {
  const handler = (req, proc) => {
    switch (req.method) {
      case 'state':
        proc.reply(req.id, engineState());
        break;
      case 'configure':
        proc.reply(req.id, engineState());
        break;
      case 'save':
        proc.fail(req.id, 'not running');
        break;
      case 'trimClip':
        proc.fail(req.id, 'clip not found');
        break;
      case 'deleteClip':
        proc.fail(req.id, 'invalid id');
        break;
      case 'mergeClips':
        proc.fail(req.id, 'buffer is not ready');
        break;
      case 'chooseFolder':
        proc.fail(req.id, 'busy');
        break;
      case 'openFolder':
        proc.fail(req.id, 'boom');
        break;
      default:
        proc.fail(req.id, 'nope');
    }
  };
  const { service } = makeService(handler);
  try {
    await assert.rejects(service.saveClip(), error => error.code === 'not_running' && error.status === 409);
    await assert.rejects(service.trimClip('clip-1', { startSec: 0, endSec: 1 }), error => error.code === 'clip_not_found' && error.status === 404);
    await assert.rejects(service.deleteClip('clip-1'), error => error.code === 'invalid_request' && error.status === 400);
    await assert.rejects(service.mergeClips(['clip-1', 'clip-2']), error => error.code === 'buffer_not_ready' && error.status === 409);
    await assert.rejects(service.chooseFolder(), error => error.code === 'busy' && error.status === 409);
    await assert.rejects(service.openFolder(path.join(os.tmpdir(), 'ao-open-folder')), error => error.code === 'engine_error' && error.status === 500);
  } finally {
    service.destroy();
  }
});

test('replay service supports folder choosing and opening with validation', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-choose-'));
  try {
    const outputDir = path.join(dir, 'clips');
    const configPath = path.join(dir, 'replay.json');
    writeFileSync(configPath, JSON.stringify({ ...DEFAULT_REPLAY_SETTINGS, outputDir }));
    let mode = 'cancel';
    const openCalls = [];
    const chooseCalls = [];
    const handler = (req, proc) => {
      switch (req.method) {
        case 'state':
        case 'configure':
          proc.reply(req.id, engineState());
          break;
        case 'chooseFolder':
          chooseCalls.push(req.params);
          if (mode === 'cancel') proc.reply(req.id, { cancelled: true });
          else if (mode === 'empty') proc.reply(req.id, { path: '  ' });
          else proc.reply(req.id, { path: 'C:\\Picked Folder' });
          break;
        case 'openFolder':
          openCalls.push(req.params);
          proc.reply(req.id, {});
          break;
        default:
          proc.reply(req.id, {});
      }
    };
    const { service } = makeService(handler, { configPath });
    try {
      assert.deepEqual(await service.chooseFolder(), { cancelled: true });
      assert.equal(chooseCalls[0].current, path.resolve(outputDir));
      mode = 'empty';
      assert.deepEqual(await service.chooseFolder(), { cancelled: true });
      mode = 'path';
      assert.deepEqual(await service.chooseFolder(), { path: 'C:\\Picked Folder' });
      assert.equal(chooseCalls.length, 3);

      const absolute = path.join(os.tmpdir(), 'ao-replay-open');
      assert.deepEqual(await service.openFolder(absolute), { ok: true });
      assert.deepEqual(openCalls[0], { path: absolute });
      assert.deepEqual(await service.openFolder(), { ok: true });
      assert.equal(openCalls[1].path, path.resolve(outputDir));
      await assert.rejects(service.openFolder('relative\\folder'), error => error.code === 'invalid_path' && error.status === 400);
      await assert.rejects(service.openFolder(42), error => error.code === 'invalid_path' && error.status === 400);
      await assert.rejects(service.openFolder('bad<path'), error => error.code === 'invalid_path' && error.status === 400);
      assert.equal(openCalls.length, 2);
    } finally {
      service.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay service validates trim, merge and clip ids before calling the host', async () => {
  const requests = [];
  let lastClip = { id: 'clip-out', fileName: 'clip-out.mp4', sizeBytes: 10, createdAt: null, durationMs: 1000, width: 1280, height: 720, fps: 60, hasAudio: true };
  const handler = (req, proc) => {
    requests.push(req);
    switch (req.method) {
      case 'trimClip':
      case 'mergeClips':
        proc.reply(req.id, { clip: lastClip });
        break;
      case 'listClips':
        proc.reply(req.id, { clips: [lastClip] });
        break;
      default:
        proc.reply(req.id, {});
    }
  };
  const { service } = makeService(handler);
  try {
    await assert.rejects(service.trimClip('../evil', { startSec: 0, endSec: 1 }), error => error.code === 'invalid_id' && error.status === 400);
    await assert.rejects(service.trimClip('clip-1', { startSec: -1, endSec: 1 }), error => error.code === 'invalid_range' && error.status === 400);
    await assert.rejects(service.trimClip('clip-1', { startSec: 1, endSec: 1 }), error => error.code === 'invalid_range');
    await assert.rejects(service.trimClip('clip-1', { startSec: 2, endSec: 1 }), error => error.code === 'invalid_range');
    await assert.rejects(service.trimClip('clip-1', { startSec: 0 }), error => error.code === 'invalid_range');
    await assert.rejects(service.trimClip('clip-1', { startSec: 'a', endSec: 1 }), error => error.code === 'invalid_range');
    await assert.rejects(service.trimClip('clip-1', { startSec: 0, endSec: 1, audioCuts: 'nope' }), error => error.code === 'invalid_audio_cuts');
    await assert.rejects(service.trimClip('clip-1', { startSec: 0, endSec: 1, audioCuts: [{ startSec: 1, endSec: 1 }] }), error => error.code === 'invalid_audio_cuts');
    await assert.rejects(service.trimClip('clip-1', { startSec: 0, endSec: 1, audioCuts: [{ startSec: -1, endSec: 1 }] }), error => error.code === 'invalid_audio_cuts');
    await assert.rejects(service.trimClip('clip-1', { startSec: 0, endSec: 1, name: 42 }), error => error.code === 'invalid_name');
    await assert.rejects(service.mergeClips([], 'x'), error => error.code === 'invalid_ids' && error.status === 400);
    await assert.rejects(service.mergeClips('clip-1'), error => error.code === 'invalid_ids');
    await assert.rejects(service.mergeClips(['../evil']), error => error.code === 'invalid_id');
    await assert.rejects(service.mergeClips(Array.from({ length: 31 }, (_, index) => 'clip-' + index)), error => error.code === 'invalid_ids');
    await assert.rejects(service.deleteClip('../evil'), error => error.code === 'invalid_id');
    assert.equal(requests.length, 0);

    const trimmed = await service.trimClip('clip-1', {
      startSec: 0,
      endSec: 4,
      muteAudio: true,
      audioCuts: [{ startSec: 1, endSec: 2 }],
      name: '  my cut<>  '
    });
    assert.equal(trimmed.clip.url, '/api/replay/clips/clip-out/file');
    assert.equal(trimmed.clips.length, 1);
    const trimRequest = requests.find(request => request.method === 'trimClip');
    assert.deepEqual(trimRequest.params, {
      id: 'clip-1',
      startSec: 0,
      endSec: 4,
      muteAudio: true,
      audioCuts: [{ startSec: 1, endSec: 2 }],
      outputDir: service.settings().outputDir,
      name: 'my cut'
    });

    const merged = await service.mergeClips(['clip-1', 'clip-2'], 'joined');
    assert.equal(merged.clip.id, 'clip-out');
    const mergeRequest = requests.find(request => request.method === 'mergeClips');
    assert.deepEqual(mergeRequest.params, { ids: ['clip-1', 'clip-2'], outputDir: service.settings().outputDir, name: 'joined' });

    await service.trimClip('clip-1', { startSec: 0, endSec: 1 });
    const defaultTrim = requests.filter(request => request.method === 'trimClip')[1];
    assert.equal(defaultTrim.params.muteAudio, false);
    assert.deepEqual(defaultTrim.params.audioCuts, []);
    assert.equal('name' in defaultTrim.params, false);
  } finally {
    service.destroy();
  }
});

test('replay service reports missing host without crashing and retries after backoff', async () => {
  let attempts = 0;
  const spawnImpl = () => {
    attempts++;
    const proc = new FakeHostProc(null);
    queueMicrotask(() => {
      const error = new Error('spawn missing.exe ENOENT');
      error.code = 'ENOENT';
      proc.emit('error', error);
    });
    return proc;
  };
  const service = createReplayService({ helperPath: 'missing.exe', spawnImpl, failureBackoffMs: 20 });
  try {
    const state = await service.state();
    assert.equal(state.available, false);
    assert.equal(state.reason, 'host_missing');
    assert.match(state.lastError, /replay-host\.exe/);
    assert.equal(state.running, false);
    assert.equal(state.status, 'idle');
    assert.deepEqual(state.devices, { outputs: [], inputs: [] });
    assert.deepEqual(state.clips, []);
    assert.equal(attempts, 1);

    await assert.rejects(service.start(), error => error.code === 'host_missing' && error.status === 503);
    assert.equal(attempts, 1);
    await assert.rejects(service.devices(), error => error.code === 'host_missing' && error.status === 503);
    assert.equal(attempts, 1);

    await new Promise(resolve => setTimeout(resolve, 35));
    const retried = await service.state();
    assert.equal(retried.available, false);
    assert.equal(retried.reason, 'host_missing');
    assert.equal(attempts, 2);
  } finally {
    service.destroy();
  }

  const throwing = createReplayService({
    helperPath: 'missing.exe',
    spawnImpl: () => {
      const error = new Error('spawn ENOENT');
      error.code = 'ENOENT';
      throw error;
    }
  });
  const failed = await throwing.state();
  assert.equal(failed.available, false);
  assert.equal(failed.reason, 'host_missing');
});

test('replay service rejects pending calls and stops the host on destroy', async () => {
  let procRef = null;
  const handler = (req, proc) => {
    procRef = proc;
    if (req.method === 'state') proc.reply(req.id, engineState());
    else if (req.method === 'listClips') proc.reply(req.id, { clips: [] });
  };
  const { service } = makeService(handler);
  await service.state();
  const pendingStart = service.start();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(procRef.requests.some(request => request.method === 'configure'));
  service.destroy();
  await assert.rejects(pendingStart, error => error.code === 'disposed' && error.status === 503);
  assert.ok(procRef.requests.some(request => request.method === 'shutdown'));
  procRef.line(JSON.stringify({ id: 1, ok: true, result: {} }));
  procRef.line('garbage after destroy');
  const state = await service.state();
  assert.equal(state.available, false);
  assert.equal(state.reason, 'disposed');
});

test('replay service resolves clip files strictly inside the output folder', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-files-'));
  try {
    const outputDir = path.join(dir, 'clips');
    mkdirSync(outputDir, { recursive: true });
    const configPath = path.join(dir, 'replay.json');
    writeFileSync(configPath, JSON.stringify({ ...DEFAULT_REPLAY_SETTINGS, outputDir }));
    writeFileSync(path.join(outputDir, 'clip-1.mp4'), Buffer.alloc(123, 7));
    writeFileSync(path.join(dir, 'secret.mp4'), Buffer.alloc(10, 1));

    let spawns = 0;
    const service = createReplayService({
      helperPath: 'fake-replay-host.js',
      configPath,
      spawnImpl: () => { spawns++; throw new Error('should not spawn'); }
    });
    const file = service.clipFile('clip-1');
    assert.equal(file.file, path.join(path.resolve(outputDir), 'clip-1.mp4'));
    assert.equal(file.size, 123);
    assert.equal(file.name, 'clip-1.mp4');
    assert.throws(() => service.clipFile('../secret'), error => error.code === 'invalid_id' && error.status === 400);
    assert.throws(() => service.clipFile('..\\secret'), error => error.code === 'invalid_id' && error.status === 400);
    assert.throws(() => service.clipFile('..'), error => error.code === 'invalid_id' && error.status === 400);
    assert.throws(() => service.clipFile('sub/clip-1'), error => error.code === 'invalid_id' && error.status === 400);
    assert.throws(() => service.clipFile('missing'), error => error.code === 'clip_not_found' && error.status === 404);
    assert.equal(spawns, 0);
    service.destroy();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay service reconfigures host when capture mode or hotkey changes', async () => {
  const configureCalls = [];
  let failConfigure = false;
  const handler = (req, proc) => {
    switch (req.method) {
      case 'state':
        proc.reply(req.id, engineState());
        break;
      case 'configure':
        if (failConfigure) proc.fail(req.id, 'busy');
        else {
          configureCalls.push(req.params);
          proc.reply(req.id, engineState());
        }
        break;
      case 'start':
        proc.reply(req.id, engineState({ running: true, status: 'running', bufferReady: true, bufferSeconds: 60, windowFound: true, windowTitle: 'Albion Online' }));
        break;
      default:
        proc.reply(req.id, {});
    }
  };
  const { service } = makeService(handler);
  const first = await service.updateSettings({ hotkey: 'ctrl+shift+f10', captureMode: 'screen' });
  assert.equal(first.settings.hotkey, 'Ctrl+Shift+F10');
  assert.equal(first.settings.captureMode, 'screen');
  assert.equal(configureCalls.length, 1);
  assert.equal(configureCalls[0].hotkey, 'Ctrl+Shift+F10');
  assert.equal(configureCalls[0].captureMode, 'screen');
  await service.start();
  assert.equal(configureCalls.length, 1);

  failConfigure = true;
  const failed = await service.updateSettings({ captureMode: 'window' });
  assert.equal(failed.settings.captureMode, 'window');
  assert.equal(failed.settings.hotkey, 'Ctrl+Shift+F10');
  assert.equal(configureCalls.length, 1);
  failConfigure = false;
  await service.start();
  assert.equal(configureCalls.length, 2);
  assert.equal(configureCalls[1].captureMode, 'window');
  assert.equal(configureCalls[1].hotkey, 'Ctrl+Shift+F10');
  await service.start();
  assert.equal(configureCalls.length, 2);

  failConfigure = true;
  await service.updateSettings({ hotkey: 'alt+a' });
  failConfigure = false;
  await service.start();
  assert.equal(configureCalls.length, 3);
  assert.equal(configureCalls[2].hotkey, 'Alt+A');
  service.destroy();
});

test('replay service autoStart stays idle when disabled and starts recording when enabled', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-auto-'));
  try {
    const outputDir = path.join(dir, 'clips');
    const offConfig = path.join(dir, 'off.json');
    writeFileSync(offConfig, JSON.stringify({ ...DEFAULT_REPLAY_SETTINGS, outputDir }));

    let spawns = 0;
    const offService = createReplayService({
      helperPath: 'fake-replay-host.js',
      configPath: offConfig,
      spawnImpl: () => { spawns++; throw new Error('should not spawn'); }
    });
    assert.equal(await offService.autoStart(), null);
    assert.equal(spawns, 0);
    assert.equal(offService.settings().autoStart, false);

    const onConfig = path.join(dir, 'on.json');
    writeFileSync(onConfig, JSON.stringify({ ...DEFAULT_REPLAY_SETTINGS, outputDir, autoStart: true, recordWithoutAlbion: true }));
    const configureCalls = [];
    let running = false;
    const handler = (req, proc) => {
      switch (req.method) {
        case 'state':
          proc.reply(req.id, engineState({ running, status: running ? 'running' : 'idle', bufferReady: running, bufferSeconds: running ? 60 : 0, windowFound: running, windowTitle: running ? 'Albion Online' : '' }));
          break;
        case 'configure':
          configureCalls.push(req.params);
          proc.reply(req.id, engineState());
          break;
        case 'start':
          running = true;
          proc.reply(req.id, engineState({ running: true, status: 'running', bufferReady: true, bufferSeconds: 60, windowFound: true, windowTitle: 'Albion Online' }));
          break;
        case 'listClips':
          proc.reply(req.id, { clips: [] });
          break;
        default:
          proc.reply(req.id, {});
      }
    };
    const { service, spawned } = makeService(handler, { configPath: onConfig });
    try {
      const started = await service.autoStart();
      assert.equal(started.running, true);
      assert.equal(started.status, 'running');
      assert.equal(started.available, true);
      assert.equal(spawned.length, 1);
      assert.equal(configureCalls.length, 1);
      assert.equal(configureCalls[0].autoStart, true);
      assert.equal(configureCalls[0].recordWithoutAlbion, true);
      assert.ok(spawned[0].requests.some(request => request.method === 'start'));

      await service.updateSettings({ recordWithoutAlbion: false });
      assert.equal(configureCalls.length, 2);
      assert.equal(configureCalls[1].recordWithoutAlbion, false);
      assert.equal(configureCalls[1].autoStart, true);
      await service.stop();
      const restarted = await service.autoStart();
      assert.equal(configureCalls.length, 2);
      assert.equal(restarted.running, true);
      assert.equal(restarted.status, 'running');
    } finally {
      service.destroy();
    }

    const failing = createReplayService({
      helperPath: 'missing.exe',
      configPath: onConfig,
      spawnImpl: () => {
        const error = new Error('spawn ENOENT');
        error.code = 'ENOENT';
        throw error;
      },
      failureBackoffMs: 10
    });
    try {
      assert.equal(await failing.autoStart(), null);
      assert.match((await failing.state()).lastError, /replay-host\.exe/);
    } finally {
      failing.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
