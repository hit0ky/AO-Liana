import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = path.join(root, 'tests', 'fixtures', 'fake-replay-host.js');
const CONTENT = Buffer.from('AO-LIANA-REPLAY-CLIP-DATA-'.repeat(40));
const DEFAULT_OUTPUT_DIR = path.join(os.homedir(), 'Videos', 'AO Liana Replays');

async function startServer(env) {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += String(chunk); });
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 10000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      child.stdout.on('data', () => {
        const match = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      });
    });
    return { child, address, output: () => stdout, errors: () => stderr };
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise(resolve => {
    child.once('exit', resolve);
    child.kill();
  });
}

function readLog(logPath) {
  try {
    return readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
  } catch {
    return [];
  }
}

async function waitForLog(logPath, predicate, timeout = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const entries = readLog(logPath);
    if (predicate(entries)) return entries;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  return readLog(logPath);
}

test('replay API exposes state, settings, recording and clip management through the host', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-api-'));
  const outDir = path.join(dir, 'clips');
  const secretFile = path.join(dir, 'secret.mp4');
  writeFileSync(secretFile, Buffer.from('secret'));
  const configPath = path.join(dir, 'replay.json');
  const logPath = path.join(dir, 'host.log');
  let server = null;
  try {
    server = await startServer({
      AO_LIANA_REPLAY_CONFIG: configPath,
      AO_LIANA_REPLAY_HOST: fixture,
      FAKE_REPLAY_LOG: logPath
    });
    const address = server.address;
    const post = (url, body, headers = {}) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const initial = await fetch(address + '/api/replay/state');
    assert.equal(initial.status, 200);
    const initialState = await initial.json();
    assert.equal(initialState.available, true);
    assert.equal(initialState.reason, '');
    assert.equal(initialState.running, false);
    assert.equal(initialState.status, 'idle');
    assert.equal(initialState.bufferReady, false);
    assert.equal(initialState.bufferSeconds, 0);
    assert.equal(initialState.windowFound, false);
    assert.equal(initialState.windowTitle, '');
    assert.equal(initialState.lastSaved, null);
    assert.equal(initialState.lastError, '');
    assert.deepEqual(initialState.devices, {
      outputs: [
        { id: 'default', name: 'Default Output', isDefault: true },
        { id: 'speakers', name: 'Speakers', isDefault: false }
      ],
      inputs: [
        { id: 'mic-1', name: 'Microphone', isDefault: false }
      ]
    });
    assert.deepEqual(initialState.clips, []);
    assert.deepEqual(initialState.settings, {
      fps: 60,
      resolution: 720,
      durationSec: 60,
      outputDir: DEFAULT_OUTPUT_DIR,
      audioOutput: 'default',
      audioInput: 'none',
      gameVolume: 100,
      micVolume: 100,
      hotkey: 'F10',
      captureMode: 'window',
      autoStart: false,
      recordWithoutAlbion: false
    });
    assert.equal(existsSync(configPath), false);

    const devicesResponse = await fetch(address + '/api/replay/devices');
    assert.equal(devicesResponse.status, 200);
    assert.deepEqual(await devicesResponse.json(), initialState.devices);

    assert.equal((await post('/api/replay/settings', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/replay/settings', { fps: 30 }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('/api/replay/settings', '{oops')).status, 400);

    const settingsResponse = await post('/api/replay/settings', {
      fps: 120,
      hotkey: 'ctrl+shift+f5',
      gameVolume: 999,
      resolution: 999,
      outputDir: outDir,
      captureMode: 'screen',
      unknownField: 'ignored'
    });
    assert.equal(settingsResponse.status, 200);
    const configured = await settingsResponse.json();
    assert.equal(configured.available, true);
    assert.deepEqual(configured.settings, {
      fps: 120,
      resolution: 720,
      durationSec: 60,
      outputDir: path.resolve(outDir),
      audioOutput: 'default',
      audioInput: 'none',
      gameVolume: 200,
      micVolume: 100,
      hotkey: 'Ctrl+Shift+F5',
      captureMode: 'screen',
      autoStart: false,
      recordWithoutAlbion: false
    });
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
      hotkey: 'Ctrl+Shift+F5',
      captureMode: 'screen',
      autoStart: false,
      recordWithoutAlbion: false
    });
    let log = await waitForLog(logPath, entries => entries.some(entry => entry.method === 'configure'));
    const configureEntries = log.filter(entry => entry.method === 'configure');
    assert.equal(configureEntries.length, 1);
    assert.deepEqual(configureEntries[0].params, configured.settings);

    const arrayBody = await post('/api/replay/settings', '[]');
    assert.equal(arrayBody.status, 200);
    assert.deepEqual((await arrayBody.json()).settings, configured.settings);
    log = await waitForLog(logPath, entries => entries.filter(entry => entry.method === 'configure').length === 2);
    const reconfigured = log.filter(entry => entry.method === 'configure');
    assert.deepEqual(reconfigured[1].params, configured.settings);

    const startResponse = await post('/api/replay/start', {});
    assert.equal(startResponse.status, 200);
    const started = await startResponse.json();
    assert.equal(started.running, true);
    assert.equal(started.status, 'running');
    assert.equal(started.bufferReady, true);
    assert.equal(started.bufferSeconds, 60);
    assert.equal(started.windowFound, true);
    assert.equal(started.windowTitle, 'Albion Online');
    assert.equal(started.encoder, 'fake-h264');
    assert.deepEqual(started.settings, configured.settings);
    log = readLog(logPath);
    assert.equal(log.filter(entry => entry.method === 'configure').length, 2);
    const methods = log.map(entry => entry.method);
    assert.ok(methods.lastIndexOf('start') > methods.lastIndexOf('configure'));

    const saveResponse = await post('/api/replay/save', {});
    assert.equal(saveResponse.status, 200);
    const saved = await saveResponse.json();
    assert.equal(saved.ok, true);
    const clip1 = saved.clip;
    assert.equal(clip1.fileName, clip1.id + '.mp4');
    assert.equal(clip1.url, '/api/replay/clips/' + encodeURIComponent(clip1.id) + '/file');
    assert.equal(clip1.sizeBytes, CONTENT.length);
    assert.equal(clip1.width, 1280);
    assert.equal(clip1.height, 720);
    assert.equal(clip1.fps, 120);
    assert.equal(clip1.durationMs, 60000);
    assert.equal(clip1.hasAudio, true);
    assert.equal(typeof clip1.createdAt, 'string');
    assert.equal(saved.state.running, true);
    assert.equal(saved.state.clips.length, 1);
    assert.equal(saved.state.clips[0].url, clip1.url);

    const saveTimed = await (await post('/api/replay/save', { durationSec: 15 })).json();
    assert.equal(saveTimed.ok, true);
    const clip2 = saveTimed.clip;
    assert.notEqual(clip2.id, clip1.id);
    assert.equal(clip2.durationMs, 15000);
    log = await waitForLog(logPath, entries => entries.filter(entry => entry.method === 'save').length === 2);
    const saveEntries = log.filter(entry => entry.method === 'save');
    assert.deepEqual(saveEntries[0].params, {});
    assert.deepEqual(saveEntries[1].params, { durationSec: 15 });

    for (const bad of [{ durationSec: -5 }, { durationSec: 0 }, { durationSec: 'abc' }]) {
      const response = await post('/api/replay/save', bad);
      assert.equal(response.status, 400);
      const body = await response.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'invalid_duration');
      assert.equal(typeof body.message, 'string');
    }
    assert.equal(readLog(logPath).filter(entry => entry.method === 'save').length, 2);

    const clipsResponse = await fetch(address + '/api/replay/clips');
    assert.equal(clipsResponse.status, 200);
    const clipsBody = await clipsResponse.json();
    assert.deepEqual(clipsBody.clips.map(clip => clip.id).sort(), [clip1.id, clip2.id].sort());
    assert.ok(clipsBody.clips.every(clip => clip.url === '/api/replay/clips/' + encodeURIComponent(clip.id) + '/file'));

    const full = await fetch(address + clip1.url);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('content-type'), 'video/mp4');
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.equal(full.headers.get('content-length'), String(CONTENT.length));
    assert.equal(full.headers.get('content-range'), null);
    assert.equal(full.headers.get('cache-control'), 'no-store');
    assert.ok(Buffer.from(await full.arrayBuffer()).equals(CONTENT));

    const ranged = (range, method = 'GET') => fetch(address + clip1.url, { method, headers: { Range: range } });
    const first = await ranged('bytes=0-9');
    assert.equal(first.status, 206);
    assert.equal(first.headers.get('content-type'), 'video/mp4');
    assert.equal(first.headers.get('accept-ranges'), 'bytes');
    assert.equal(first.headers.get('content-range'), 'bytes 0-9/' + CONTENT.length);
    assert.equal(first.headers.get('content-length'), '10');
    assert.ok(Buffer.from(await first.arrayBuffer()).equals(CONTENT.subarray(0, 10)));

    const open = await ranged('bytes=10-');
    assert.equal(open.status, 206);
    assert.equal(open.headers.get('content-range'), 'bytes 10-' + (CONTENT.length - 1) + '/' + CONTENT.length);
    assert.equal(open.headers.get('content-length'), String(CONTENT.length - 10));
    assert.ok(Buffer.from(await open.arrayBuffer()).equals(CONTENT.subarray(10)));

    const suffix = await ranged('bytes=-20');
    assert.equal(suffix.status, 206);
    assert.equal(suffix.headers.get('content-range'), 'bytes ' + (CONTENT.length - 20) + '-' + (CONTENT.length - 1) + '/' + CONTENT.length);
    assert.equal(suffix.headers.get('content-length'), '20');
    assert.ok(Buffer.from(await suffix.arrayBuffer()).equals(CONTENT.subarray(CONTENT.length - 20)));

    const single = await ranged('bytes=0-0');
    assert.equal(single.status, 206);
    assert.equal(single.headers.get('content-range'), 'bytes 0-0/' + CONTENT.length);
    assert.equal(single.headers.get('content-length'), '1');
    assert.ok(Buffer.from(await single.arrayBuffer()).equals(CONTENT.subarray(0, 1)));

    const clamped = await ranged('bytes=1000-99999');
    assert.equal(clamped.status, 206);
    assert.equal(clamped.headers.get('content-range'), 'bytes 1000-' + (CONTENT.length - 1) + '/' + CONTENT.length);
    assert.equal(clamped.headers.get('content-length'), String(CONTENT.length - 1000));
    assert.ok(Buffer.from(await clamped.arrayBuffer()).equals(CONTENT.subarray(1000)));

    for (const badRange of ['bytes=5000-', 'bytes=50-10', 'bytes=abc', 'bytes=-']) {
      const response = await ranged(badRange);
      assert.equal(response.status, 416, 'range ' + badRange);
      assert.equal(response.headers.get('content-range'), 'bytes */' + CONTENT.length);
      const body = await response.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'range_not_satisfiable');
    }

    const head = await fetch(address + clip1.url, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-type'), 'video/mp4');
    assert.equal(head.headers.get('accept-ranges'), 'bytes');
    assert.equal(head.headers.get('content-length'), String(CONTENT.length));
    assert.equal(await head.text(), '');

    const headRange = await fetch(address + clip1.url, { method: 'HEAD', headers: { Range: 'bytes=0-9' } });
    assert.equal(headRange.status, 206);
    assert.equal(headRange.headers.get('content-range'), 'bytes 0-9/' + CONTENT.length);
    assert.equal(headRange.headers.get('content-length'), '10');
    assert.equal(await headRange.text(), '');

    const traversal = await fetch(address + '/api/replay/clips/..%2Fsecret/file');
    assert.equal(traversal.status, 400);
    assert.equal((await traversal.json()).error, 'invalid_id');
    const traversalBackslash = await fetch(address + '/api/replay/clips/%2e%2e%2fsecret/file');
    assert.equal(traversalBackslash.status, 400);
    assert.equal((await traversalBackslash.json()).error, 'invalid_id');
    const traversalWin = await fetch(address + '/api/replay/clips/..%5csecret/file');
    assert.equal(traversalWin.status, 400);
    assert.equal((await traversalWin.json()).error, 'invalid_id');
    const traversalDot = await fetch(address + '/api/replay/clips/%2e%2e/file');
    assert.equal(traversalDot.status, 404);
    assert.equal((await traversalDot.json()).error, 'not_found');
    const missingFile = await fetch(address + '/api/replay/clips/missing-clip/file');
    assert.equal(missingFile.status, 404);
    const missingBody = await missingFile.json();
    assert.equal(missingBody.ok, false);
    assert.equal(missingBody.error, 'clip_not_found');

    const trimResponse = await post('/api/replay/clips/' + encodeURIComponent(clip1.id) + '/trim', {
      startSec: 0,
      endSec: 4,
      muteAudio: true,
      audioCuts: [{ startSec: 1, endSec: 2 }],
      name: 'cut'
    });
    assert.equal(trimResponse.status, 200);
    const trimmed = await trimResponse.json();
    assert.equal(trimmed.ok, true);
    assert.equal(trimmed.clip.id, 'cut');
    assert.equal(trimmed.clip.durationMs, 4000);
    assert.equal(trimmed.clip.hasAudio, false);
    assert.equal(trimmed.clip.url, '/api/replay/clips/cut/file');
    assert.equal(trimmed.clips.length, 3);
    assert.ok(trimmed.clips.some(clip => clip.id === 'cut'));
    log = await waitForLog(logPath, entries => entries.some(entry => entry.method === 'trimClip'));
    assert.deepEqual(log.find(entry => entry.method === 'trimClip').params, {
      id: clip1.id,
      startSec: 0,
      endSec: 4,
      muteAudio: true,
      audioCuts: [{ startSec: 1, endSec: 2 }],
      outputDir: path.resolve(outDir),
      name: 'cut'
    });

    for (const badTrim of [
      { startSec: 0 },
      { startSec: 2, endSec: 2 },
      { startSec: -1, endSec: 2 },
      { startSec: 0, endSec: 1, audioCuts: [{ startSec: 2, endSec: 1 }] },
      { startSec: 0, endSec: 1, audioCuts: 'bad' }
    ]) {
      const response = await post('/api/replay/clips/' + encodeURIComponent(clip1.id) + '/trim', badTrim);
      assert.equal(response.status, 400, JSON.stringify(badTrim));
      const body = await response.json();
      assert.equal(body.ok, false);
    }
    const badTrimId = await post('/api/replay/clips/bad%2Fid/trim', { startSec: 0, endSec: 1 });
    assert.equal(badTrimId.status, 400);
    assert.equal((await badTrimId.json()).error, 'invalid_id');
    const missingTrim = await post('/api/replay/clips/nope/trim', { startSec: 0, endSec: 1 });
    assert.equal(missingTrim.status, 404);
    assert.equal((await missingTrim.json()).error, 'clip_not_found');
    const exceededTrim = await post('/api/replay/clips/' + encodeURIComponent(clip1.id) + '/trim', { startSec: 70, endSec: 80 });
    assert.equal(exceededTrim.status, 400);
    assert.equal((await exceededTrim.json()).error, 'invalid_request');

    const mergeResponse = await post('/api/replay/clips/merge', { ids: [clip1.id, clip2.id], name: 'joined' });
    assert.equal(mergeResponse.status, 200);
    const merged = await mergeResponse.json();
    assert.equal(merged.ok, true);
    assert.equal(merged.clip.id, 'joined');
    assert.equal(merged.clip.durationMs, 75000);
    assert.equal(merged.clip.url, '/api/replay/clips/joined/file');
    assert.equal(merged.clips.length, 4);
    log = await waitForLog(logPath, entries => entries.some(entry => entry.method === 'mergeClips'));
    assert.deepEqual(log.find(entry => entry.method === 'mergeClips').params, {
      ids: [clip1.id, clip2.id],
      outputDir: path.resolve(outDir),
      name: 'joined'
    });

    for (const badMerge of [{}, { ids: [] }, { ids: 'clip-1' }, { ids: ['../evil'] }, { ids: Array.from({ length: 31 }, (_, index) => 'clip-' + index) }]) {
      const response = await post('/api/replay/clips/merge', badMerge);
      assert.equal(response.status, 400, JSON.stringify(badMerge).slice(0, 80));
      assert.equal((await response.json()).ok, false);
    }
    const missingMerge = await post('/api/replay/clips/merge', { ids: [clip1.id, 'missing'] });
    assert.equal(missingMerge.status, 404);
    assert.equal((await missingMerge.json()).error, 'clip_not_found');

    const singleMerge = await (await post('/api/replay/clips/merge', { ids: [clip1.id], name: 'single' })).json();
    assert.equal(singleMerge.ok, true);
    assert.equal(singleMerge.clip.id, 'single');
    assert.equal(singleMerge.clips.length, 5);

    const choose = await post('/api/replay/choose-folder', {});
    assert.equal(choose.status, 200);
    assert.deepEqual(await choose.json(), { path: path.join(path.resolve(outDir), 'picked-folder') });
    log = await waitForLog(logPath, entries => entries.some(entry => entry.method === 'chooseFolder'));
    assert.deepEqual(log.find(entry => entry.method === 'chooseFolder').params, { current: path.resolve(outDir) });

    const openResponse = await post('/api/replay/open-folder', { path: outDir });
    assert.equal(openResponse.status, 200);
    assert.deepEqual(await openResponse.json(), { ok: true });
    const openDefault = await post('/api/replay/open-folder', {});
    assert.equal(openDefault.status, 200);
    assert.deepEqual(await openDefault.json(), { ok: true });
    log = await waitForLog(logPath, entries => entries.filter(entry => entry.method === 'openFolder').length === 2);
    assert.deepEqual(log.filter(entry => entry.method === 'openFolder').map(entry => entry.params), [
      { path: outDir },
      { path: path.resolve(outDir) }
    ]);
    const badOpen = await post('/api/replay/open-folder', { path: 'relative-folder' });
    assert.equal(badOpen.status, 400);
    assert.equal((await badOpen.json()).error, 'invalid_path');
    const badOpenType = await post('/api/replay/open-folder', { path: 42 });
    assert.equal(badOpenType.status, 400);

    const deleted = await fetch(address + '/api/replay/clips/single', { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    const deletedBody = await deleted.json();
    assert.equal(deletedBody.ok, true);
    assert.equal(deletedBody.clips.length, 4);
    assert.equal(deletedBody.clips.some(clip => clip.id === 'single'), false);
    assert.equal((await fetch(address + '/api/replay/clips/single/file')).status, 404);
    const deletedAgain = await fetch(address + '/api/replay/clips/single', { method: 'DELETE' });
    assert.equal(deletedAgain.status, 404);
    assert.equal((await deletedAgain.json()).error, 'clip_not_found');
    const badDelete = await fetch(address + '/api/replay/clips/bad%2Fid', { method: 'DELETE' });
    assert.equal(badDelete.status, 400);
    assert.equal((await badDelete.json()).error, 'invalid_id');

    const stopResponse = await post('/api/replay/stop', {});
    assert.equal(stopResponse.status, 200);
    const stopped = await stopResponse.json();
    assert.equal(stopped.running, false);
    assert.equal(stopped.status, 'idle');

    assert.equal((await fetch(address + '/api/replay/unknown')).status, 404);
    assert.equal((await post('/api/replay/unknown', {})).status, 404);
    assert.equal((await post('/api/replay/state', {})).status, 404);
    assert.equal((await fetch(address + '/api/replay/state', { method: 'PUT' })).status, 405);
    const home = await fetch(address);
    assert.equal(home.status, 200);
    const capture = await fetch(address + '/api/capture/state');
    assert.equal(capture.status, 200);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay API stays healthy when the replay host is missing', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-missing-'));
  const outDir = path.join(dir, 'clips');
  const configPath = path.join(dir, 'replay.json');
  writeFileSync(configPath, '{broken');
  let server = null;
  try {
    server = await startServer({
      AO_LIANA_REPLAY_CONFIG: configPath,
      AO_LIANA_REPLAY_HOST: path.join(root, '__missing_replay_host__.exe')
    });
    const address = server.address;
    const post = (url, body) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    const stateResponse = await fetch(address + '/api/replay/state');
    assert.equal(stateResponse.status, 200);
    const state = await stateResponse.json();
    assert.equal(state.available, false);
    assert.equal(state.reason, 'host_missing');
    assert.match(state.lastError, /replay-host\.exe/);
    assert.equal(state.running, false);
    assert.equal(state.status, 'idle');
    assert.equal(state.bufferReady, false);
    assert.equal(state.bufferSeconds, 0);
    assert.equal(state.windowFound, false);
    assert.equal(state.windowTitle, '');
    assert.equal(state.encoder, '');
    assert.equal(state.lastSaved, null);
    assert.deepEqual(state.devices, { outputs: [], inputs: [] });
    assert.deepEqual(state.clips, []);
    assert.deepEqual(state.settings, {
      fps: 60,
      resolution: 720,
      durationSec: 60,
      outputDir: DEFAULT_OUTPUT_DIR,
      audioOutput: 'default',
      audioInput: 'none',
      gameVolume: 100,
      micVolume: 100,
      hotkey: 'F10',
      captureMode: 'window',
      autoStart: false,
      recordWithoutAlbion: false
    });

    const devices = await fetch(address + '/api/replay/devices');
    assert.equal(devices.status, 503);
    const devicesBody = await devices.json();
    assert.equal(devicesBody.ok, false);
    assert.equal(devicesBody.error, 'host_missing');
    assert.equal(typeof devicesBody.message, 'string');

    const start = await post('/api/replay/start', {});
    assert.equal(start.status, 503);
    assert.equal((await start.json()).error, 'host_missing');
    const save = await post('/api/replay/save', {});
    assert.equal(save.status, 503);
    assert.equal((await save.json()).error, 'host_missing');
    const clips = await fetch(address + '/api/replay/clips');
    assert.equal(clips.status, 503);
    assert.equal((await clips.json()).error, 'host_missing');
    const remove = await fetch(address + '/api/replay/clips/abc', { method: 'DELETE' });
    assert.equal(remove.status, 503);
    const file = await fetch(address + '/api/replay/clips/abc/file');
    assert.equal(file.status, 404);
    assert.equal((await file.json()).error, 'clip_not_found');
    const choose = await post('/api/replay/choose-folder', {});
    assert.equal(choose.status, 503);

    const saved = await post('/api/replay/settings', { fps: 30, outputDir: outDir, hotkey: 'alt+f2', captureMode: 'screen' });
    assert.equal(saved.status, 200);
    const savedState = await saved.json();
    assert.equal(savedState.available, false);
    assert.equal(savedState.reason, 'host_missing');
    assert.equal(savedState.settings.fps, 30);
    assert.equal(savedState.settings.hotkey, 'Alt+F2');
    assert.equal(savedState.settings.captureMode, 'screen');
    assert.equal(savedState.settings.outputDir, path.resolve(outDir));
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), {
      fps: 30,
      resolution: 720,
      durationSec: 60,
      outputDir: outDir,
      audioOutput: 'default',
      audioInput: 'none',
      gameVolume: 100,
      micVolume: 100,
      hotkey: 'Alt+F2',
      captureMode: 'screen',
      autoStart: false,
      recordWithoutAlbion: false
    });

    const again = await (await fetch(address + '/api/replay/state')).json();
    assert.equal(again.available, false);
    assert.equal(again.settings.fps, 30);
    assert.equal((await fetch(address)).status, 200);
    assert.equal((await fetch(address + '/api/capture/state')).status, 200);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay API forwards cancelled folder selection and reloads persisted settings', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-cancel-'));
  const outDir = path.join(dir, 'clips');
  const configPath = path.join(dir, 'replay.json');
  writeFileSync(configPath, JSON.stringify({
    fps: 30,
    resolution: 1080,
    durationSec: 180,
    outputDir: outDir,
    audioOutput: 'speakers',
    audioInput: 'mic-1',
    gameVolume: 75,
    micVolume: 25,
    hotkey: 'Ctrl+F7',
    captureMode: 'screen'
  }));
  let server = null;
  try {
    server = await startServer({
      AO_LIANA_REPLAY_CONFIG: configPath,
      AO_LIANA_REPLAY_HOST: fixture,
      FAKE_REPLAY_CHOOSE: 'cancel'
    });
    const initial = await (await fetch(server.address + '/api/replay/state')).json();
    assert.equal(initial.available, true);
    assert.equal(initial.settings.fps, 30);
    assert.equal(initial.settings.resolution, 1080);
    assert.equal(initial.settings.durationSec, 180);
    assert.equal(initial.settings.outputDir, path.resolve(outDir));
    assert.equal(initial.settings.audioOutput, 'speakers');
    assert.equal(initial.settings.audioInput, 'mic-1');
    assert.equal(initial.settings.gameVolume, 75);
    assert.equal(initial.settings.micVolume, 25);
    assert.equal(initial.settings.hotkey, 'Ctrl+F7');
    assert.equal(initial.settings.captureMode, 'screen');

    const choose = await fetch(server.address + '/api/replay/choose-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(choose.status, 200);
    assert.deepEqual(await choose.json(), { cancelled: true });
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay API starts recording on launch only when autoStart is enabled', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-autostart-'));
  const outDir = path.join(dir, 'clips');
  let server = null;
  try {
    const idleConfig = path.join(dir, 'idle.json');
    const idleLog = path.join(dir, 'idle.log');
    writeFileSync(idleConfig, JSON.stringify({ fps: 60, outputDir: outDir }));
    server = await startServer({
      AO_LIANA_REPLAY_CONFIG: idleConfig,
      AO_LIANA_REPLAY_HOST: fixture,
      FAKE_REPLAY_LOG: idleLog
    });
    const idleState = await (await fetch(server.address + '/api/replay/state')).json();
    assert.equal(idleState.running, false);
    assert.equal(idleState.status, 'idle');
    assert.equal(idleState.settings.autoStart, false);
    assert.equal(readLog(idleLog).some(entry => entry.method === 'start' || entry.method === 'configure'), false);
    await stopServer(server.child);
    server = null;

    const autoConfig = path.join(dir, 'auto.json');
    const autoLog = path.join(dir, 'auto.log');
    writeFileSync(autoConfig, JSON.stringify({ fps: 60, outputDir: outDir, autoStart: true, recordWithoutAlbion: true }));
    server = await startServer({
      AO_LIANA_REPLAY_CONFIG: autoConfig,
      AO_LIANA_REPLAY_HOST: fixture,
      FAKE_REPLAY_LOG: autoLog
    });
    const log = await waitForLog(autoLog, entries => entries.some(entry => entry.method === 'start'));
    assert.ok(log.some(entry => entry.method === 'configure'));
    assert.equal(log.find(entry => entry.method === 'configure').params.autoStart, true);
    assert.equal(log.find(entry => entry.method === 'configure').params.recordWithoutAlbion, true);
    assert.ok(log.some(entry => entry.method === 'start'));
    const state = await (await fetch(server.address + '/api/replay/state')).json();
    assert.equal(state.running, true);
    assert.equal(state.status, 'running');
    assert.equal(state.settings.autoStart, true);
    assert.equal(state.settings.recordWithoutAlbion, true);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});
