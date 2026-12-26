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
    const defaults = { version: 1, spammer: { enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 }, rotations: [] };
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
      rotations: []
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
