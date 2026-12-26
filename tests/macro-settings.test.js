import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMacroSettings, encodeMacrosSignal } from '../src/macro-settings.js';
import { normalizeMacros } from '../src/macro-view.js';

function decodeSignal(signal) {
  assert.ok(signal.startsWith('macros='));
  return JSON.parse(Buffer.from(signal.slice('macros='.length), 'base64').toString('utf8'));
}

test('macro signal encodes normalized config as base64 JSON', () => {
  const signal = encodeMacrosSignal({
    spammer: { enabled: true, trigger: 'F3', mode: 'toggle', intervalMs: 9999 },
    rotations: [{ id: 'r1', name: 'Комбо <1>', trigger: 'F4', mode: 'press', enabled: true, steps: [{ key: 'Q', delayMs: 99999 }] }]
  });
  assert.match(signal, /^macros=[A-Za-z0-9+/]+=*$/);
  const decoded = decodeSignal(signal);
  assert.equal(decoded.spammer.enabled, true);
  assert.equal(decoded.spammer.trigger, 'F3');
  assert.equal(decoded.spammer.intervalMs, 1000);
  assert.equal(decoded.rotations[0].name, 'Комбо <1>');
  assert.equal(decoded.rotations[0].steps[0].delayMs, 5000);
  assert.deepEqual(decodeSignal(encodeMacrosSignal(null)), normalizeMacros(null));
});

test('macro settings persist, merge partial updates and emit signals', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-macros-'));
  try {
    const configPath = path.join(dir, 'nested', 'macros.json');
    const signals = [];
    const service = createMacroSettings({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(service.get(), normalizeMacros(null));
    assert.deepEqual(signals, []);

    service.signal();
    assert.equal(signals.length, 1);
    assert.deepEqual(decodeSignal(signals[0]), normalizeMacros(null));

    const enabled = service.update({ spammer: { enabled: true, trigger: 'F2', mode: 'toggle', intervalMs: 30 } });
    assert.equal(enabled.spammer.enabled, true);
    assert.equal(enabled.spammer.trigger, 'F2');
    assert.equal(enabled.spammer.mode, 'toggle');
    assert.equal(enabled.spammer.intervalMs, 30);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), enabled);
    assert.deepEqual(decodeSignal(signals[signals.length - 1]), enabled);

    const rotation = service.update({
      rotations: [{ id: 'r1', name: 'Burst', trigger: 'F4', mode: 'press', enabled: true, steps: [{ key: 'Q', delayMs: 40 }, { key: 'W', delayMs: 60 }] }]
    });
    assert.equal(rotation.spammer.enabled, true);
    assert.equal(rotation.rotations.length, 1);
    assert.equal(rotation.rotations[0].steps.length, 2);

    const partial = service.update({ spammer: { enabled: false } });
    assert.equal(partial.spammer.enabled, false);
    assert.equal(partial.spammer.trigger, 'F2');
    assert.equal(partial.spammer.mode, 'toggle');
    assert.equal(partial.spammer.intervalMs, 30);
    assert.deepEqual(partial.rotations, rotation.rotations);

    const cleared = service.update({ rotations: [] });
    assert.equal(cleared.rotations.length, 0);
    assert.equal(cleared.spammer.enabled, false);

    const ignored = service.update(null);
    assert.deepEqual(ignored, cleared);
    assert.deepEqual(service.update([]), cleared);
    const stringPatch = service.update('bad');
    assert.deepEqual(stringPatch, cleared);

    const reloaded = createMacroSettings({ configPath });
    assert.deepEqual(reloaded.get(), cleared);

    const memoryOnly = createMacroSettings({});
    const memory = memoryOnly.update({ spammer: { enabled: true } });
    assert.equal(memory.spammer.enabled, true);
    assert.equal(memoryOnly.get().spammer.enabled, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('macro settings ignore malformed stored config and sanitize loaded values', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-macros-bad-'));
  try {
    const configPath = path.join(dir, 'macros.json');
    writeFileSync(configPath, '{broken');
    assert.deepEqual(createMacroSettings({ configPath }).get(), normalizeMacros(null));

    writeFileSync(configPath, JSON.stringify({
      spammer: { enabled: true, trigger: 'Space', mode: 'hold', intervalMs: 5 },
      rotations: [{ id: 'x', name: 'Loaded', trigger: 'f9', mode: 'hold', enabled: true, steps: [{ key: 'space', delayMs: 99999 }] }]
    }));
    const loaded = createMacroSettings({ configPath }).get();
    assert.equal(loaded.spammer.enabled, true);
    assert.equal(loaded.spammer.trigger, 'Space');
    assert.equal(loaded.spammer.intervalMs, 20);
    assert.equal(loaded.rotations[0].trigger, 'F9');
    assert.equal(loaded.rotations[0].steps[0].key, 'Space');
    assert.equal(loaded.rotations[0].steps[0].delayMs, 5000);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
