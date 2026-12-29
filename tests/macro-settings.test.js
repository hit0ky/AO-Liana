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
    rotations: [{ id: 'r1', name: 'Комбо <1>', trigger: 'F4', mode: 'press', enabled: true, steps: [{ key: 'Q', delayMs: 99999 }] }],
    clicker: { enabled: true, recordKey: 'F10', playKey: 'F11', delayMs: 99999, repeats: 99999, clicks: [{ x: 10, y: 20 }, { x: 'bad', y: 1 }] }
  });
  assert.match(signal, /^macros=[A-Za-z0-9+/]+=*$/);
  const decoded = decodeSignal(signal);
  assert.equal(decoded.spammer.enabled, true);
  assert.equal(decoded.spammer.trigger, 'F3');
  assert.equal(decoded.spammer.intervalMs, 1000);
  assert.equal(decoded.rotations[0].name, 'Комбо <1>');
  assert.equal(decoded.rotations[0].steps[0].delayMs, 5000);
  assert.deepEqual(decoded.clicker, {
    enabled: true,
    recordKey: 'F10',
    playKey: 'F11',
    delayMs: 60000,
    repeats: 999,
    clicks: [{ x: 10, y: 20 }],
    presets: [],
    activePresetId: ''
  });
  assert.equal(decodeSignal(encodeMacrosSignal({ clicker: { repeats: -5 } })).clicker.repeats, 0);
  assert.equal(decodeSignal(encodeMacrosSignal({ clicker: { repeats: 0 } })).clicker.repeats, 0);
  assert.equal(decodeSignal(encodeMacrosSignal({ clicker: { repeats: 7 } })).clicker.repeats, 7);
  assert.equal(decodeSignal(encodeMacrosSignal(null)).clicker.repeats, 1);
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

    const clicker = service.update({ clicker: { clicks: [{ x: 10, y: 20 }, { x: 30, y: 40 }] } });
    assert.deepEqual(clicker.clicker.clicks, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.equal(clicker.clicker.enabled, false);
    assert.equal(clicker.clicker.recordKey, 'F8');
    assert.equal(clicker.clicker.playKey, 'F9');
    assert.equal(clicker.clicker.delayMs, 300);
    assert.equal(clicker.clicker.repeats, 1);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), clicker);
    assert.deepEqual(decodeSignal(signals[signals.length - 1]).clicker, clicker.clicker);

    const clickerRepeats = service.update({ clicker: { repeats: 5 } });
    assert.equal(clickerRepeats.clicker.repeats, 5);
    assert.deepEqual(clickerRepeats.clicker.clicks, clicker.clicker.clicks);
    assert.equal(clickerRepeats.clicker.enabled, false);
    assert.equal(clickerRepeats.clicker.recordKey, 'F8');
    assert.equal(clickerRepeats.clicker.playKey, 'F9');
    assert.equal(clickerRepeats.clicker.delayMs, 300);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), clickerRepeats);
    assert.deepEqual(decodeSignal(signals[signals.length - 1]).clicker, clickerRepeats.clicker);

    const clickerEnabled = service.update({ clicker: { enabled: true, delayMs: 450 } });
    assert.equal(clickerEnabled.clicker.enabled, true);
    assert.equal(clickerEnabled.clicker.delayMs, 450);
    assert.equal(clickerEnabled.clicker.repeats, 5);
    assert.deepEqual(clickerEnabled.clicker.clicks, clicker.clicker.clicks);
    assert.equal(clickerEnabled.clicker.recordKey, 'F8');
    assert.deepEqual(clickerEnabled.rotations, clicker.rotations);
    assert.deepEqual(clickerEnabled.spammer, clicker.spammer);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), clickerEnabled);
    assert.deepEqual(decodeSignal(signals[signals.length - 1]).clicker, clickerEnabled.clicker);

    const clickerZero = service.update({ clicker: { repeats: 0 } });
    assert.equal(clickerZero.clicker.repeats, 0);
    assert.equal(clickerZero.clicker.delayMs, 450);
    assert.deepEqual(clickerZero.clicker.clicks, clicker.clicker.clicks);
    const clickerClamped = service.update({ clicker: { repeats: 99999 } });
    assert.equal(clickerClamped.clicker.repeats, 999);
    assert.equal(clickerClamped.clicker.enabled, true);
    const clickerFinal = service.update({ clicker: { repeats: 5 } });
    assert.deepEqual(clickerFinal, clickerEnabled);

    const ignored = service.update(null);
    assert.deepEqual(ignored, clickerFinal);
    assert.deepEqual(service.update([]), clickerFinal);
    const stringPatch = service.update('bad');
    assert.deepEqual(stringPatch, clickerFinal);

    const reloaded = createMacroSettings({ configPath });
    assert.deepEqual(reloaded.get(), clickerFinal);

    const memoryOnly = createMacroSettings({});
    const memory = memoryOnly.update({ spammer: { enabled: true } });
    assert.equal(memory.spammer.enabled, true);
    assert.equal(memoryOnly.get().spammer.enabled, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('macro settings persist click presets and active preset through partial patches', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-macros-presets-'));
  try {
    const configPath = path.join(dir, 'macros.json');
    const signals = [];
    const service = createMacroSettings({ configPath, onSignal: value => signals.push(value) });

    const recorded = service.update({ clicker: { enabled: true, delayMs: 450, repeats: 3, clicks: [{ x: 10, y: 20 }] } });
    assert.deepEqual(recorded.clicker.presets, []);
    assert.equal(recorded.clicker.activePresetId, '');

    const presets = [
      { id: 'farm', name: 'Фарм', clicks: [{ x: 1, y: 2 }] },
      { id: 'mine', name: 'Шахта', clicks: [{ x: 3, y: 4 }, { x: 5, y: 6 }] }
    ];
    const saved = service.update({ clicker: { presets, activePresetId: 'farm' } });
    assert.equal(saved.clicker.enabled, true);
    assert.equal(saved.clicker.delayMs, 450);
    assert.equal(saved.clicker.repeats, 3);
    assert.equal(saved.clicker.recordKey, 'F8');
    assert.equal(saved.clicker.playKey, 'F9');
    assert.deepEqual(saved.clicker.clicks, [{ x: 10, y: 20 }]);
    assert.deepEqual(saved.clicker.presets, presets);
    assert.equal(saved.clicker.activePresetId, 'farm');
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), saved);
    assert.deepEqual(decodeSignal(signals[signals.length - 1]), saved);
    assert.deepEqual(decodeSignal(signals[signals.length - 1]).clicker.presets, presets);

    const selected = service.update({ clicker: { clicks: [{ x: 7, y: 8 }], activePresetId: 'mine' } });
    assert.equal(selected.clicker.activePresetId, 'mine');
    assert.deepEqual(selected.clicker.clicks, [{ x: 7, y: 8 }]);
    assert.deepEqual(selected.clicker.presets, presets);
    assert.equal(selected.clicker.delayMs, 450);
    assert.equal(selected.clicker.repeats, 3);
    assert.equal(selected.clicker.enabled, true);

    const delayOnly = service.update({ clicker: { delayMs: 500 } });
    assert.equal(delayOnly.clicker.delayMs, 500);
    assert.equal(delayOnly.clicker.activePresetId, 'mine');
    assert.deepEqual(delayOnly.clicker.presets, presets);
    assert.deepEqual(delayOnly.clicker.clicks, [{ x: 7, y: 8 }]);

    const renamed = service.update({
      clicker: { presets: [{ id: 'farm', name: 'Фарм 2', clicks: [{ x: 1, y: 2 }] }, presets[1]] }
    });
    assert.equal(renamed.clicker.presets[0].name, 'Фарм 2');
    assert.equal(renamed.clicker.activePresetId, 'mine');
    assert.deepEqual(renamed.clicker.clicks, [{ x: 7, y: 8 }]);

    const removed = service.update({ clicker: { presets: renamed.clicker.presets.filter(preset => preset.id !== 'mine') } });
    assert.equal(removed.clicker.activePresetId, '');
    assert.equal(removed.clicker.presets.length, 1);
    assert.deepEqual(removed.clicker.clicks, [{ x: 7, y: 8 }]);
    assert.equal(removed.clicker.enabled, true);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), removed);

    const reloaded = createMacroSettings({ configPath });
    assert.deepEqual(reloaded.get(), removed);
    assert.equal(decodeSignal(encodeMacrosSignal(removed)).clicker.activePresetId, '');

    const legacyPath = path.join(dir, 'legacy.json');
    writeFileSync(legacyPath, JSON.stringify({
      spammer: { enabled: false },
      rotations: [],
      clicker: { enabled: true, clicks: [{ x: 9, y: 8 }], activePresetId: 'ghost', presets: 'bad' }
    }));
    const legacy = createMacroSettings({ configPath: legacyPath }).get();
    assert.deepEqual(legacy.clicker.clicks, [{ x: 9, y: 8 }]);
    assert.deepEqual(legacy.clicker.presets, []);
    assert.equal(legacy.clicker.activePresetId, '');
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
      rotations: [{ id: 'x', name: 'Loaded', trigger: 'f9', mode: 'hold', enabled: true, steps: [{ key: 'space', delayMs: 99999 }] }],
      clicker: { repeats: 99999 }
    }));
    const loaded = createMacroSettings({ configPath }).get();
    assert.equal(loaded.clicker.repeats, 999);
    assert.equal(createMacroSettings({ configPath: path.join(dir, 'missing.json') }).get().clicker.repeats, 1);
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
