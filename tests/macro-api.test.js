import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 5000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      const onData = chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      };
      child.stdout.on('data', onData);
      if (stdout.match(/http:\/\/127\.0\.0\.1:\d+/)) onData('');
    });
    return { child, address, output: () => stdout };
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

async function waitFor(predicate, timeout = 3000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  return false;
}

function lastMacroSignal(output) {
  const matches = [...output.matchAll(/AO-DESKTOP:macros=([A-Za-z0-9+/=]+)/g)];
  if (!matches.length) return null;
  return JSON.parse(Buffer.from(matches[matches.length - 1][1], 'base64').toString('utf8'));
}

test('macro API serves config, validates requests, emits host signals and persists', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-macro-api-'));
  const configPath = path.join(dir, 'nested', 'macros.json');
  let server = null;
  try {
    server = await startServer({ AO_LIANA_MACRO_CONFIG: configPath });
    const address = server.address;
    assert.ok(await waitFor(() => Boolean(lastMacroSignal(server.output()))));
    const defaults = {
      version: 1,
      spammer: { enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 },
      rotations: [],
      clicker: { enabled: false, recordKey: 'F8', playKey: 'F9', delayMs: 300, repeats: 1, clicks: [], presets: [], activePresetId: '' }
    };
    assert.deepEqual(lastMacroSignal(server.output()), defaults);

    const script = await fetch(address + '/macro-view.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /text\/javascript/);
    assert.match(await script.text(), /export function normalizeMacros/);
    assert.equal((await fetch(address + '/macro-settings.js')).status, 404);

    assert.deepEqual(await (await fetch(address + '/api/desktop/macros')).json(), defaults);

    const post = (body, headers = {}) => fetch(address + '/api/desktop/macros', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

    const spammerResponse = await post({
      spammer: { enabled: true, key: 'E', trigger: 'space', mode: 'toggle', intervalMs: 9999 }
    });
    assert.equal(spammerResponse.status, 200);
    const spammer = await spammerResponse.json();
    assert.deepEqual(spammer, {
      version: 1,
      spammer: { enabled: true, key: 'Q', trigger: 'Space', mode: 'toggle', intervalMs: 1000 },
      rotations: [],
      clicker: defaults.clicker
    });
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), spammer);
    assert.ok(await waitFor(() => {
      const signal = lastMacroSignal(server.output());
      return signal && signal.spammer.enabled === true && signal.spammer.trigger === 'Space';
    }));

    const rotationResponse = await post({
      rotations: [{
        id: 'r1', name: 'Burst <test>', trigger: 'F4', mode: 'press', enabled: true,
        steps: [{ key: 'q', delayMs: 30 }, { key: 'Space', delayMs: 99999 }]
      }]
    });
    const withRotation = await rotationResponse.json();
    assert.equal(withRotation.spammer.enabled, true);
    assert.equal(withRotation.rotations.length, 1);
    assert.equal(withRotation.rotations[0].name, 'Burst <test>');
    assert.equal(withRotation.rotations[0].trigger, 'F4');
    assert.equal(withRotation.rotations[0].steps[0].delayMs, 30);
    assert.equal(withRotation.rotations[0].steps[1].delayMs, 5000);
    assert.ok(await waitFor(() => {
      const signal = lastMacroSignal(server.output());
      return signal && signal.rotations.length === 1 && signal.rotations[0].name === 'Burst <test>';
    }));

    const partial = await (await post({ spammer: { enabled: false } })).json();
    assert.equal(partial.spammer.enabled, false);
    assert.equal(partial.spammer.trigger, 'Space');
    assert.equal(partial.spammer.mode, 'toggle');
    assert.equal(partial.spammer.intervalMs, 1000);
    assert.equal(partial.rotations.length, 1);

    const arrayBody = await post('[]');
    assert.equal(arrayBody.status, 200);
    assert.deepEqual(await arrayBody.json(), partial);

    assert.equal((await fetch(address + '/api/desktop/macros', { method: 'PUT' })).status, 405);
    assert.equal((await fetch(address + '/api/desktop/macro-unknown')).status, 404);
    assert.equal((await post({}, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post({ spammer: { enabled: true } }, { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post('{oops')).status, 400);
    assert.equal(lastMacroSignal(server.output()).spammer.enabled, false);

    await stopServer(server.child);
    server = null;

    server = await startServer({ AO_LIANA_MACRO_CONFIG: configPath });
    const restored = await (await fetch(server.address + '/api/desktop/macros')).json();
    assert.deepEqual(restored, partial);
    assert.ok(await waitFor(() => Boolean(lastMacroSignal(server.output()))));
    assert.deepEqual(lastMacroSignal(server.output()), partial);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('macro API tracks clicker recording state and accepts recorded clicks', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-macro-rec-'));
  const configPath = path.join(dir, 'macros.json');
  let server = null;
  try {
    server = await startServer({ AO_LIANA_MACRO_CONFIG: configPath });
    const address = server.address;
    assert.ok(await waitFor(() => Boolean(lastMacroSignal(server.output()))));
    const post = (route, body) => fetch(address + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const getJson = async route => (await fetch(address + route)).json();
    const hasMacroCommand = cmd => new RegExp('AO-MACRO:' + cmd + '(\\r?\\n|$)').test(server.output());

    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: false, count: 0 });

    const start = await post('/api/desktop/macros/command', { cmd: 'start-record' });
    assert.equal(start.status, 200);
    assert.deepEqual(await start.json(), { ok: true, recording: { recording: true, count: 0 } });
    assert.ok(await waitFor(() => hasMacroCommand('start-record')));
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: true, count: 0 });

    const stop = await post('/api/desktop/macros/command', { cmd: 'stop-record' });
    assert.equal(stop.status, 200);
    assert.deepEqual(await stop.json(), { ok: true, recording: { recording: false, count: 0 } });
    assert.ok(await waitFor(() => hasMacroCommand('stop-record')));
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: false, count: 0 });

    for (const cmd of ['play', 'stop']) {
      const response = await post('/api/desktop/macros/command', { cmd });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true, recording: { recording: false, count: 0 } });
      assert.ok(await waitFor(() => hasMacroCommand(cmd)));
    }

    const unknown = await post('/api/desktop/macros/command', { cmd: 'bad-cmd' });
    assert.equal(unknown.status, 400);
    assert.equal(typeof (await unknown.json()).error, 'string');
    assert.equal((await post('/api/desktop/macros/command', {})).status, 400);
    assert.ok(!server.output().includes('AO-MACRO:bad-cmd'));

    const hostState = await post('/api/desktop/macros/recording', { recording: true, count: 7 });
    assert.equal(hostState.status, 200);
    assert.deepEqual(await hostState.json(), { recording: true, count: 7 });
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: true, count: 7 });

    const invalidClicks = await post('/api/desktop/macros/recorded', { clicks: 'bad' });
    assert.equal(invalidClicks.status, 400);
    assert.equal(typeof (await invalidClicks.json()).error, 'string');
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: true, count: 7 });

    const recorded = await post('/api/desktop/macros/recorded', { clicks: [{ x: 10, y: 20 }, { x: 30, y: 40 }] });
    assert.equal(recorded.status, 200);
    const saved = await recorded.json();
    assert.deepEqual(saved.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.equal(saved.clicker.delayMs, 300);
    assert.equal(saved.clicker.repeats, 1);
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: false, count: 2 });
    assert.deepEqual((await getJson('/api/desktop/macros')).clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')).clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.ok(await waitFor(() => {
      const signal = lastMacroSignal(server.output());
      return signal && signal.clicker.clicks.length === 2 && signal.clicker.clicks[1].x === 30;
    }));

    const repeatsResponse = await post('/api/desktop/macros', { clicker: { repeats: 5 } });
    assert.equal(repeatsResponse.status, 200);
    const repeatsSaved = await repeatsResponse.json();
    assert.equal(repeatsSaved.clicker.repeats, 5);
    assert.deepEqual(repeatsSaved.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.equal(repeatsSaved.clicker.delayMs, 300);
    assert.equal(repeatsSaved.clicker.recordKey, 'F8');
    assert.equal(repeatsSaved.clicker.playKey, 'F9');
    assert.equal(repeatsSaved.clicker.enabled, false);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).clicker.repeats, 5);
    assert.ok(await waitFor(() => {
      const signal = lastMacroSignal(server.output());
      return signal && signal.clicker.repeats === 5 && signal.clicker.clicks.length === 2;
    }));

    const partialClicker = await post('/api/desktop/macros', { clicker: { enabled: true, delayMs: 450 } });
    assert.equal(partialClicker.status, 200);
    const partialClickerSaved = await partialClicker.json();
    assert.equal(partialClickerSaved.clicker.enabled, true);
    assert.equal(partialClickerSaved.clicker.delayMs, 450);
    assert.equal(partialClickerSaved.clicker.repeats, 5);
    assert.deepEqual(partialClickerSaved.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);

    const clampedRepeats = await post('/api/desktop/macros', { clicker: { repeats: 99999 } });
    assert.equal(clampedRepeats.status, 200);
    const clampedSaved = await clampedRepeats.json();
    assert.equal(clampedSaved.clicker.repeats, 999);
    assert.equal(clampedSaved.clicker.delayMs, 450);
    assert.deepEqual(clampedSaved.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);

    const zeroRepeats = await post('/api/desktop/macros', { clicker: { repeats: 0 } });
    assert.equal(zeroRepeats.status, 200);
    assert.equal((await zeroRepeats.json()).clicker.repeats, 0);

    const huge = Array.from({ length: 520 }, (_, index) => ({ x: index, y: index }));
    huge.push({ x: 'bad', y: 1 }, null, 'text');
    const manyResponse = await post('/api/desktop/macros/recorded', { clicks: huge });
    assert.equal(manyResponse.status, 200);
    const limited = await manyResponse.json();
    assert.equal(limited.clicker.clicks.length, 500);
    assert.deepEqual(limited.clicker.clicks[499], { x: 499, y: 499 });
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: false, count: 500 });

    const mixed = await post('/api/desktop/macros/recorded', {
      clicks: [{ x: 10.4, y: 20.6 }, { x: 'bad', y: 1 }, null, { y: 2 }, { x: 99999, y: -99999 }]
    });
    assert.equal(mixed.status, 200);
    const normalized = await mixed.json();
    assert.deepEqual(normalized.clicker.clicks, [{ x: 10, y: 21 }, { x: 32767, y: -32768 }]);
    assert.deepEqual(await getJson('/api/desktop/macros/recording'), { recording: false, count: 2 });
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')).clicker.clicks, normalized.clicker.clicks);

    const restart = await post('/api/desktop/macros/command', { cmd: 'start-record' });
    assert.deepEqual(await restart.json(), { ok: true, recording: { recording: true, count: 0 } });
    await post('/api/desktop/macros/recording', { recording: true, count: 3 });
    const stopWithCount = await post('/api/desktop/macros/command', { cmd: 'stop-record' });
    assert.deepEqual(await stopWithCount.json(), { ok: true, recording: { recording: false, count: 3 } });
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('macro API saves click presets via partial patch without wiping clicker fields', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-macro-presets-'));
  const configPath = path.join(dir, 'macros.json');
  let server = null;
  try {
    server = await startServer({ AO_LIANA_MACRO_CONFIG: configPath });
    const address = server.address;
    assert.ok(await waitFor(() => Boolean(lastMacroSignal(server.output()))));
    const post = (route, body) => fetch(address + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const getJson = async route => (await fetch(address + route)).json();

    const recorded = await (await post('/api/desktop/macros/recorded', { clicks: [{ x: 10, y: 20 }, { x: 30, y: 40 }] })).json();
    assert.deepEqual(recorded.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);

    const settings = await (await post('/api/desktop/macros', {
      clicker: { enabled: true, recordKey: 'F10', playKey: 'F11', delayMs: 450, repeats: 4 }
    })).json();
    assert.equal(settings.clicker.enabled, true);
    assert.equal(settings.clicker.delayMs, 450);
    assert.deepEqual(settings.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);

    const presets = [
      { id: 'farm', name: 'Фарм', clicks: [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
      { id: 'mine', name: 'Шахта', clicks: [{ x: 5, y: 6 }] }
    ];
    const savedResponse = await post('/api/desktop/macros', { clicker: { presets, activePresetId: 'farm' } });
    assert.equal(savedResponse.status, 200);
    const saved = await savedResponse.json();
    assert.deepEqual(saved.clicker.presets, presets);
    assert.equal(saved.clicker.activePresetId, 'farm');
    assert.equal(saved.clicker.enabled, true);
    assert.equal(saved.clicker.recordKey, 'F10');
    assert.equal(saved.clicker.playKey, 'F11');
    assert.equal(saved.clicker.delayMs, 450);
    assert.equal(saved.clicker.repeats, 4);
    assert.deepEqual(saved.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')).clicker, saved.clicker);
    assert.ok(await waitFor(() => {
      const signal = lastMacroSignal(server.output());
      return signal && signal.clicker.activePresetId === 'farm' && signal.clicker.presets.length === 2;
    }));
    const signalAfterSave = lastMacroSignal(server.output());
    assert.deepEqual(signalAfterSave.clicker.presets, presets);
    assert.deepEqual(signalAfterSave.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);

    const selected = await (await post('/api/desktop/macros', {
      clicker: { clicks: presets[1].clicks, activePresetId: 'mine' }
    })).json();
    assert.equal(selected.clicker.activePresetId, 'mine');
    assert.deepEqual(selected.clicker.clicks, [{ x: 5, y: 6 }]);
    assert.deepEqual(selected.clicker.presets, presets);
    assert.equal(selected.clicker.enabled, true);
    assert.equal(selected.clicker.delayMs, 450);
    assert.equal(selected.clicker.repeats, 4);

    const partial = await (await post('/api/desktop/macros', { clicker: { repeats: 2 } })).json();
    assert.equal(partial.clicker.repeats, 2);
    assert.equal(partial.clicker.activePresetId, 'mine');
    assert.deepEqual(partial.clicker.presets, presets);
    assert.deepEqual(partial.clicker.clicks, [{ x: 5, y: 6 }]);
    assert.equal(partial.clicker.delayMs, 450);

    const fetched = await getJson('/api/desktop/macros');
    assert.deepEqual(fetched, partial);

    const cleared = await (await post('/api/desktop/macros', { clicker: { presets: [] } })).json();
    assert.deepEqual(cleared.clicker.presets, []);
    assert.equal(cleared.clicker.activePresetId, '');
    assert.deepEqual(cleared.clicker.clicks, [{ x: 5, y: 6 }]);
    assert.equal(cleared.clicker.repeats, 2);
    assert.ok(await waitFor(() => {
      const signal = lastMacroSignal(server.output());
      return signal && signal.clicker.presets.length === 0 && signal.clicker.activePresetId === '';
    }));

    await stopServer(server.child);
    server = null;
    server = await startServer({ AO_LIANA_MACRO_CONFIG: configPath });
    const restored = await (await fetch(server.address + '/api/desktop/macros')).json();
    assert.deepEqual(restored, cleared);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('macro API keeps fresh recorded clicks when saving stale clicker settings', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-macro-save-'));
  const configPath = path.join(dir, 'macros.json');
  let server = null;
  try {
    server = await startServer({ AO_LIANA_MACRO_CONFIG: configPath });
    const address = server.address;
    assert.ok(await waitFor(() => Boolean(lastMacroSignal(server.output()))));
    const post = (route, body) => fetch(address + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const getJson = async route => (await fetch(address + route)).json();

    const recorded = await post('/api/desktop/macros/recorded', { clicks: [{ x: 1, y: 2 }, { x: 3, y: 4 }] });
    assert.equal(recorded.status, 200);

    const staleSettings = {
      version: 1,
      spammer: { enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 },
      rotations: [],
      clicker: { enabled: true, recordKey: 'F8', playKey: 'F9', delayMs: 300, repeats: 2 }
    };
    const saved = await (await post('/api/desktop/macros', staleSettings)).json();
    assert.equal(saved.clicker.enabled, true);
    assert.equal(saved.clicker.repeats, 2);
    assert.deepEqual(saved.clicker.clicks, [{ x: 1, y: 2 }, { x: 3, y: 4 }]);

    const fresh = await getJson('/api/desktop/macros');
    const local = { ...fresh, clicker: { ...fresh.clicker, enabled: false, delayMs: 450 } };
    const merged = { ...fresh, clicker: { ...local.clicker, clicks: fresh.clicker.clicks } };
    const savedMerged = await (await post('/api/desktop/macros', merged)).json();
    assert.equal(savedMerged.clicker.enabled, false);
    assert.equal(savedMerged.clicker.delayMs, 450);
    assert.deepEqual(savedMerged.clicker.clicks, [{ x: 1, y: 2 }, { x: 3, y: 4 }]);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')).clicker.clicks, [{ x: 1, y: 2 }, { x: 3, y: 4 }]);

    const cleared = await (await post('/api/desktop/macros', { ...savedMerged, clicker: { ...savedMerged.clicker, clicks: [] } })).json();
    assert.deepEqual(cleared.clicker.clicks, []);
  } finally {
    if (server) await stopServer(server.child);
    rmSync(dir, { recursive: true, force: true });
  }
});
